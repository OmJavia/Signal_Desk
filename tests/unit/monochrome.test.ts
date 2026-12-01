import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findColourViolations } from "../helpers/colors";

describe("colour checker", () => {
  it("accepts black, white, alpha variants and color-mix over tokens", () => {
    const css = `a{color:#000;background:#fff;border-color:#0000001a}b{color:oklch(0 0 0);fill:oklch(1 0 0 / .5)}
      c{color:rgb(255 255 255 / 0.1);background:color-mix(in oklch, var(--ink) 12%, var(--paper))}
      d{color:transparent;outline-color:currentColor;box-shadow:0 1px 2px rgb(0 0 0 / 0.1)}
      @supports (color: color-mix(in lab, red, red)) { e{color:color-mix(in oklab, var(--color-black) 50%, transparent)} }`;
    expect(findColourViolations(css)).toEqual([]);
  });

  it("flags hues, literal greys and named colours", () => {
    const css = `a{color:#ff0000}b{color:oklch(0.5 0 0)}c{color:oklch(0.6 0.2 250)}d{color:red}e{color:rgb(10 10 10)}f{color:hsl(210 50% 50%)}`;
    expect(findColourViolations(css).sort()).toEqual(
      ["#ff0000", "hsl(210 50% 50%)", "oklch(0.5 0 0)", "oklch(0.6 0.2 250)", "red", "rgb(10 10 10)"].sort(),
    );
  });
});

describe("design tokens (app/globals.css)", () => {
  const css = readFileSync("app/globals.css", "utf8");

  it("contain no colour other than black, white or their color-mix", () => {
    expect(findColourViolations(css)).toEqual([]);
  });

  it("define every shadcn token for both themes", () => {
    const tokens = [
      "background",
      "foreground",
      "primary",
      "muted-foreground",
      "border",
      "ring",
      "sidebar",
      "sidebar-primary",
      "chart-1",
    ];
    const root = css.slice(css.indexOf(":root {"), css.indexOf(".dark {"));
    const dark = css.slice(css.indexOf(".dark {"));
    for (const t of tokens) {
      expect(root, `:root --${t}`).toContain(`--${t}:`);
      expect(dark, `.dark --${t}`).toContain(`--${t}:`);
    }
  });
});
