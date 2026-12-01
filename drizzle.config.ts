import { defineConfig } from "drizzle-kit";

/**
 * `pnpm db:generate` only diffs the schema, so it needs no database.
 * `pnpm db:migrate` (Supabase) uses DATABASE_URL; local PGlite is migrated by scripts/db.mts.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/core/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://unused" },
  strict: true,
  verbose: true,
});
