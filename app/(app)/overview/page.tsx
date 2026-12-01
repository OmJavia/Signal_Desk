import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, CircleIcon } from "lucide-react";
import { KpiCard } from "@/components/app/kpi-card";
import { PageHeader } from "@/components/app/page-header";
import { BlockSkeleton, CardsSkeleton } from "@/components/app/screen-skeleton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { requireSession } from "@/lib/auth/session";
import { getOverview, getRecentActivity } from "@/lib/db/queries/overview";
import { relativeTime } from "@/lib/format";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="What the pipeline found, what needs you, and what it produced." />
      <Suspense
        fallback={
          <div className="space-y-6">
            <CardsSkeleton />
            <BlockSkeleton className="h-64" />
          </div>
        }
      >
        <OverviewBody />
      </Suspense>
    </div>
  );
}

async function OverviewBody() {
  const session = await requireSession();
  const [o, activity] = await Promise.all([getOverview(session), getRecentActivity(session)]);

  const steps = [
    {
      done: o.sellerProfile,
      title: "Add your seller profile",
      detail: "Offer, sender and the postal address every email needs.",
      href: "/settings#seller",
    },
    {
      done: o.icp,
      title: "Define your ICP",
      detail: "Role families and keywords that count as a signal.",
      href: "/settings#icp",
    },
    { done: o.boards > 0, title: "Add careers pages to watch", detail: "Greenhouse, Lever or Ashby boards.", href: "/boards" },
    {
      done: o.gmailConnected,
      title: "Connect Gmail for drafts",
      detail: "Drafts only. SignalDesk never sends.",
      href: "/settings#integrations",
    },
  ];
  const remaining = steps.filter((s) => !s.done).length;

  return (
    <div className="space-y-6">
      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="New signals (7d)" value={o.newSignals7d} />
        <KpiCard label="Awaiting review" value={o.awaitingReview} />
        <KpiCard label="Approved (7d)" value={o.approved7d} />
        <KpiCard label="Drafts delivered" value={o.delivered} />
        <KpiCard label="Reply rate" value={o.replyRate} />
        <KpiCard label="Meeting rate" value={o.meetingRate} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          {remaining > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Get set up</h2>
                </CardTitle>
                <CardDescription className="num">
                  {steps.length - remaining} of {steps.length} done
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ol className="divide-y divide-border/60 rounded-xl border border-border/80 overflow-hidden">
                  {steps.map((step) => (
                    <li key={step.title}>
                      <Link
                        href={step.href}
                        className="group flex items-center gap-3 rounded-none px-3.5 py-3 hover:bg-accent/70 transition-all duration-150 focus-visible:rounded-lg"
                      >
                        <span
                          className={`flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors ${step.done ? "border-foreground bg-foreground text-background" : "border-muted-foreground group-hover:border-foreground"}`}
                          aria-hidden
                        >
                          {step.done ? (
                            <CheckIcon className="size-3" strokeWidth={3} />
                          ) : (
                            <CircleIcon className="size-1.5 fill-current opacity-0" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm ${step.done ? "text-muted-foreground line-through" : "font-medium"}`}>
                            {step.title}
                          </span>
                          <span className="block text-xs text-muted-foreground">{step.detail}</span>
                        </span>
                        <span className="sr-only">{step.done ? "Done" : "Not done"}</span>
                        <ArrowRightIcon
                          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-1 group-hover:text-foreground"
                          aria-hidden
                        />
                      </Link>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Funnel</h2>
              </CardTitle>
              <CardDescription>All time, from signal to meeting. Demo data is excluded.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/80 bg-border/60 sm:grid-cols-4 xl:grid-cols-8">
                {o.funnel.map((stage, i) => (
                  <li key={stage.label} className="bg-card p-3 hover:bg-accent/40 transition-colors duration-150">
                    <p className="num text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</p>
                    <p className="text-ui font-medium">{stage.label}</p>
                    <p className="num mt-2 text-lg font-bold tracking-tight">{stage.value}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="border-border/80 bg-gradient-to-b from-card to-card/60">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Priority Action</CardTitle>
              <CardDescription>
                Fast-track your pipeline onboarding or schedule a strategic walk-through.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <button
                type="button"
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl text-sm font-bold tracking-[-0.011em] bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-100 shadow-[0_2px_8px_rgba(0,0,0,0.15)] h-12 px-6 py-2.5 w-full transition-all cursor-pointer chroma-text-animate-parent active:scale-[0.98]"
              >
                <span className="chroma-text-out chroma-text-out-animate">Book Appointment</span>
                <span className="text-sm tabler-icon-arrow-right transition-transform" aria-hidden>
                  →
                </span>
              </button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Data quality</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                {[
                  { label: "Boards failing", value: o.boardsFailing, href: "/boards" },
                  { label: "Briefs needing review", value: o.briefsNeedingReview, href: "/accounts" },
                  { label: "Accounts without contacts", value: o.companiesWithoutContacts, href: "/accounts" },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                    <dt className="text-sm">{row.label}</dt>
                    <dd className={`num text-sm ${row.value > 0 ? "font-semibold" : "text-muted-foreground"}`}>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>Recent activity</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {activity.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing yet. Actions you take are logged here.</p>
              ) : (
                <ScrollArea className="max-h-64">
                  <ul className="space-y-3">
                    {activity.map((a) => (
                      <li key={a.id} className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{describeAction(a.action)}</span>
                        <time className="num shrink-0 text-xs text-muted-foreground" dateTime={a.createdAt.toISOString()}>
                          {relativeTime(a.createdAt)}
                        </time>
                      </li>
                    ))}
                  </ul>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function describeAction(action: string): string {
  const map: Record<string, string> = {
    "workspace.member_added": "Joined the workspace",
    "settings.seller_profile_created": "Created the seller profile",
    "settings.seller_profile_updated": "Updated the seller profile",
    "settings.icp_updated": "Updated the ICP",
    "board.created": "Added a board",
    "board.deleted": "Removed a board",
  };
  return map[action] ?? action.replaceAll(/[._]/g, " ");
}
