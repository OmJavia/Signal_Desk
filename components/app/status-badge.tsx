import { BanIcon, CheckIcon, CircleAlertIcon, CircleDashedIcon, Clock3Icon, LoaderIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Monochrome status badges (spec §12). Status is carried by fill, outline style, weight,
 * icon and label, never by hue.
 */
export type Status =
  "pending" | "approved" | "delivered" | "rejected" | "failed" | "suppressed" | "ok" | "never" | "queued" | "running";

const STYLES: Record<Status, { className: string; icon?: typeof CheckIcon; label: string }> = {
  pending: { className: "border-border", label: "Pending", icon: Clock3Icon },
  approved: { className: "border-foreground bg-foreground text-background", label: "Approved" },
  delivered: { className: "border-foreground bg-foreground text-background", label: "Delivered", icon: CheckIcon },
  rejected: { className: "border-border text-muted-foreground line-through", label: "Rejected" },
  failed: { className: "border-foreground font-semibold", label: "Failed", icon: CircleAlertIcon },
  suppressed: { className: "border-dashed border-foreground", label: "Suppressed", icon: BanIcon },
  ok: { className: "border-border", label: "Healthy", icon: CheckIcon },
  never: { className: "border-dashed border-border text-muted-foreground", label: "Not polled yet", icon: CircleDashedIcon },
  queued: { className: "border-border text-muted-foreground", label: "Queued", icon: Clock3Icon },
  running: { className: "border-border", label: "Polling", icon: LoaderIcon },
};

export function StatusBadge({ status, label, className }: { status: Status; label?: string; className?: string }) {
  const style = STYLES[status];
  const Icon = style.icon;
  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 text-xs font-medium whitespace-nowrap transition-all duration-150",
        style.className,
        className,
      )}
    >
      {Icon && <Icon aria-hidden className={cn("size-3", status === "running" && "motion-safe:animate-spin")} />}
      {label ?? style.label}
    </span>
  );
}
