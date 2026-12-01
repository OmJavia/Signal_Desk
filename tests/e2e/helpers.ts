import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const SCREENS = [
  { path: "/overview", heading: "Overview" },
  { path: "/signals", heading: "Signals" },
  { path: "/boards", heading: "Boards" },
  { path: "/accounts", heading: "Accounts" },
  { path: "/review", heading: "Review" },
  { path: "/outcomes", heading: "Outcomes" },
  { path: "/metrics", heading: "Metrics" },
  { path: "/evals", heading: "Evals" },
  { path: "/runs", heading: "Runs" },
  { path: "/settings", heading: "Settings" },
] as const;

export async function signIn(page: Page, next = "/overview") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByRole("button", { name: "Continue as dev user" }).click();
  await page.waitForURL(`**${next}`);
}

/** Waits for streamed (Suspense) content so axe sees the final page, not the skeleton. */
export async function settle(page: Page) {
  await expect(page.locator('[role="status"][aria-label="Loading"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
}

export async function expectAccessible(page: Page, context: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary, `axe violations on ${context}`).toEqual([]);
}
