import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { RadarIcon } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { RunPipelineButton } from "@/components/app/run-pipeline-button";
import { TableSkeleton } from "@/components/app/screen-skeleton";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth/session";
import { getScreenCounts } from "@/lib/db/queries/overview";
import { listSignals } from "@/lib/db/queries/signals";
import { SignalsTable } from "./signals-table";

export const metadata: Metadata = { title: "Signals" };

export default function SignalsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Signals"
        description="New postings on watched boards that pass your ICP keyword prefilter. The AI qualifier confirms each one."
        actions={<RunPipelineButton />}
      />
      <Suspense fallback={<TableSkeleton rows={10} />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const session = await requireSession();
  const [rows, counts] = await Promise.all([listSignals(session), getScreenCounts(session)]);
  if (rows.length === 0)
    return (
      <EmptyState
        icon={RadarIcon}
        title="No signals yet"
        description={
          counts.boards === 0
            ? "Signals appear when a board you watch posts a role that matches your ICP."
            : "Your boards have no recent postings that match your ICP keywords. Widen the keywords in Settings, or add more boards."
        }
        action={
          <Button asChild>
            <Link href={counts.boards === 0 ? "/boards" : "/settings#icp"}>
              {counts.boards === 0 ? "Go to Boards" : "Edit ICP keywords"}
            </Link>
          </Button>
        }
      />
    );
  return <SignalsTable rows={rows} />;
}
