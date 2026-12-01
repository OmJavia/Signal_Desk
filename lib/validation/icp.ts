/** ICP form schema shared by the client form and the server action. */
import { z } from "zod";

export const SENIORITIES = ["intern", "junior", "mid", "senior", "lead", "executive"] as const;

const list = (v: string) => [
  ...new Set(
    v
      .split(/[\n,]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean),
  ),
];
const intOrEmpty = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= 1_000_000), "Enter a whole number.");

export const icpFormSchema = z
  .object({
    families: z
      .array(
        z.object({
          name: z
            .string()
            .trim()
            .min(1, "Name the family.")
            .max(40)
            .regex(/^[a-z0-9 _-]+$/i, "Letters, numbers, spaces and dashes only."),
          include: z.string().refine((v) => list(v).length > 0, "Add at least one keyword."),
          exclude: z.string(),
        }),
      )
      .min(1, "Keep at least one role family.")
      .max(10),
    seniorityTargets: z.array(z.enum(SENIORITIES)),
    locationsInclude: z.string().max(1000),
    locationsExclude: z.string().max(1000),
    companySizeMin: intOrEmpty,
    companySizeMax: intOrEmpty,
  })
  .refine((v) => new Set(v.families.map((f) => f.name.trim().toLowerCase())).size === v.families.length, {
    message: "Family names must be unique.",
    path: ["families"],
  })
  .refine((v) => v.companySizeMin === "" || v.companySizeMax === "" || Number(v.companySizeMin) <= Number(v.companySizeMax), {
    message: "Minimum must not exceed maximum.",
    path: ["companySizeMax"],
  });

export type IcpFormValues = z.infer<typeof icpFormSchema>;

export function toIcpRecord(v: IcpFormValues) {
  return {
    roleFamilies: v.families.map((f) => ({
      name: f.name.trim().toLowerCase(),
      include: list(f.include),
      exclude: list(f.exclude),
    })),
    seniorityTargets: [...v.seniorityTargets],
    locationsInclude: list(v.locationsInclude),
    locationsExclude: list(v.locationsExclude),
    companySizeMin: v.companySizeMin === "" ? null : Number(v.companySizeMin),
    companySizeMax: v.companySizeMax === "" ? null : Number(v.companySizeMax),
  };
}
