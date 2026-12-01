/**
 * One worker tick: schedule due polls, then drain the poll_board queue within a time
 * budget. Called by the signed worker endpoint (Supabase Cron, every minute) and by
 * "Run pipeline now". Ticks never overlap: each one claims a row in worker_ticks under an
 * advisory lock first.
 */
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/core/connect.ts";
import { atsBoards, pipelineRuns, workerTicks } from "../db/core/schema.ts";
import { depth } from "../queue/pgmq.ts";
import * as pollBoard from "./poll-board.ts";
import { scheduleDuePolls } from "./scheduler.ts";
import { runBatch, type StageHandler, type StageMessage } from "./stage-runner.ts";

export type Trigger = "cron" | "manual";
export type RunCounts = {
  boards_polled: number;
  boards_failed: number;
  boards_dead: number;
  postings_new: number;
  postings_changed: number;
  postings_closed: number;
  postings_reopened: number;
  signals_new: number;
};
const emptyCounts = (): RunCounts => ({
  boards_polled: 0,
  boards_failed: 0,
  boards_dead: 0,
  postings_new: 0,
  postings_changed: 0,
  postings_closed: 0,
  postings_reopened: 0,
  signals_new: 0,
});

export type TickOptions = {
  trigger: Trigger;
  fetchBoard: pollBoard.BoardFetcher;
  budgetMs?: number;
  /** Limit scheduling to one workspace (manual runs). */
  workspaceId?: string;
  /** Queue every board in scope now, not only the due ones. */
  force?: boolean;
  boardIds?: string[];
  /** Minimum seconds between cron ticks (rate limit). */
  minIntervalSec?: number;
  /** Clock override for tests. */
  now?: () => Date;
};

export type TickResult =
  | { status: "busy" | "rate_limited" }
  | { status: "ran"; tickId: string; scheduled: number; totals: RunCounts; runs: Record<string, string>; remaining: number };

type PollMessage = StageMessage & { boardId: string };

/** Claims the right to run. Serialised by an advisory lock so two callers can't both win. */
export async function claimTick(db: Db, trigger: Trigger, minIntervalSec: number): Promise<string | "busy" | "rate_limited"> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('signaldesk:worker_tick'))`);
    const running = await tx
      .select({ id: workerTicks.id })
      .from(workerTicks)
      .where(and(isNull(workerTicks.finishedAt), gt(workerTicks.startedAt, sql`now() - interval '5 minutes'`)))
      .limit(1);
    if (running.length) return "busy";
    if (minIntervalSec > 0) {
      const recent = await tx
        .select({ id: workerTicks.id })
        .from(workerTicks)
        .where(gt(workerTicks.startedAt, sql`now() - make_interval(secs => ${minIntervalSec})`))
        .limit(1);
      if (recent.length) return "rate_limited";
    }
    const [row] = await tx.insert(workerTicks).values({ trigger }).returning({ id: workerTicks.id });
    return row!.id;
  });
}

export function pollBoardHandler(
  db: Db,
  fetchBoard: pollBoard.BoardFetcher,
  now: () => Date = () => new Date(),
): StageHandler<PollMessage, pollBoard.PollBoardOutput> {
  return {
    stage: "poll_board",
    entityType: "ats_board",
    entityId: (m) => m.boardId,
    run: (m) => pollBoard.run({ workspaceId: m.workspaceId, boardId: m.boardId, key: m.key }, { db, fetchBoard, now: now() }),
    onDead: async (m) => {
      // Let the scheduler try again next window instead of waiting for the 30-minute guard.
      await db.update(atsBoards).set({ pollEnqueuedAt: null }).where(eq(atsBoards.id, m.boardId));
    },
  };
}

export async function runTick(db: Db, opts: TickOptions): Promise<TickResult> {
  const claim = await claimTick(db, opts.trigger, opts.trigger === "cron" ? (opts.minIntervalSec ?? 10) : 0);
  if (claim === "busy" || claim === "rate_limited") return { status: claim };
  const tickId = claim;
  const deadline = Date.now() + (opts.budgetMs ?? 45_000);
  const runs = new Map<string, { id: string; counts: RunCounts }>();
  const pendingRuns = new Map<string, Promise<string>>();
  const totals = emptyCounts();
  let error: string | null = null;
  let scheduled = 0;

  // Concurrent workers share one in-flight insert per workspace, so a tick never creates
  // two runs for the same workspace.
  const runIdFor = (workspaceId: string) => {
    let pending = pendingRuns.get(workspaceId);
    if (!pending) {
      pending = db
        .insert(pipelineRuns)
        .values({ workspaceId, trigger: opts.trigger })
        .returning({ id: pipelineRuns.id })
        .then(([row]) => {
          runs.set(workspaceId, { id: row!.id, counts: emptyCounts() });
          return row!.id;
        });
      pendingRuns.set(workspaceId, pending);
    }
    return pending;
  };

  const add = (workspaceId: string, patch: Partial<RunCounts>) => {
    const target = runs.get(workspaceId)?.counts;
    for (const [k, v] of Object.entries(patch) as [keyof RunCounts, number][]) {
      totals[k] += v;
      if (target) target[k] += v;
    }
  };

  try {
    scheduled = await scheduleDuePolls(db, {
      workspaceId: opts.workspaceId,
      force: opts.force,
      boardIds: opts.boardIds,
      now: opts.now?.(),
    });
    const handler = pollBoardHandler(db, opts.fetchBoard, opts.now);
    while (Date.now() < deadline) {
      const outcomes = await runBatch(db, handler, {
        batchSize: 6,
        visibilitySec: 180,
        concurrency: 3,
        runIdFor,
        onOutcome: (o) => {
          const ws = o.message.message.workspaceId;
          if (o.status === "succeeded") {
            const out = o.output as pollBoard.PollBoardOutput;
            add(ws, {
              boards_polled: out.status === "polled" ? 1 : 0,
              postings_new: out.newPostings,
              postings_changed: out.changed,
              postings_closed: out.closed,
              postings_reopened: out.reopened,
              signals_new: out.newSignals,
            });
          } else if (o.status === "failed") add(ws, { boards_failed: 1 });
          else if (o.status === "dead") add(ws, { boards_failed: 1, boards_dead: 1 });
        },
      });
      if (outcomes.length === 0) break;
    }
  } catch (err) {
    error = (err as Error).message;
    throw err;
  } finally {
    const finishedAt = new Date();
    for (const run of runs.values()) {
      await db
        .update(pipelineRuns)
        .set({ finishedAt, counts: run.counts, updatedAt: finishedAt })
        .where(eq(pipelineRuns.id, run.id));
    }
    await db
      .update(workerTicks)
      .set({ finishedAt, processed: { scheduled, ...totals }, error })
      .where(eq(workerTicks.id, tickId));
  }

  return {
    status: "ran",
    tickId,
    scheduled,
    totals,
    runs: Object.fromEntries([...runs].map(([ws, r]) => [ws, r.id])),
    remaining: await depth(db, "poll_board"),
  };
}
