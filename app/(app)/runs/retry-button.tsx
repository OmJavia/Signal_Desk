"use client";

import { RotateCcwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { StageQueue } from "@/lib/queue/pgmq";
import { retryDeadLetter } from "./actions";

export function RetryButton({ stage, msgId, label }: { stage: StageQueue; msgId: number; label: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      aria-label={`Retry ${label}`}
      onClick={() =>
        start(async () => {
          const r = await retryDeadLetter({ stage, msgId });
          if (r.ok) toast.success(`Retrying ${label}…`);
          else toast.error(r.message ?? "Couldn't retry this job.");
          router.refresh();
        })
      }
    >
      <RotateCcwIcon aria-hidden />
      Retry
    </Button>
  );
}
