/**
 * SignalDesk database schema (spec §6).
 *
 * This module is pure (no `server-only`, no path aliases) so it can be imported by
 * Next.js server code, Vitest and the Node scripts in `scripts/`.
 *
 * Conventions: every workspace-scoped table has id / workspace_id / created_at / updated_at.
 * RLS policies, auth.users foreign keys and the audit-log guard live in the custom SQL
 * migration `drizzle/0002_rls.sql`, because drizzle-kit does not manage the `auth` schema.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Case-insensitive email. `citext_email` is a domain over `extensions.citext`, created in
 * 0000_extensions.sql, so the column type works regardless of the connection's search_path.
 */
const citext = customType<{ data: string }>({
  dataType: () => "citext_email",
});

const bytea = customType<{ data: Buffer }>({
  dataType: () => "bytea",
});

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true });
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const workspaceId = () =>
  uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

// ---------------------------------------------------------------- enums

export const memberRole = pgEnum("member_role", ["owner", "member"]);
export const promptStep = pgEnum("prompt_step", ["qualify", "research", "verify", "draft", "judge"]);
export const companyStatus = pgEnum("company_status", ["active", "suppressed", "archived"]);
export const atsProvider = pgEnum("ats_provider", ["greenhouse", "lever", "ashby"]);
export const atsRegion = pgEnum("ats_region", ["global", "eu"]);
export const pollStatus = pgEnum("poll_status", ["never", "ok", "error"]);
export const signalType = pgEnum("signal_type", ["hiring"]);
export const seniority = pgEnum("seniority", ["intern", "junior", "mid", "senior", "lead", "executive", "unknown"]);
export const evidenceSource = pgEnum("evidence_source", ["job_posting", "website", "user_note"]);
export const briefStatus = pgEnum("brief_status", ["draft", "verified", "needs_review"]);
export const contactSource = pgEnum("contact_source", ["manual", "csv", "provider"]);
export const contactStatus = pgEnum("contact_status", ["active", "suppressed"]);
export const suppressionReason = pgEnum("suppression_reason", ["opt_out", "bounce", "manual", "do_not_contact"]);
export const draftStatus = pgEnum("draft_status", ["pending", "approved", "edited_approved", "rejected", "delivered", "failed"]);
export const reviewAction = pgEnum("review_action", ["approve", "edit_approve", "reject", "skip"]);
export const rejectReason = pgEnum("reject_reason", ["bad_fit", "wrong_facts", "weak_copy", "no_contact", "other"]);
export const deliveryChannel = pgEnum("delivery_channel", ["gmail_draft"]);
export const outcomeType = pgEnum("outcome_type", [
  "replied_positive",
  "replied_neutral",
  "replied_negative",
  "meeting_booked",
  "no_reply",
  "bounced",
  "opted_out",
]);
export const oauthProvider = pgEnum("oauth_provider", ["google", "hubspot"]);
export const stageStatus = pgEnum("stage_status", ["queued", "started", "succeeded", "failed", "dead"]);
export const runTrigger = pgEnum("run_trigger", ["cron", "manual"]);
export const evalSuite = pgEnum("eval_suite", ["qualify", "grounding", "draft_rules", "draft_quality", "system"]);

// ---------------------------------------------------------------- workspace & settings

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: id(),
    workspaceId: workspaceId(),
    /** FK to auth.users(id) is added in 0002_rls.sql. */
    userId: uuid("user_id").notNull(),
    role: memberRole("role").notNull().default("member"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("workspace_members_ws_user_uq").on(t.workspaceId, t.userId),
    index("workspace_members_user_idx").on(t.userId),
  ],
);

