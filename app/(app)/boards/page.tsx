import { Suspense } from "react";
import type { Metadata } from "next";
import { TableOfContentsIcon } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { RunPipelineButton } from "@/components/app/run-pipeline-button";
import { BlockSkeleton, TableSkeleton } from "@/components/app/screen-skeleton";
import { requireSession } from "@/lib/auth/session";
import { listBoards } from "@/lib/db/queries/boards";
import { boardUrl } from "@/lib/providers/ats";
import { AddBoards } from "./add-boards";
import { BoardsTable, type BoardView } from "./boards-table";

export const metadata: Metadata = { title: "Boards" };

export default function BoardsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Boards"
        description="Public careers pages SignalDesk polls every 6 hours. Only public job-board APIs are used."
        actions={<RunPipelineButton variant="outline" />}
      />
      <Suspense
        fallback={
          <div className="space-y-6">
            <BlockSkeleton className="h-56" />
            <TableSkeleton />
          </div>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const session = await requireSession();
  const boards = await listBoards(session);
  const views: BoardView[] = boards.map((b) => ({
    id: b.id,
    provider: b.provider,
    token: b.token,
    region: b.region,
    boardUrl: boardUrl(b.provider, b.token, b.region),
    lastPolledAt: b.lastPolledAt?.toISOString() ?? null,
    lastStatus: b.lastStatus,
    lastError: b.lastError,
    queued: b.queued,
    companyName: b.companyName,
    domain: b.domain,
    openPostings: b.openPostings,
    signals: b.signals,
  }));
  const failing = views.filter((b) => b.lastStatus === "error").length;

  return (
    <div className="space-y-6">
      <AddBoards autoFocus={views.length === 0} />
      {views.length === 0 ? (
        <EmptyState
          icon={TableOfContentsIcon}
          title="No boards yet"
          description="Paste a careers URL above. SignalDesk checks it live, then polls it every 6 hours."
        />
      ) : (
        <section aria-labelledby="boards-heading" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="boards-heading" className="text-base font-semibold">
              Watching <span className="num">{views.length}</span> board{views.length === 1 ? "" : "s"}
            </h2>
            {failing > 0 && (
              <p className="text-xs font-semibold" role="status">
                <span className="num">{failing}</span> failing
              </p>
            )}
          </div>
          <BoardsTable boards={views} />
        </section>
      )}
    </div>
  );
}
