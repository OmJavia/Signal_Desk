/** Exact metric definitions (spec §11). Values are computed from SQL views in Milestone 5. */
export const METRIC_DEFINITIONS = [
  { name: "Qualification rate", numerator: "Signals with is_match = true", denominator: "Signals qualified" },
  { name: "Research coverage", numerator: "Companies with a verified brief", denominator: "Companies with ≥1 matching signal" },
  { name: "Grounding rate", numerator: "Supported claims", denominator: "Total claims (latest brief per company)" },
  { name: "Approval rate", numerator: "Approved + edited_approved", denominator: "Reviewed drafts" },
  { name: "Approve-without-edit rate", numerator: "Approved", denominator: "Approved + edited_approved" },
  { name: "Mean edit distance", numerator: "Σ Levenshtein(original, edited body)", denominator: "Edited_approved drafts" },
  { name: "Reply rate", numerator: "Drafts with any replied_* outcome", denominator: "Delivered drafts older than 7 days" },
  { name: "Positive reply rate", numerator: "replied_positive", denominator: "Delivered drafts older than 7 days" },
  { name: "Meeting rate", numerator: "meeting_booked", denominator: "Delivered drafts older than 14 days" },
  { name: "Signal-to-email time (median)", numerator: "delivered_at − signal.detected_at", denominator: "Delivered drafts" },
  { name: "Review time per account (median)", numerator: "reviews.review_ms", denominator: "Reviews" },
  { name: "Time saved per account", numerator: "Manual minutes − median review time", denominator: "n/a" },
  {
    name: "LLM cost per researched account",
    numerator: "Σ cost of qualify + research + verify calls",
    denominator: "Researched companies",
  },
] as const;
