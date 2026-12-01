/**
 * Signed worker endpoint (spec §3, §10). Supabase Cron calls it every minute with an
 * HMAC-SHA256 signature over `${timestamp}.${body}`. Unsigned, stale or replayed requests
 * get 401; ticks closer than 10 s apart get 429; an overlapping tick gets 409.
 */
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { tick } from "@/lib/pipeline/server";
import { verify } from "@/lib/worker/signature";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const secret = env().WORKER_HMAC_SECRET;
  if (!secret) return NextResponse.json({ error: "worker_not_configured" }, { status: 503 });

  const body = await request.text();
  if (body.length > 10_000) return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  const check = verify(secret, request.headers, body);
  if (!check.ok) return NextResponse.json({ error: "unauthorized", reason: check.reason }, { status: 401 });

  const result = await tick({ trigger: "cron", budgetMs: 45_000 });
  if (result.status === "busy") return NextResponse.json(result, { status: 409 });
  if (result.status === "rate_limited") return NextResponse.json(result, { status: 429 });
  return NextResponse.json(result);
}

export function GET() {
  return NextResponse.json({ error: "method_not_allowed" }, { status: 405, headers: { allow: "POST" } });
}
