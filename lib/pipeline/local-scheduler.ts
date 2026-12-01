/**
 * Local mode only: runs a worker tick every minute inside the Next.js server process, so
 * scheduled polls happen without Supabase Cron. Production uses Supabase Cron + the signed
 * endpoint instead. Disable with LOCAL_SCHEDULER=off.
 */
import { sharedDb } from "../db/core/shared.ts";
import { getProvider, userAgent } from "../providers/ats/index.ts";
import { runTick } from "./tick.ts";

const g = globalThis as unknown as { __signaldeskScheduler?: NodeJS.Timeout };

export function startLocalScheduler(databaseUrl: string, contactEmail?: string, intervalMs = 60_000) {
  if (g.__signaldeskScheduler) return;
  const ua = userAgent(contactEmail);
  const fetchBoard = (p: Parameters<typeof getProvider>[0], token: string, region: "global" | "eu") =>
    getProvider(p).fetchBoard(token, region, { userAgent: ua });

  const run = async () => {
    try {
      const result = await runTick(await sharedDb(databaseUrl), { trigger: "cron", fetchBoard, budgetMs: 45_000 });
      if (result.status === "ran" && (result.scheduled > 0 || result.totals.boards_polled > 0)) {
        console.log(JSON.stringify({ event: "local_tick", scheduled: result.scheduled, ...result.totals }));
      }
    } catch (err) {
      console.error(JSON.stringify({ event: "local_tick_error", error: (err as Error).message }));
    }
  };
  g.__signaldeskScheduler = setInterval(run, intervalMs);
  g.__signaldeskScheduler.unref?.();
  setTimeout(run, 5_000).unref?.();
}
