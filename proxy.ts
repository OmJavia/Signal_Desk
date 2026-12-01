/**
 * Optimistic auth gate (spec §10): every route except /login, /auth/* and the signed
 * worker endpoint needs a session. Real authorization happens again in requireSession().
 * Kept free of `server-only` imports because Proxy is bundled separately from the app.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEV_SESSION_COOKIE, verifyDevSession } from "@/lib/auth/dev-session";

const PUBLIC_PATHS = [/^\/login$/, /^\/auth\//, /^\/api\/worker\//];

function redirectToLogin(request: NextRequest) {
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  if (request.nextUrl.pathname !== "/") url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  const isPublic = PUBLIC_PATHS.some((re) => re.test(request.nextUrl.pathname));
  const local = (process.env.DATABASE_URL ?? "").startsWith("pglite://");

  if (local) {
    if (isPublic) return NextResponse.next();
    const userId = verifyDevSession(request.cookies.get(DEV_SESSION_COOKIE)?.value, process.env.SESSION_SECRET ?? "");
    return userId ? NextResponse.next() : redirectToLogin(request);
  }

  // Supabase mode: refresh the session cookie on every request (Supabase SSR guide).
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && !isPublic) return redirectToLogin(request);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt)$).*)"],
};
