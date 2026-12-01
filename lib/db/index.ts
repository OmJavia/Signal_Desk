/**
 * App-side database access. Two entry points:
 *   - adminDb():  owner connection, bypasses RLS. Only for bootstrap, the worker, and
 *                 server actions AFTER a session check.
 *   - asUser():   runs queries as the signed-in user with RLS enforced.
 */
import "server-only";
import { env } from "@/lib/env";
import { withUser, type Db, type Tx } from "./core/connect";
import { sharedDb } from "./core/shared";

export async function adminDb(): Promise<Db> {
  return sharedDb(env().DATABASE_URL);
}

export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withUser(await adminDb(), userId, fn);
}

export * as schema from "./core/schema";
export type { Db, Tx };
