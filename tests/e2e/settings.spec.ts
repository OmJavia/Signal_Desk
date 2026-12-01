import { expect, test } from "./fixtures";
import { settle, signIn } from "./helpers";

test("seller profile: validation, save, persistence and audit trail", async ({ page }) => {
  await signIn(page, "/settings");
  await settle(page);
  const form = page.getByRole("form", { name: "Seller profile" });

  await form.getByRole("button", { name: "Create seller profile" }).click();
  await expect(form.getByText("A valid physical postal address is required by CAN-SPAM.")).toBeVisible();
  await expect(form.getByLabel(/Postal address/)).toHaveAttribute("aria-invalid", "true");

  await form.getByLabel(/Company name/).fill("Rightfit");
  await form.getByLabel(/Website/).fill("https://rightfit.so");
  await form.getByLabel(/Sender name/).fill("Test Sender");
  await form.getByLabel(/^Offer/).fill("A proof-of-work hiring platform.");
  await form.getByLabel(/Postal address/).fill("100 Example Street, Springfield, 12345");
  await form.getByRole("button", { name: "Create seller profile" }).click();
  await expect(page.getByText("Seller profile saved")).toBeVisible();

  await page.reload();
  await settle(page);
  await expect(form.getByLabel(/Company name/)).toHaveValue("Rightfit");
  await expect(form.getByLabel(/Banned phrases/)).toHaveValue(/synergy/);
  await expect(page.getByText("Set up", { exact: true })).toBeVisible();

  await page.goto("/overview");
  await settle(page);
  await expect(page.getByText("Created the seller profile")).toBeVisible();
  await expect(page.getByText(/2 of 4 done/)).toBeVisible();
});
