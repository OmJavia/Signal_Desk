import "server-only";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { Session } from "@/lib/auth/session";
import { adminDb, asUser, schema as s } from "@/lib/db";
import { depth, peek, STAGE_QUEUES } from "@/lib/queue/pgmq";

export type DeadLetter = {
  msgId: number;
  stage: string;
  boardId: string | null;
  label: string;
  error: string;
  attempts: number;
  failedAt: string;
};

export async function getRunsOverview(session: Session) {
  const ws = session.workspaceId;
  const since = sql`now() - interval '24 hours'`;

  const [runs, stageStats, failures] = await asUser(
    session.user.id,
    async (tx) =>
      [
        await tx
          .select()
          .from(s.pipelineRuns)
          .where(eq(s.pipelineRuns.workspaceId, ws))
          .orderBy(desc(s.pipelineRuns.startedAt))
          .limit(25),
        await tx
          .select({
            stage: s.stageEvents.stage,
            status: s.stageEvents.status,
            n: sql<number>`count(*)::int`,
            medianMs: sql<number | null>`(percentile_cont(0.5) within group (order by ${s.stageEvents.durationMs}))::int`,
          })
          .from(s.stageEvents)
          .where(and(eq(s.stageEvents.workspaceId, ws), gt(s.stageEvents.createdAt, since)))
          .groupBy(s.stageEvents.stage, s.stageEvents.status),
        await tx
          .select({
            id: s.stageEvents.id,
            stage: s.stageEvents.stage,
            status: s.stageEvents.status,
            attempt: s.stageEvents.attempt,
            error: s.stageEvents.error,
            createdAt: s.stageEvents.createdAt,
            entityId: s.stageEvents.entityId,
            company: s.companies.name,
            token: s.atsBoards.token,
          })
          .from(s.stageEvents)
          .leftJoin(s.atsBoards, eq(s.atsBoards.id, s.stageEvents.entityId))
          .leftJoin(s.companies, eq(s.companies.id, s.atsBoards.companyId))
          .where(and(eq(s.stageEvents.workspaceId, ws), inArray(s.stageEvents.status, ["failed", "dead"])))
          .orderBy(desc(s.stageEvents.createdAt))
          .limit(20),
      ] as const,
  );

  // Queue tables have no RLS; read them on the owner connection after the session check
  // and filter dead letters to this workspace.
  const db = await adminDb();
  const queues = await Promise.all(
    STAGE_QUEUES.map(async (q) => ({
      queue: q,
      pending: await depth(db, q),
      dead: (await peek(db, `${q}_dlq`, ws, 500)).length,
    })),
  );
  const deadRaw = (
    await Promise.all(
      STAGE_QUEUES.map(async (q) =>
        (
          await peek<{ boardId?: string; dead?: { error: string; attempts: number; failedAt: string } }>(db, `${q}_dlq`, ws, 50)
        ).map((m) => ({ ...m, stage: q })),
      ),
    )
  ).flat();

  const boardIds = deadRaw.map((d) => d.message.boardId).filter((id): id is string => !!id);
  const boards = boardIds.length
    ? await asUser(session.user.id, (tx) =>
        tx
          .select({ id: s.atsBoards.id, token: s.atsBoards.token, company: s.companies.name })
          .from(s.atsBoards)
          .innerJoin(s.companies, eq(s.companies.id, s.atsBoards.companyId))
          .where(inArray(s.atsBoards.id, boardIds)),
      )
    : [];
  const boardLabel = new Map(boards.map((b) => [b.id, `${b.company} (${b.token})`]));

  const deadLetters: DeadLetter[] = deadRaw.map((d) => ({
    msgId: d.msgId,
    stage: d.stage,
    boardId: d.message.boardId ?? null,
    label: (d.message.boardId && boardLabel.get(d.message.boardId)) || "Deleted board",
    error: d.message.dead?.error ?? "unknown",
    attempts: d.message.dead?.attempts ?? d.readCt,
    failedAt: d.message.dead?.failedAt ?? d.enqueuedAt.toISOString(),
  }));

  return { runs, stageStats, failures, queues, deadLetters };
}
