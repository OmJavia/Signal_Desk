"use client";

import { TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Error state: what failed and a retry (spec §9). */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border p-8 text-center">
      <TriangleAlertIcon className="size-6" aria-hidden />
      <div className="space-y-1">
        <h1 className="text-base font-semibold">This screen could not load</h1>
        <p className="text-sm text-muted-foreground">
          The server returned an error while fetching data. Your work is safe. Try again, and if it keeps failing check the server
          logs
          {error.digest ? (
            <>
              {" "}
              for reference <span className="num">{error.digest}</span>
            </>
          ) : null}
          .
        </p>
      </div>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
