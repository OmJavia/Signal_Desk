/**
 * Database connections. Pure module (no `server-only`) so scripts and tests can use it.
 *
 *   DATABASE_URL=postgres://…            → Supabase Postgres via postgres.js
 *   DATABASE_URL=pglite://./.data/pglite → embedded Postgres on disk (local dev, e2e)
 *   DATABASE_URL=pglite://memory         → embedded Postgres in memory (unit tests)
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { sql } from "drizzle-orm";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { LOCAL_BOOTSTRAP_SQL } from "./local-bootstrap.ts";
import * as schema from "./schema.ts";

export type DbKind = "pglite" | "postgres";

function openPglite(url: string) {
  const location = url.slice("pglite://".length);
  if (location === "memory" || location === "") {
    const client = new PGlite({ extensions: { citext } });
    return { kind: "pglite" as const, client, db: drizzlePglite(client, { schema }) };
  }
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), location);
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir, { extensions: { citext } });
  return { kind: "pglite" as const, client, db: drizzlePglite(client, { schema }) };
}

function openPostgres(url: string) {
  // prepare:false keeps us compatible with Supabase's transaction pooler (port 6543).
  const client = postgres(url, { prepare: false, max: 5 });
  return { kind: "postgres" as const, client, db: drizzlePostgres(client, { schema }) };
}

export type DbHandle = ReturnType<typeof openPglite> | ReturnType<typeof openPostgres>;
/** Both drivers expose the same query-builder surface; we type against the pglite one. */
export type Db = ReturnType<typeof openPglite>["db"];
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export function dbKindFromUrl(url: string): DbKind {
  return url.startsWith("pglite://") ? "pglite" : "postgres";
}

export function openDb(url: string): DbHandle {
  return dbKindFromUrl(url) === "pglite" ? openPglite(url) : openPostgres(url);
}

/** The drizzle instance, typed uniformly for both drivers. */
export function dbOf(handle: DbHandle): Db {
  return handle.db as Db;
}

export async function closeDb(handle: DbHandle): Promise<void> {
  if (handle.kind === "pglite") await handle.client.close();
  else await handle.client.end();
}

export async function migrateDb(
  handle: DbHandle,
  migrationsFolder = path.join(/*turbopackIgnore: true*/ process.cwd(), "drizzle"),
) {
  if (handle.kind === "pglite") {
    await handle.client.exec(LOCAL_BOOTSTRAP_SQL);
    await migratePglite(handle.db, { migrationsFolder });
  } else {
    await migratePostgres(handle.db, { migrationsFolder });
  }
}

/**
 * Runs `fn` as the given user with RLS enforced: the transaction switches to the
 * `authenticated` role and sets the JWT claims that auth.uid() reads.
 */
export async function withUser<T>(db: Db, userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: "authenticated" });
    await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`);
    await tx.execute(sql`set local role authenticated`);
    return fn(tx);
  });
}

export { schema };
