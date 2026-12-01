import type { LucideIcon } from "lucide-react";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** One plain sentence and one action (spec §9). */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  note,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  note?: string;
}) {
  return (
    <Empty className="rounded-lg border border-dashed py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {(action || note) && (
        <EmptyContent>
          {action}
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </EmptyContent>
      )}
    </Empty>
  );
}
