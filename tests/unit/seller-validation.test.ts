import { describe, expect, it } from "vitest";
import { sellerFormSchema, toSellerRecord } from "@/lib/validation/seller";
import { formatRate, rate } from "@/lib/metrics/sample";

const valid = {
  name: "Rightfit",
  website: "https://rightfit.so",
  offerText: "A proof-of-work hiring platform.",
  senderName: "Om",
  senderTitle: "",
  postalAddress: "1 Main Street, Springfield, 12345",
  dailyDraftCap: "25",
  manualMinutesPerAccount: "",
  proofPoints: "First point\n\n  Second point  ",
  bannedPhrases: "synergy\nleverage",
  toneRules: "",
};

describe("seller profile validation", () => {
  it("accepts a complete profile and normalises lists and numbers", () => {
    const parsed = sellerFormSchema.parse(valid);
    const record = toSellerRecord(parsed);
    expect(record.proofPoints).toEqual(["First point", "Second point"]);
    expect(record.dailyDraftCap).toBe(25);
    expect(record.manualMinutesPerAccount).toBeNull();
    expect(record.senderTitle).toBeNull();
  });

  it("requires a postal address", () => {
    const r = sellerFormSchema.safeParse({ ...valid, postalAddress: "  " });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["postalAddress"]);
  });

  it("rejects out-of-range caps and non-http websites", () => {
    expect(sellerFormSchema.safeParse({ ...valid, dailyDraftCap: "0" }).success).toBe(false);
    expect(sellerFormSchema.safeParse({ ...valid, dailyDraftCap: "2.5" }).success).toBe(false);
    expect(sellerFormSchema.safeParse({ ...valid, website: "javascript:alert(1)" }).success).toBe(false);
  });
});

describe("rates", () => {
  it("show 'not enough data' below 20 items", () => {
    expect(formatRate(rate(3, 19))).toBe("Not enough data");
    expect(formatRate(rate(5, 20))).toBe("25.0%");
  });
});
