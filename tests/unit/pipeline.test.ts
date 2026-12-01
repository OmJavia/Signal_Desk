/**
 * Ingestion pipeline on a real Postgres (PGlite) with the pgmq shim and a fake ATS.
 * Covers the Milestone 2 acceptance criteria that don't need the live internet.
 */
import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureWorkspaceForUser } from "@/lib/db/core/bootstrap";
import { closeDb, dbOf, migrateDb, openDb, type Db, type DbHandle } from "@/lib/db/core/connect";
import * as s from "@/lib/db/core/schema";
import type { BoardFetcher } from "@/lib/pipeline/poll-board";
import { scheduleDuePolls } from "@/lib/pipeline/scheduler";
import { MAX_ATTEMPTS, RETRY_BACKOFF_SEC } from "@/lib/pipeline/stage-runner";
import { runTick } from "@/lib/pipeline/tick";
import type { NormalizedJob } from "@/lib/providers/ats/types";
import { depth, peek, read, rowsOf, send } from "@/lib/queue/pgmq";

let handle: DbHandle;
let db: Db;
let ws: string;

const job = (id: string, title: string, extra: Partial<NormalizedJob> = {}): NormalizedJob => ({
  externalId: id,
  title,
  department: null,
  location: "Remote",
  employmentType: null,
  url: `https://example.test/jobs/${id}`,
  descriptionText: `Description for ${title}`,
  postedAt: new Date(),
  raw: { id },
  ...extra,
});

/** Board contents by token; a token mapped to an Error makes that board fail. */
let boards: Record<string, NormalizedJob[] | Error> = {};
const fetchBoard: BoardFetcher = async (_provider, token) => {
  const value = boards[token];
  if (value instanceof Error) throw value;
  return { jobs: value ?? [], region: "global", companyName: null, jobHosts: [], skipped: 0 };
};

async function addBoard(token: string, domain = `${token}.test`) {
  const [company] = await db.insert(s.companies).values({ workspaceId: ws, name: token, domain }).returning();
  const [board] = await db
    .insert(s.atsBoards)
    .values({ workspaceId: ws, companyId: company!.id, provider: "greenhouse", token })
    .returning();
  return board!;
}

/** Makes every queued message visible now, as if the backoff delay had passed. */
const fastForwardQueue = () => db.execute(sql`update pgmq.q_poll_board set vt = now()`);
/** Test clock. Advancing it past the 6-hour interval makes every board due again. */
let clock = Date.now();
const makeAllDue = async () => {
  clock += 7 * 3_600_000;
};
const tick = () => runTick(db, { trigger: "manual", fetchBoard, budgetMs: 10_000, now: () => new Date(clock) });
const postingsOf = (boardId: string) => db.select().from(s.jobPostings).where(eq(s.jobPostings.boardId, boardId));

beforeAll(async () => {
  handle = openDb("pglite://memory");
  db = dbOf(handle);
  await migrateDb(handle);
  const user = randomUUID();
  await db.execute(sql`insert into auth.users (id, email) values (${user}, 'p@test.local')`);
  ws = await ensureWorkspaceForUser(db, user);
});
afterAll(async () => closeDb(handle));
beforeEach(async () => {
  boards = {};
  clock = Date.now();
  for (const table of ["pgmq.q_poll_board", "pgmq.q_poll_board_dlq", "pgmq.q_qualify_posting", "public.worker_ticks"]) {
    await db.execute(sql.raw(`delete from ${table}`));
  }
  await db.delete(s.companies);
});

describe("queues", () => {
  it("are created for every stage with a dead-letter queue", async () => {
    for (const q of ["poll_board", "qualify_posting", "deliver"] as const) {
      expect(await depth(db, q)).toBe(0);
      expect(await depth(db, `${q}_dlq`)).toBe(0);
    }
  });

  it("hide read messages until their visibility timeout passes", async () => {
    await send(db, "poll_board", { workspaceId: ws, key: "k", boardId: randomUUID() });
    expect(await read(db, "poll_board", 60, 10)).toHaveLength(1);
    expect(await read(db, "poll_board", 60, 10)).toHaveLength(0);
    await fastForwardQueue();
    const again = await read(db, "poll_board", 60, 10);
    expect(again[0]!.readCt).toBe(2);
  });
});

