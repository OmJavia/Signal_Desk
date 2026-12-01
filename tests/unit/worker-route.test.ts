/** The worker endpoint itself: signature enforcement and rate limiting (spec §10). */
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";
import { signedHeaders } from "@/lib/worker/signature";

const SECRET = "w".repeat(48);
let POST: (req: NextRequest) => Promise<Response>;

beforeAll(async () => {
  Object.assign(process.env, { DATABASE_URL: "pglite://memory", SESSION_SECRET: "s".repeat(48), WORKER_HMAC_SECRET: SECRET });
  ({ POST } = await import("@/app/api/worker/tick/route"));
});

const request = (body: string, headers: Record<string, string> = {}) =>
  new NextRequest("http://localhost/api/worker/tick", { method: "POST", body, headers });

describe("POST /api/worker/tick", () => {
  it("rejects unsigned requests with 401", async () => {
    const res = await POST(request("{}"));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ reason: "missing_headers" });
  });

  it("rejects a signature for a different body", async () => {
    const res = await POST(request('{"a":2}', signedHeaders(SECRET, '{"a":1}')));
    expect(res.status).toBe(401);
  });

  it("rejects replayed requests older than 5 minutes", async () => {
    const res = await POST(request("{}", signedHeaders(SECRET, "{}", Date.now() - 10 * 60_000)));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ reason: "expired" });
  });

  it("runs a tick for a valid signature, then rate-limits an immediate second call", async () => {
    const first = await POST(request("{}", signedHeaders(SECRET, "{}")));
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ status: "ran", scheduled: 0 });
    const second = await POST(request("{}", signedHeaders(SECRET, "{}")));
    expect(second.status).toBe(429);
  }, 60_000);
});
