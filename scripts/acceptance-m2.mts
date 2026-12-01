/**
 * Milestone 2 live acceptance (hits the real Greenhouse, Lever and Ashby APIs):
 *   1. 10 real careers URLs → detected, added, polled → postings and signals exist
 *   2. a second poll creates zero duplicate postings or signals
 *   3. a failing board records its error and does not block the others
 * Runs on a throwaway in-memory database.  pnpm acceptance:m2
 */
import { and, count, eq, sql } from "drizzle-orm";
import { ensureWorkspaceForUser } from "../lib/db/core/bootstrap.ts";
import { closeDb, dbOf, migrateDb, openDb } from "../lib/db/core/connect.ts";
import { DEV_USER } from "../lib/db/core/defaults.ts";
import * as s from "../lib/db/core/schema.ts";
import { normalizeDomain, suggestDomain } from "../lib/domain.ts";
import { scheduleDuePolls } from "../lib/pipeline/scheduler.ts";
import { runTick } from "../lib/pipeline/tick.ts";
import { detectBoard } from "../lib/providers/ats/detect.ts";
import { getProvider, userAgent } from "../lib/providers/ats/index.ts";
import { rowsOf } from "../lib/queue/pgmq.ts";

Object.assign(process.env, { NODE_ENV: "test" }); // quiet the per-request HTTP log

const URLS: [string, string | null][] = [
  ["https://www.figma.com/careers/", null],
  ["https://job-boards.greenhouse.io/discord", "discord.com"],
  ["https://boards.greenhouse.io/airbnb", null],
  ["https://jobs.lever.co/spotify", "spotify.com"],
  ["https://jobs.lever.co/palantir", "palantir.com"],
  ["https://linear.app/careers", null],
  ["https://jobs.ashbyhq.com/ramp", "ramp.com"],
  ["https://jobs.ashbyhq.com/posthog", "posthog.com"],
  ["https://www.notion.com/careers", null],
  ["https://jobs.ashbyhq.com/openai", "openai.com"],
];

const ua = userAgent(null);
const fetchBoard = (p: "greenhouse" | "lever" | "ashby", t: string, r: "global" | "eu") =>
  getProvider(p).fetchBoard(t, r, { userAgent: ua });
const handle = openDb("pglite://memory");
const db = dbOf(handle);
let failed = false;
const check = (ok: boolean, label: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed = true;
};

async function totals() {
  const [p] = await db.select({ n: count() }).from(s.jobPostings);
  const [g] = await db.select({ n: count() }).from(s.signals);
  const [dupes] = rowsOf<{ n: number }>(
    await db.execute(
      sql`select count(*)::int as n from (select board_id, external_id from job_postings group by 1, 2 having count(*) > 1) d`,
    ),
  );
  return { postings: Number(p!.n), signals: Number(g!.n), duplicateKeys: Number(dupes!.n) };
}

async function drain(force: boolean) {
  const agg = { boards_polled: 0, boards_failed: 0, postings_new: 0, signals_new: 0, postings_closed: 0 };
  if (force) await scheduleDuePolls(db, { force: true });
  for (let i = 0; i < 20; i++) {
    const r = await runTick(db, { trigger: "manual", fetchBoard, budgetMs: 120_000 });
    if (r.status !== "ran") continue;
    for (const k of Object.keys(agg) as (keyof typeof agg)[]) agg[k] += r.totals[k];
    if (r.remaining === 0) break;
  }
  return agg;
}

await migrateDb(handle);
await db.execute(sql`insert into auth.users (id, email) values (${DEV_USER.id}, ${DEV_USER.email}) on conflict do nothing`);
const ws = await ensureWorkspaceForUser(db, DEV_USER.id);

