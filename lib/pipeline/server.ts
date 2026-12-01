/** App-side entry points for the pipeline (reads env; server only). */
import "server-only";
import { adminDb } from "@/lib/db";
import { env } from "@/lib/env";
import { getProvider, userAgent, type AtsProviderId, type AtsRegion } from "@/lib/providers/ats";
import { runTick, type TickOptions } from "./tick";

export function crawlerUserAgent(): string {
  const e = env();
  return userAgent(e.CRAWLER_CONTACT_EMAIL, e.mode === "supabase" ? e.APP_URL : null);
}

export function fetchBoard(provider: AtsProviderId, token: string, region: AtsRegion) {
  return getProvider(provider).fetchBoard(token, region, { userAgent: crawlerUserAgent() });
}

export async function tick(opts: Omit<TickOptions, "fetchBoard">) {
  return runTick(await adminDb(), { ...opts, fetchBoard });
}
