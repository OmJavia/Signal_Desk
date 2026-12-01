/**
 * Local stand-in for Supabase Cron: calls the signed worker endpoint every 60 s, exactly as
 * production does. Run next to `pnpm dev`:  pnpm worker
 */
import { signedHeaders } from "../lib/worker/signature.ts";

const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.WORKER_HMAC_SECRET;
const intervalMs = Number(process.env.TICK_INTERVAL_MS ?? 60_000);
if (!secret) {
  console.error("WORKER_HMAC_SECRET is not set in .env.local");
  process.exit(1);
}

async function once() {
  const body = JSON.stringify({ source: "local-ticker" });
  try {
    const res = await fetch(`${appUrl}/api/worker/tick`, { method: "POST", headers: signedHeaders(secret!, body), body });
    const json = (await res.json()) as Record<string, unknown>;
    const summary =
      json.status === "ran"
        ? JSON.stringify({ scheduled: json.scheduled, ...(json.totals as object) })
        : (json.status ?? json.error);
    console.log(`${new Date().toISOString()}  ${res.status}  ${summary}`);
  } catch (err) {
    console.log(`${new Date().toISOString()}  app not reachable at ${appUrl} (${(err as Error).message})`);
  }
}

console.log(`Ticking ${appUrl}/api/worker/tick every ${intervalMs / 1000}s. Ctrl+C to stop.`);
await once();
setInterval(once, intervalMs);
