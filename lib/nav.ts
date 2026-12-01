import {
  ActivityIcon,
  BarChart3Icon,
  Building2Icon,
  FlaskConicalIcon,
  InboxIcon,
  LayoutDashboardIcon,
  type LucideIcon,
  RadarIcon,
  ReplyIcon,
  SettingsIcon,
  TableOfContentsIcon,
} from "lucide-react";

export type NavItem = { href: string; title: string; icon: LucideIcon; description: string; keywords?: string[] };

export const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Work",
    items: [
      {
        href: "/overview",
        title: "Overview",
        icon: LayoutDashboardIcon,
        description: "Pipeline health at a glance",
        keywords: ["home", "dashboard"],
      },
      {
        href: "/review",
        title: "Review",
        icon: InboxIcon,
        description: "Approve, edit or reject drafts",
        keywords: ["queue", "approve"],
      },
      {
        href: "/accounts",
        title: "Accounts",
        icon: Building2Icon,
        description: "Companies, briefs and scores",
        keywords: ["companies"],
      },
      { href: "/signals", title: "Signals", icon: RadarIcon, description: "New hiring signals", keywords: ["jobs", "postings"] },
    ],
  },
  {
    label: "Pipeline",
    items: [
      {
        href: "/boards",
        title: "Boards",
        icon: TableOfContentsIcon,
        description: "Careers pages being watched",
        keywords: ["greenhouse", "lever", "ashby"],
      },
      {
        href: "/runs",
        title: "Runs",
        icon: ActivityIcon,
        description: "Pipeline runs, failures and cost",
        keywords: ["jobs", "dlq"],
      },
    ],
  },
  {
    label: "Results",
    items: [
      {
        href: "/outcomes",
        title: "Outcomes",
        icon: ReplyIcon,
        description: "Record replies and meetings",
        keywords: ["replies"],
      },
      { href: "/metrics", title: "Metrics", icon: BarChart3Icon, description: "Reply and meeting rates", keywords: ["kpi"] },
      {
        href: "/evals",
        title: "Evals",
        icon: FlaskConicalIcon,
        description: "Model quality over prompt versions",
        keywords: ["quality"],
      },
    ],
  },
];

export const SETTINGS_ITEM: NavItem = {
  href: "/settings",
  title: "Settings",
  icon: SettingsIcon,
  description: "Seller profile, ICP and integrations",
  keywords: ["preferences", "icp", "profile"],
};

export const ALL_NAV_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

export function navItemFor(pathname: string): NavItem | undefined {
  return ALL_NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
}
