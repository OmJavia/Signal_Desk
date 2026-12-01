import { ashby } from "./ashby.ts";
import { greenhouse } from "./greenhouse.ts";
import { lever } from "./lever.ts";
import type { AtsProvider, AtsProviderId } from "./types.ts";

export const ATS_PROVIDERS: Record<AtsProviderId, AtsProvider> = { greenhouse, lever, ashby };

export function getProvider(id: AtsProviderId): AtsProvider {
  return ATS_PROVIDERS[id];
}

/** Public URL a human can open for a board. */
export function boardUrl(provider: AtsProviderId, token: string, region: "global" | "eu"): string {
  const t = encodeURIComponent(token);
  if (provider === "greenhouse") return `https://job-boards.greenhouse.io/${t}`;
  if (provider === "lever") return region === "eu" ? `https://jobs.eu.lever.co/${t}` : `https://jobs.lever.co/${t}`;
  return `https://jobs.ashbyhq.com/${t}`;
}

/** Identifies the crawler (spec §2). The contact email is added only if you configure one. */
export function userAgent(contactEmail?: string | null, appUrl?: string | null): string {
  const extras = [appUrl ? `+${appUrl}` : null, contactEmail ?? null].filter(Boolean).join("; ");
  return `SignalDesk/0.2${extras ? ` (${extras})` : ""}`;
}

export * from "./types.ts";
export { detectBoard, detectFromText } from "./detect.ts";
