import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="num text-xs text-muted-foreground">404</p>
      <h1 className="text-lg font-semibold">This page does not exist</h1>
      <Button asChild variant="outline">
        <Link href="/overview">Back to Overview</Link>
      </Button>
    </main>
  );
}