export const sellerProfiles = pgTable(
  "seller_profiles",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    website: text("website"),
    offerText: text("offer_text").notNull(),
    /** User-entered only. Never generated. */
    proofPoints: text("proof_points")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    toneRules: text("tone_rules"),
    bannedPhrases: text("banned_phrases")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    postalAddress: text("postal_address").notNull(),
    senderName: text("sender_name").notNull(),
    senderTitle: text("sender_title"),
    signatureMd: text("signature_md"),
    dailyDraftCap: integer("daily_draft_cap").notNull().default(25),
    manualMinutesPerAccount: integer("manual_minutes_per_account"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("seller_profiles_one_active_uq")
      .on(t.workspaceId)
      .where(sql`${t.isActive}`),
    check("seller_profiles_postal_address_nonempty", sql`length(trim(${t.postalAddress})) > 0`),
    check("seller_profiles_daily_cap_range", sql`${t.dailyDraftCap} between 1 and 500`),
  ],
);

export type RoleFamily = { name: string; include: string[]; exclude: string[] };

export const icpProfiles = pgTable("icp_profiles", {
  id: id(),
  workspaceId: workspaceId(),
  name: text("name").notNull(),
  roleFamilies: jsonb("role_families").$type<RoleFamily[]>().notNull(),
  seniorityTargets: text("seniority_targets")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  locationsInclude: text("locations_include")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  locationsExclude: text("locations_exclude")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  companySizeMin: integer("company_size_min"),
  companySizeMax: integer("company_size_max"),
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type ScoringWeights = Record<
  "role_match" | "recency" | "role_breadth" | "seniority_fit" | "location_fit" | "size_fit",
  number
>;
export type ScoringThresholds = { draft_min_score: number; min_confidence: number };

export const scoringConfigs = pgTable(
  "scoring_configs",
  {
    id: id(),
    workspaceId: workspaceId(),
    version: integer("version").notNull(),
    weights: jsonb("weights").$type<ScoringWeights>().notNull(),
    thresholds: jsonb("thresholds").$type<ScoringThresholds>().notNull(),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("scoring_configs_ws_version_uq").on(t.workspaceId, t.version),
    uniqueIndex("scoring_configs_one_active_uq")
      .on(t.workspaceId)
      .where(sql`${t.isActive}`),
  ],
);

/**
 * Prompt files are part of the codebase, so prompt versions are global rather than
 * workspace-scoped (deviation from the §6 convention, noted in the M1 report).
 */
export const promptVersions = pgTable(
  "prompt_versions",
  {
    id: id(),
    step: promptStep("step").notNull(),
    version: text("version").notNull(),
    filePath: text("file_path").notNull(),
    checksum: text("checksum").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("prompt_versions_step_version_uq").on(t.step, t.version)],
);

// ---------------------------------------------------------------- accounts & signals

export const companies = pgTable(
  "companies",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    /** Lower-cased, without `www.`. */
    domain: text("domain").notNull(),
    websiteUrl: text("website_url"),
    hqLocation: text("hq_location"),
    sizeBand: text("size_band"),
    status: companyStatus("status").notNull().default("active"),
    /** Synthetic demo data is excluded from every metric (spec §11). */
    isDemo: boolean("is_demo").notNull().default(false),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("companies_ws_domain_uq").on(t.workspaceId, t.domain),
    check("companies_domain_normalised", sql`${t.domain} = lower(${t.domain}) and ${t.domain} not like 'www.%'`),
  ],
);

export const atsBoards = pgTable(
  "ats_boards",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    provider: atsProvider("provider").notNull(),
    token: text("token").notNull(),
    region: atsRegion("region").notNull().default("global"),
    pollIntervalHours: integer("poll_interval_hours").notNull().default(6),
    lastPolledAt: ts("last_polled_at"),
    lastStatus: pollStatus("last_status").notNull().default("never"),
    lastError: text("last_error"),
    /** The careers URL the user pasted, kept for provenance. */
    sourceUrl: text("source_url"),
    /** Open postings seen on the last successful poll. */
    lastJobCount: integer("last_job_count"),
    /** Set when a poll is queued; stops the scheduler from queueing duplicates. */
    pollEnqueuedAt: ts("poll_enqueued_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("ats_boards_provider_token_ws_uq").on(t.provider, t.token, t.workspaceId),
    index("ats_boards_last_polled_idx").on(t.lastPolledAt),
  ],
);

export const jobPostings = pgTable(
  "job_postings",
  {
    id: id(),
    workspaceId: workspaceId(),
    boardId: uuid("board_id")
      .notNull()
      .references(() => atsBoards.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    department: text("department"),
    location: text("location"),
    employmentType: text("employment_type"),
    url: text("url"),
    descriptionText: text("description_text"),
    contentHash: text("content_hash").notNull(),
    firstSeenAt: ts("first_seen_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    closedAt: ts("closed_at"),
    /** Publication date reported by the ATS; null when the provider does not give one. */
    postedAt: ts("posted_at"),
    raw: jsonb("raw"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("job_postings_board_external_uq").on(t.boardId, t.externalId),
    index("job_postings_first_seen_idx").on(t.firstSeenAt.desc()),
  ],
);

export const signals = pgTable(
  "signals",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    postingId: uuid("posting_id")
      .notNull()
      .references(() => jobPostings.id, { onDelete: "cascade" }),
    type: signalType("type").notNull().default("hiring"),
    detectedAt: ts("detected_at").notNull().defaultNow(),
    strength: numeric("strength", { precision: 4, scale: 3 }),
    /** ICP role family whose keywords matched the title in the prefilter (before the LLM). */
    prefilterFamily: text("prefilter_family"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("signals_posting_type_uq").on(t.postingId, t.type),
    index("signals_company_detected_idx").on(t.companyId, t.detectedAt.desc()),
  ],
);

export const llmCalls = pgTable(
  "llm_calls",
  {
    id: id(),
    workspaceId: workspaceId(),
    step: promptStep("step").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 5 }),
    latencyMs: integer("latency_ms"),
    success: boolean("success").notNull(),
    errorCode: text("error_code"),
    requestHash: text("request_hash").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("llm_calls_step_created_idx").on(t.step, t.createdAt)],
);

export const qualifications = pgTable(
  "qualifications",
  {
    id: id(),
    workspaceId: workspaceId(),
    postingId: uuid("posting_id")
      .notNull()
      .references(() => jobPostings.id, { onDelete: "cascade" }),
    roleFamily: text("role_family").notNull(),
    seniority: seniority("seniority").notNull(),
    isMatch: boolean("is_match").notNull(),
    reason: text("reason").notNull(),
    confidence: numeric("confidence", { precision: 4, scale: 3 }).notNull(),
    promptVersion: text("prompt_version").notNull(),
    llmCallId: uuid("llm_call_id").references(() => llmCalls.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("qualifications_posting_prompt_uq").on(t.postingId, t.promptVersion)],
);

// ---------------------------------------------------------------- evidence & AI outputs

export const evidence = pgTable(
  "evidence",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    sourceType: evidenceSource("source_type").notNull(),
    sourceUrl: text("source_url"),
    postingId: uuid("posting_id").references(() => jobPostings.id, { onDelete: "cascade" }),
    excerpt: text("excerpt").notNull(),
    retrievedAt: ts("retrieved_at").notNull().defaultNow(),
    contentHash: text("content_hash").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("evidence_company_hash_uq").on(t.companyId, t.contentHash)],
);

export const researchBriefs = pgTable(
  "research_briefs",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    brief: jsonb("brief").notNull(),
    evidenceHash: text("evidence_hash").notNull(),
    promptVersion: text("prompt_version").notNull(),
    model: text("model").notNull(),
    llmCallId: uuid("llm_call_id").references(() => llmCalls.id, { onDelete: "set null" }),
    status: briefStatus("status").notNull().default("draft"),
    unsupportedClaims: integer("unsupported_claims").notNull().default(0),
    totalClaims: integer("total_claims").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("research_briefs_company_created_idx").on(t.companyId, t.createdAt.desc())],
);

export const claimVerdicts = pgTable(
  "claim_verdicts",
  {
    id: id(),
    workspaceId: workspaceId(),
    briefId: uuid("brief_id")
      .notNull()
      .references(() => researchBriefs.id, { onDelete: "cascade" }),
    claimIndex: integer("claim_index").notNull(),
    evidenceId: uuid("evidence_id").references(() => evidence.id, { onDelete: "set null" }),
    supported: boolean("supported").notNull(),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("claim_verdicts_brief_claim_uq").on(t.briefId, t.claimIndex)],
);

export const scores = pgTable(
  "scores",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    scoringConfigVersion: integer("scoring_config_version").notNull(),
    fitScore: integer("fit_score").notNull(),
    confidence: numeric("confidence", { precision: 4, scale: 3 }).notNull(),
    breakdown: jsonb("breakdown").notNull(),
    missing: jsonb("missing").notNull(),
    disqualified: boolean("disqualified").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("scores_company_created_idx").on(t.companyId, t.createdAt.desc()),
    check("scores_fit_range", sql`${t.fitScore} between 0 and 100`),
  ],
);

