/**
 * Worker request signing (spec §10): HMAC-SHA256 over `${timestamp}.${body}` with a shared
 * secret, sent as hex. Requests older or newer than 5 minutes are rejected (replay guard).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const TIMESTAMP_HEADER = "x-signaldesk-timestamp";
export const SIGNATURE_HEADER = "x-signaldesk-signature";
export const MAX_SKEW_SEC = 300;

export function sign(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export type VerifyResult =
  { ok: true } | { ok: false; reason: "missing_headers" | "bad_timestamp" | "expired" | "bad_signature" };

export function verify(
  secret: string,
  headers: { get(name: string): string | null },
  body: string,
  nowMs = Date.now(),
): VerifyResult {
  const timestamp = headers.get(TIMESTAMP_HEADER);
  const signature = headers.get(SIGNATURE_HEADER);
  if (!timestamp || !signature) return { ok: false, reason: "missing_headers" };
  if (!/^\d{9,11}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > MAX_SKEW_SEC) return { ok: false, reason: "expired" };
  const expected = Buffer.from(sign(secret, timestamp, body), "hex");
  const given = Buffer.from(/^[0-9a-f]{64}$/i.test(signature) ? signature : "", "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, reason: "bad_signature" };
  return { ok: true };
}

/** Headers for a signed request (used by the local ticker and tests). */
export function signedHeaders(secret: string, body: string, nowMs = Date.now()): Record<string, string> {
  const timestamp = String(Math.floor(nowMs / 1000));
  return { [TIMESTAMP_HEADER]: timestamp, [SIGNATURE_HEADER]: sign(secret, timestamp, body), "content-type": "application/json" };
}
