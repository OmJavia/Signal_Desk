import { expect, test as base } from "@playwright/test";

/** Every e2e test fails if the page throws an uncaught error or logs a console error. */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(`console: ${m.text()}`);
      });
      await use(errors);
      expect(errors, "client-side errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