export const scoreOverrides = pgTable("score_overrides", {
  id: id(),
  workspaceId: workspaceId(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" }),
  oldScore: integer("old_score").notNull(),
  newScore: integer("new_score").notNull(),
  reason: text("reason").notNull(),
  userId: uuid("user_id").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------- outreach & outcomes

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    title: text("title"),
    email: citext("email"),
    source: contactSource("source").notNull().default("manual"),
    providerName: text("provider_name"),
    verifiedAt: ts("verified_at"),
    status: contactStatus("status").notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("contacts_ws_email_uq")
      .on(t.workspaceId, t.email)
      .where(sql`${t.email} is not null`),
  ],
);

export const suppressions = pgTable(
  "suppressions",
  {
    id: id(),
    workspaceId: workspaceId(),
    email: citext("email"),
    domain: text("domain"),
    reason: suppressionReason("reason").notNull(),
    source: text("source"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("suppressions_ws_email_uq")
      .on(t.workspaceId, t.email)
      .where(sql`${t.email} is not null`),
    uniqueIndex("suppressions_ws_domain_uq")
      .on(t.workspaceId, t.domain)
      .where(sql`${t.domain} is not null`),
    check("suppressions_email_or_domain", sql`num_nonnulls(${t.email}, ${t.domain}) = 1`),
  ],
);

export type RuleCheck = { id: string; passed: boolean; detail: string };

export const drafts = pgTable(
  "drafts",
  {
    id: id(),
    workspaceId: workspaceId(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    briefId: uuid("brief_id")
      .notNull()
      .references(() => researchBriefs.id, { onDelete: "cascade" }),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    evidenceIds: uuid("evidence_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    ruleChecks: jsonb("rule_checks").$type<RuleCheck[]>().notNull(),
    promptVersion: text("prompt_version").notNull(),
    model: text("model").notNull(),
    llmCallId: uuid("llm_call_id").references(() => llmCalls.id, { onDelete: "set null" }),
    status: draftStatus("status").notNull().default("pending"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("drafts_status_created_idx").on(t.status, t.createdAt)],
);

export const reviews = pgTable("reviews", {
  id: id(),
  workspaceId: workspaceId(),
  draftId: uuid("draft_id")
    .notNull()
    .references(() => drafts.id, { onDelete: "cascade" }),
  action: reviewAction("action").notNull(),
  editedSubject: text("edited_subject"),
  editedBody: text("edited_body"),
  editDistance: integer("edit_distance"),
  rejectReason: rejectReason("reject_reason"),
  note: text("note"),
  userId: uuid("user_id").notNull(),
  reviewMs: integer("review_ms"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const deliveries = pgTable("deliveries", {
  id: id(),
  workspaceId: workspaceId(),
  draftId: uuid("draft_id")
    .notNull()
    .unique("deliveries_draft_uq")
    .references(() => drafts.id, { onDelete: "cascade" }),
  channel: deliveryChannel("channel").notNull().default("gmail_draft"),
  externalId: text("external_id"),
  deliveredAt: ts("delivered_at"),
  error: text("error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const outcomes = pgTable(
  "outcomes",
  {
    id: id(),
    workspaceId: workspaceId(),
    draftId: uuid("draft_id")
      .notNull()
      .references(() => drafts.id, { onDelete: "cascade" }),
    type: outcomeType("type").notNull(),
    occurredAt: ts("occurred_at").notNull().defaultNow(),
    recordedBy: uuid("recorded_by"),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("outcomes_type_occurred_idx").on(t.type, t.occurredAt)],
);

export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    id: id(),
    workspaceId: workspaceId(),
    provider: oauthProvider("provider").notNull(),
    /** AES-256-GCM ciphertext (iv | tag | data). Never stored in plain text. */
    encryptedRefreshToken: bytea("encrypted_refresh_token").notNull(),
    scopes: text("scopes")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    accountEmail: text("account_email"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("oauth_tokens_ws_provider_uq").on(t.workspaceId, t.provider)],
);

// ---------------------------------------------------------------- operations & audit

export const stageEvents = pgTable(
  "stage_events",
  {
    id: id(),
    workspaceId: workspaceId(),
    stage: text("stage").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    status: stageStatus("status").notNull(),
    attempt: integer("attempt").notNull().default(1),
    durationMs: integer("duration_ms"),
    error: text("error"),
    /** Stage idempotency key (spec §4). A key can succeed only once. */
    idempotencyKey: text("idempotency_key"),
    runId: uuid("run_id").references(() => pipelineRuns.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("stage_events_stage_created_idx").on(t.stage, t.createdAt),
    uniqueIndex("stage_events_succeeded_key_uq")
      .on(t.stage, t.idempotencyKey)
      .where(sql`${t.status} = 'succeeded' and ${t.idempotencyKey} is not null`),
  ],
);

export const pipelineRuns = pgTable("pipeline_runs", {
  id: id(),
  workspaceId: workspaceId(),
  trigger: runTrigger("trigger").notNull(),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
  counts: jsonb("counts").$type<Record<string, number>>().notNull().default({}),
  costUsd: numeric("cost_usd", { precision: 10, scale: 5 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const evalCases = pgTable("eval_cases", {
  id: id(),
  workspaceId: workspaceId(),
  suite: evalSuite("suite").notNull(),
  inputRef: jsonb("input_ref").notNull(),
  label: jsonb("label"),
  labelledBy: uuid("labelled_by"),
  labelledAt: ts("labelled_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const evalRuns = pgTable("eval_runs", {
  id: id(),
  workspaceId: workspaceId(),
  suite: evalSuite("suite").notNull(),
  promptVersion: text("prompt_version").notNull(),
  model: text("model").notNull(),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
  metrics: jsonb("metrics"),
  costUsd: numeric("cost_usd", { precision: 10, scale: 5 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const evalResults = pgTable(
  "eval_results",
  {
    id: id(),
    workspaceId: workspaceId(),
    runId: uuid("run_id")
      .notNull()
      .references(() => evalRuns.id, { onDelete: "cascade" }),
    caseId: uuid("case_id")
      .notNull()
      .references(() => evalCases.id, { onDelete: "cascade" }),
    output: jsonb("output"),
    pass: boolean("pass"),
    scores: jsonb("scores"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("eval_results_run_case_uq").on(t.runId, t.caseId)],
);

/**
 * System table (not workspace-scoped): one row per worker tick. Used for rate limiting the
 * worker endpoint and for the Runs screen. RLS is enabled with no policies.
 */
export const workerTicks = pgTable(
  "worker_ticks",
  {
    id: id(),
    trigger: runTrigger("trigger").notNull(),
    startedAt: ts("started_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
    processed: jsonb("processed").$type<Record<string, number>>().notNull().default({}),
    error: text("error"),
  },
  (t) => [index("worker_ticks_started_idx").on(t.startedAt.desc())],
);

/** Append-only: a trigger in 0002_rls.sql rejects UPDATE and DELETE for every role. */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    workspaceId: workspaceId(),
    userId: uuid("user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("audit_logs_ws_created_idx").on(t.workspaceId, t.createdAt.desc())],
);
