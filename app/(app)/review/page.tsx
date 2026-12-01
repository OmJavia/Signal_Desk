import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { InboxIcon } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { BlockSkeleton } from "@/components/app/screen-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { requireSession } from "@/lib/auth/session";
import { getScreenCounts } from "@/lib/db/queries/overview";

export const metadata: Metadata = { title: "Review" };

const KEYS: { keys: string[]; label: string }[] = [
  { keys: ["J"], label: "Next account" },
  { keys: ["K"], label: "Previous account" },
  { keys: ["A"], label: "Approve" },
  { keys: ["E"], label: "Edit, then approve" },
  { keys: ["R"], label: "Reject with a reason" },
  { keys: ["S"], label: "Skip for now" },
  { keys: ["⌘", "↵"], label: "Save edit" },
];

export default function ReviewPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Review" description="One account at a time. Nothing reaches Gmail until you approve it." />
      <Suspense fallback={<BlockSkeleton className="h-80" />}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const counts = await getScreenCounts(await requireSession());
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      {counts.pendingDrafts === 0 ? (
        <EmptyState
          icon={InboxIcon}
          title="Nothing to review"
          description="Drafts land here when an account scores above your threshold and has a contact."
          action={
            <Button asChild>
              <Link href="/accounts">Go to Accounts</Link>
            </Button>
          }
        />
      ) : (
        <p className="num text-sm">{counts.pendingDrafts} drafts waiting</p>
      )}
      <Card size="sm">
        <CardHeader>
          <CardTitle>
            <h2>Keyboard</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="space-y-2">
            {KEYS.map((k) => (
              <div key={k.label} className="flex items-center justify-between gap-3 text-sm">
                <dt>{k.label}</dt>
                <dd>
                  <KbdGroup>
                    {k.keys.map((key) => (
                      <Kbd key={key}>{key}</Kbd>
                    ))}
                  </KbdGroup>
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
