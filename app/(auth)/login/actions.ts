"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/lib/env";
import { adminDb } from "@/lib/db";
import { DEV_USER } from "@/lib/db/core/defaults";
import { ensureWorkspaceForUser } from "@/lib/db/core/bootstrap";
import { createDevSession, DEV_SESSION_COOKIE, DEV_SESSION_MAX_AGE_S } from "@/lib/auth/dev-session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string; email?: string };

const emailSchema = z.object({ email: z.email("Enter a valid email address.").transform((e) => e.trim().toLowerCase()) });
const nextSchema = z
  .string()
  .regex(/^\/[a-z/-]*$/, "invalid path")
  .catch("/overview");

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const config = env();
  if (config.mode !== "supabase") return { status: "error", message: "Magic links need Supabase mode." };

  const parsed = emailSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };
  const { email } = parsed.data;

  // Same response whether or not the address is allowed, so the form can't be used to
  // probe which emails have access.
  if (config.allowedEmails.includes(email)) {
    const supabase = await createSupabaseServerClient();
    const next = nextSchema.parse(formData.get("next") ?? "/overview");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${config.APP_URL}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) return { status: "error", message: "Could not send the link. Try again in a minute." };
  }
  return { status: "sent", email };
}

export async function devSignIn(formData: FormData): Promise<void> {
  const config = env();
  if (config.mode !== "local") throw new Error("Dev sign-in is only available in local mode.");
  await ensureWorkspaceForUser(await adminDb(), DEV_USER.id);
  (await cookies()).set(DEV_SESSION_COOKIE, createDevSession(DEV_USER.id, config.SESSION_SECRET!), {
    httpOnly: true,
    sameSite: "lax",
    secure: config.APP_URL.startsWith("https://"),
    path: "/",
    maxAge: DEV_SESSION_MAX_AGE_S,
  });
  redirect(nextSchema.parse(formData.get("next") ?? "/overview"));
}
