import { beforeEach, describe, expect, it } from "vitest";
import { http, HttpError, parseRetryAfter, resetHttpState } from "@/lib/http";
import { fakeFetch } from "../helpers/fake-fetch";

const fast = { minIntervalMs: 0, timeoutMs: 1_000 };
beforeEach(() => resetHttpState());

describe("http helper", () => {
  it("retries 5xx and then succeeds", async () => {
    const { fetch, calls } = fakeFetch([
      { match: /x\.test/, status: 503, body: "down", times: 1 },
      { match: /x\.test/, body: { ok: true } },
    ]);
    const res = await http("https://x.test/a", { ...fast, retries: 2 }, fetch);
    expect(res.json()).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it("honours Retry-After on 429", async () => {
    const { fetch } = fakeFetch([
      { match: /x\.test/, status: 429, headers: { "retry-after": "1" }, times: 1 },
      { match: /x\.test/, body: "ok" },
    ]);
    const started = Date.now();
    await http("https://x.test/a", { ...fast, retries: 1 }, fetch);
    expect(Date.now() - started).toBeGreaterThanOrEqual(950);
  });

  it("does not retry other 4xx and returns accepted statuses", async () => {
    const bad = fakeFetch([{ match: /x\.test/, status: 400, body: "bad" }]);
    await expect(http("https://x.test/a", { ...fast, retries: 3 }, bad.fetch)).rejects.toMatchObject({ status: 400 });
    expect(bad.calls).toHaveLength(1);
    const nf = fakeFetch([{ match: /x\.test/, status: 404, body: "{}" }]);
    expect((await http("https://x.test/a", { ...fast, acceptStatus: [404] }, nf.fetch)).status).toBe(404);
  });

  it("times out slow responses and gives up after retries", async () => {
    let calls = 0;
    const hang = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        calls++;
        init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      });
    await expect(http("https://slow.test/", { minIntervalMs: 0, timeoutMs: 50, retries: 1 }, hang)).rejects.toThrow(/Timed out/);
    expect(calls).toBe(2);
  });

  it("caps response size", async () => {
    const { fetch } = fakeFetch([{ match: /x\.test/, body: "x".repeat(5_000) }]);
    await expect(http("https://x.test/big", { ...fast, maxBytes: 1_000 }, fetch)).rejects.toBeInstanceOf(HttpError);
  });

  it("spaces requests to the same host", async () => {
    const { fetch } = fakeFetch([{ match: /h\.test/, body: "ok" }]);
    const started = Date.now();
    await Promise.all([1, 2, 3].map(() => http("https://h.test/", { minIntervalMs: 100, retries: 0 }, fetch)));
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
  });

  it("parses Retry-After seconds and dates", () => {
    expect(parseRetryAfter("5")).toBe(5000);
    expect(parseRetryAfter(new Date(Date.now() + 2000).toUTCString())).toBeGreaterThan(0);
    expect(parseRetryAfter(null)).toBeNull();
  });
});
