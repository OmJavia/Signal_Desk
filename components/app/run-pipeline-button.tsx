"use client";

import { PlayIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { runPipelineNow } from "@/app/(app)/runs/actions";
import { Button } from "@/components/ui/button";

export function RunPipelineButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <Button
      variant={variant}
      disabled={pending}
      className="chroma-text-animate-parent group/run transition-all duration-300 active:scale-[0.98]"
      onClick={() =>
        start(async () => {
          const id = toast.loading("Polling every board…");
          try {
            const r = await runPipelineNow();
            if (r.status === "busy") toast.info("The pipeline is already running. Results will appear shortly.", { id });
            else if (r.status === "no_boards") toast.info("No boards to poll yet. Add a careers URL first.", { id });
            else {
              const t = r.totals;
              const parts = [
                `${t.boards_polled} board${t.boards_polled === 1 ? "" : "s"} polled`,
                `${t.postings_new} new posting${t.postings_new === 1 ? "" : "s"}`,
                `${t.signals_new} new signal${t.signals_new === 1 ? "" : "s"}`,
              ];
              if (t.boards_failed) parts.push(`${t.boards_failed} failed`);
              toast.success(parts.join(" · "), {
                id,
                description:
                  r.remaining > 0
                    ? `${r.remaining} board${r.remaining === 1 ? "" : "s"} still queued; they finish in the background.`
                    : undefined,
              });
            }
          } catch {
            toast.error("The run could not start. Check the server logs and try again.", { id });
          } finally {
            router.refresh();
          }
        })
      }
    >
      <PlayIcon
        aria-hidden
        className={`size-3.5 transition-transform duration-200 group-hover/run:scale-110 ${pending ? "animate-spin" : ""}`}
      />
      <span className="chroma-text-out chroma-text-out-animate">
        {pending ? "Running…" : "Run pipeline now"}
      </span>
      <span className="text-sm tabler-icon-arrow-right transition-transform duration-200" aria-hidden>
        →
      </span>
    </Button>
  );
}
