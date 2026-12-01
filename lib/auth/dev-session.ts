/**
 * Local-mode session cookie: `<userId>.<expiresAtMs>.<hmac>`. Pure functions so the
 * proxy (Node runtime) and tests can share them. Never used in Supabase mode.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const DEV_SESSION_COOKIE = "sd_dev_session";
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createDevSession(userId: string, secret: string, now = Date.now()): string {
  const payload = `${userId}.${now + MAX_AGE_MS}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyDevSession(value: string | undefined, secret: string, now = Date.now()): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [userId, expires, mac] = parts as [string, string, string];
  const expected = Buffer.from(sign(`${userId}.${expires}`, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (!/^\d+$/.test(expires) || Number(expires) < now) return null;
  return userId;
}

export const DEV_SESSION_MAX_AGE_S = MAX_AGE_MS / 1000;
