import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { METRIC_DEFINITIONS } from "@/lib/metrics/definitions";
import { MIN_SAMPLE } from "@/lib/metrics/sample";

export const metadata: Metadata = { title: "Metrics" };

/** Definitions are static; values come from SQL views once outcomes exist (Milestone 5). */
export default function MetricsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Metrics" description="Commercial outcomes computed from stored events. Demo data is excluded." />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Definitions</h2>
          </CardTitle>
          <CardDescription>Every rate needs at least {MIN_SAMPLE} items in its denominator before it is shown.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Metric</TableHead>
                <TableHead>Numerator</TableHead>
                <TableHead>Denominator</TableHead>
                <TableHead className="pr-4 text-right">Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {METRIC_DEFINITIONS.map((m) => (
                <TableRow key={m.name} className="h-10">
                  <TableCell className="pl-4 font-medium">{m.name}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-normal">{m.numerator}</TableCell>
                  <TableCell className="text-muted-foreground whitespace-normal">{m.denominator}</TableCell>
                  <TableCell className="pr-4 text-right">
                    <Badge variant="outline" className="font-normal">
                      Not enough data
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
