/**
 * Environment validation (spec §5). Imported by instrumentation.ts so a bad config
 * fails at boot, not on the first request.
 *
 * Two runtime modes, chosen by DATABASE_URL:
 *   - local:    pglite://…  embedded Postgres + dev sign-in (never allowed on Vercel)
 *   - supabase: postgres://… Supabase Postgres + magic-link auth
 *
 * Variables for later milestones are optional here and checked by the feature that
 * needs them, so M1 boots without Gmail, LLM or HubSpot keys.
 */
import { z } from "zod";

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(emptyToUndefined, schema.optional());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    VERCEL: optional(z.string()),
    APP_URL: z.url().default("http://localhost:3000"),

    DATABASE_URL: z
      .string()
      .refine((v) => /^(postgres|postgresql|pglite):\/\//.test(v), "must start with postgres://, postgresql:// or pglite://"),

    SUPABASE_URL: optional(z.url()),
    SUPABASE_PUBLISHABLE_KEY: optional(z.string().min(20)),
    SUPABASE_SECRET_KEY: optional(z.string().min(20)),
    /** Comma-separated list of emails allowed to sign in (supabase mode). */
    ALLOWED_EMAILS: optional(z.string()),

    /** Signs the local dev-session cookie. */
    SESSION_SECRET: optional(z.string().min(32, "must be at least 32 characters")),
    WORKER_HMAC_SECRET: optional(z.string().min(32, "must be at least 32 characters")),

    LLM_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["anthropic", "openai"]).default("anthropic")),
    ANTHROPIC_API_KEY: optional(z.string()),
    OPENAI_API_KEY: optional(z.string()),
    MODEL_SMALL: z.preprocess(emptyToUndefined, z.string().default("claude-haiku-5-5")),
    MODEL_LARGE: z.preprocess(emptyToUndefined, z.string().default("claude-sonnet-5-5")),

    GOOGLE_CLIENT_ID: optional(z.string()),
    GOOGLE_CLIENT_SECRET: optional(z.string()),
    GOOGLE_REDIRECT_URI: optional(z.url()),
    /** 32 random bytes, base64. Encrypts OAuth refresh tokens (AES-256-GCM). */
    TOKEN_ENCRYPTION_KEY: optional(
      z.string().refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded"),
    ),
    HUBSPOT_ACCESS_TOKEN: optional(z.string()),
    CRAWLER_CONTACT_EMAIL: optional(z.email()),
  })
  .superRefine((env, ctx) => {
    const local = env.DATABASE_URL.startsWith("pglite://");
    if (local) {
      if (env.VERCEL)
        ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "pglite:// is for local development only" });
      if (!env.SESSION_SECRET) ctx.addIssue({ code: "custom", path: ["SESSION_SECRET"], message: "required in local mode" });
    } else {
      for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "ALLOWED_EMAILS"] as const) {
        if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "required when DATABASE_URL points at Supabase" });
      }
    }
  });

export type Env = z.infer<typeof envSchema> & { mode: "local" | "supabase"; allowedEmails: string[] };

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`Invalid environment. Fix these in .env.local (see .env.example):\n${lines.join("\n")}`);
  }
  const env = result.data;
  return {
    ...env,
    mode: env.DATABASE_URL.startsWith("pglite://") ? "local" : "supabase",
    allowedEmails: (env.ALLOWED_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  };
}
