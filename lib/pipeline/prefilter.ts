/**
 * Role-family keyword prefilter (spec §4 detect_signals). Cheap and deterministic: it only
 * decides which postings are worth sending to the LLM qualifier, never the final verdict.
 */
import type { RoleFamily } from "../db/core/schema.ts";

/** Postings older than the scoring window can't affect role_match or recency (spec §8). */
export const SIGNAL_MAX_AGE_DAYS = 45;

const normalise = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim()} `;

function contains(haystack: string, keyword: string): boolean {
  const k = normalise(keyword);
  return k.trim().length > 0 && haystack.includes(k);
}

/** Returns the first ICP role family whose include keywords match and exclude keywords don't. */
export function matchRoleFamily(title: string, families: RoleFamily[]): string | null {
  const t = normalise(title);
  for (const f of families) {
    if (f.exclude.some((k) => contains(t, k))) continue;
    if (f.include.some((k) => contains(t, k))) return f.name;
  }
  return null;
}

export function isRecentEnough(postedAt: Date | null, now: Date): boolean {
  if (!postedAt) return true;
  return now.getTime() - postedAt.getTime() <= SIGNAL_MAX_AGE_DAYS * 86_400_000;
}
