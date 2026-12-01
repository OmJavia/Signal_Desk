import { beforeEach, describe, expect, it } from "vitest";
import { resetHttpState } from "@/lib/http";
import { ashby } from "@/lib/providers/ats/ashby";
import { greenhouse } from "@/lib/providers/ats/greenhouse";
import { htmlToText } from "@/lib/providers/ats/html";
import { lever } from "@/lib/providers/ats/lever";
import { BoardNotFoundError, UnexpectedResponseError } from "@/lib/providers/ats/types";
import { fakeFetch, fixture } from "../helpers/fake-fetch";

const UA = "SignalDesk/test";
beforeEach(() => resetHttpState());

describe("greenhouse adapter (recorded fixture: discord)", () => {
  it("normalises jobs from the real payload", async () => {
    const { fetch, calls } = fakeFetch([
      { match: /boards-api\.greenhouse\.io\/v1\/boards\/discord\/jobs\?content=true/, body: fixture("greenhouse-discord.json") },
    ]);
    const result = await greenhouse.fetchBoard("discord", "global", { userAgent: UA, fetch });
    expect(calls).toHaveLength(1);
    expect(result.jobs).toHaveLength(4);
    expect(result.companyName).toBe("Discord");
    const job = result.jobs[0]!;
    expect(job.externalId).toMatch(/^\d+$/);
    expect(job.title).toBe("Engineering Manager, Machine Learning - Safety");
    expect(job.url).toMatch(/^https:\/\/job-boards\.greenhouse\.io\/discord\/jobs\//);
    expect(job.postedAt).toBeInstanceOf(Date);
    expect(job.employmentType).toBeNull();
    // Greenhouse escapes its HTML; the description must come out as readable text.
    expect(job.descriptionText).not.toMatch(/&lt;|<div|<p>/);
    expect(job.descriptionText!.length).toBeGreaterThan(100);
    expect(job.raw).not.toHaveProperty("content");
    expect(result.jobHosts).toEqual(["job-boards.greenhouse.io"]);
  });

  it("raises BoardNotFoundError on 404", async () => {
    const { fetch } = fakeFetch([{ match: /greenhouse/, status: 404, body: { status: 404 } }]);
    await expect(greenhouse.fetchBoard("nope", "global", { userAgent: UA, fetch })).rejects.toBeInstanceOf(BoardNotFoundError);
  });

  it("rejects a payload without a jobs array and skips malformed jobs", async () => {
    const bad = fakeFetch([{ match: /greenhouse/, body: { error: "x" } }]);
    await expect(greenhouse.fetchBoard("x", "global", { userAgent: UA, fetch: bad.fetch })).rejects.toBeInstanceOf(
      UnexpectedResponseError,
    );
    const partial = fakeFetch([{ match: /greenhouse/, body: { jobs: [{ id: 1, title: "Engineer" }, { id: 2 }, "junk"] } }]);
    const r = await greenhouse.fetchBoard("x", "global", { userAgent: UA, fetch: partial.fetch });
    expect(r.jobs.map((j) => j.title)).toEqual(["Engineer"]);
    expect(r.skipped).toBe(2);
    expect(r.jobs[0]!.location).toBeNull();
  });
});

describe("lever adapter (recorded fixture: spotify)", () => {
  it("normalises jobs and combines description sections", async () => {
    const { fetch, calls } = fakeFetch([
      { match: /^https:\/\/api\.lever\.co\/v0\/postings\/spotify\?mode=json$/, body: fixture("lever-spotify.json") },
    ]);
    const r = await lever.fetchBoard("spotify", "global", { userAgent: UA, fetch });
    expect(calls).toHaveLength(1);
    expect(r.region).toBe("global");
    expect(r.jobs).toHaveLength(5);
    expect(r.companyName).toBeNull();
    const j = r.jobs[0]!;
    expect(j.title).toBe("AV Engineer - Platform");
    expect(j.employmentType).toBe("Permanent");
    expect(j.url).toMatch(/^https:\/\/jobs\.lever\.co\/spotify\//);
    expect(j.postedAt?.getUTCFullYear()).toBeGreaterThanOrEqual(2020);
    expect(j.descriptionText).toBeTruthy();
    expect(j.raw).not.toHaveProperty("description");
  });

  it("falls back to the EU API when the global API returns 404", async () => {
    const { fetch, calls } = fakeFetch([
      { match: /^https:\/\/api\.lever\.co\//, status: 404, body: { ok: false } },
      { match: /^https:\/\/api\.eu\.lever\.co\/v0\/postings\/acme/, body: fixture("lever-spotify.json") },
    ]);
    const r = await lever.fetchBoard("acme", "global", { userAgent: UA, fetch });
    expect(r.region).toBe("eu");
    expect(calls.map((c) => new URL(c).host)).toEqual(["api.lever.co", "api.eu.lever.co"]);
  });

  it("goes straight to the EU API once the board is known to be EU", async () => {
    const { fetch, calls } = fakeFetch([{ match: /api\.eu\.lever\.co/, body: [] }]);
    await lever.fetchBoard("acme", "eu", { userAgent: UA, fetch });
    expect(calls.map((c) => new URL(c).host)).toEqual(["api.eu.lever.co"]);
  });

  it("raises BoardNotFoundError when neither region knows the site", async () => {
    const { fetch } = fakeFetch([{ match: /lever/, status: 404, body: {} }]);
    await expect(lever.fetchBoard("ghost", "global", { userAgent: UA, fetch })).rejects.toBeInstanceOf(BoardNotFoundError);
  });
});

describe("ashby adapter (recorded fixture: linear)", () => {
  it("normalises jobs and drops unlisted ones", async () => {
    const payload = fixture("ashby-linear.json") as { jobs: Record<string, unknown>[] };
    payload.jobs.push({ ...payload.jobs[0], id: "unlisted-1", isListed: false });
    const { fetch, calls } = fakeFetch([
      { match: /api\.ashbyhq\.com\/posting-api\/job-board\/linear\?includeCompensation=true/, body: payload },
    ]);
    const r = await ashby.fetchBoard("linear", "global", { userAgent: UA, fetch });
    expect(calls).toHaveLength(1);
    expect(r.jobs).toHaveLength(4);
    expect(r.jobs.some((j) => j.externalId === "unlisted-1")).toBe(false);
    const j = r.jobs[0]!;
    expect(j.title).toBe("Senior / Staff Fullstack Engineer");
    expect(j.department).toBe("Product");
    expect(j.employmentType).toBe("FullTime");
    expect(j.url).toMatch(/^https:\/\/jobs\.ashbyhq\.com\/linear\//);
    expect(j.raw).not.toHaveProperty("descriptionHtml");
  });

  it("raises BoardNotFoundError on 404", async () => {
    const { fetch } = fakeFetch([{ match: /ashby/, status: 404, body: {} }]);
    await expect(ashby.fetchBoard("nope", "global", { userAgent: UA, fetch })).rejects.toBeInstanceOf(BoardNotFoundError);
  });
});

describe("htmlToText", () => {
  it("decodes escaped HTML, keeps paragraph breaks and drops scripts", () => {
    expect(htmlToText("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;p&gt;Second&lt;/p&gt;")).toBe("Hello & welcome\nSecond");
    expect(htmlToText("<ul><li>One</li><li>Two</li></ul><script>alert(1)</script>")).toBe("One\nTwo");
    expect(htmlToText("")).toBeNull();
    expect(htmlToText("<p>" + "a".repeat(50) + "</p>", 10)).toHaveLength(10);
  });
});
