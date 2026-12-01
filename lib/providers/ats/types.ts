import type { FetchLike } from "../../http.ts";

export type AtsProviderId = "greenhouse" | "lever" | "ashby";
export type AtsRegion = "global" | "eu";

/** One open posting, normalised across providers. Unknown fields are null, never guessed. */
export type NormalizedJob = {
  externalId: string;
  title: string;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  url: string | null;
  descriptionText: string | null;
  postedAt: Date | null;
  /** Provider payload minus large HTML fields, kept for provenance. */
  raw: Record<string, unknown>;
};

export type BoardFetch = {
  jobs: NormalizedJob[];
  /** Region that answered (Lever falls back from global to EU). */
  region: AtsRegion;
  /** Company name when the provider reports one (Greenhouse only). */
  companyName: string | null;
  /** Hosts the job URLs point at, used to suggest the company website. */
  jobHosts: string[];
  /** Postings skipped because the payload was missing required fields. */
  skipped: number;
};

export type AtsContext = { fetch?: FetchLike; userAgent: string };

export interface AtsProvider {
  id: AtsProviderId;
  label: string;
  fetchBoard(token: string, region: AtsRegion, ctx: AtsContext): Promise<BoardFetch>;
}

export class BoardNotFoundError extends Error {
  constructor(provider: AtsProviderId, token: string) {
    super(`No ${provider} board named "${token}" was found.`);
    this.name = "BoardNotFoundError";
  }
}

export class UnexpectedResponseError extends Error {
  constructor(provider: AtsProviderId, detail: string) {
    super(`Unexpected response from ${provider}: ${detail}`);
    this.name = "UnexpectedResponseError";
  }
}
