import { load } from "cheerio";

const BLOCK = "p,div,li,ul,ol,h1,h2,h3,h4,h5,h6,tr,section,article,header,footer,blockquote";

/**
 * Converts posting HTML to plain text with paragraph breaks. Handles Greenhouse's
 * entity-escaped HTML ("&lt;p&gt;…") by decoding once before parsing.
 */
export function htmlToText(html: string | null | undefined, maxChars = 20_000): string | null {
  if (!html) return null;
  let source = html;
  if (/&lt;\/?[a-z][^&]*&gt;/i.test(source)) source = load(source, null, false).text();
  const $ = load(source, null, false);
  $("script,style,noscript,iframe").remove();
  $("br").replaceWith("\n");
  $(BLOCK).each((_, el) => {
    $(el).append("\n");
  });
  const text = $.root()
    .text()
    .replace(/ /g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, i, all) => line !== "" || (i > 0 && all[i - 1] !== ""))
    .join("\n")
    .trim();
  if (!text) return null;
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}
