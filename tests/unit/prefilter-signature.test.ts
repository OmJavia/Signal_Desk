import { describe, expect, it } from "vitest";
import { DEFAULT_ROLE_FAMILIES } from "@/lib/db/core/defaults";
import { isRecentEnough, matchRoleFamily } from "@/lib/pipeline/prefilter";
import { sign, signedHeaders, verify } from "@/lib/worker/signature";

describe("role-family prefilter", () => {
  it.each([
    ["Senior Backend Engineer", "engineering"],
    ["Staff Software Engineer, Platform", "engineering"],
    ["Engineering Manager, Machine Learning - Safety", "engineering"],
    ["Group Product Manager, Data/ML", "product"],
    ["Account Executive, Media & Entertainment", "gtm"],
    ["Solutions Engineer", "gtm"],
    ["Product Marketing Manager", "gtm"],
    ["Legal Counsel - Commerce", null],
    ["Office Manager", null],
  ])("%s → %s", (title, family) => {
    expect(matchRoleFamily(title, DEFAULT_ROLE_FAMILIES)).toBe(family);
  });

  it("matches whole words only", () => {
    expect(matchRoleFamily("Presales Specialist", [{ name: "x", include: ["sales"], exclude: [] }])).toBeNull();
  });

  it("ignores postings older than the scoring window", () => {
    const now = new Date("2026-11-25T00:00:00Z");
    expect(isRecentEnough(new Date("2026-11-01T00:00:00Z"), now)).toBe(true);
    expect(isRecentEnough(new Date("2026-09-01T00:00:00Z"), now)).toBe(false);
    expect(isRecentEnough(null, now)).toBe(true);
  });
});

describe("worker HMAC signature", () => {
  const secret = "s".repeat(48);
  const body = '{"source":"test"}';
  const now = Date.now();
  const headers = (h: Record<string, string>) => new Headers(h);

  it("accepts a correctly signed, fresh request", () => {
    expect(verify(secret, headers(signedHeaders(secret, body, now)), body, now)).toEqual({ ok: true });
  });

  it("rejects missing, tampered, wrong-secret and stale requests", () => {
    expect(verify(secret, headers({}), body, now)).toEqual({ ok: false, reason: "missing_headers" });
    expect(verify(secret, headers(signedHeaders(secret, body, now)), '{"source":"evil"}', now)).toMatchObject({
      reason: "bad_signature",
    });
    expect(verify(secret, headers(signedHeaders("x".repeat(48), body, now)), body, now)).toMatchObject({
      reason: "bad_signature",
    });
    expect(verify(secret, headers(signedHeaders(secret, body, now - 6 * 60_000)), body, now)).toMatchObject({
      reason: "expired",
    });
    expect(verify(secret, headers(signedHeaders(secret, body, now + 6 * 60_000)), body, now)).toMatchObject({
      reason: "expired",
    });
    const ts = String(Math.floor(now / 1000));
    expect(verify(secret, headers({ "x-signaldesk-timestamp": ts, "x-signaldesk-signature": "zz" }), body, now)).toMatchObject({
      reason: "bad_signature",
    });
    expect(
      verify(
        secret,
        headers({ "x-signaldesk-timestamp": "abc", "x-signaldesk-signature": sign(secret, "abc", body) }),
        body,
        now,
      ),
    ).toMatchObject({
      reason: "bad_timestamp",
    });
  });
});
