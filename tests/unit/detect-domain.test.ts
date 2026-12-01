import { describe, expect, it } from "vitest";
import { isAtsHost, normalizeDomain, registrableDomain, suggestDomain } from "@/lib/domain";
import { detectBoard, detectFromText } from "@/lib/providers/ats/detect";
import { fakeFetch } from "../helpers/fake-fetch";

describe("detectFromText", () => {
  it.each([
    ["https://boards.greenhouse.io/stripe", "greenhouse", "stripe", "global"],
    ["https://job-boards.greenhouse.io/discord/jobs/8945798002", "greenhouse", "discord", "global"],
    ["job-boards.eu.greenhouse.io/acme", "greenhouse", "acme", "global"],
    ["https://boards.greenhouse.io/embed/job_board?for=figma&b=https://x", "greenhouse", "figma", "global"],
    ["https://boards-api.greenhouse.io/v1/boards/airbnb/jobs", "greenhouse", "airbnb", "global"],
    ["https://jobs.lever.co/spotify", "lever", "spotify", "global"],
    ["https://jobs.lever.co/palantir/2a55d6c9-c564", "lever", "palantir", "global"],
    ["https://jobs.eu.lever.co/acme-eu", "lever", "acme-eu", "eu"],
    ["https://api.lever.co/v0/postings/plaid?mode=json", "lever", "plaid", "global"],
    ["https://jobs.ashbyhq.com/linear", "ashby", "linear", "global"],
    ["https://jobs.ashbyhq.com/Notion%20Labs/abc", "ashby", "Notion Labs", "global"],
    ["https://api.ashbyhq.com/posting-api/job-board/ramp", "ashby", "ramp", "global"],
  ])("%s → %s/%s", (url, provider, token, region) => {
    expect(detectFromText(url)).toEqual({ provider, token, region });
  });

  it("returns null for unrelated text", () => {
    expect(detectFromText("https://example.com/careers")).toBeNull();
    expect(detectFromText("https://boards.greenhouse.io/")).toBeNull();
  });
});

describe("detectBoard", () => {
  const ctx = (routes: Parameters<typeof fakeFetch>[0]) => ({ userAgent: "t", fetch: fakeFetch(routes).fetch });

  it("detects direct ATS URLs without fetching", async () => {
    const { fetch, calls } = fakeFetch([]);
    const r = await detectBoard("jobs.lever.co/spotify", { userAgent: "t", fetch });
    expect(r).toMatchObject({ ok: true, provider: "lever", token: "spotify", via: "url", websiteHint: null });
    expect(calls).toHaveLength(0);
  });

  it("finds a board embedded on a company careers page and suggests its domain", async () => {
    const html = `<html><body><iframe src="https://job-boards.greenhouse.io/embed/job_board?for=acmeco"></iframe></body></html>`;
    const r = await detectBoard("https://www.acme.com/careers", ctx([{ match: /acme\.com/, body: html }]));
    expect(r).toMatchObject({ ok: true, provider: "greenhouse", token: "acmeco", via: "page", websiteHint: "acme.com" });
  });

  it("explains when nothing is found or the URL is invalid", async () => {
    const none = await detectBoard("https://acme.com/careers", ctx([{ match: /acme/, body: "<p>We use Workday</p>" }]));
    expect(none).toMatchObject({ ok: false });
    expect(await detectBoard("not a url at all", ctx([]))).toMatchObject({ ok: false, error: "Not a valid URL." });
    expect(await detectBoard("nope", ctx([]))).toMatchObject({ ok: false, error: "Not a valid URL." });
    expect(await detectBoard("https://acme.wd5.myworkdayjobs.com/x", ctx([]))).toMatchObject({ ok: false });
  });
});

describe("domains", () => {
  it("normalises user input", () => {
    expect(normalizeDomain("https://www.Example.com/about")).toBe("example.com");
    expect(normalizeDomain("stripe.com")).toBe("stripe.com");
    expect(normalizeDomain("not a domain")).toBeNull();
    expect(normalizeDomain("")).toBeNull();
  });

  it("reduces hosts to the registrable domain", () => {
    expect(registrableDomain("careers.airbnb.com")).toBe("airbnb.com");
    expect(registrableDomain("jobs.acme.co.uk")).toBe("acme.co.uk");
    expect(registrableDomain("stripe.com")).toBe("stripe.com");
  });

  it("suggests a domain only from non-ATS job hosts", () => {
    expect(suggestDomain(["job-boards.greenhouse.io"])).toBeNull();
    expect(suggestDomain(["careers.airbnb.com"])).toBe("airbnb.com");
    expect(isAtsHost("jobs.lever.co")).toBe(true);
    expect(isAtsHost("lever.co.example.com")).toBe(false);
  });
});
