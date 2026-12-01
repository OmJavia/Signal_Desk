/**
 * Process-wide database singleton shared by the app, the local scheduler and route
 * handlers. Pure module (no `server-only`) so instrumentation.ts can use it too.
 * PGlite must have exactly one instance per data directory, hence the globalThis key.
 */
import { sql } from "drizzle-orm";
import { ensureWorkspaceForUser } from "./bootstrap.ts";
import { dbOf, migrateDb, openDb, type Db, type DbHandle } from "./connect.ts";
import { DEV_USER } from "./defaults.ts";

type State = { url: string; handle: DbHandle; db: Db; ready: Promise<void> };
const globalForDb = globalThis as unknown as { __signaldeskDb?: State };

function init(url: string): State {
  const handle = openDb(url);
  const db = dbOf(handle);
  // Local mode is zero-setup: migrate and create the dev workspace on first use.
  const ready =
    handle.kind === "pglite"
      ? (async () => {
          await migrateDb(handle);
          await db.execute(
            sql`insert into auth.users (id, email) values (${DEV_USER.id}, ${DEV_USER.email}) on conflict do nothing`,
          );
          await ensureWorkspaceForUser(db, DEV_USER.id);
        })()
      : Promise.resolve();
  return { url, handle, db, ready };
}

export async function sharedDb(url: string): Promise<Db> {
  globalForDb.__signaldeskDb ??= init(url);
  await globalForDb.__signaldeskDb.ready;
  return globalForDb.__signaldeskDb.db;
}
