"use client";

import { EllipsisIcon, ExternalLinkIcon, RefreshCwIcon, SearchCheckIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { MotionRow } from "@/components/app/motion-row";
import { StatusBadge } from "@/components/app/status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { relativeTime } from "@/lib/format";
import { pollBoardNow, removeBoard, testBoard } from "./actions";

export type BoardView = {
  id: string;
  provider: "greenhouse" | "lever" | "ashby";
  token: string;
  region: "global" | "eu";
  boardUrl: string;
  lastPolledAt: string | null;
  lastStatus: "never" | "ok" | "error";
  lastError: string | null;
  queued: boolean;
  companyName: string;
  domain: string;
  openPostings: number;
  signals: number;
};

const PROVIDER_LABEL = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby" } as const;

function statusOf(b: BoardView) {
  if (b.queued) return <StatusBadge status="queued" />;
  if (b.lastStatus === "error") return <StatusBadge status="failed" label="Failing" />;
  if (b.lastStatus === "never") return <StatusBadge status="never" />;
  return <StatusBadge status="ok" />;
}

export function BoardsTable({ boards }: { boards: BoardView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<BoardView | null>(null);

  // While any board is waiting for its first poll, refresh every 3 s (up to 2 minutes).
  const waiting = boards.some((b) => b.queued);
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const id = setInterval(() => {
      if (Date.now() - started > 120_000) clearInterval(id);
      else router.refresh();
    }, 3_000);
    return () => clearInterval(id);
  }, [waiting, router]);

  const act = (fn: () => Promise<void>) => start(fn);

  return (
    <>
      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4 text-xs text-muted-foreground">Company</TableHead>
              <TableHead className="hidden text-xs text-muted-foreground md:table-cell">Board</TableHead>
              <TableHead className="text-right text-xs text-muted-foreground">Open</TableHead>
              <TableHead className="text-right text-xs text-muted-foreground">Signals</TableHead>
              <TableHead className="text-xs text-muted-foreground">Last poll</TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {boards.map((b, i) => (
              <MotionRow key={b.id} index={i} className="h-12">
                <TableCell className="pl-4">
                  <p className="font-medium">{b.companyName}</p>
                  <p className="num text-xs text-muted-foreground">{b.domain}</p>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <p className="text-ui">
                    {PROVIDER_LABEL[b.provider]}
                    {b.region === "eu" ? " · EU" : ""}
                  </p>
                  <p className="num text-xs text-muted-foreground">{b.token}</p>
                </TableCell>
                <TableCell className="num text-right">{b.lastStatus === "never" ? "—" : b.openPostings}</TableCell>
                <TableCell className="num text-right">{b.signals}</TableCell>
                <TableCell className="max-w-72 whitespace-normal">
                  <div className="flex flex-wrap items-center gap-2">
                    {statusOf(b)}
                    {b.lastPolledAt && (
                      <time className="num text-xs text-muted-foreground" dateTime={b.lastPolledAt} suppressHydrationWarning>
                        {relativeTime(new Date(b.lastPolledAt))}
                      </time>
                    )}
                  </div>
                  {b.lastStatus === "error" && b.lastError && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground" title={b.lastError}>
                      {b.lastError}
                    </p>
                  )}
                </TableCell>
                <TableCell className="pr-4 text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${b.companyName}`} disabled={pending}>
                        <EllipsisIcon aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem
                        onSelect={() =>
                          act(async () => {
                            const id = toast.loading(`Testing ${b.companyName}…`);
                            const r = await testBoard(b.id);
                            if (r.ok)
                              toast.success(`${b.companyName}: board is reachable, ${r.openPostings} open postings.`, { id });
                            else toast.error(`${b.companyName}: ${r.error}`, { id });
                          })
                        }
                      >
                        <SearchCheckIcon aria-hidden /> Test now
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() =>
                          act(async () => {
                            const r = await pollBoardNow(b.id);
                            toast.success(r.queued ? `Polling ${b.companyName}…` : `${b.companyName} is already queued.`);
                            router.refresh();
                          })
                        }
                      >
                        <RefreshCwIcon aria-hidden /> Poll now
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a href={b.boardUrl} target="_blank" rel="noreferrer noopener">
                          <ExternalLinkIcon aria-hidden /> Open board
                        </a>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => setConfirm(b)}>
                        <Trash2Icon aria-hidden /> Remove board…
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </MotionRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {confirm?.companyName}&apos;s board?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the board with its {confirm?.openPostings ?? 0} postings and {confirm?.signals ?? 0} signals. The
              company stays in Accounts. You can add the board again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const b = confirm;
                if (!b) return;
                act(async () => {
                  await removeBoard(b.id);
                  toast.success(`Removed ${b.companyName}'s board.`);
                  router.refresh();
                });
              }}
            >
              Remove board
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
