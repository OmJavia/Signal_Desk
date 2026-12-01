/**
 * Workspace bootstrap. Runs on the owner connection (bypasses RLS) because a brand-new
 * user has no membership yet, so RLS would hide everything from them.
 */
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./connect.ts";
import { DEFAULT_ROLE_FAMILIES, DEFAULT_SENIORITY_TARGETS, DEFAULT_THRESHOLDS, DEFAULT_WEIGHTS } from "./defaults.ts";
import { auditLogs, icpProfiles, scoringConfigs, workspaceMembers, workspaces } from "./schema.ts";

/** Creates a workspace with the default ICP and scoring config v1. */
export async function createWorkspace(db: Db, name: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [ws] = await tx.insert(workspaces).values({ name }).returning({ id: workspaces.id });
    if (!ws) throw new Error("workspace insert returned no row");
    await tx.insert(icpProfiles).values({
      workspaceId: ws.id,
      name: "Default ICP",
      roleFamilies: DEFAULT_ROLE_FAMILIES,
      seniorityTargets: DEFAULT_SENIORITY_TARGETS,
    });
    await tx.insert(scoringConfigs).values({
      workspaceId: ws.id,
      version: 1,
      weights: DEFAULT_WEIGHTS,
      thresholds: DEFAULT_THRESHOLDS,
      isActive: true,
    });
    return ws.id;
  });
}

/**
 * Returns the user's workspace, creating one on first sign-in. v1 is single-workspace:
 * the first user to sign in claims an unowned seeded workspace if one exists.
 */
export async function ensureWorkspaceForUser(db: Db, userId: string): Promise<string> {
  const existing = await db
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0].workspaceId;

  const unowned = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(sql`not exists (select 1 from ${workspaceMembers} m where m.workspace_id = ${workspaces.id})`)
    .orderBy(workspaces.createdAt)
    .limit(1);

  const workspaceId = unowned[0]?.id ?? (await createWorkspace(db, "SignalDesk"));
  await db.insert(workspaceMembers).values({ workspaceId, userId, role: "owner" }).onConflictDoNothing();
  await db.insert(auditLogs).values({
    workspaceId,
    userId,
    action: "workspace.member_added",
    entityType: "workspace",
    entityId: workspaceId,
    after: { role: "owner" },
  });
  return workspaceId;
}

export async function isMember(db: Db, userId: string, workspaceId: string): Promise<boolean> {
  const rows = await db
    .select({ id: workspaceMembers.id })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.userId, userId), eq(workspaceMembers.workspaceId, workspaceId)))
    .limit(1);
  return rows.length > 0;
}
