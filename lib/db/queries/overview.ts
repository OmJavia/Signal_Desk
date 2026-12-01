import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { cache } from "react";
import type { Session } from "@/lib/auth/session";
import { adminDb, asUser, schema } from "@/lib/db";
import { rate } from "@/lib/metrics/sample";

const s = schema;

/** Scalar subqueries evaluated against the workspace row, so it works on both drivers. */
export const getOverview = cache(async (session: Session) => {
  const ws = session.workspaceId;
  const notDemo = (companyIdCol: string) =>
    sql.raw(`not exists (select 1 from companies c where c.id = ${companyIdCol} and c.is_demo)`);

  const [row] = await asUser(session.user.id, (tx) =>
    tx
      .select({
        newSignals7d: sql<number>`(select count(*) from signals x where x.workspace_id = ${ws} and x.detected_at > now() - interval '7 days' and ${notDemo("x.company_id")})::int`,
        awaitingReview: sql<number>`(select count(*) from drafts x where x.workspace_id = ${ws} and x.status = 'pending' and ${notDemo("x.company_id")})::int`,
        approved7d: sql<number>`(select count(*) from reviews r join drafts x on x.id = r.draft_id where r.workspace_id = ${ws} and r.action in ('approve','edit_approve') and r.created_at > now() - interval '7 days' and ${notDemo("x.company_id")})::int`,
        delivered: sql<number>`(select count(*) from deliveries d join drafts x on x.id = d.draft_id where d.workspace_id = ${ws} and d.delivered_at is not null and ${notDemo("x.company_id")})::int`,
        deliveredOlder7: sql<number>`(select count(*) from deliveries d join drafts x on x.id = d.draft_id where d.workspace_id = ${ws} and d.delivered_at < now() - interval '7 days' and ${notDemo("x.company_id")})::int`,
        deliveredOlder14: sql<number>`(select count(*) from deliveries d join drafts x on x.id = d.draft_id where d.workspace_id = ${ws} and d.delivered_at < now() - interval '14 days' and ${notDemo("x.company_id")})::int`,
        replied: sql<number>`(select count(distinct o.draft_id) from outcomes o join deliveries d on d.draft_id = o.draft_id join drafts x on x.id = o.draft_id where o.workspace_id = ${ws} and o.type::text like 'replied_%' and d.delivered_at < now() - interval '7 days' and ${notDemo("x.company_id")})::int`,
        meetings: sql<number>`(select count(distinct o.draft_id) from outcomes o join deliveries d on d.draft_id = o.draft_id join drafts x on x.id = o.draft_id where o.workspace_id = ${ws} and o.type = 'meeting_booked' and d.delivered_at < now() - interval '14 days' and ${notDemo("x.company_id")})::int`,
        boardsFailing: sql<number>`(select count(*) from ats_boards b where b.workspace_id = ${ws} and b.last_status = 'error')::int`,
        briefsNeedingReview: sql<number>`(select count(distinct b.company_id) from research_briefs b where b.workspace_id = ${ws} and b.status = 'needs_review')::int`,
        companiesWithoutContacts: sql<number>`(select count(*) from companies c where c.workspace_id = ${ws} and c.deleted_at is null and c.status = 'active' and not exists (select 1 from contacts k where k.company_id = c.id))::int`,
        boards: sql<number>`(select count(*) from ats_boards b where b.workspace_id = ${ws})::int`,
        fSignals: sql<number>`(select count(*) from signals x where x.workspace_id = ${ws} and ${notDemo("x.company_id")})::int`,
        fQualified: sql<number>`(select count(distinct q.posting_id) from qualifications q join signals x on x.posting_id = q.posting_id where q.workspace_id = ${ws} and q.is_match and ${notDemo("x.company_id")})::int`,
        fResearched: sql<number>`(select count(distinct x.company_id) from research_briefs x where x.workspace_id = ${ws} and ${notDemo("x.company_id")})::int`,
        fDrafted: sql<number>`(select count(*) from drafts x where x.workspace_id = ${ws} and ${notDemo("x.company_id")})::int`,
        fApproved: sql<number>`(select count(distinct r.draft_id) from reviews r join drafts x on x.id = r.draft_id where r.workspace_id = ${ws} and r.action in ('approve','edit_approve') and ${notDemo("x.company_id")})::int`,
        fReplied: sql<number>`(select count(distinct o.draft_id) from outcomes o join drafts x on x.id = o.draft_id where o.workspace_id = ${ws} and o.type::text like 'replied_%' and ${notDemo("x.company_id")})::int`,
        fMeetings: sql<number>`(select count(distinct o.draft_id) from outcomes o join drafts x on x.id = o.draft_id where o.workspace_id = ${ws} and o.type = 'meeting_booked' and ${notDemo("x.company_id")})::int`,
        sellerProfile: sql<boolean>`exists (select 1 from seller_profiles p where p.workspace_id = ${ws} and p.is_active)`,
        icp: sql<boolean>`exists (select 1 from icp_profiles i where i.workspace_id = ${ws} and i.is_active)`,
      })
      .from(s.workspaces)
      .where(eq(s.workspaces.id, ws)),
  );
  if (!row) throw new Error("Workspace not found");

  // oauth_tokens has no RLS policy for users by design; read it on the owner connection
  // after the session check, selecting only non-secret columns.
  const gmail = await (
    await adminDb()
  )
    .select({ email: s.oauthTokens.accountEmail })
    .from(s.oauthTokens)
    .where(and(eq(s.oauthTokens.workspaceId, ws), eq(s.oauthTokens.provider, "google")))
    .limit(1);

  return {
    ...row,
    replyRate: rate(row.replied, row.deliveredOlder7),
    meetingRate: rate(row.meetings, row.deliveredOlder14),
    gmailConnected: gmail.length > 0,
    funnel: [
      { label: "Signals", value: row.fSignals },
      { label: "Qualified", value: row.fQualified },
      { label: "Researched", value: row.fResearched },
      { label: "Drafted", value: row.fDrafted },
      { label: "Approved", value: row.fApproved },
      { label: "Delivered", value: row.delivered },
      { label: "Replied", value: row.fReplied },
      { label: "Meeting", value: row.fMeetings },
    ],
  };
});

