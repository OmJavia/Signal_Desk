import path from "node:path";
import { defineConfig } from "vitest/config";

/** Checks that run against the production build output in .next/ (pnpm test:build). */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: { environment: "node", include: ["tests/build/**/*.test.ts"] },
});
