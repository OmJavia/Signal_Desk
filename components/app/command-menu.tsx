"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { LogOutIcon } from "lucide-react";
import { useTheme } from "next-themes";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { ALL_NAV_ITEMS } from "@/lib/nav";
import { THEMES } from "./theme-toggle";

/** "G then <key>" jumps, shown in the menu so they are discoverable. */
export const GO_SHORTCUTS: Record<string, string> = {
  o: "/overview",
  r: "/review",
  a: "/accounts",
  s: "/signals",
  b: "/boards",
  u: "/runs",
  c: "/outcomes",
  m: "/metrics",
  e: "/evals",
  ",": "/settings",
};
const shortcutFor = (href: string) => Object.entries(GO_SHORTCUTS).find(([, h]) => h === href)?.[0];

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const { setTheme } = useTheme();
  const pendingG = useRef<number | null>(null);
  const signOutForm = useRef<HTMLFormElement>(null);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }
      if (open || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (pendingG.current !== null) {
        const href = GO_SHORTCUTS[e.key.toLowerCase()];
        window.clearTimeout(pendingG.current);
        pendingG.current = null;
        if (href) {
          e.preventDefault();
          router.push(href);
        }
        return;
      }
      if (e.key.toLowerCase() === "g") {
        pendingG.current = window.setTimeout(() => (pendingG.current = null), 1200);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, router]);

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  return (
    <>
      <CommandDialog open={open} onOpenChange={onOpenChange} title="Command menu" description="Jump to a screen or run a command">
        <Command>
          <CommandInput placeholder="Jump to a screen or run a command…" />
          <CommandList>
            <CommandEmpty>No matching command.</CommandEmpty>
            <CommandGroup heading="Go to">
              {ALL_NAV_ITEMS.map((item) => {
                const key = shortcutFor(item.href);
                return (
                  <CommandItem
                    key={item.href}
                    value={`${item.title} ${item.description} ${(item.keywords ?? []).join(" ")}`}
                    onSelect={() => run(() => router.push(item.href))}
                  >
                    <item.icon aria-hidden />
                    <span>{item.title}</span>
                    <span className="truncate text-xs text-muted-foreground">{item.description}</span>
                    {key && <CommandShortcut className="num">G {key.toUpperCase()}</CommandShortcut>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Theme">
              {THEMES.map((t) => (
                <CommandItem key={t.value} value={`theme ${t.label}`} onSelect={() => run(() => setTheme(t.value))}>
                  <t.icon aria-hidden />
                  {t.label} theme
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Account">
              <CommandItem value="sign out log out" onSelect={() => run(() => signOutForm.current?.requestSubmit())}>
                <LogOutIcon aria-hidden />
                Sign out
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
      <form ref={signOutForm} action="/auth/signout" method="post" hidden />
    </>
  );
}
