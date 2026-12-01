import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Spec §10: no secret may reach a client bundle. Scans every file served to browsers. */
const SECRET_KEYS = [
  "DATABASE_URL",
  "SESSION_SECRET",
  "SUPABASE_SECRET_KEY",
  "WORKER_HMAC_SECRET",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "GOOGLE_CLIENT_SECRET",
  "TOKEN_ENCRYPTION_KEY",
  "HUBSPOT_ACCESS_TOKEN",
];

function loadEnvFile(file: string): Record<string, string> {
  try {
    return Object.fromEntries(
      readFileSync(file, "utf8")
        .split("\n")
        .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => !!m)
        .map((m) => [m[1]!, m[2]!.trim()]),
    );
  } catch {
    return {};
  }
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

describe("client bundle", () => {
  const files = walk(".next/static").filter((f) => /\.(js|css|json|txt|html)$/.test(f));
  const env = { ...loadEnvFile(".env.local"), ...process.env };
  const secrets = SECRET_KEYS.map((k) => [k, env[k]] as const).filter(([, v]) => typeof v === "string" && v.length >= 12);

  it("was built", () => expect(files.length).toBeGreaterThan(0));

  it("contains no secret values", () => {
    const leaks: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const [key, value] of secrets) if (text.includes(value!)) leaks.push(`${key} in ${file}`);
      if (/sb_secret_[A-Za-z0-9_-]{10,}/.test(text)) leaks.push(`sb_secret_* in ${file}`);
      if (/postgres(ql)?:\/\/[^"'\s]+:[^"'\s]+@/.test(text)) leaks.push(`postgres URL with password in ${file}`);
    }
    expect(leaks).toEqual([]);
  });
});
