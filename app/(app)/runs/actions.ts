"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { adminDb } from "@/lib/db";
import { tick } from "@/lib/pipeline/server";
import { getMessage, remove, send, STAGE_QUEUES } from "@/lib/queue/pgmq";
import type { RunCounts } from "@/lib/pipeline/tick";

export type RunNowResult =
  { status: "ran"; scheduled: number; totals: RunCounts; remaining: number } | { status: "busy" } | { status: "no_boards" };

/** "Run pipeline now": poll every board in this workspace immediately. */
export async function runPipelineNow(): Promise<RunNowResult> {
  const session = await requireSession();
  const result = await tick({ trigger: "manual", workspaceId: session.workspaceId, force: true, budgetMs: 50_000 });
  revalidatePath("/", "layout");
  if (result.status !== "ran") return { status: "busy" };
  if (result.scheduled === 0 && result.totals.boards_polled === 0 && result.totals.boards_failed === 0)
    return { status: "no_boards" };
  return { status: "ran", scheduled: result.scheduled, totals: result.totals, remaining: result.remaining };
}

const retrySchema = z.object({ stage: z.enum(STAGE_QUEUES), msgId: z.number().int().positive() });

/** Moves a dead-lettered job back onto its stage queue with a fresh attempt count. */
export async function retryDeadLetter(input: z.input<typeof retrySchema>): Promise<{ ok: boolean; message?: string }> {
  const session = await requireSession();
  const { stage, msgId } = retrySchema.parse(input);
  const db = await adminDb();
  const dlq = `${stage}_dlq` as const;
  const msg = await getMessage<{ workspaceId: string; key: string; dead?: unknown }>(db, dlq, msgId);
  if (!msg || msg.message.workspaceId !== session.workspaceId)
    return { ok: false, message: "That job is no longer in the dead-letter queue." };

  const { dead: _dead, ...original } = msg.message;
  await db.transaction(async (tx) => {
    await send(tx, stage, { ...original, key: `${original.key}:retry:${Date.now()}` });
    await remove(tx, dlq, msgId);
  });
  after(() => tick({ trigger: "manual", budgetMs: 55_000 }).catch(() => undefined));
  revalidatePath("/runs");
  return { ok: true };
}
