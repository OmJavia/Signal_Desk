/**
 * Finds every colour literal in a stylesheet and reports those that are not pure black
 * or white (optionally with alpha). Greys must be produced with color-mix() over the
 * --ink / --paper tokens, so a literal grey also counts as a violation.
 */
const NAMED =
  "aliceblue antiquewhite aqua aquamarine azure beige bisque blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat whitesmoke yellow yellowgreen".split(
    " ",
  );
const NAMED_SET = new Set(NAMED);

const num = (s: string) => {
  const t = s.trim();
  if (t === "none") return 0;
  return t.endsWith("%") ? Number.parseFloat(t) / 100 : Number.parseFloat(t);
};

function channels(inner: string): string[] {
  return inner.split("/")[0]!.replace(/,/g, " ").trim().split(/\s+/).filter(Boolean);
}

const isExtreme = (v: number, max = 1) => Math.abs(v) < 1e-6 || Math.abs(v - max) < 1e-6;

export function isMonochrome(fn: string, inner: string): boolean {
  const c = channels(inner);
  switch (fn) {
    case "oklch":
    case "lch": {
      const [l, ch] = [num(c[0] ?? "0"), num(c[1] ?? "0")];
      const max = fn === "lch" && !c[0]?.endsWith("%") ? 100 : 1;
      return Math.abs(ch) < 1e-6 && isExtreme(l, max);
    }
    case "oklab":
    case "lab": {
      const [l, a, b] = c.map(num) as [number, number, number];
      const max = fn === "lab" && !c[0]?.endsWith("%") ? 100 : 1;
      return Math.abs(a) < 1e-6 && Math.abs(b) < 1e-6 && isExtreme(l, max);
    }
    case "rgb":
    case "rgba": {
      const vals = c.slice(0, 3).map((v) => (v.endsWith("%") ? num(v) * 255 : Number.parseFloat(v)));
      return vals.every((v) => v === 0) || vals.every((v) => v === 255);
    }
    case "hsl":
    case "hsla":
      return isExtreme(num(c[2] ?? "0"));
    case "hwb": {
      const [w, b] = [num(c[1] ?? "0"), num(c[2] ?? "0")];
      return (isExtreme(w) && isExtreme(b) && w + b >= 1) || (w === 1 && b === 0) || (w === 0 && b === 1);
    }
    case "color":
      return false;
    default:
      return false;
  }
}

export function findColourViolations(css: string): string[] {
  // Feature queries (Tailwind emits `@supports (color: color-mix(in lab, red, red))`) are
  // capability checks, never rendered.
  const text = css.replace(/@supports[^{]*\{/g, "{").replace(/\/\*[\s\S]*?\*\//g, "");
  const violations = new Set<string>();

  for (const m of text.matchAll(/#([0-9a-fA-F]{3,8})\b/g)) {
    const hex = m[1]!.toLowerCase();
    if (![3, 4, 6, 8].includes(hex.length)) continue;
    const rgb = hex.length <= 4 ? hex.slice(0, 3) : hex.slice(0, 6);
    if (!/^(0+|f+)$/.test(rgb)) violations.add(`#${hex}`);
  }

  for (const m of text.matchAll(/\b(oklch|oklab|lch|lab|rgba?|hsla?|hwb|color)\(([^()]*)\)/gi)) {
    const fn = m[1]!.toLowerCase();
    if (/var\(|calc\(|from\b/.test(m[2]!)) continue;
    if (!isMonochrome(fn, m[2]!)) violations.add(m[0]);
  }

  for (const m of text.matchAll(/:\s*([^;{}]+)[;}]/g)) {
    for (const token of m[1]!.toLowerCase().split(/[\s,()/]+/)) {
      if (NAMED_SET.has(token)) violations.add(token);
    }
  }
  return [...violations];
}
