import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Building2Icon } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { TableSkeleton } from "@/components/app/screen-skeleton";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth/session";
import { getScreenCounts } from "@/lib/db/queries/overview";

export const metadata: Metadata = { title: "Accounts" };

export default function AccountsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Accounts" description="Companies with signals, their research brief, fit score and contacts." />
      <Suspense fallback={<TableSkeleton />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const counts = await getScreenCounts(await requireSession());
  if (counts.companies === 0)
    return (
      <EmptyState
        icon={Building2Icon}
        title="No accounts yet"
        description="An account is created for each company whose board you add."
        action={
          <Button asChild>
            <Link href="/boards">Go to Boards</Link>
          </Button>
        }
      />
    );
  return <p className="num text-sm">{counts.companies} accounts</p>;
}
