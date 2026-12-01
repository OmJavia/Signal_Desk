import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckIcon } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { BlockSkeleton } from "@/components/app/screen-skeleton";
import { ThemePreference } from "@/components/app/theme-preference";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth/session";
import { DEFAULT_BANNED_PHRASES } from "@/lib/db/core/defaults";
import type { ScoringWeights } from "@/lib/db/core/schema";
import { getSettings } from "@/lib/db/queries/settings";
import { env } from "@/lib/env";
import { SENIORITIES } from "@/lib/validation/icp";
import { IcpForm } from "./icp-form";
import { SellerForm } from "./seller-form";

export const metadata: Metadata = { title: "Settings" };

const CRITERIA: [keyof ScoringWeights, string][] = [
  ["role_match", "Role match"],
  ["recency", "Recency"],
  ["role_breadth", "Role breadth"],
  ["seniority_fit", "Seniority fit"],
  ["location_fit", "Location fit"],
  ["size_fit", "Size fit"],
];

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Who you are, who you sell to, and how accounts are scored." />
      <Suspense fallback={<BlockSkeleton className="h-[640px]" />}>
        <SettingsBody />
      </Suspense>
    </div>
  );
}

function Section({
  id,
  title,
  description,
  children,
  aside,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <Card id={id} className="scroll-mt-16">
      <CardHeader className="border-b">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>
              <h2>{title}</h2>
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          {aside}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

async function SettingsBody() {
  const session = await requireSession();
  const { seller, icp, scoring } = await getSettings(session);
  const config = env();

  const defaults = {
    name: seller?.name ?? "",
    website: seller?.website ?? "",
    offerText: seller?.offerText ?? "",
    senderName: seller?.senderName ?? "",
    senderTitle: seller?.senderTitle ?? "",
    postalAddress: seller?.postalAddress ?? "",
    dailyDraftCap: String(seller?.dailyDraftCap ?? 25),
    manualMinutesPerAccount: seller?.manualMinutesPerAccount != null ? String(seller.manualMinutesPerAccount) : "",
    proofPoints: (seller?.proofPoints ?? []).join("\n"),
    bannedPhrases: (seller?.bannedPhrases ?? DEFAULT_BANNED_PHRASES).join("\n"),
    toneRules: seller?.toneRules ?? "",
  };

  const weightTotal = scoring ? Object.values(scoring.weights).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-6">
        <Section
          id="seller"
          title="Seller profile"
          description="Used in every draft and signature. Nothing here is generated."
          aside={
            seller ? (
              <Badge>
                <CheckIcon aria-hidden /> Set up
              </Badge>
            ) : (
              <Badge variant="outline">Required before drafting</Badge>
            )
          }
        >
          <SellerForm defaultValues={defaults} exists={!!seller} />
        </Section>

        <Section
          id="icp"
          title="Ideal customer profile"
          description="Who counts as a signal. Saving applies to new postings and re-checks open ones."
        >
          {icp ? (
            <IcpForm
              defaultValues={{
                families: icp.roleFamilies.map((f) => ({
                  name: f.name,
                  include: f.include.join(", "),
                  exclude: f.exclude.join(", "),
                })),
                seniorityTargets: icp.seniorityTargets.filter((x): x is (typeof SENIORITIES)[number] =>
                  (SENIORITIES as readonly string[]).includes(x),
                ),
                locationsInclude: icp.locationsInclude.join(", "),
                locationsExclude: icp.locationsExclude.join(", "),
                companySizeMin: icp.companySizeMin?.toString() ?? "",
                companySizeMax: icp.companySizeMax?.toString() ?? "",
              }}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No ICP configured.</p>
          )}
        </Section>

        <Section
          id="scoring"
          title="Scoring"
          description="Deterministic, weighted fit score. Missing data lowers confidence, never fit."
        >
          {scoring ? (
            <div className="space-y-4">
              <table className="w-full text-sm">
                <caption className="sr-only">Scoring weights, version {scoring.version}</caption>
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th scope="col" className="h-8 font-medium">
                      Criterion
                    </th>
                    <th scope="col" className="h-8 text-right font-medium">
                      Weight
                    </th>
                    <th scope="col" className="h-8 text-right font-medium">
                      Share
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {CRITERIA.map(([k, label]) => [k, label, scoring.weights[k]] as const).map(([k, label, w]) => (
                    <tr key={k} className="h-10 border-b last:border-b-0">
                      <td>{label}</td>
                      <td className="num text-right">{w}</td>
                      <td className="num text-right text-muted-foreground">{((w / weightTotal) * 100).toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="num text-xs text-muted-foreground">
                v{scoring.version} · draft when score ≥ {scoring.thresholds.draft_min_score} and confidence ≥{" "}
                {scoring.thresholds.min_confidence}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No scoring config.</p>
          )}
        </Section>
      </div>

      <div className="space-y-6">
        <Section id="appearance" title="Appearance" description="Stored on this device.">
          <ThemePreference />
        </Section>
        <Section id="account" title="Account" description="Signed-in user and workspace.">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Email</dt>
              <dd className="break-all">{session.user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Workspace</dt>
              <dd>{session.workspaceName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Mode</dt>
              <dd>{config.mode === "local" ? "Local (embedded database)" : "Supabase"}</dd>
            </div>
          </dl>
          <form action="/auth/signout" method="post" className="mt-4">
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </Section>
        <Section id="integrations" title="Integrations" description="Drafts only. SignalDesk never sends email.">
          <ul className="space-y-3 text-sm">
            <li className="flex items-center justify-between gap-2">
              <span>Gmail drafts</span>
              <Badge variant="outline">Not connected</Badge>
            </li>
            <li className="flex items-center justify-between gap-2">
              <span>HubSpot</span>
              <Badge variant="outline">Not connected</Badge>
            </li>
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">Gmail arrives in Milestone 5, HubSpot in Milestone 6.</p>
        </Section>
      </div>
    </div>
  );
}
