/**
 * Generic queue consumer for one pipeline stage (spec §4 "Failure handling"):
 *   - idempotent: a key that already succeeded is acknowledged without running again
 *   - every attempt writes a stage_events row
 *   - failures retry after 30 s, 2 min, 10 min; the 4th failure moves the job to <queue>_dlq
 *   - one failing message never blocks the others in the batch
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/core/connect.ts";
import { stageEvents } from "../db/core/schema.ts";
import { read, remove, send, setVisibility, type QueueMessage, type StageQueue } from "../queue/pgmq.ts";

export const RETRY_BACKOFF_SEC = [30, 120, 600] as const;
export const MAX_ATTEMPTS = RETRY_BACKOFF_SEC.length + 1;

export type StageMessage = { workspaceId: string; key: string } & Record<string, unknown>;

export type StageHandler<M extends StageMessage, O> = {
  stage: StageQueue;
  entityType: string;
  entityId: (m: M) => string | null;
  run: (m: M) => Promise<O>;
  /** Called once when a job is dead-lettered (e.g. to clear a "queued" flag). */
  onDead?: (m: M, error: Error) => Promise<void>;
};

export type StageOutcome<O> =
  | { status: "succeeded"; message: QueueMessage<StageMessage>; output: O; durationMs: number }
  | { status: "duplicate"; message: QueueMessage<StageMessage> }
  | { status: "failed" | "dead"; message: QueueMessage<StageMessage>; error: string; attempt: number };

export type RunBatchOptions = {
  batchSize: number;
  visibilitySec: number;
  concurrency: number;
  runIdFor?: (workspaceId: string) => Promise<string | null> | Promise<string>;
  onOutcome?: (outcome: StageOutcome<unknown>) => void;
};

async function alreadySucceeded(db: Db, stage: string, key: string) {
  const rows = await db
    .select({ id: stageEvents.id })
    .from(stageEvents)
    .where(and(eq(stageEvents.stage, stage), eq(stageEvents.idempotencyKey, key), eq(stageEvents.status, "succeeded")))
    .limit(1);
  return rows.length > 0;
}

export async function processMessage<M extends StageMessage, O>(
  db: Db,
  handler: StageHandler<M, O>,
  msg: QueueMessage<M>,
  runId: string | null,
): Promise<StageOutcome<O>> {
  const m = msg.message;
  const base = {
    workspaceId: m.workspaceId,
    stage: handler.stage,
    entityType: handler.entityType,
    entityId: handler.entityId(m),
    attempt: msg.readCt,
    runId,
  };

  if (await alreadySucceeded(db, handler.stage, m.key)) {
    await remove(db, handler.stage, msg.msgId);
    return { status: "duplicate", message: msg };
  }

  const started = Date.now();
  try {
    const output = await handler.run(m);
    const durationMs = Date.now() - started;
    await db
      .insert(stageEvents)
      .values({ ...base, status: "succeeded", durationMs, idempotencyKey: m.key })
      .onConflictDoNothing();
    await remove(db, handler.stage, msg.msgId);
    return { status: "succeeded", message: msg, output, durationMs };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const durationMs = Date.now() - started;
    const dead = msg.readCt >= MAX_ATTEMPTS;
    await db.insert(stageEvents).values({
      ...base,
      status: dead ? "dead" : "failed",
      durationMs,
      error: error.message.slice(0, 1000),
      idempotencyKey: m.key,
    });
    if (dead) {
      await send(db, `${handler.stage}_dlq`, {
        ...m,
        dead: { error: error.message.slice(0, 1000), attempts: msg.readCt, failedAt: new Date().toISOString() },
      });
      await remove(db, handler.stage, msg.msgId);
      await handler.onDead?.(m, error);
    } else {
      await setVisibility(db, handler.stage, msg.msgId, RETRY_BACKOFF_SEC[msg.readCt - 1] ?? RETRY_BACKOFF_SEC.at(-1)!);
    }
    return { status: dead ? "dead" : "failed", message: msg, error: error.message, attempt: msg.readCt };
  }
}

/** Reads one batch and processes it with bounded concurrency. Returns the outcomes. */
export async function runBatch<M extends StageMessage, O>(
  db: Db,
  handler: StageHandler<M, O>,
  opts: RunBatchOptions,
): Promise<StageOutcome<O>[]> {
  const read_ = await read<M>(db, handler.stage, opts.visibilitySec, opts.batchSize);
  // Two messages with the same key in one batch must not run concurrently. Process the
  // first and make the rest visible again; the next read acknowledges them as duplicates.
  const keys = new Set<string>();
  const batch: QueueMessage<M>[] = [];
  for (const msg of read_) {
    if (keys.has(msg.message.key)) await setVisibility(db, handler.stage, msg.msgId, 0);
    else {
      keys.add(msg.message.key);
      batch.push(msg);
    }
  }
  const outcomes: StageOutcome<O>[] = [];
  let next = 0;
  async function worker() {
    while (next < batch.length) {
      const msg = batch[next++]!;
      const runId = opts.runIdFor ? await opts.runIdFor(msg.message.workspaceId) : null;
      let outcome: StageOutcome<O>;
      try {
        outcome = await processMessage(db, handler, msg, runId);
      } catch (err) {
        // Bookkeeping itself failed (e.g. DB hiccup). Leave the message to reappear after its
        // visibility timeout rather than crash the whole batch.
        outcome = {
          status: "failed",
          message: msg as QueueMessage<StageMessage>,
          error: (err as Error).message,
          attempt: msg.readCt,
        };
      }
      outcomes.push(outcome);
      opts.onOutcome?.(outcome as StageOutcome<unknown>);
    }
  }
  await Promise.all(Array.from({ length: Math.min(opts.concurrency, batch.length) }, worker));
  return outcomes;
}
