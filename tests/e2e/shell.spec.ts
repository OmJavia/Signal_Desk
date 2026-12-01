import { expect, test } from "./fixtures";
import { expectAccessible, SCREENS, settle, signIn } from "./helpers";

test.describe("app shell", () => {
  test.beforeEach(async ({ page }) => signIn(page));

  test("every screen renders its heading and passes axe in light and dark", async ({ page }) => {
    test.setTimeout(120_000);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      for (const screen of SCREENS) {
        await page.goto(screen.path);
        await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
        await settle(page);
        await expect(page.locator("html")).toHaveClass(new RegExp(scheme));
        await expectAccessible(page, `${screen.path} (${scheme})`);
      }
    }
  });

  test("login page passes axe", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/login");
    await expectAccessible(page, "/login");
    await context.close();
  });

  test("sidebar navigation moves between screens and marks the active item", async ({ page }) => {
    const nav = page.getByRole("navigation").or(page.locator('[data-sidebar="sidebar"]')).first();
    await nav.getByRole("link", { name: "Boards" }).click();
    await expect(page).toHaveURL(/\/boards$/);
    await expect(nav.getByRole("link", { name: "Boards" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Boards" })).toBeVisible();
  });

  test("sidebar collapses to icons and every icon stays clickable", async ({ page }) => {
    await settle(page);
    await page.locator("header").getByRole("button", { name: "Toggle sidebar" }).click();
    await expect(page.locator('[data-slot="sidebar"][data-state="collapsed"]')).toHaveCount(1);
    // Labels fade out in icon mode; they must not swallow clicks meant for the icons.
    for (const [name, path] of [
      ["Signals", "/signals"],
      ["Runs", "/runs"],
      ["Evals", "/evals"],
      ["Overview", "/overview"],
    ]) {
      await page.locator('[data-sidebar="sidebar"]').getByRole("link", { name }).click({ timeout: 5_000 });
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  });

  test("command menu opens with Ctrl/Cmd+K and navigates", async ({ page }) => {
    await settle(page);
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder("Jump to a screen or run a command…").fill("metrics");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/metrics$/);
    await expect(dialog).toBeHidden();
  });

  test("G-then-key shortcuts jump between screens", async ({ page }) => {
    await settle(page);
    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await expect(page).toHaveURL(/\/signals$/);
    await page.keyboard.press("g");
    await page.keyboard.press(",");
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("empty states offer one working action", async ({ page }) => {
    await page.goto("/accounts");
    await expect(page.getByText("No accounts yet")).toBeVisible();
    await page.getByRole("link", { name: "Go to Boards" }).click();
    await expect(page).toHaveURL(/\/boards$/);
  });

  test("works at 375px without horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of ["/overview", "/settings", "/metrics", "/review"]) {
      await page.goto(path);
      await settle(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} horizontal overflow`).toBeLessThanOrEqual(0);
    }
    await page.locator("header").getByRole("button", { name: "Toggle sidebar" }).click();
    await expect(page.getByRole("dialog").getByRole("link", { name: "Overview" })).toBeVisible();
  });
});

test("theme preference persists across reloads", async ({ page }) => {
  await signIn(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByTestId("theme-toggle").click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

  await page.getByRole("radio", { name: "Light" }).click();
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});
