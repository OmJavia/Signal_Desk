/**
 * Default configuration from the spec (§7, §8). These are settings, not company facts:
 * the user can change all of them in Settings.
 */
import type { RoleFamily, ScoringThresholds, ScoringWeights } from "./schema.ts";

export const DEFAULT_ROLE_FAMILIES: RoleFamily[] = [
  {
    name: "engineering",
    include: [
      "engineer",
      "developer",
      "sre",
      "devops",
      "platform",
      "infrastructure",
      "backend",
      "frontend",
      "full stack",
      "full-stack",
      "machine learning",
      "data engineer",
    ],
    exclude: ["sales engineer", "solutions engineer"],
  },
  {
    name: "product",
    include: ["product manager", "product owner", "product designer", "head of product", "product lead"],
    exclude: ["product marketing"],
  },
  {
    name: "gtm",
    include: [
      "account executive",
      "sdr",
      "bdr",
      "sales development",
      "business development",
      "growth",
      "revops",
      "revenue operations",
      "gtm",
      "go-to-market",
      "customer success",
      "product marketing",
      "solutions engineer",
    ],
    exclude: [],
  },
];

export const DEFAULT_SENIORITY_TARGETS = ["mid", "senior", "lead"];

export const DEFAULT_WEIGHTS: ScoringWeights = {
  role_match: 30,
  recency: 20,
  role_breadth: 15,
  seniority_fit: 15,
  location_fit: 10,
  size_fit: 10,
};

export const DEFAULT_THRESHOLDS: ScoringThresholds = { draft_min_score: 60, min_confidence: 0.5 };

export const DEFAULT_BANNED_PHRASES = [
  "I hope this email finds you well",
  "thrilled",
  "game-changer",
  "in today's fast-paced world",
  "synergy",
  "leverage",
  "revolutionise",
  "cutting-edge",
  "quick call",
  "touch base",
  "circle back",
];

export const OPT_OUT_LINE = "If this isn't relevant, reply 'no' and I won't contact you again.";

/** Fixed id for the local-only development user (never used against Supabase). */
export const DEV_USER = { id: "00000000-0000-4000-8000-000000000001", email: "dev@signaldesk.local" } as const;
