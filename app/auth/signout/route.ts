import { NextResponse, type NextRequest } from "next/server";
import { DEV_SESSION_COOKIE } from "@/lib/auth/dev-session";
import { env } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  if (env().mode === "local") {
    response.cookies.delete(DEV_SESSION_COOKIE);
  } else {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }
  return response;
}
