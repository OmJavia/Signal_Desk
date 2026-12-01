/**
 * Runs once per server process: validates the environment (fail fast) and, in local mode,
 * starts the in-process scheduler that stands in for Supabase Cron.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { parseEnv } = await import("./lib/env-core");
  const env = parseEnv(process.env);
  if (env.mode === "local" && process.env.LOCAL_SCHEDULER !== "off") {
    const { startLocalScheduler } = await import("./lib/pipeline/local-scheduler");
    startLocalScheduler(env.DATABASE_URL, env.CRAWLER_CONTACT_EMAIL);
  }
}
