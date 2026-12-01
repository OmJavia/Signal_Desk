/**
 * Stage `detect_signals` (spec §4): new postings that pass the role-family prefilter become
 * `signals`, and each new signal is queued for LLM qualification. Idempotent on posting_id.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db, Tx } from "../db/core/connect.ts";
import { icpProfiles, jobPostings, signals, atsBoards } from "../db/core/schema.ts";
import { send } from "../queue/pgmq.ts";
import { isRecentEnough, matchRoleFamily } from "./prefilter.ts";

export const detectSignalsInput = z.object({ workspaceId: z.uuid(), postingIds: z.array(z.uuid()) });
export type DetectSignalsInput = z.infer<typeof detectSignalsInput>;
export type DetectSignalsOutput = { considered: number; matched: number; created: number };

export async function run(input: DetectSignalsInput, deps: { db: Db | Tx; now?: Date }): Promise<DetectSignalsOutput> {
  const { workspaceId, postingIds } = detectSignalsInput.parse(input);
  if (postingIds.length === 0) return { considered: 0, matched: 0, created: 0 };
  const now = deps.now ?? new Date();
  const db = deps.db;

  const [icp] = await db
    .select({ roleFamilies: icpProfiles.roleFamilies })
    .from(icpProfiles)
    .where(and(eq(icpProfiles.workspaceId, workspaceId), eq(icpProfiles.isActive, true)))
    .limit(1);
  if (!icp) return { considered: postingIds.length, matched: 0, created: 0 };

  const postings = await db
    .select({
      id: jobPostings.id,
      title: jobPostings.title,
      postedAt: jobPostings.postedAt,
      companyId: atsBoards.companyId,
    })
    .from(jobPostings)
    .innerJoin(atsBoards, eq(atsBoards.id, jobPostings.boardId))
    .where(and(eq(jobPostings.workspaceId, workspaceId), inArray(jobPostings.id, postingIds), isNull(jobPostings.closedAt)));

  const rows = postings
    .map((p) => ({ p, family: matchRoleFamily(p.title, icp.roleFamilies) }))
    .filter(({ p, family }) => family !== null && isRecentEnough(p.postedAt, now));

  let created = 0;
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const inserted = await db
      .insert(signals)
      .values(
        chunk.map(({ p, family }) => ({
          workspaceId,
          companyId: p.companyId,
          postingId: p.id,
          type: "hiring" as const,
          detectedAt: now,
          prefilterFamily: family,
        })),
      )
      .onConflictDoNothing({ target: [signals.postingId, signals.type] })
      .returning({ id: signals.id, postingId: signals.postingId });
    created += inserted.length;
    for (const s of inserted) {
      await send(db, "qualify_posting", { workspaceId, signalId: s.id, postingId: s.postingId });
    }
  }
  return { considered: postings.length, matched: rows.length, created };
}
