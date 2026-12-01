/**
 * Database CLI (runs on Node's built-in TypeScript support, no extra tooling):
 *   pnpm db:migrate   apply migrations (PGlite also gets the local auth shim)
 *   pnpm db:seed      create the demo workspace with default ICP + scoring config
 *   pnpm db:reset     delete the local PGlite data directory (refuses non-local URLs)
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { ensureWorkspaceForUser, createWorkspace } from "../lib/db/core/bootstrap.ts";
import { closeDb, dbKindFromUrl, dbOf, migrateDb, openDb } from "../lib/db/core/connect.ts";
import { DEV_USER } from "../lib/db/core/defaults.ts";
import { workspaces } from "../lib/db/core/schema.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local first.");
  process.exit(1);
}
const command = process.argv[2];

async function main() {
  if (command === "reset") {
    if (dbKindFromUrl(url!) !== "pglite") throw new Error("db:reset only deletes a local PGlite database.");
    const dir = url!.slice("pglite://".length);
    if (dir === "memory") return;
    await rm(path.resolve(process.cwd(), dir), { recursive: true, force: true });
    console.log(`Deleted ${dir}`);
    return;
  }

  const handle = openDb(url!);
  const db = dbOf(handle);
  try {
    if (command === "migrate") {
      await migrateDb(handle);
      console.log("Migrations applied.");
    } else if (command === "seed") {
      await migrateDb(handle);
      const [{ count } = { count: 0 }] = await db.select({ count: sql<number>`count(*)::int` }).from(workspaces);
      if (handle.kind === "pglite") {
        await db.execute(
          sql`insert into auth.users (id, email) values (${DEV_USER.id}, ${DEV_USER.email}) on conflict do nothing`,
        );
        const ws = await ensureWorkspaceForUser(db, DEV_USER.id);
        console.log(`Local workspace ready (${ws}) for ${DEV_USER.email}.`);
      } else if (count === 0) {
        const ws = await createWorkspace(db, "SignalDesk");
        console.log(`Workspace ${ws} created. The first user to sign in becomes its owner.`);
      } else {
        console.log("A workspace already exists; nothing to seed.");
      }
    } else {
      console.error("Usage: node scripts/db.mts <migrate|seed|reset>");
      process.exitCode = 1;
    }
  } finally {
    await closeDb(handle);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