describe("poll_board + detect_signals", () => {
  it("creates postings and signals, and a second poll creates zero duplicates", async () => {
    const board = await addBoard("acme");
    boards.acme = [job("1", "Senior Backend Engineer"), job("2", "Product Manager"), job("3", "Office Manager")];

    const first = await tick();
    expect(first.status).toBe("ran");
    expect(first.status === "ran" && first.totals).toMatchObject({ boards_polled: 1, postings_new: 3, signals_new: 2 });
    expect(await postingsOf(board.id)).toHaveLength(3);
    const sigs = await db.select().from(s.signals);
    expect(sigs.map((x) => x.prefilterFamily).sort()).toEqual(["engineering", "product"]);
    expect(await depth(db, "qualify_posting")).toBe(2);

    const [polled] = await db.select().from(s.atsBoards).where(eq(s.atsBoards.id, board.id));
    expect(polled).toMatchObject({ lastStatus: "ok", lastError: null, lastJobCount: 3, pollEnqueuedAt: null });

    await makeAllDue();
    const second = await tick();
    expect(second.status === "ran" && second.totals).toMatchObject({ boards_polled: 1, postings_new: 0, signals_new: 0 });
    expect(await postingsOf(board.id)).toHaveLength(3);
    expect(await db.select().from(s.signals)).toHaveLength(2);
    expect(await depth(db, "qualify_posting")).toBe(2);
  });

  it("marks disappeared postings closed and reopens them when they return", async () => {
    const board = await addBoard("closer");
    boards.closer = [job("a", "Backend Engineer"), job("b", "Frontend Engineer")];
    await tick();

    boards.closer = [job("a", "Backend Engineer")];
    await makeAllDue();
    const r = await tick();
    expect(r.status === "ran" && r.totals.postings_closed).toBe(1);
    const closed = await db
      .select()
      .from(s.jobPostings)
      .where(and(eq(s.jobPostings.boardId, board.id), isNotNull(s.jobPostings.closedAt)));
    expect(closed.map((p) => p.externalId)).toEqual(["b"]);

    boards.closer = [job("a", "Backend Engineer"), job("b", "Frontend Engineer")];
    await makeAllDue();
    const back = await tick();
    expect(back.status === "ran" && back.totals).toMatchObject({ postings_reopened: 1, postings_new: 0, signals_new: 0 });
    expect((await postingsOf(board.id)).every((p) => p.closedAt === null)).toBe(true);
  });

  it("updates changed postings in place", async () => {
    const board = await addBoard("changer");
    boards.changer = [job("x", "Backend Engineer")];
    await tick();
    boards.changer = [job("x", "Backend Engineer", { location: "Berlin" })];
    await makeAllDue();
    const r = await tick();
    expect(r.status === "ran" && r.totals.postings_changed).toBe(1);
    expect((await postingsOf(board.id))[0]!.location).toBe("Berlin");
  });

  it("skips postings older than 45 days when detecting signals", async () => {
    await addBoard("old");
    boards.old = [job("o", "Backend Engineer", { postedAt: new Date(Date.now() - 90 * 86_400_000) })];
    const r = await tick();
    expect(r.status === "ran" && r.totals).toMatchObject({ postings_new: 1, signals_new: 0 });
  });

  it("isolates a failing board: others still poll, the error is recorded", async () => {
    const good = await addBoard("good");
    const bad = await addBoard("broken");
    boards.good = [job("g1", "Backend Engineer")];
    boards.broken = new Error("HTTP 503 from boards-api.greenhouse.io");

    const r = await tick();
    expect(r.status === "ran" && r.totals).toMatchObject({ boards_polled: 1, boards_failed: 1 });
    expect(await postingsOf(good.id)).toHaveLength(1);
    const [b] = await db.select().from(s.atsBoards).where(eq(s.atsBoards.id, bad.id));
    expect(b).toMatchObject({ lastStatus: "error", lastError: "HTTP 503 from boards-api.greenhouse.io" });

    const failures = await db
      .select()
      .from(s.stageEvents)
      .where(and(eq(s.stageEvents.entityId, bad.id), eq(s.stageEvents.status, "failed")));
    expect(failures).toHaveLength(1);
  });
});

