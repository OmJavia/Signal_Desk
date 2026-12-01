import { expect, test } from "./fixtures";
import { settle, signIn } from "./helpers";

test("unauthenticated users are redirected to /login", async ({ page }) => {
  for (const path of ["/overview", "/review", "/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${path.replace("/", "%2F")}`));
  }
  await expect(page.getByRole("heading", { name: "Sign in to SignalDesk" })).toBeVisible();
});

test("a forged session cookie is rejected", async ({ page, context }) => {
  await context.addCookies([
    { name: "sd_dev_session", value: "00000000-0000-4000-8000-000000000001.9999999999999.forged", url: "http://localhost:3100" },
  ]);
  await page.goto("/overview");
  await expect(page).toHaveURL(/\/login/);
});

test("sign in returns to the requested page, sign out ends the session", async ({ page }) => {
  await signIn(page, "/review");
  await expect(page.getByRole("heading", { level: 1, name: "Review" })).toBeVisible();
  await settle(page);

  await page.keyboard.press("ControlOrMeta+k");
  await page.getByPlaceholder("Jump to a screen or run a command…").fill("sign out");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/overview");
  await expect(page).toHaveURL(/\/login/);
});
