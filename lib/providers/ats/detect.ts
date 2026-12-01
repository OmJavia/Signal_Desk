/**
 * Careers URL → ATS provider + board token. Direct ATS URLs are matched by pattern; for a
 * company careers page the HTML is fetched once and scanned for an embedded board.
 */
import { http, type FetchLike } from "../../http.ts";
import { isAtsHost, registrableDomain } from "../../domain.ts";
import type { AtsProviderId, AtsRegion } from "./types.ts";

export type DetectedBoard = { provider: AtsProviderId; token: string; region: AtsRegion };
export type DetectResult =
  | (DetectedBoard & { ok: true; sourceUrl: string; websiteHint: string | null; via: "url" | "page" })
  | { ok: false; sourceUrl: string; error: string };

const TOKEN = "([A-Za-z0-9][A-Za-z0-9_.%-]*)";

const RULES: { provider: AtsProviderId; region: AtsRegion; re: RegExp }[] = [
  {
    provider: "greenhouse",
    region: "global",
    re: new RegExp(
      `(?:boards|job-boards)(?:\\.eu)?\\.greenhouse\\.io/embed/job_(?:board|app)\\?(?:[^"'\\s]*&)?for=${TOKEN}`,
      "i",
    ),
  },
  { provider: "greenhouse", region: "global", re: new RegExp(`boards-api(?:\\.eu)?\\.greenhouse\\.io/v1/boards/${TOKEN}`, "i") },
  {
    provider: "greenhouse",
    region: "global",
    re: new RegExp(`(?:^|//|\\b)(?:boards|job-boards)(?:\\.eu)?\\.greenhouse\\.io/(?!embed\\b)${TOKEN}`, "i"),
  },
  { provider: "lever", region: "eu", re: new RegExp(`jobs\\.eu\\.lever\\.co/${TOKEN}`, "i") },
  { provider: "lever", region: "eu", re: new RegExp(`api\\.eu\\.lever\\.co/v0/postings/${TOKEN}`, "i") },
  { provider: "lever", region: "global", re: new RegExp(`(?:^|//|\\b)jobs\\.lever\\.co/${TOKEN}`, "i") },
  { provider: "lever", region: "global", re: new RegExp(`api\\.lever\\.co/v0/postings/${TOKEN}`, "i") },
  { provider: "ashby", region: "global", re: new RegExp(`jobs\\.ashbyhq\\.com/${TOKEN}`, "i") },
  { provider: "ashby", region: "global", re: new RegExp(`api\\.ashbyhq\\.com/posting-api/job-board/${TOKEN}`, "i") },
];

function clean(token: string): string | null {
  let t = token.replace(/[.,;)]+$/, "");
  try {
    t = decodeURIComponent(t);
  } catch {
    /* keep as is */
  }
  return /^[A-Za-z0-9][A-Za-z0-9 _.-]{0,99}$/.test(t) ? t : null;
}

/** Pattern match only; no network. */
export function detectFromText(text: string): DetectedBoard | null {
  for (const rule of RULES) {
    const m = text.match(rule.re);
    const token = m?.[1] ? clean(m[1]) : null;
    if (token) return { provider: rule.provider, token, region: rule.region };
  }
  return null;
}

export function normalizeUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    // A real host has at least one dot ("nope" is not a URL, even though https://nope parses).
    const validHost = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname);
    return (url.protocol === "https:" || url.protocol === "http:") && validHost ? url : null;
  } catch {
    return null;
  }
}

export async function detectBoard(input: string, ctx: { userAgent: string; fetch?: FetchLike }): Promise<DetectResult> {
  const url = normalizeUrl(input);
  if (!url) return { ok: false, sourceUrl: input.trim(), error: "Not a valid URL." };
  const sourceUrl = url.toString();
  const host = url.hostname.toLowerCase();
  const websiteHint = isAtsHost(host) ? null : registrableDomain(host.replace(/^www\./, ""));

  const direct = detectFromText(`${host}${url.pathname}${url.search}`);
  if (direct) return { ok: true, ...direct, sourceUrl, websiteHint, via: "url" };
  if (isAtsHost(host))
    return { ok: false, sourceUrl, error: "This ATS isn't supported yet. Use a Greenhouse, Lever or Ashby URL." };

  try {
    const res = await http(
      sourceUrl,
      { headers: { "user-agent": ctx.userAgent, accept: "text/html" }, timeoutMs: 10_000, retries: 1, maxBytes: 8 * 1024 * 1024 },
      ctx.fetch,
    );
    const found = detectFromText(res.text) ?? detectFromText(res.url);
    if (found) return { ok: true, ...found, sourceUrl, websiteHint, via: "page" };
    return {
      ok: false,
      sourceUrl,
      error: "No Greenhouse, Lever or Ashby board found on this page. Paste the board URL directly (e.g. jobs.lever.co/company).",
    };
  } catch (err) {
    return { ok: false, sourceUrl, error: `Couldn't open the page: ${(err as Error).message}` };
  }
}
