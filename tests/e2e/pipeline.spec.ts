import { expect, test } from "./fixtures";
import { expectAccessible, settle, signIn } from "./helpers";

test.describe("boards, signals and runs (offline)", () => {
  test.beforeEach(async ({ page }) => signIn(page, "/boards"));

  test("add form explains URLs it can't use, and passes axe", async ({ page }) => {
    await settle(page);
    const urls = page.getByLabel("Careers URLs");
    await expect(urls).toBeFocused();
    await urls.fill("notaurl\nhttps://acme.wd5.myworkdayjobs.com/careers\nhttps://signaldesk-test.invalid/careers");
    await page.getByRole("button", { name: "Check URLs" }).click();

    const failures = page.getByRole("list", { name: "URLs that could not be added" });
    await expect(failures.getByRole("listitem")).toHaveCount(3, { timeout: 20_000 });
    await expect(failures).toContainText("Not a valid URL.");
    await expect(failures).toContainText("This ATS isn't supported yet");
    await expect(failures).toContainText("Couldn't open the page");
    await expect(page.getByRole("button", { name: /^Add 0 boards$/ })).toBeDisabled();
    await expectAccessible(page, "/boards with check results");

    await page.getByRole("button", { name: "Clear" }).click();
    await expect(failures).toBeHidden();
  });

  test("Cmd/Ctrl+Enter checks the URLs", async ({ page }) => {
    await settle(page);
    await page.getByLabel("Careers URLs").fill("nope");
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(page.getByText("Not a valid URL.")).toBeVisible();
  });

  test("signals and runs show guided empty states", async ({ page }) => {
    await page.goto("/signals");
    await settle(page);
    await expect(page.getByText("No signals yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Run pipeline now" })).toBeVisible();
    await page.getByRole("link", { name: "Go to Boards" }).click();
    await expect(page).toHaveURL(/\/boards$/);

    await page.goto("/runs");
    await settle(page);
    await expect(page.getByText("No pipeline runs yet")).toBeVisible();
  });

  test("Run pipeline now with no boards says so", async ({ page }) => {
    await page.goto("/signals");
    await settle(page);
    await page.getByRole("button", { name: "Run pipeline now" }).click();
    await expect(page.getByText("No boards to poll yet. Add a careers URL first.")).toBeVisible({ timeout: 20_000 });
  });
});

test("ICP: validates, saves and keeps edits", async ({ page }) => {
  await signIn(page, "/settings");
  await settle(page);
  const form = page.getByRole("form", { name: "Ideal customer profile" });
  const save = form.getByRole("button", { name: "Save ICP" });
  await expect(save).toBeDisabled();

  await form.getByLabel("Include keywords").first().fill("");
  await form.getByLabel("Include keywords").first().blur();
  await save.click();
  await expect(form.getByText("Add at least one keyword.")).toBeVisible();

  await form.getByLabel("Include keywords").first().fill("engineer, developer, data scientist");
  await form.getByRole("button", { name: "Add family" }).click();
  await form.getByLabel("Family", { exact: true }).last().fill("design");
  await form.getByLabel("Include keywords").last().fill("designer, ux");
  await form.getByText("executive", { exact: true }).click();
  await save.click();
  await expect(page.getByText("ICP saved")).toBeVisible();

  await page.reload();
  await settle(page);
  await expect(form.getByLabel("Family", { exact: true }).last()).toHaveValue("design");
  await expect(form.getByLabel("Include keywords").first()).toHaveValue("engineer, developer, data scientist");
  await expect(form.getByRole("checkbox", { name: "executive" })).toBeChecked();
  await expectAccessible(page, "/settings ICP");
});
