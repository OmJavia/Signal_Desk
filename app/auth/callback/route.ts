import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/db";
import { ensureWorkspaceForUser } from "@/lib/db/core/bootstrap";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Magic-link landing. Handles both the PKCE `code` and the `token_hash` email template. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = /^\/[a-z/-]*$/.test(searchParams.get("next") ?? "") ? searchParams.get("next")! : "/overview";
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${reason}`, request.url));

  const supabase = await createSupabaseServerClient();
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("missing token") };
  if (error) return fail("link_invalid");

  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return fail("link_invalid");
  await ensureWorkspaceForUser(await adminDb(), data.claims.sub);
  return NextResponse.redirect(new URL(next, request.url));
}
