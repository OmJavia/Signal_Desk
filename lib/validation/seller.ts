/**
 * Seller profile form schema, shared by the client form and the server action.
 * Every field is a string in the form; toSellerRecord() converts for the database.
 */
import { z } from "zod";

const lines = (v: string) =>
  v
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

const intString = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine(
      (v) => v === "" || (/^\d+$/.test(v) && Number(v) >= min && Number(v) <= max),
      `${label} must be a whole number from ${min} to ${max}.`,
    );

export const sellerFormSchema = z.object({
  name: z.string().trim().min(1, "Company name is required.").max(120),
  website: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || z.url({ protocol: /^https?$/ }).safeParse(v).success,
      "Enter a full URL, like https://example.com.",
    ),
  offerText: z
    .string()
    .trim()
    .min(10, "Describe the offer in at least 10 characters.")
    .max(600, "Keep the offer under 600 characters."),
  senderName: z.string().trim().min(1, "Sender name is required.").max(120),
  senderTitle: z.string().trim().max(120),
  postalAddress: z.string().trim().min(10, "A valid physical postal address is required by CAN-SPAM.").max(300),
  dailyDraftCap: intString(1, 500, "Daily draft cap").refine((v) => v !== "", "Daily draft cap is required."),
  manualMinutesPerAccount: intString(0, 240, "Manual minutes"),
  proofPoints: z
    .string()
    .refine((v) => lines(v).length <= 10, "Add at most 10 proof points.")
    .refine((v) => lines(v).every((l) => l.length <= 200), "Keep each proof point under 200 characters."),
  bannedPhrases: z.string().refine((v) => lines(v).length <= 100, "Add at most 100 banned phrases."),
  toneRules: z.string().trim().max(600),
});

export type SellerFormValues = z.infer<typeof sellerFormSchema>;

export function toSellerRecord(v: SellerFormValues) {
  return {
    name: v.name,
    website: v.website || null,
    offerText: v.offerText,
    senderName: v.senderName,
    senderTitle: v.senderTitle || null,
    postalAddress: v.postalAddress,
    dailyDraftCap: Number(v.dailyDraftCap),
    manualMinutesPerAccount: v.manualMinutesPerAccount === "" ? null : Number(v.manualMinutesPerAccount),
    proofPoints: lines(v.proofPoints),
    bannedPhrases: lines(v.bannedPhrases),
    toneRules: v.toneRules || null,
  };
}
