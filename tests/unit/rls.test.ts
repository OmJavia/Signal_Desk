/**
 * Row level security on a real Postgres (PGlite) with the same migrations Supabase runs.
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWorkspace, ensureWorkspaceForUser } from "@/lib/db/core/bootstrap";
import { closeDb, dbOf, migrateDb, openDb, withUser, type Db, type DbHandle } from "@/lib/db/core/connect";
import * as s from "@/lib/db/core/schema";

let handle: DbHandle;
let db: Db;
const alice = randomUUID();
const bob = randomUUID();
let aliceWs: string;
let bobWs: string;

async function addUser(id: string) {
  await db.execute(sql`insert into auth.users (id, email) values (${id}, ${`${id}@test.local`})`);
}

beforeAll(async () => {
  handle = openDb("pglite://memory");
  db = dbOf(handle);
  await migrateDb(handle);
  await addUser(alice);
  await addUser(bob);
  aliceWs = await ensureWorkspaceForUser(db, alice);
  bobWs = await ensureWorkspaceForUser(db, bob);
  await db.insert(s.companies).values([
    { workspaceId: aliceWs, name: "Acme", domain: "acme.com" },
    { workspaceId: bobWs, name: "Globex", domain: "globex.com" },
  ]);
});

afterAll(async () => closeDb(handle));

describe("migrations", () => {
  it("enable RLS on every public table", async () => {
    const rows = await withAdmin<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public' and not rowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("are idempotent", async () => {
    await expect(migrateDb(handle)).resolves.toBeUndefined();
  });
});

describe("workspace bootstrap", () => {
  it("gives each new user their own workspace with defaults", async () => {
    expect(aliceWs).not.toEqual(bobWs);
    const configs = await db.select().from(s.scoringConfigs).where(eq(s.scoringConfigs.workspaceId, aliceWs));
    expect(configs).toHaveLength(1);
    expect(configs[0]!.weights.role_match).toBe(30);
  });

  it("is idempotent for an existing member", async () => {
    expect(await ensureWorkspaceForUser(db, alice)).toBe(aliceWs);
  });

  it("lets the first user claim an unowned seeded workspace", async () => {
    const seeded = await createWorkspace(db, "Seeded");
    const carol = randomUUID();
    await addUser(carol);
    expect(await ensureWorkspaceForUser(db, carol)).toBe(seeded);
  });
});

describe("row level security", () => {
  it("shows a user only their own workspace's rows", async () => {
    const rows = await withUser(db, alice, (tx) => tx.select({ name: s.companies.name }).from(s.companies));
    expect(rows.map((r) => r.name)).toEqual(["Acme"]);
  });

  it("rejects writes into another workspace", async () => {
    await expectDbError(
      withUser(db, alice, (tx) => tx.insert(s.companies).values({ workspaceId: bobWs, name: "Sneaky", domain: "sneaky.com" })),
      /row-level security/,
    );
  });

  it("hides workspaces the user does not belong to", async () => {
    const rows = await withUser(db, alice, (tx) => tx.select({ id: s.workspaces.id }).from(s.workspaces));
    expect(rows.map((r) => r.id)).toEqual([aliceWs]);
  });

  it("returns nothing for a signed-in user with no membership", async () => {
    const stranger = randomUUID();
    await addUser(stranger);
    const rows = await withUser(db, stranger, (tx) => tx.select().from(s.companies));
    expect(rows).toEqual([]);
  });

  it("never exposes oauth tokens to the authenticated role", async () => {
    await db.insert(s.oauthTokens).values({
      workspaceId: aliceWs,
      provider: "google",
      encryptedRefreshToken: Buffer.from("x"),
    });
    const rows = await withUser(db, alice, (tx) => tx.select().from(s.oauthTokens));
    expect(rows).toEqual([]);
  });

  it("does not let members add themselves to other workspaces", async () => {
    await expectDbError(
      withUser(db, alice, (tx) => tx.insert(s.workspaceMembers).values({ workspaceId: bobWs, userId: alice, role: "owner" })),
      /row-level security/,
    );
  });
});

describe("audit log", () => {
  it("is append-only, even for the table owner", async () => {
    const [row] = await db
      .insert(s.auditLogs)
      .values({
        workspaceId: aliceWs,
        userId: alice,
        action: "test",
        entityType: "test",
      })
      .returning({ id: s.auditLogs.id });
    await expectDbError(db.update(s.auditLogs).set({ action: "tampered" }).where(eq(s.auditLogs.id, row!.id)), /append-only/);
    await expectDbError(db.delete(s.auditLogs).where(eq(s.auditLogs.id, row!.id)), /append-only/);
  });

  it("only accepts entries a member writes as themselves", async () => {
    await expectDbError(
      withUser(db, alice, (tx) =>
        tx.insert(s.auditLogs).values({
          workspaceId: aliceWs,
          userId: bob,
          action: "spoof",
          entityType: "test",
        }),
      ),
      /row-level security/,
    );
  });
});

describe("constraints", () => {
  it("require a non-empty postal address on seller profiles", async () => {
    await expectDbError(
      db.insert(s.sellerProfiles).values({
        workspaceId: aliceWs,
        name: "X",
        offerText: "x",
        senderName: "x",
        postalAddress: "   ",
      }),
      /postal_address_nonempty/,
    );
  });

  it("allow one active seller profile per workspace", async () => {
    const base = {
      workspaceId: aliceWs,
      name: "X",
      offerText: "offer",
      senderName: "Om",
      postalAddress: "1 Main St, Springfield",
    };
    await db.insert(s.sellerProfiles).values(base);
    await expectDbError(db.insert(s.sellerProfiles).values(base));
  });

  it("store domains normalised", async () => {
    await expectDbError(db.insert(s.companies).values({ workspaceId: aliceWs, name: "W", domain: "www.example.com" }));
    await expectDbError(db.insert(s.companies).values({ workspaceId: aliceWs, name: "U", domain: "Example.com" }));
  });

  it("treat suppressed emails case-insensitively and need exactly one of email/domain", async () => {
    await db.insert(s.suppressions).values({
      workspaceId: aliceWs,
      email: "Jane@Acme.com",
      reason: "opt_out",
    });
    await expectDbError(
      db.insert(s.suppressions).values({
        workspaceId: aliceWs,
        email: "jane@acme.com",
        reason: "manual",
      }),
    );
    await expectDbError(db.insert(s.suppressions).values({ workspaceId: aliceWs, reason: "manual" }));
  });
});

/** Drizzle wraps driver errors; the Postgres message lives on `cause`. */
async function expectDbError(promise: Promise<unknown>, pattern?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, "expected the query to fail").toBeInstanceOf(Error);
  if (pattern) {
    const cause = (error as Error & { cause?: Error }).cause;
    expect(`${(error as Error).message} ${cause?.message ?? ""}`).toMatch(pattern);
  }
}

async function withAdmin<T>(query: string): Promise<T[]> {
  if (handle.kind !== "pglite") throw new Error("expected pglite");
  return (await handle.client.query<T>(query)).rows;
}
