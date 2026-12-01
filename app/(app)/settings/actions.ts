"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { requireSession } from "@/lib/auth/session";
import { adminDb, asUser, schema as s } from "@/lib/db";
import { sellerFormSchema, toSellerRecord, type SellerFormValues } from "@/lib/validation/seller";
import { icpFormSchema, toIcpRecord, type IcpFormValues } from "@/lib/validation/icp";
import * as detectSignals from "@/lib/pipeline/detect-signals";

export type SaveResult =
  { ok: true } | { ok: false; message: string; fieldErrors?: Partial<Record<keyof SellerFormValues, string>> };

export async function saveSellerProfile(input: SellerFormValues): Promise<SaveResult> {
  const session = await requireSession();
  const parsed = sellerFormSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<keyof SellerFormValues, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof SellerFormValues;
      fieldErrors[key] ??= issue.message;
    }
    return { ok: false, message: "Some fields need attention.", fieldErrors };
  }
  const record = toSellerRecord(parsed.data);
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  await asUser(session.user.id, async (tx) => {
    const ws = session.workspaceId;
    const [existing] = await tx
      .select()
      .from(s.sellerProfiles)
      .where(and(eq(s.sellerProfiles.workspaceId, ws), eq(s.sellerProfiles.isActive, true)))
      .limit(1);

    let entityId: string;
    if (existing) {
      await tx
        .update(s.sellerProfiles)
        .set({ ...record, updatedAt: new Date() })
        .where(eq(s.sellerProfiles.id, existing.id));
      entityId = existing.id;
    } else {
      const [created] = await tx
        .insert(s.sellerProfiles)
        .values({ ...record, workspaceId: ws })
        .returning({ id: s.sellerProfiles.id });
      entityId = created!.id;
    }
    await tx.insert(s.auditLogs).values({
      workspaceId: ws,
      userId: session.user.id,
      action: existing ? "settings.seller_profile_updated" : "settings.seller_profile_created",
      entityType: "seller_profile",
      entityId,
      before: existing ? toAuditShape(existing) : null,
      after: record,
      ip,
    });
  });

  revalidatePath("/settings");
  revalidatePath("/overview");
  return { ok: true };
}

function toAuditShape(row: typeof s.sellerProfiles.$inferSelect) {
  const { id: _id, workspaceId: _ws, createdAt: _c, updatedAt: _u, ...rest } = row;
  return rest;
}

export type SaveIcpResult = { ok: true; newSignals: number } | { ok: false; message: string };

/** Saves the ICP and re-checks open postings that have no signal yet against the new keywords. */
export async function saveIcp(input: IcpFormValues): Promise<SaveIcpResult> {
  const session = await requireSession();
  const parsed = icpFormSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Some fields need attention." };
  const record = toIcpRecord(parsed.data);

  await asUser(session.user.id, async (tx) => {
    const ws = session.workspaceId;
    const [existing] = await tx
      .select()
      .from(s.icpProfiles)
      .where(and(eq(s.icpProfiles.workspaceId, ws), eq(s.icpProfiles.isActive, true)))
      .limit(1);
    if (existing) {
      await tx
        .update(s.icpProfiles)
        .set({ ...record, updatedAt: new Date() })
        .where(eq(s.icpProfiles.id, existing.id));
    } else {
      await tx.insert(s.icpProfiles).values({ ...record, workspaceId: ws, name: "Default ICP" });
    }
    await tx.insert(s.auditLogs).values({
      workspaceId: ws,
      userId: session.user.id,
      action: "settings.icp_updated",
      entityType: "icp_profile",
      entityId: existing?.id ?? null,
      before: existing
        ? {
            roleFamilies: existing.roleFamilies,
            seniorityTargets: existing.seniorityTargets,
            locationsInclude: existing.locationsInclude,
            locationsExclude: existing.locationsExclude,
            companySizeMin: existing.companySizeMin,
            companySizeMax: existing.companySizeMax,
          }
        : null,
      after: record,
    });
  });

  // Signal detection writes to the qualify queue, so it runs on the owner connection
  // (after the session check above), scoped to this workspace.
  const db = await adminDb();
  const candidates = await db
    .select({ id: s.jobPostings.id })
    .from(s.jobPostings)
    .where(
      and(
        eq(s.jobPostings.workspaceId, session.workspaceId),
        sql`${s.jobPostings.closedAt} is null`,
        sql`not exists (select 1 from signals g where g.posting_id = ${s.jobPostings.id})`,
      ),
    );
  let newSignals = 0;
  for (let i = 0; i < candidates.length; i += 500) {
    const r = await detectSignals.run(
      { workspaceId: session.workspaceId, postingIds: candidates.slice(i, i + 500).map((c) => c.id) },
      { db },
    );
    newSignals += r.created;
  }

  revalidatePath("/settings");
  revalidatePath("/signals");
  return { ok: true, newSignals };
}
