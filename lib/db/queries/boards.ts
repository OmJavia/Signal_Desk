import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Session } from "@/lib/auth/session";
import { asUser, schema as s } from "@/lib/db";

export type BoardRow = Awaited<ReturnType<typeof listBoards>>[number];

export async function listBoards(session: Session) {
  return asUser(session.user.id, (tx) =>
    tx
      .select({
        id: s.atsBoards.id,
        provider: s.atsBoards.provider,
        token: s.atsBoards.token,
        region: s.atsBoards.region,
        sourceUrl: s.atsBoards.sourceUrl,
        lastPolledAt: s.atsBoards.lastPolledAt,
        lastStatus: s.atsBoards.lastStatus,
        lastError: s.atsBoards.lastError,
        lastJobCount: s.atsBoards.lastJobCount,
        pollEnqueuedAt: s.atsBoards.pollEnqueuedAt,
        /** Queued within the scheduler's 30-minute re-queue guard. */
        queued: sql<boolean>`coalesce(ats_boards.poll_enqueued_at > now() - interval '30 minutes', false)`,
        pollIntervalHours: s.atsBoards.pollIntervalHours,
        createdAt: s.atsBoards.createdAt,
        companyId: s.companies.id,
        companyName: s.companies.name,
        domain: s.companies.domain,
        openPostings: sql<number>`(select count(*) from job_postings p where p.board_id = ats_boards.id and p.closed_at is null)::int`,
        signals: sql<number>`(select count(*) from signals g join job_postings p on p.id = g.posting_id where p.board_id = ats_boards.id)::int`,
      })
      .from(s.atsBoards)
      .innerJoin(s.companies, eq(s.companies.id, s.atsBoards.companyId))
      .where(eq(s.atsBoards.workspaceId, session.workspaceId))
      .orderBy(sql`lower(${s.companies.name})`, s.atsBoards.provider),
  );
}

/** Existing (provider, token) pairs, so the add flow can flag duplicates. */
export async function existingBoardKeys(session: Session): Promise<Set<string>> {
  const rows = await asUser(session.user.id, (tx) =>
    tx
      .select({ provider: s.atsBoards.provider, token: s.atsBoards.token })
      .from(s.atsBoards)
      .where(eq(s.atsBoards.workspaceId, session.workspaceId)),
  );
  return new Set(rows.map((r) => `${r.provider}:${r.token.toLowerCase()}`));
}
