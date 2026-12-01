import { CircleDashedIcon, CircleIcon, LoaderIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { requireSession } from "@/lib/auth/session";
import { getPipelineStatus } from "@/lib/db/queries/overview";
import { relativeTime } from "@/lib/format";

/** Top-bar pill: never run / running (thin progress bar) / last run time. */
export async function PipelineStatus() {
  const session = await requireSession();
  const run = await getPipelineStatus(session);
  const running = !!run?.running;
  const label = !run ? "Never run" : running ? "Running" : `Ran ${relativeTime(run.finishedAt ?? run.startedAt)}`;
  const Icon = !run ? CircleDashedIcon : running ? LoaderIcon : CircleIcon;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant="outline"
          className="relative hidden h-8 gap-1.5 overflow-hidden px-2.5 md:inline-flex"
          tabIndex={0}
          aria-label={`Pipeline: ${label}`}
        >
          <Icon aria-hidden className={running ? "motion-safe:animate-spin" : undefined} />
          <span className="text-xs">{label}</span>
          {running && (
            <span
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-px origin-left bg-foreground motion-safe:animate-[sd-progress_1.6s_ease-in-out_infinite]"
            />
          )}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        {!run ? "The pipeline has not run yet. Add boards to start." : `Last run started ${relativeTime(run.startedAt)}`}
      </TooltipContent>
    </Tooltip>
  );
}

export function PipelineStatusFallback() {
  return (
    <Badge variant="outline" className="hidden h-8 px-2.5 md:inline-flex" aria-label="Pipeline status loading">
      <span className="text-xs text-muted-foreground">Pipeline…</span>
    </Badge>
  );
}
