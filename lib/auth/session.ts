/**
 * Data access layer for the signed-in user. Every page and server action goes through
 * requireSession(), which also resolves the user's workspace.
 */
import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { env } from "@/lib/env";
import { asUser, schema } from "@/lib/db";
import { DEV_USER } from "@/lib/db/core/defaults";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEV_SESSION_COOKIE, verifyDevSession } from "./dev-session";

export type SessionUser = { id: string; email: string };
export type Session = { user: SessionUser; workspaceId: string; workspaceName: string };

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Session checks compare expiry with the clock, so they must run at request time, never
  // in a prerendered shell (Cache Components rule for Date.now()).
  await connection();
  const config = env();
  if (config.mode === "local") {
    const userId = verifyDevSession((await cookies()).get(DEV_SESSION_COOKIE)?.value, config.SESSION_SECRET!);
    return userId === DEV_USER.id ? { id: DEV_USER.id, email: DEV_USER.email } : null;
  }
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
});

/** Returns the session or redirects to /login. Membership is checked under RLS. */
export const requireSession = cache(async (): Promise<Session> => {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const membership = await asUser(user.id, (tx) =>
    tx
      .select({ workspaceId: schema.workspaceMembers.workspaceId, name: schema.workspaces.name })
      .from(schema.workspaceMembers)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
      .where(eq(schema.workspaceMembers.userId, user.id))
      .limit(1),
  );
  const row = membership[0];
  if (!row) redirect("/login?error=no_workspace");
  return { user, workspaceId: row.workspaceId, workspaceName: row.name };
});
