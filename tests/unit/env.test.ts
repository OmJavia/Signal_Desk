import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env-core";

const SECRET = "x".repeat(40);

describe("parseEnv", () => {
  it("accepts a minimal local config", () => {
    const env = parseEnv({
      DATABASE_URL: "pglite://.data/pglite",
      SESSION_SECRET: SECRET,
    });
    expect(env.mode).toBe("local");
    expect(env.APP_URL).toBe("http://localhost:3000");
    expect(env.MODEL_SMALL).toBeTruthy();
  });

  it("requires SESSION_SECRET in local mode", () => {
    expect(() => parseEnv({ DATABASE_URL: "pglite://memory" })).toThrow(/SESSION_SECRET/);
  });

  it("refuses the embedded database on Vercel", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: "pglite://memory",
        SESSION_SECRET: SECRET,
        VERCEL: "1",
      }),
    ).toThrow(/local development only/);
  });

  it("requires Supabase settings and an allowlist in Supabase mode", () => {
    expect(() => parseEnv({ DATABASE_URL: "postgresql://u:p@h:6543/postgres" })).toThrow(
      /SUPABASE_URL[\s\S]*SUPABASE_PUBLISHABLE_KEY[\s\S]*ALLOWED_EMAILS/,
    );
  });

  it("parses the email allowlist", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://u:p@h:6543/postgres",
      SUPABASE_URL: "https://abc.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abcdefghijklmnop",
      ALLOWED_EMAILS: " Om@Example.com, b@c.io ,",
    });
    expect(env.mode).toBe("supabase");
    expect(env.allowedEmails).toEqual(["om@example.com", "b@c.io"]);
  });

  it("treats empty strings as unset and validates formats", () => {
    expect(() => parseEnv({ DATABASE_URL: "mysql://x", SESSION_SECRET: SECRET })).toThrow(/DATABASE_URL/);
    expect(() =>
      parseEnv({
        DATABASE_URL: "pglite://memory",
        SESSION_SECRET: SECRET,
        TOKEN_ENCRYPTION_KEY: "short",
      }),
    ).toThrow(/32 bytes/);
    expect(
      parseEnv({
        DATABASE_URL: "pglite://memory",
        SESSION_SECRET: SECRET,
        ANTHROPIC_API_KEY: "",
      }).ANTHROPIC_API_KEY,
    ).toBeUndefined();
  });
});
