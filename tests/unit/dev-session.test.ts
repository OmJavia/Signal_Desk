import { describe, expect, it } from "vitest";
import { createDevSession, verifyDevSession } from "@/lib/auth/dev-session";

const SECRET = "s".repeat(40);
const USER = "00000000-0000-4000-8000-000000000001";

describe("dev session cookie", () => {
  it("round-trips", () => {
    expect(verifyDevSession(createDevSession(USER, SECRET), SECRET)).toBe(USER);
  });

  it("rejects a tampered user id, a wrong secret and garbage", () => {
    const token = createDevSession(USER, SECRET);
    const [, exp, mac] = token.split(".");
    expect(verifyDevSession(`00000000-0000-4000-8000-000000000002.${exp}.${mac}`, SECRET)).toBeNull();
    expect(verifyDevSession(token, "t".repeat(40))).toBeNull();
    expect(verifyDevSession("nope", SECRET)).toBeNull();
    expect(verifyDevSession(undefined, SECRET)).toBeNull();
  });

  it("expires after 7 days", () => {
    const now = Date.now();
    const token = createDevSession(USER, SECRET, now);
    expect(verifyDevSession(token, SECRET, now + 6 * 86_400_000)).toBe(USER);
    expect(verifyDevSession(token, SECRET, now + 8 * 86_400_000)).toBeNull();
  });
});
