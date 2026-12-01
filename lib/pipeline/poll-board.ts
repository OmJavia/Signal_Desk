/**
 * Stage `poll_board` (spec §4): fetch a board, upsert postings, mark closed ones, then run
 * signal detection on postings seen for the first time. Idempotent on board_id + window.
 */
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/core/connect.ts";
import { atsBoards, companies, jobPostings } from "../db/core/schema.ts";
import type { AtsProviderId, AtsRegion, BoardFetch, NormalizedJob } from "../providers/ats/types.ts";
import * as detectSignals from "./detect-signals.ts";

export const pollBoardInput = z.object({
  workspaceId: z.uuid(),
  boardId: z.uuid(),
  /** Idempotency key: `${boardId}:${pollWindow}` for scheduled polls, unique for manual ones. */
  key: z.string().min(1),
});
export type PollBoardInput = z.infer<typeof pollBoardInput>;

export type PollBoardOutput = {
  status: "polled" | "board_missing" | "company_inactive";
  fetched: number;
  newPostings: number;
  changed: number;
  reopened: number;
  closed: number;
  newSignals: number;
  skipped: number;
};

export type BoardFetcher = (provider: AtsProviderId, token: string, region: AtsRegion) => Promise<BoardFetch>;

export function contentHash(j: NormalizedJob): string {
  return createHash("sha256")
    .update([j.title, j.department, j.location, j.employmentType, j.url, j.descriptionText].map((v) => v ?? "").join("␟"))
    .digest("hex");
}

const EMPTY = { fetched: 0, newPostings: 0, changed: 0, reopened: 0, closed: 0, newSignals: 0, skipped: 0 };

export async function run(
  input: PollBoardInput,
  deps: { db: Db; fetchBoard: BoardFetcher; now?: Date },
): Promise<PollBoardOutput> {
  const { workspaceId, boardId } = pollBoardInput.parse(input);
  const { db, fetchBoard } = deps;
  const now = deps.now ?? new Date();

  const [board] = await db
    .select({
      id: atsBoards.id,
      provider: atsBoards.provider,
      token: atsBoards.token,
      region: atsBoards.region,
      companyStatus: companies.status,
      companyDeleted: companies.deletedAt,
    })
    .from(atsBoards)
    .innerJoin(companies, eq(companies.id, atsBoards.companyId))
    .where(and(eq(atsBoards.id, boardId), eq(atsBoards.workspaceId, workspaceId)))
    .limit(1);
  if (!board) return { status: "board_missing", ...EMPTY };
  if (board.companyStatus !== "active" || board.companyDeleted) {
    await db.update(atsBoards).set({ pollEnqueuedAt: null }).where(eq(atsBoards.id, boardId));
    return { status: "company_inactive", ...EMPTY };
  }

  let fetched: BoardFetch;
  try {
    fetched = await fetchBoard(board.provider, board.token, board.region);
  } catch (err) {
    await db
      .update(atsBoards)
      .set({ lastStatus: "error", lastError: (err as Error).message.slice(0, 500), updatedAt: now })
      .where(eq(atsBoards.id, boardId));
    throw err;
  }

  // Duplicate external ids in one payload would violate the unique key; keep the first.
  const jobs = [...new Map(fetched.jobs.map((j) => [j.externalId, j])).values()];

  return db.transaction(async (tx) => {
    const existing = await tx
      .select({
        id: jobPostings.id,
        externalId: jobPostings.externalId,
        contentHash: jobPostings.contentHash,
        closedAt: jobPostings.closedAt,
      })
      .from(jobPostings)
      .where(eq(jobPostings.boardId, boardId));
    const byExternal = new Map(existing.map((e) => [e.externalId, e]));

    const fresh = jobs.filter((j) => !byExternal.has(j.externalId));
    const seen = jobs.filter((j) => byExternal.has(j.externalId));
    const changed = seen.filter((j) => byExternal.get(j.externalId)!.contentHash !== contentHash(j));
    const reopenedIds = seen
      .map((j) => byExternal.get(j.externalId)!)
      .filter((e) => e.closedAt !== null)
      .map((e) => e.id);

    const newIds: string[] = [];
    for (let i = 0; i < fresh.length; i += 100) {
      const inserted = await tx
        .insert(jobPostings)
        .values(
          fresh.slice(i, i + 100).map((j) => ({
            workspaceId,
            boardId,
            externalId: j.externalId,
            title: j.title,
            department: j.department,
            location: j.location,
            employmentType: j.employmentType,
            url: j.url,
            descriptionText: j.descriptionText,
            contentHash: contentHash(j),
            postedAt: j.postedAt,
            firstSeenAt: now,
            lastSeenAt: now,
            raw: j.raw,
          })),
        )
        .onConflictDoNothing({ target: [jobPostings.boardId, jobPostings.externalId] })
        .returning({ id: jobPostings.id });
      newIds.push(...inserted.map((r) => r.id));
    }

    for (const j of changed) {
      await tx
        .update(jobPostings)
        .set({
          title: j.title,
          department: j.department,
          location: j.location,
          employmentType: j.employmentType,
          url: j.url,
          descriptionText: j.descriptionText,
          contentHash: contentHash(j),
          postedAt: j.postedAt,
          raw: j.raw,
          updatedAt: now,
        })
        .where(eq(jobPostings.id, byExternal.get(j.externalId)!.id));
    }

    const seenIds = seen.map((j) => byExternal.get(j.externalId)!.id);
    for (let i = 0; i < seenIds.length; i += 500) {
      await tx
        .update(jobPostings)
        .set({ lastSeenAt: now, closedAt: null })
        .where(inArray(jobPostings.id, seenIds.slice(i, i + 500)));
    }

    const openIds = new Set(jobs.map((j) => j.externalId));
    const toClose = existing.filter((e) => e.closedAt === null && !openIds.has(e.externalId)).map((e) => e.id);
    for (let i = 0; i < toClose.length; i += 500) {
      await tx
        .update(jobPostings)
        .set({ closedAt: now, updatedAt: now })
        .where(and(inArray(jobPostings.id, toClose.slice(i, i + 500)), isNull(jobPostings.closedAt)));
    }

    const signalResult = await detectSignals.run({ workspaceId, postingIds: newIds }, { db: tx, now });

    await tx
      .update(atsBoards)
      .set({
        lastPolledAt: now,
        lastStatus: "ok",
        lastError: null,
        lastJobCount: jobs.length,
        region: fetched.region,
        pollEnqueuedAt: null,
        updatedAt: now,
      })
      .where(eq(atsBoards.id, boardId));

    return {
      status: "polled" as const,
      fetched: jobs.length,
      newPostings: newIds.length,
      changed: changed.length,
      reopened: reopenedIds.length,
      closed: toClose.length,
      newSignals: signalResult.created,
      skipped: fetched.skipped,
    };
  });
}
