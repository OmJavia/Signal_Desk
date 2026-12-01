"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/session";
import { adminDb, asUser, schema as s } from "@/lib/db";
import { existingBoardKeys } from "@/lib/db/queries/boards";
import { normalizeDomain, suggestDomain } from "@/lib/domain";
import { isRecentEnough, matchRoleFamily } from "@/lib/pipeline/prefilter";
import { scheduleDuePolls } from "@/lib/pipeline/scheduler";
import { crawlerUserAgent, fetchBoard, tick } from "@/lib/pipeline/server";
import { detectBoard, type AtsProviderId } from "@/lib/providers/ats";

const MAX_URLS = 25;

/** "acme-corp" → "Acme Corp". Only a suggestion in an editable field. */
function nameFromToken(token: string): string {
  return token
    .split(/[-_ ]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

export type BoardPreview =
  | {
      ok: true;
      sourceUrl: string;
      provider: AtsProviderId;
      token: string;
      region: "global" | "eu";
      openPostings: number;
      matching: number;
      /** Matching postings within the 45-day window, i.e. the signals this board will create. */
      matchingRecent: number;
      sampleTitles: string[];
      suggestedName: string;
      suggestedDomain: string | null;
      alreadyAdded: boolean;
    }
  | { ok: false; sourceUrl: string; error: string };

function splitUrls(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]!);
      }
    }),
  );
  return out;
}

/** Step 1: detect provider + token for each pasted URL and test it live. Writes nothing. */
export async function previewBoards(text: string): Promise<{ previews: BoardPreview[]; truncated: boolean }> {
  const session = await requireSession();
  const input = z.string().max(20_000).parse(text);
  const all = splitUrls(input);
  const urls = all.slice(0, MAX_URLS);
  const existing = await existingBoardKeys(session);
  const [icp] = await asUser(session.user.id, (tx) =>
    tx
      .select({ roleFamilies: s.icpProfiles.roleFamilies })
      .from(s.icpProfiles)
      .where(and(eq(s.icpProfiles.workspaceId, session.workspaceId), eq(s.icpProfiles.isActive, true)))
      .limit(1),
  );
  const ua = crawlerUserAgent();

  const previews = await mapLimit(urls, 4, async (url): Promise<BoardPreview> => {
    const detected = await detectBoard(url, { userAgent: ua });
    if (!detected.ok) return { ok: false, sourceUrl: detected.sourceUrl, error: detected.error };
    try {
      const board = await fetchBoard(detected.provider, detected.token, detected.region);
      const matches = icp ? board.jobs.filter((j) => matchRoleFamily(j.title, icp.roleFamilies)) : [];
      const now = new Date();
      return {
        ok: true,
        sourceUrl: detected.sourceUrl,
        provider: detected.provider,
        token: detected.token,
        region: board.region,
        openPostings: board.jobs.length,
        matching: matches.length,
        matchingRecent: matches.filter((j) => isRecentEnough(j.postedAt, now)).length,
        sampleTitles: board.jobs.slice(0, 3).map((j) => j.title),
        suggestedName: board.companyName ?? nameFromToken(detected.token),
        suggestedDomain: detected.websiteHint ?? suggestDomain(board.jobHosts),
        alreadyAdded: existing.has(`${detected.provider}:${detected.token.toLowerCase()}`),
      };
    } catch (err) {
      return { ok: false, sourceUrl: detected.sourceUrl, error: (err as Error).message };
    }
  });
  return { previews, truncated: all.length > MAX_URLS };
}

const addSchema = z
  .array(
    z.object({
      provider: z.enum(["greenhouse", "lever", "ashby"]),
      token: z.string().min(1).max(100),
      region: z.enum(["global", "eu"]),
      sourceUrl: z.string().url().max(2000),
      companyName: z.string().trim().min(1, "Company name is required.").max(120),
      website: z.string().trim().min(1, "Company website is required."),
    }),
  )
  .max(MAX_URLS);

export type AddBoardsResult =
  { ok: true; added: number; skipped: number } | { ok: false; message: string; rowErrors?: Record<number, string> };

