import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityIcon } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { RunPipelineButton } from "@/components/app/run-pipeline-button";
import { CardsSkeleton, TableSkeleton } from "@/components/app/screen-skeleton";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireSession } from "@/lib/auth/session";
import { getRunsOverview } from "@/lib/db/queries/runs";
import { relativeTime } from "@/lib/format";
import type { StageQueue } from "@/lib/queue/pgmq";
import { RetryButton } from "./retry-button";

export const metadata: Metadata = { title: "Runs" };

const STAGE_LABEL: Record<string, string> = {
  poll_board: "Poll board",
  qualify_posting: "Qualify posting",
  fetch_website: "Fetch website",
  research_company: "Research",
  verify_claims: "Verify claims",
  score_company: "Score",
  draft_email: "Draft email",
  deliver: "Deliver",
};
/** Stages whose consumers ship in later milestones; their queues fill up but don't drain yet. */
const LATER: Record<string, string> = {
  qualify_posting: "M3",
  fetch_website: "M3",
  research_company: "M3",
  verify_claims: "M3",
  score_company: "M4",
  draft_email: "M4",
  deliver: "M5",
};

const th = "text-xs text-muted-foreground";

export default function RunsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Runs"
        description="Every pipeline run with per-stage counts, failures and retries. The worker ticks every minute."
        actions={<RunPipelineButton variant="outline" />}
      />
      <Suspense
        fallback={
          <div className="space-y-6">
            <CardsSkeleton count={4} />
            <TableSkeleton />
          </div>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

function duration(start: Date, end: Date | null) {
  if (!end) return "running";
  const ms = end.getTime() - start.getTime();
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

async function Body() {
  const session = await requireSession();
  const { runs, stageStats, failures, queues, deadLetters } = await getRunsOverview(session);

  if (runs.length === 0 && failures.length === 0 && deadLetters.length === 0)
    return (
      <EmptyState
        icon={ActivityIcon}
        title="No pipeline runs yet"
        description="A run starts when a board is due for polling or when you press Run pipeline now."
        action={
          <Button asChild>
            <Link href="/boards">Go to Boards</Link>
          </Button>
        }
      />
    );

  const stages = [...new Set(stageStats.map((s) => s.stage))];
  const stat = (stage: string, status: string) => stageStats.find((s) => s.stage === stage && s.status === status);

  return (
    <div className="space-y-6">
      <section aria-labelledby="queues-heading" className="space-y-3">
        <h2 id="queues-heading" className="text-base font-semibold">
          Queues
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {queues.map((q) => (
            <li key={q.queue} className="rounded-lg border p-3">
              <p className="text-xs text-muted-foreground">{STAGE_LABEL[q.queue]}</p>
              <p className="num mt-1 text-lg font-semibold">{q.pending}</p>
              <p className="text-xs text-muted-foreground">
                {q.dead > 0 ? <span className="font-semibold text-foreground">{q.dead} dead · </span> : null}
                {LATER[q.queue] && q.pending > 0 ? `waiting for ${LATER[q.queue]}` : "pending"}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {deadLetters.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Dead-letter queue</h2>
            </CardTitle>
            <CardDescription>
              Jobs that failed 4 times (retries after 30 s, 2 min and 10 min). Fix the cause, then retry.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className={`${th} pl-4`}>Job</TableHead>
                  <TableHead className={th}>Error</TableHead>
                  <TableHead className={`${th} text-right`}>Attempts</TableHead>
                  <TableHead className={th}>Failed</TableHead>
                  <TableHead className="pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {deadLetters.map((d) => (
                  <TableRow key={`${d.stage}:${d.msgId}`} className="h-12">
                    <TableCell className="pl-4">
                      <p className="font-medium">{d.label}</p>
                      <p className="text-xs text-muted-foreground">{STAGE_LABEL[d.stage]}</p>
                    </TableCell>
                    <TableCell className="max-w-96 text-xs whitespace-normal">{d.error}</TableCell>
                    <TableCell className="num text-right">{d.attempts}</TableCell>
                    <TableCell className="num text-xs text-muted-foreground">{relativeTime(new Date(d.failedAt))}</TableCell>
                    <TableCell className="pr-4 text-right">
                      <RetryButton stage={d.stage as StageQueue} msgId={d.msgId} label={d.label} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Recent runs</h2>
          </CardTitle>
          <CardDescription>Ticks that did work. Empty ticks aren&apos;t recorded.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {runs.length === 0 ? (
            <p className="px-4 text-sm text-muted-foreground">No completed runs yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className={`${th} pl-4`}>Started</TableHead>
                    <TableHead className={th}>Trigger</TableHead>
                    <TableHead className={`${th} text-right`}>Duration</TableHead>
                    <TableHead className={`${th} text-right`}>Boards</TableHead>
                    <TableHead className={`${th} text-right`}>New postings</TableHead>
                    <TableHead className={`${th} text-right`}>Closed</TableHead>
                    <TableHead className={`${th} text-right`}>New signals</TableHead>
                    <TableHead className={`${th} text-right`}>Failures</TableHead>
                    <TableHead className={`${th} pr-4 text-right`}>LLM cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.map((r) => {
                    const c = r.counts as Record<string, number>;
                    return (
                      <TableRow key={r.id} className="h-10">
                        <TableCell className="num pl-4 text-xs">{relativeTime(r.startedAt)}</TableCell>
                        <TableCell className="text-ui">{r.trigger === "cron" ? "Scheduled" : "Manual"}</TableCell>
                        <TableCell className="num text-right text-xs">{duration(r.startedAt, r.finishedAt)}</TableCell>
                        <TableCell className="num text-right">{c.boards_polled ?? 0}</TableCell>
                        <TableCell className="num text-right">{c.postings_new ?? 0}</TableCell>
                        <TableCell className="num text-right">{c.postings_closed ?? 0}</TableCell>
                        <TableCell className="num text-right font-semibold">{c.signals_new ?? 0}</TableCell>
                        <TableCell className={`num text-right ${c.boards_failed ? "font-semibold" : "text-muted-foreground"}`}>
                          {c.boards_failed ?? 0}
                        </TableCell>
                        <TableCell className="num pr-4 text-right text-muted-foreground">
                          {r.costUsd === null ? "—" : `$${Number(r.costUsd).toFixed(4)}`}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Stage health (24 h)</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {stages.length === 0 ? (
              <p className="text-sm text-muted-foreground">No stage activity in the last 24 hours.</p>
            ) : (
              <dl className="divide-y">
                {stages.map((stage) => {
                  const ok = stat(stage, "succeeded");
                  return (
                    <div key={stage} className="grid grid-cols-[1fr_auto] gap-1 py-2 first:pt-0 last:pb-0">
                      <dt className="font-medium">{STAGE_LABEL[stage] ?? stage}</dt>
                      <dd className="num text-right text-xs text-muted-foreground">
                        median {ok?.medianMs != null ? `${(ok.medianMs / 1000).toFixed(1)} s` : "—"}
                      </dd>
                      <dd className="col-span-2 flex flex-wrap gap-2">
                        <StatusBadge status="ok" label={`${ok?.n ?? 0} succeeded`} />
                        {stat(stage, "failed") && <StatusBadge status="pending" label={`${stat(stage, "failed")!.n} retried`} />}
                        {stat(stage, "dead") && <StatusBadge status="failed" label={`${stat(stage, "dead")!.n} dead`} />}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Recent failures</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {failures.length === 0 ? (
              <p className="text-sm text-muted-foreground">No failures. Every attempt succeeded.</p>
            ) : (
              <ul className="divide-y">
                {failures.map((f) => (
                  <li key={f.id} className="space-y-1 py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium">
                        {f.company ?? "Deleted board"}{" "}
                        <span className="num text-xs font-normal text-muted-foreground">{f.token}</span>
                      </p>
                      <StatusBadge
                        status={f.status === "dead" ? "failed" : "pending"}
                        label={f.status === "dead" ? "Dead" : `Attempt ${f.attempt}`}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">{f.error}</p>
                    <p className="num text-xs text-muted-foreground">{relativeTime(f.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