console.log("\n1. Detect and add 10 real careers URLs");
for (const [url, website] of URLS) {
  const d = await detectBoard(url, { userAgent: ua });
  if (!d.ok) {
    check(false, `${url}: ${d.error}`);
    continue;
  }
  const preview = await fetchBoard(d.provider, d.token, d.region);
  const domain = normalizeDomain(website ?? d.websiteHint ?? suggestDomain(preview.jobHosts) ?? "")!;
  const [company] = await db
    .insert(s.companies)
    .values({ workspaceId: ws, name: preview.companyName ?? d.token, domain })
    .returning();
  await db.insert(s.atsBoards).values({
    workspaceId: ws,
    companyId: company!.id,
    provider: d.provider,
    token: d.token,
    region: preview.region,
    sourceUrl: d.sourceUrl,
  });
  console.log(
    `      ${d.provider.padEnd(10)} ${d.token.padEnd(10)} ${String(preview.jobs.length).padStart(4)} open  ${domain}  (detected via ${d.via})`,
  );
}
// An 11th board whose token doesn't exist, to prove failures are isolated.
const [ghost] = await db.insert(s.companies).values({ workspaceId: ws, name: "Ghost Co", domain: "ghost.invalid" }).returning();
const [ghostBoard] = await db
  .insert(s.atsBoards)
  .values({ workspaceId: ws, companyId: ghost!.id, provider: "greenhouse", token: "signaldesk-no-such-board-zz" })
  .returning();

console.log("\n2. First poll");
const t0 = Date.now();
const first = await drain(false);
const after1 = await totals();
console.log(`      ${JSON.stringify(first)} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
check(first.boards_polled === 10, `10 boards polled (got ${first.boards_polled})`);
check(after1.postings > 0 && after1.signals > 0, `postings (${after1.postings}) and signals (${after1.signals}) created`);
const perBoard = await db
  .select({
    token: s.atsBoards.token,
    status: s.atsBoards.lastStatus,
    open: s.atsBoards.lastJobCount,
    signals: sql<number>`(select count(*) from signals g join job_postings p on p.id = g.posting_id where p.board_id = ats_boards.id)::int`,
  })
  .from(s.atsBoards)
  .orderBy(s.atsBoards.token);
for (const b of perBoard)
  console.log(`      ${b.token.padEnd(30)} ${b.status.padEnd(6)} open=${String(b.open ?? "-").padStart(4)} signals=${b.signals}`);

console.log("\n3. Failing board is isolated");
const [g] = await db.select().from(s.atsBoards).where(eq(s.atsBoards.id, ghostBoard!.id));
check(
  g!.lastStatus === "error" && /No greenhouse board/.test(g!.lastError ?? ""),
  `ghost board shows its error: "${g!.lastError}"`,
);
const failedEvents = await db
  .select({ n: count() })
  .from(s.stageEvents)
  .where(and(eq(s.stageEvents.entityId, ghostBoard!.id), eq(s.stageEvents.status, "failed")));
check(Number(failedEvents[0]!.n) === 1, "failure recorded in stage_events and queued for retry");
check(perBoard.filter((b) => b.status === "ok").length === 10, "all 10 real boards still polled OK");

console.log("\n4. Second poll creates zero duplicates");
const second = await drain(true);
const after2 = await totals();
console.log(`      ${JSON.stringify(second)}`);
check(after2.duplicateKeys === 0, "no (board, external_id) appears twice");
check(
  after2.signals - after1.signals === second.signals_new,
  `signals only grow by genuinely new postings (+${second.signals_new})`,
);
check(second.postings_new <= 5, `new postings on re-poll are only real new jobs (${second.postings_new})`);
const [dupSignals] = rowsOf<{ n: number }>(
  await db.execute(sql`select count(*)::int as n from (select posting_id from signals group by 1 having count(*) > 1) d`),
);
check(Number(dupSignals!.n) === 0, "no posting has two signals");

await closeDb(handle);
console.log(failed ? "\nACCEPTANCE FAILED" : "\nACCEPTANCE PASSED");
process.exit(failed ? 1 : 0);
