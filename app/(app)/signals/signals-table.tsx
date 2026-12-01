"use client";

import {
  createColumnHelper,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  columnFilteringFeature,
  filterFn_equalsString,
  filterFn_includesString,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_datetime,
  tableFeatures,
  useTable,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  SearchIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { MotionRow } from "@/components/app/motion-row";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { relativeTime } from "@/lib/format";
import type { SignalRow } from "@/lib/db/queries/signals";

const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric, datetime: sortFn_datetime },
  filterFns: { includesString: filterFn_includesString, equalsString: filterFn_equalsString },
});

const helper = createColumnHelper<typeof features, SignalRow>();
const PROVIDER_LABEL = { greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby" } as const;
const FAMILY_LABEL: Record<string, string> = { engineering: "Engineering", product: "Product", gtm: "GTM" };

const columns = helper.columns([
  helper.accessor("company", {
    header: "Company",
    sortFn: "alphanumeric",
    filterFn: "includesString",
    cell: (c) => (
      <div className="min-w-0">
        <p className="truncate font-medium">{c.getValue()}</p>
        <p className="num truncate text-xs text-muted-foreground">{c.row.original.domain}</p>
      </div>
    ),
  }),
  helper.accessor("title", {
    header: "Role",
    sortFn: "alphanumeric",
    filterFn: "includesString",
    cell: (c) => {
      const r = c.row.original;
      return (
        <div className="min-w-0 max-w-[28rem]">
          {r.url ? (
            <a
              href={r.url}
              target="_blank"
              rel="noreferrer noopener"
              className="group inline-flex max-w-full items-center gap-1 underline-offset-4 hover:underline"
            >
              <span className="truncate">{r.title}</span>
              <ExternalLinkIcon
                className="size-3 shrink-0 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                aria-hidden
              />
              <span className="sr-only">(opens job posting)</span>
            </a>
          ) : (
            <span className="truncate">{r.title}</span>
          )}
          <p className="truncate text-xs text-muted-foreground">
            {r.location ?? "Location unknown"}
            {r.closed ? " · Closed" : ""}
          </p>
        </div>
      );
    },
  }),
  helper.accessor("family", {
    header: "Family",
    filterFn: "equalsString",
    enableSorting: false,
    cell: (c) => <span className="text-ui">{c.getValue() ? (FAMILY_LABEL[c.getValue()!] ?? c.getValue()) : "—"}</span>,
  }),
  helper.accessor((r) => r.postedAt ?? r.detectedAt, {
    id: "posted",
    header: "Posted",
    sortFn: "alphanumeric",
    cell: (c) => {
      const r = c.row.original;
      return r.postedAt ? (
        <time className="num text-xs" dateTime={r.postedAt} suppressHydrationWarning>
          {relativeTime(new Date(r.postedAt))}
        </time>
      ) : (
        <span className="text-xs text-muted-foreground">Unknown</span>
      );
    },
  }),
  helper.accessor("provider", {
    header: "Source",
    enableSorting: false,
    cell: (c) => <span className="text-ui">{PROVIDER_LABEL[c.getValue()]}</span>,
  }),
  helper.accessor("qualified", {
    header: "Qualified",
    enableSorting: false,
    cell: (c) => {
      const v = c.getValue();
      if (v === null) return <StatusBadge status="pending" label="Pending" />;
      return v ? <StatusBadge status="approved" label="Match" /> : <StatusBadge status="rejected" label="No match" />;
    },
  }),
  helper.accessor("confidence", {
    header: "Confidence",
    sortFn: "alphanumeric",
    cell: (c) => <span className="num text-xs">{c.getValue() === null ? "—" : c.getValue()!.toFixed(2)}</span>,
  }),
]);

const RANGES = { all: Infinity, "7d": 7, "30d": 30 } as const;
type Range = keyof typeof RANGES;

export function SignalsTable({ rows }: { rows: SignalRow[] }) {
  const [range, setRange] = useState<Range>("all");
  const [family, setFamily] = useState<string>("all");
  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "posted", desc: true }]);
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  // Captured once per mount so the date tabs filter against a stable "now".
  const [now] = useState(() => Date.now());

  const data = useMemo(() => {
    const cutoff = RANGES[range] === Infinity ? 0 : now - RANGES[range] * 86_400_000;
    return rows.filter((r) => new Date(r.detectedAt).getTime() >= cutoff && (family === "all" || r.family === family));
  }, [rows, range, family, now]);

  const families = useMemo(() => [...new Set(rows.map((r) => r.family).filter((f): f is string => !!f))].sort(), [rows]);

  const table = useTable({
    features,
    columns,
    data,
    state: { sorting, globalFilter, pagination },
    onSortingChange: setSorting,
    onGlobalFilterChange: (v) => {
      setGlobalFilter(typeof v === "function" ? v(globalFilter) : v);
      setPagination((p) => ({ ...p, pageIndex: 0 }));
    },
    onPaginationChange: setPagination,
    globalFilterFn: "includesString",
  });

  const visible = table.getRowModel().rows;
  const total = table.getFilteredRowModel().rows.length;
  const pageCount = Math.max(1, Math.ceil(total / pagination.pageSize));

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Tabs
          value={range}
          onValueChange={(v) => {
            setRange(v as Range);
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
        >
          <TabsList aria-label="Detected within">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="7d">Last 7 days</TabsTrigger>
            <TabsTrigger value="30d">Last 30 days</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={family}
            onValueChange={(v) => {
              setFamily(v);
              setPagination((p) => ({ ...p, pageIndex: 0 }));
            }}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="Role family">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All families</SelectItem>
              {families.map((f) => (
                <SelectItem key={f} value={f}>
                  {FAMILY_LABEL[f] ?? f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={globalFilter}
              onChange={(e) => table.setGlobalFilter(e.target.value)}
              placeholder="Search company or role"
              aria-label="Search signals"
              className="w-full pl-8 sm:w-64"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header, i) => {
                  const sortable = header.column.getCanSort();
                  const dir = header.column.getIsSorted();
                  return (
                    <TableHead
                      key={header.id}
                      className={`text-xs text-muted-foreground ${i === 0 ? "pl-4" : ""}`}
                      aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : sortable ? "none" : undefined}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="-ml-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <table.FlexRender header={header} />
                          {dir === "asc" ? (
                            <ArrowUpIcon className="size-3" aria-hidden />
                          ) : dir === "desc" ? (
                            <ArrowDownIcon className="size-3" aria-hidden />
                          ) : (
                            <ArrowUpDownIcon className="size-3 opacity-50" aria-hidden />
                          )}
                        </button>
                      ) : (
                        <table.FlexRender header={header} />
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {visible.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columns.length} className="h-24 text-center text-sm text-muted-foreground">
                  No signals match these filters.
                </TableCell>
              </TableRow>
            ) : (
              visible.map((row, i) => (
                <MotionRow key={row.id} index={i} className="h-12">
                  {row.getAllCells().map((cell, j) => (
                    <TableCell key={cell.id} className={j === 0 ? "pl-4" : undefined}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
                </MotionRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <p className="num" aria-live="polite">
          {total === 0
            ? "0 signals"
            : `${pagination.pageIndex * pagination.pageSize + 1}–${Math.min(total, (pagination.pageIndex + 1) * pagination.pageSize)} of ${total}`}
        </p>
        <div className="flex items-center gap-2">
          <span className="num">
            Page {pagination.pageIndex + 1} of {pageCount}
          </span>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            aria-label="Previous page"
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            aria-label="Next page"
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}