describe("retries and dead-letter queue", () => {
  it(`retries with ${RETRY_BACKOFF_SEC.join("/")} s backoff, then dead-letters after ${MAX_ATTEMPTS} attempts`, async () => {
    const board = await addBoard("flaky");
    boards.flaky = new Error("boom");

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        // The job must stay hidden for its backoff period before reappearing.
        const [msg] = rowsOf<{ secs: number }>(
          await db.execute(sql`select extract(epoch from (vt - now()))::int as secs from pgmq.q_poll_board`),
        );
        expect(Number(msg!.secs)).toBeGreaterThan(RETRY_BACKOFF_SEC[attempt - 2]! - 5);
        await fastForwardQueue();
      }
      await tick();
    }

    expect(await depth(db, "poll_board")).toBe(0);
    const dead = await peek<{ boardId: string; dead: { attempts: number; error: string } }>(db, "poll_board_dlq", ws);
    expect(dead).toHaveLength(1);
    expect(dead[0]!.message).toMatchObject({ boardId: board.id, dead: { attempts: MAX_ATTEMPTS, error: "boom" } });

    const events = await db
      .select({ status: s.stageEvents.status, attempt: s.stageEvents.attempt })
      .from(s.stageEvents)
      .where(eq(s.stageEvents.entityId, board.id));
    expect(events.map((e) => `${e.attempt}:${e.status}`)).toEqual(["1:failed", "2:failed", "3:failed", "4:dead"]);
    const [b] = await db.select().from(s.atsBoards).where(eq(s.atsBoards.id, board.id));
    expect(b!.pollEnqueuedAt).toBeNull();
  });

  it("a retried job succeeds once the board recovers", async () => {
    const board = await addBoard("recovers");
    boards.recovers = new Error("timeout");
    await tick();
    boards.recovers = [job("r1", "Backend Engineer")];
    await fastForwardQueue();
    await tick();
    expect(await postingsOf(board.id)).toHaveLength(1);
    expect(await depth(db, "poll_board")).toBe(0);
  });
});

describe("idempotency and scheduling", () => {
  it("a job whose key already succeeded is acknowledged without running again", async () => {
    const board = await addBoard("dupe");
    boards.dupe = [job("d1", "Backend Engineer")];
    const key = `${board.id}:w1`;
    await db.update(s.atsBoards).set({ pollEnqueuedAt: new Date() }).where(eq(s.atsBoards.id, board.id));
    await send(db, "poll_board", { workspaceId: ws, boardId: board.id, key });
    await send(db, "poll_board", { workspaceId: ws, boardId: board.id, key });
    let calls = 0;
    const counting: BoardFetcher = async (...args) => {
      calls++;
      return fetchBoard(...args);
    };
    await runTick(db, { trigger: "manual", fetchBoard: counting, budgetMs: 10_000, boardIds: [] });
    expect(calls).toBe(1);
    expect(await depth(db, "poll_board")).toBe(0);
  });

  it("queues each due board once, however often the scheduler runs", async () => {
    await addBoard("s1");
    await addBoard("s2");
    expect(await scheduleDuePolls(db)).toBe(2);
    expect(await scheduleDuePolls(db)).toBe(0);
    expect(await depth(db, "poll_board")).toBe(2);
  });

  it("does not queue boards polled within their interval, or of suppressed companies", async () => {
    const fresh = await addBoard("fresh");
    await db.update(s.atsBoards).set({ lastPolledAt: new Date() }).where(eq(s.atsBoards.id, fresh.id));
    const sup = await addBoard("suppressed");
    await db.update(s.companies).set({ status: "suppressed" }).where(eq(s.companies.id, sup.companyId));
    expect(await scheduleDuePolls(db)).toBe(0);
    expect(await scheduleDuePolls(db, { force: true, workspaceId: ws })).toBe(1);
  });

  it("never runs two ticks at once and rate-limits cron ticks", async () => {
    await db.insert(s.workerTicks).values({ trigger: "cron" });
    expect((await runTick(db, { trigger: "manual", fetchBoard })).status).toBe("busy");
    await db.update(s.workerTicks).set({ finishedAt: new Date() });
    expect((await runTick(db, { trigger: "cron", fetchBoard, minIntervalSec: 60 })).status).toBe("rate_limited");
    expect((await runTick(db, { trigger: "manual", fetchBoard })).status).toBe("ran");
  });

  it("creates exactly one pipeline run per workspace per tick, even with concurrent workers", async () => {
    for (const t of ["c-a", "c-b", "c-c", "c-d", "c-e"]) {
      await addBoard(t);
      boards[t] = [job(`${t}-1`, "Backend Engineer")];
    }
    await db.delete(s.pipelineRuns);
    const r = await tick();
    expect(r.status === "ran" && r.totals.boards_polled).toBe(5);
    const runs = await db.select().from(s.pipelineRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.finishedAt).not.toBeNull();
    expect(runs[0]!.counts).toMatchObject({ boards_polled: 5 });
  });

  it("records a pipeline run with per-run counts", async () => {
    await addBoard("counted");
    boards.counted = [job("c1", "Backend Engineer"), job("c2", "Chef")];
    const r = await tick();
    expect(r.status).toBe("ran");
    if (r.status !== "ran") return;
    const [run] = await db.select().from(s.pipelineRuns).where(eq(s.pipelineRuns.id, r.runs[ws]!));
    expect(run!.finishedAt).not.toBeNull();
    expect(run!.counts).toMatchObject({ boards_polled: 1, postings_new: 2, signals_new: 1 });
  });
});
