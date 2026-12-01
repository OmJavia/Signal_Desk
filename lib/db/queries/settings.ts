import "server-only";
import { and, eq } from "drizzle-orm";
import { cache } from "react";
import type { Session } from "@/lib/auth/session";
import { asUser, schema as s } from "@/lib/db";

export const getSettings = cache(async (session: Session) =>
  asUser(session.user.id, async (tx) => {
    const ws = session.workspaceId;
    const [seller] = await tx
      .select()
      .from(s.sellerProfiles)
      .where(and(eq(s.sellerProfiles.workspaceId, ws), eq(s.sellerProfiles.isActive, true)))
      .limit(1);
    const [icp] = await tx
      .select()
      .from(s.icpProfiles)
      .where(and(eq(s.icpProfiles.workspaceId, ws), eq(s.icpProfiles.isActive, true)))
      .limit(1);
    const [scoring] = await tx
      .select()
      .from(s.scoringConfigs)
      .where(and(eq(s.scoringConfigs.workspaceId, ws), eq(s.scoringConfigs.isActive, true)))
      .limit(1);
    return { seller: seller ?? null, icp: icp ?? null, scoring: scoring ?? null };
  }),
);