/** Step 2: create companies and boards, then poll them right away. */
export async function addBoards(rows: z.input<typeof addSchema>): Promise<AddBoardsResult> {
  const session = await requireSession();
  const parsed = addSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };

  const rowErrors: Record<number, string> = {};
  const domains = parsed.data.map((r, i) => {
    const d = normalizeDomain(r.website);
    if (!d) rowErrors[i] = "Enter the company website, like acme.com.";
    return d;
  });
  if (Object.keys(rowErrors).length) return { ok: false, message: "Some rows need a valid company website.", rowErrors };

  const created: string[] = [];
  let skipped = 0;
  await asUser(session.user.id, async (tx) => {
    for (const [i, row] of parsed.data.entries()) {
      const domain = domains[i]!;
      const [company] = await tx
        .insert(s.companies)
        .values({ workspaceId: session.workspaceId, name: row.companyName, domain, websiteUrl: `https://${domain}` })
        .onConflictDoUpdate({ target: [s.companies.workspaceId, s.companies.domain], set: { updatedAt: new Date() } })
        .returning({ id: s.companies.id });
      const [board] = await tx
        .insert(s.atsBoards)
        .values({
          workspaceId: session.workspaceId,
          companyId: company!.id,
          provider: row.provider,
          token: row.token,
          region: row.region,
          sourceUrl: row.sourceUrl,
        })
        .onConflictDoNothing()
        .returning({ id: s.atsBoards.id });
      if (!board) {
        skipped++;
        continue;
      }
      created.push(board.id);
      await tx.insert(s.auditLogs).values({
        workspaceId: session.workspaceId,
        userId: session.user.id,
        action: "board.created",
        entityType: "ats_board",
        entityId: board.id,
        after: { provider: row.provider, token: row.token, domain, companyName: row.companyName },
      });
    }
  });

  if (created.length) {
    await scheduleDuePolls(await adminDb(), { workspaceId: session.workspaceId, boardIds: created, force: true });
    after(() => tick({ trigger: "manual", budgetMs: 55_000 }).catch(() => undefined));
  }
  revalidatePath("/boards");
  revalidatePath("/overview");
  return { ok: true, added: created.length, skipped };
}

async function ownBoard(boardId: string) {
  const session = await requireSession();
  const id = z.uuid().parse(boardId);
  const [board] = await asUser(session.user.id, (tx) =>
    tx
      .select({ id: s.atsBoards.id, provider: s.atsBoards.provider, token: s.atsBoards.token, region: s.atsBoards.region })
      .from(s.atsBoards)
      .where(and(eq(s.atsBoards.id, id), eq(s.atsBoards.workspaceId, session.workspaceId))),
  );
  if (!board) throw new Error("Board not found.");
  return { session, board };
}

/** Live check without writing anything. */
export async function testBoard(boardId: string): Promise<{ ok: true; openPostings: number } | { ok: false; error: string }> {
  const { board } = await ownBoard(boardId);
  try {
    const result = await fetchBoard(board.provider, board.token, board.region);
    return { ok: true, openPostings: result.jobs.length };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function pollBoardNow(boardId: string): Promise<{ queued: boolean }> {
  const { session, board } = await ownBoard(boardId);
  const queued = await scheduleDuePolls(await adminDb(), { workspaceId: session.workspaceId, boardIds: [board.id], force: true });
  after(() => tick({ trigger: "manual", budgetMs: 55_000 }).catch(() => undefined));
  revalidatePath("/boards");
  return { queued: queued > 0 };
}

export async function removeBoard(boardId: string): Promise<{ ok: true }> {
  const { session, board } = await ownBoard(boardId);
  await asUser(session.user.id, async (tx) => {
    await tx.delete(s.atsBoards).where(eq(s.atsBoards.id, board.id));
    await tx.insert(s.auditLogs).values({
      workspaceId: session.workspaceId,
      userId: session.user.id,
      action: "board.deleted",
      entityType: "ats_board",
      entityId: board.id,
      before: { provider: board.provider, token: board.token },
    });
  });
  revalidatePath("/boards");
  revalidatePath("/signals");
  return { ok: true };
}
