/**
 * Domain helpers. `registrableDomain` uses a small list of common two-level public
 * suffixes rather than the full Public Suffix List, so results are shown to the user as
 * a suggestion they can edit, never applied silently.
 */
const TWO_LEVEL_SUFFIXES = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "com.au",
  "net.au",
  "org.au",
  "co.nz",
  "co.in",
  "net.in",
  "co.jp",
  "com.br",
  "com.mx",
  "com.sg",
  "com.hk",
  "co.za",
  "com.tr",
  "co.il",
  "co.kr",
  "com.cn",
  "com.ar",
  "com.co",
]);

/** Hosts that belong to an ATS or job site, never to the hiring company. */
const ATS_HOSTS =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkdayjobs\.com|linkedin\.com|indeed\.com)$/;

export function isAtsHost(host: string): boolean {
  return ATS_HOSTS.test(host.toLowerCase());
}

export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length <= 2) return labels.join(".");
  const lastTwo = labels.slice(-2).join(".");
  return TWO_LEVEL_SUFFIXES.has(lastTwo) ? labels.slice(-3).join(".") : lastTwo;
}

/** "https://www.Example.com/about" → "example.com". Returns null for invalid input. */
export function normalizeDomain(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const url = new URL(/^[a-z]+:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, "");
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
    return host;
  } catch {
    return null;
  }
}

/** Suggests a company domain from the hosts its job links point at, skipping ATS hosts. */
export function suggestDomain(hosts: string[]): string | null {
  for (const h of hosts) if (!isAtsHost(h)) return registrableDomain(h.replace(/^www\./, ""));
  return null;
}
