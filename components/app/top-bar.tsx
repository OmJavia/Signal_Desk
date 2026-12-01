"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { navItemFor } from "@/lib/nav";
import { CommandMenu } from "./command-menu";
import { ThemeToggle } from "./theme-toggle";

export function TopBar({ status }: { status: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const title = navItemFor(pathname)?.title ?? "SignalDesk";

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b border-border/60 glass-header px-3 md:px-4 transition-colors">
      <SidebarTrigger className="-ml-1" aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mr-1 self-center data-[orientation=vertical]:h-4" />
      <p className="truncate text-sm font-medium tracking-tight" aria-live="polite">
        {title}
      </p>
      <div className="ml-auto flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen(true)}
          className="h-8 gap-2 rounded-lg px-2.5 text-muted-foreground border-border/60 hover:border-border hover:text-foreground transition-all duration-200 sm:w-56 sm:justify-start"
          aria-keyshortcuts="Meta+K Control+K"
        >
          <SearchIcon aria-hidden className="size-3.5" />
          <span className="sr-only text-ui sm:not-sr-only">Jump to…</span>
          <KbdGroup className="ml-auto hidden sm:flex" aria-hidden>
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </Button>
        {status}
        <ThemeToggle />
      </div>
      <CommandMenu open={open} onOpenChange={setOpen} />
    </header>
  );
}
