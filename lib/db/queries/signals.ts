import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import type { Session } from "@/lib/auth/session";
import { asUser, schema as s } from "@/lib/db";

export type SignalRow = {
  id: string;
  detectedAt: string;
  postedAt: string | null;
  family: string | null;
  title: string;
  url: string | null;
  location: string | null;
  closed: boolean;
  company: string;
  domain: string;
  provider: "greenhouse" | "lever" | "ashby";
  qualified: boolean | null;
  confidence: number | null;
};

/** Newest signals first. Serialised to plain JSON for the client table. */
export async function listSignals(session: Session, limit = 2000): Promise<SignalRow[]> {
  const rows = await asUser(session.user.id, (tx) =>
    tx
      .select({
        id: s.signals.id,
        detectedAt: s.signals.detectedAt,
        family: s.signals.prefilterFamily,
        postedAt: s.jobPostings.postedAt,
        title: s.jobPostings.title,
        url: s.jobPostings.url,
        location: s.jobPostings.location,
        closedAt: s.jobPostings.closedAt,
        company: s.companies.name,
        domain: s.companies.domain,
        provider: s.atsBoards.provider,
        qualified: sql<
          boolean | null
        >`(select q.is_match from qualifications q where q.posting_id = signals.posting_id order by q.created_at desc limit 1)`,
        confidence: sql<
          string | null
        >`(select q.confidence from qualifications q where q.posting_id = signals.posting_id order by q.created_at desc limit 1)`,
      })
      .from(s.signals)
      .innerJoin(s.jobPostings, eq(s.jobPostings.id, s.signals.postingId))
      .innerJoin(s.atsBoards, eq(s.atsBoards.id, s.jobPostings.boardId))
      .innerJoin(s.companies, eq(s.companies.id, s.signals.companyId))
      .where(eq(s.signals.workspaceId, session.workspaceId))
      .orderBy(desc(s.signals.detectedAt), desc(s.jobPostings.postedAt))
      .limit(limit),
  );
  return rows.map((r) => ({
    id: r.id,
    detectedAt: r.detectedAt.toISOString(),
    postedAt: r.postedAt?.toISOString() ?? null,
    family: r.family,
    title: r.title,
    url: r.url,
    location: r.location,
    closed: r.closedAt !== null,
    company: r.company,
    domain: r.domain,
    provider: r.provider,
    qualified: r.qualified,
    confidence: r.confidence === null ? null : Number(r.confidence),
  }));
}
