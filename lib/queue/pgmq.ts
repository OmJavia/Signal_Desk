/**
 * Thin client over Supabase Queues (pgmq). The same SQL works against the local pgmq shim.
 * Queue names come from a fixed list, so interpolating them into table names is safe.
 */
import { sql } from "drizzle-orm";
import type { Db, Tx } from "../db/core/connect.ts";

export const STAGE_QUEUES = [
  "poll_board",
  "qualify_posting",
  "fetch_website",
  "research_company",
  "verify_claims",
  "score_company",
  "draft_email",
  "deliver",
] as const;
export type StageQueue = (typeof STAGE_QUEUES)[number];
export type QueueName = StageQueue | `${StageQueue}_dlq`;

export type QueueMessage<T = Record<string, unknown>> = {
  msgId: number;
  readCt: number;
  enqueuedAt: Date;
  vt: Date;
  message: T;
};

type Executor = Db | Tx;

function assertQueue(name: string): asserts name is QueueName {
  const base = name.endsWith("_dlq") ? name.slice(0, -4) : name;
  if (!(STAGE_QUEUES as readonly string[]).includes(base)) throw new Error(`Unknown queue: ${name}`);
}

/** drizzle returns `{ rows }` from PGlite and an array from postgres.js. */
export function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  return ((result as { rows?: T[] }).rows ?? []) as T[];
}

type RawMessage = { msg_id: string | number; read_ct: number; enqueued_at: string | Date; vt: string | Date; message: unknown };
const toMessage = <T>(r: RawMessage): QueueMessage<T> => ({
  msgId: Number(r.msg_id),
  readCt: Number(r.read_ct),
  enqueuedAt: new Date(r.enqueued_at),
  vt: new Date(r.vt),
  message: (typeof r.message === "string" ? JSON.parse(r.message) : r.message) as T,
});

export async function send(db: Executor, queue: QueueName, message: object, delaySec = 0): Promise<number> {
  assertQueue(queue);
  const json = JSON.stringify(message);
  const res = await db.execute(sql`select * from pgmq.send(${queue}::text, ${json}::jsonb, ${delaySec}::integer) as msg_id`);
  const row = rowsOf<{ msg_id: string | number }>(res)[0];
  return Number(row?.msg_id);
}

export async function read<T>(db: Executor, queue: QueueName, vtSec: number, qty: number): Promise<QueueMessage<T>[]> {
  assertQueue(queue);
  const res = await db.execute(
    sql`select msg_id, read_ct, enqueued_at, vt, message from pgmq.read(${queue}::text, ${vtSec}::integer, ${qty}::integer)`,
  );
  return rowsOf<RawMessage>(res).map((r) => toMessage<T>(r));
}

export async function remove(db: Executor, queue: QueueName, msgId: number): Promise<void> {
  assertQueue(queue);
  await db.execute(sql`select pgmq.delete(${queue}::text, ${msgId}::bigint)`);
}

export async function archive(db: Executor, queue: QueueName, msgId: number): Promise<void> {
  assertQueue(queue);
  await db.execute(sql`select pgmq.archive(${queue}::text, ${msgId}::bigint)`);
}

export async function setVisibility(db: Executor, queue: QueueName, msgId: number, seconds: number): Promise<void> {
  assertQueue(queue);
  await db.execute(sql`select msg_id from pgmq.set_vt(${queue}::text, ${msgId}::bigint, ${seconds}::integer)`);
}

/** Messages currently in the queue (visible or in flight). */
export async function depth(db: Executor, queue: QueueName): Promise<number> {
  assertQueue(queue);
  const res = await db.execute(sql.raw(`select count(*)::int as n from pgmq."q_${queue}"`));
  return Number(rowsOf<{ n: number }>(res)[0]?.n ?? 0);
}

/** Peek without changing visibility, filtered to one workspace (for the Runs screen). */
export async function peek<T>(db: Executor, queue: QueueName, workspaceId: string, limit = 50): Promise<QueueMessage<T>[]> {
  assertQueue(queue);
  const res = await db.execute(
    sql`select msg_id, read_ct, enqueued_at, vt, message from ${sql.raw(`pgmq."q_${queue}"`)}
        where message->>'workspaceId' = ${workspaceId} order by msg_id desc limit ${limit}`,
  );
  return rowsOf<RawMessage>(res).map((r) => toMessage<T>(r));
}

export async function getMessage<T>(db: Executor, queue: QueueName, msgId: number): Promise<QueueMessage<T> | null> {
  assertQueue(queue);
  const res = await db.execute(
    sql`select msg_id, read_ct, enqueued_at, vt, message from ${sql.raw(`pgmq."q_${queue}"`)} where msg_id = ${msgId}`,
  );
  const row = rowsOf<RawMessage>(res)[0];
  return row ? toMessage<T>(row) : null;
}
