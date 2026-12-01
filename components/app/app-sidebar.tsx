"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { NAV_GROUPS, SETTINGS_ITEM, type NavItem } from "@/lib/nav";
import { Logo } from "./logo";

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <SidebarMenuItem className="relative">
      {active && (
        <motion.span
          layoutId="sidebar-active-indicator"
          aria-hidden
          transition={{ type: "spring", stiffness: 400, damping: 32 }}
          className="absolute inset-0 rounded-lg bg-sidebar-accent border border-sidebar-border/40"
        />
      )}
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={item.title}
        className="relative data-active:bg-transparent data-active:font-semibold hover:bg-sidebar-accent/70 transition-all duration-150"
      >
        <Link href={item.href} aria-current={active ? "page" : undefined} onClick={() => isMobile && setOpenMobile(false)}>
          <item.icon aria-hidden strokeWidth={active ? 2.25 : 1.75} />
          <span>{item.title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ footer }: { footer: React.ReactNode }) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Sidebar collapsible="icon" aria-label="Main navigation">
      <SidebarHeader className="h-12 justify-center border-b border-sidebar-border px-3 group-data-[collapsible=icon]:px-2">
        <Link href="/overview" className="flex items-center gap-2 rounded-md font-semibold" aria-label="SignalDesk home">
          <Logo className="size-6 shrink-0" />
          <span className="truncate text-sm tracking-tight group-data-[collapsible=icon]:hidden">SignalDesk</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <NavLink key={item.href} item={item} active={isActive(item.href)} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <NavLink item={SETTINGS_ITEM} active={isActive(SETTINGS_ITEM.href)} />
        </SidebarMenu>
        {footer}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
