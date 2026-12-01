/**
 * Decides which boards are due (spec §4: every N hours, default 6) and queues one
 * poll_board job per due board. A board already queued in the last 30 minutes is skipped,
 * so calling this every minute never creates duplicates.
 */
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../db/core/connect.ts";
import { atsBoards, companies } from "../db/core/schema.ts";
import { send } from "../queue/pgmq.ts";

const REQUEUE_AFTER_MIN = 30;

export function pollWindow(now: Date, intervalHours: number): number {
  return Math.floor(now.getTime() / (intervalHours * 3_600_000));
}

export type ScheduleOptions = {
  now?: Date;
  workspaceId?: string;
  /** Queue every board in scope regardless of when it was last polled ("Run pipeline now"). */
  force?: boolean;
  boardIds?: string[];
  limit?: number;
};

export async function scheduleDuePolls(db: Db, opts: ScheduleOptions = {}): Promise<number> {
  const now = opts.now ?? new Date();
  const requeueBefore = new Date(now.getTime() - REQUEUE_AFTER_MIN * 60_000);

  const due = await db
    .select({ id: atsBoards.id, workspaceId: atsBoards.workspaceId, interval: atsBoards.pollIntervalHours })
    .from(atsBoards)
    .innerJoin(companies, eq(companies.id, atsBoards.companyId))
    .where(
      and(
        eq(companies.status, "active"),
        isNull(companies.deletedAt),
        or(isNull(atsBoards.pollEnqueuedAt), lt(atsBoards.pollEnqueuedAt, requeueBefore)),
        opts.workspaceId ? eq(atsBoards.workspaceId, opts.workspaceId) : undefined,
        opts.boardIds?.length ? inArray(atsBoards.id, opts.boardIds) : undefined,
        opts.force
          ? undefined
          : or(
              isNull(atsBoards.lastPolledAt),
              sql`${atsBoards.lastPolledAt} < ${now.toISOString()}::timestamptz - make_interval(hours => ${atsBoards.pollIntervalHours})`,
            ),
      ),
    )
    .orderBy(sql`${atsBoards.lastPolledAt} asc nulls first`)
    .limit(opts.limit ?? 100);

  let queued = 0;
  for (const board of due) {
    const claimed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(atsBoards)
        .set({ pollEnqueuedAt: now })
        .where(and(eq(atsBoards.id, board.id), or(isNull(atsBoards.pollEnqueuedAt), lt(atsBoards.pollEnqueuedAt, requeueBefore))))
        .returning({ id: atsBoards.id });
      if (updated.length === 0) return false;
      const key = opts.force ? `${board.id}:manual:${now.getTime()}` : `${board.id}:w${pollWindow(now, board.interval)}`;
      await send(tx, "poll_board", { workspaceId: board.workspaceId, boardId: board.id, key });
      return true;
    });
    if (claimed) queued++;
  }
  return queued;
}
