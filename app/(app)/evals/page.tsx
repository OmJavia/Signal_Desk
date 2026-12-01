import { Suspense } from "react";
import type { Metadata } from "next";
import { FlaskConicalIcon } from "lucide-react";
import { CopyButton } from "@/components/app/copy-button";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { TableSkeleton } from "@/components/app/screen-skeleton";
import { requireSession } from "@/lib/auth/session";
import { getScreenCounts } from "@/lib/db/queries/overview";

export const metadata: Metadata = { title: "Evals" };

export default function EvalsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Evals" description="Model quality per prompt version. Not commercial outcomes." />
      <Suspense fallback={<TableSkeleton />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const counts = await getScreenCounts(await requireSession());
  if (counts.evalRuns === 0)
    return (
      <EmptyState
        icon={FlaskConicalIcon}
        title="No eval runs yet"
        description="Label cases, then run a suite from the terminal to compare prompt versions."
        action={<CopyButton text="pnpm eval --suite qualify" label="Copy eval command" />}
        note="The eval runner and labelling screen arrive in Milestone 7."
      />
    );
  return <p className="num text-sm">{counts.evalRuns} eval runs</p>;
}
