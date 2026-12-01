import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const SECRET = "e2e-session-secret-not-for-production-0123456789";

/**
 * E2E against a production build on a throwaway embedded database (.data/e2e), so the
 * suite never touches your dev data or Supabase.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `rm -rf .data/e2e && pnpm exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: "pglite://.data/e2e",
      SESSION_SECRET: SECRET,
      LOCAL_SCHEDULER: "off",
      APP_URL: `http://localhost:${PORT}`,
    },
  },
});