export const getRecentActivity = cache(async (session: Session, limit = 8) =>
  asUser(session.user.id, (tx) =>
    tx
      .select({
        id: s.auditLogs.id,
        action: s.auditLogs.action,
        entityType: s.auditLogs.entityType,
        createdAt: s.auditLogs.createdAt,
      })
      .from(s.auditLogs)
      .where(eq(s.auditLogs.workspaceId, session.workspaceId))
      .orderBy(desc(s.auditLogs.createdAt))
      .limit(limit),
  ),
);

export const getPipelineStatus = cache(async (session: Session) => {
  const [run] = await asUser(session.user.id, (tx) =>
    tx
      .select({
        startedAt: s.pipelineRuns.startedAt,
        finishedAt: s.pipelineRuns.finishedAt,
        running: sql<boolean>`(pipeline_runs.finished_at is null and pipeline_runs.started_at > now() - interval '10 minutes')`,
      })
      .from(s.pipelineRuns)
      .where(eq(s.pipelineRuns.workspaceId, session.workspaceId))
      .orderBy(desc(s.pipelineRuns.startedAt))
      .limit(1),
  );
  return run ?? null;
});

/** Row counts that decide whether a screen shows its empty state. */
export const getScreenCounts = cache(async (session: Session) => {
  const ws = session.workspaceId;
  const [row] = await asUser(session.user.id, (tx) =>
    tx
      .select({
        boards: sql<number>`(select count(*) from ats_boards x where x.workspace_id = ${ws})::int`,
        signals: sql<number>`(select count(*) from signals x where x.workspace_id = ${ws})::int`,
        companies: sql<number>`(select count(*) from companies x where x.workspace_id = ${ws} and x.deleted_at is null)::int`,
        pendingDrafts: sql<number>`(select count(*) from drafts x where x.workspace_id = ${ws} and x.status = 'pending')::int`,
        deliveries: sql<number>`(select count(*) from deliveries x where x.workspace_id = ${ws})::int`,
        evalRuns: sql<number>`(select count(*) from eval_runs x where x.workspace_id = ${ws})::int`,
        pipelineRuns: sql<number>`(select count(*) from pipeline_runs x where x.workspace_id = ${ws})::int`,
      })
      .from(s.workspaces)
      .where(eq(s.workspaces.id, ws)),
  );
  if (!row) throw new Error("Workspace not found");
  return row;
});
