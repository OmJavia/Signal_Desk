import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ReplyIcon } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { TableSkeleton } from "@/components/app/screen-skeleton";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth/session";
import { getScreenCounts } from "@/lib/db/queries/overview";

export const metadata: Metadata = { title: "Outcomes" };

export default function OutcomesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Outcomes"
        description="Log what happened to each delivered draft. Opt-outs and bounces suppress the contact automatically."
      />
      <Suspense fallback={<TableSkeleton />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const counts = await getScreenCounts(await requireSession());
  if (counts.deliveries === 0)
    return (
      <EmptyState
        icon={ReplyIcon}
        title="No delivered drafts yet"
        description="Approved drafts show up here once they are in Gmail, so you can record replies and meetings."
        action={
          <Button asChild>
            <Link href="/review">Go to Review</Link>
          </Button>
        }
      />
    );
  return <p className="num text-sm">{counts.deliveries} delivered drafts</p>;
}
