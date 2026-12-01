/**
 * Spec §10: the system never sends email. Fails if any source file calls a Gmail send
 * endpoint. Runs in `pnpm test`, so it blocks the build pipeline.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["app", "lib", "components", "scripts", "proxy.ts", "instrumentation.ts"];
const FORBIDDEN = [/drafts\s*\.\s*send\b/, /messages\s*\.\s*send\b/, /\/drafts\/send\b/, /\/messages\/send\b/, /gmail\.send\b/];

function files(p: string, out: string[] = []): string[] {
  if (!statSync(p, { throwIfNoEntry: false })) return out;
  if (statSync(p).isFile()) return /\.(ts|tsx|mts|js|mjs)$/.test(p) ? [...out, p] : out;
  for (const name of readdirSync(p)) files(path.join(p, name), out);
  return out;
}

describe("no-send guarantee", () => {
  it("source tree contains no Gmail send calls", () => {
    const hits = ROOTS.flatMap((r) => files(r)).flatMap((f) => {
      const text = readFileSync(f, "utf8");
      return FORBIDDEN.filter((re) => re.test(text)).map((re) => `${f}: ${re}`);
    });
    expect(hits).toEqual([]);
  });
});
