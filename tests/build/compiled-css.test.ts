import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findColourViolations } from "../helpers/colors";

function walk(dir: string, ext: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, ext, out);
    else if (full.endsWith(ext)) out.push(full);
  }
  return out;
}

describe("compiled CSS (.next/static)", () => {
  const files = walk(".next/static", ".css");

  it("exists (run `pnpm build` first)", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it("contains no colour other than black, white or their color-mix", () => {
    const violations = files.flatMap((f) =>
      findColourViolations(readFileSync(f, "utf8")).map((v) => `${path.basename(f)}: ${v}`),
    );
    expect(violations).toEqual([]);
  });
});
