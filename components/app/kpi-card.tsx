import { Card, CardContent } from "@/components/ui/card";
import { formatRate, type Rate } from "@/lib/metrics/sample";
import { CountUp } from "./count-up";

export function KpiCard({ label, value, hint }: { label: string; value: number | Rate; hint?: string }) {
  const isRate = typeof value !== "number";
  return (
    <Card
      size="sm"
      className="gap-1 border-border/70 hover:border-border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(0,0,0,0.05)] dark:hover:shadow-[0_4px_12px_rgba(255,255,255,0.03)] cursor-default"
    >
      <CardContent className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {isRate ? (
          <div>
            <p className={value.value === null ? "text-sm font-medium" : "num text-xl font-bold tracking-tight"}>{formatRate(value)}</p>
            <p className="num text-xs text-muted-foreground">n = {value.denominator}</p>
          </div>
        ) : (
          <div>
            <CountUp value={value} className="num text-xl font-bold tracking-tight" />
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
