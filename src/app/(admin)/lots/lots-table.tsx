"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createColumnHelper, createFilteredRowModel, createSortedRowModel, filterFns, flexRender,
  columnFilteringFeature, globalFilteringFeature, rowSortingFeature, sortFns, tableFeatures, useTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RipenessBadge, LotStatusBadge } from "@/components/status";
import { fmtDate, fmtPh, STAGE_LABEL, MODE_LABEL } from "@/lib/format";
import type { Ripeness } from "@/lib/ripening";
import type { Lot, Route } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

export type LotTableRow = {
  id: string;
  containerId: string | null;
  slot: number | null;
  destination: string;
  mode: Route["mode"];
  stage: Lot["stage"];
  status: Lot["status"];
  boxes: number;
  plannedShipAt: number;
  shipped: boolean;
  consumeAt: number;
  phNow: number;
  phAtConsume: number;
  ripeness: Ripeness;
  delayDays: number;
};

// TanStack Table v9: 쓰는 기능(정렬·검색)만 골라 넣습니다.
const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns,
  filterFns,
});
const col = createColumnHelper<typeof features, LotTableRow>();
const FILTERS = [
  { key: "all", label: "전체" },
  { key: "active", label: "진행 중" },
  { key: "risk", label: "pH 경고" },
  { key: "done", label: "완료" },
] as const;

function SortHeader({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1 hover:text-foreground">
      {label}
      <ArrowUpDown className="size-3" />
    </button>
  );
}

export function LotsTable({ rows }: { rows: LotTableRow[] }) {
  const router = useRouter();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("active");

  const data = useMemo(
    () =>
      rows.filter((r) =>
        filter === "all" ? true
        : filter === "done" ? r.stage === "done"
        : filter === "risk" ? r.stage !== "done" && r.ripeness !== "ripe"
        : r.stage !== "done",
      ),
    [rows, filter],
  );

  const columns = useMemo(
    () => col.columns([
      col.accessor("id", {
        header: ({ column }) => <SortHeader label="로트" onClick={() => column.toggleSorting()} />,
        sortFn: "alphanumeric", // 1-2 다음에 1-10
        cell: (c) => <span className="font-medium tabular-nums">{c.getValue()}</span>,
      }),
      col.accessor("containerId", {
        header: "위치",
        cell: (c) => (c.getValue() ? `컨테이너 ${c.getValue()} ${c.row.original.slot}번 칸` : "—"),
      }),
      col.accessor("destination", {
        header: "목적지",
        cell: (c) => `${c.getValue()} ${MODE_LABEL[c.row.original.mode]}`,
      }),
      col.accessor("stage", {
        header: "단계",
        cell: (c) => (
          <span>
            {STAGE_LABEL[c.getValue()]}
            {c.row.original.delayDays > 0 && c.getValue() !== "done" && (
              <span className="ml-1.5 rounded bg-warn-bg px-1.5 py-0.5 text-xs text-warn">지연 {Math.round(c.row.original.delayDays)}일</span>
            )}
          </span>
        ),
      }),
      col.accessor("plannedShipAt", {
        header: ({ column }) => <SortHeader label="출하일" onClick={() => column.toggleSorting()} />,
        cell: (c) => (
          <span className={cn(!c.row.original.shipped && "text-primary")}>
            {fmtDate(c.getValue())}
            {!c.row.original.shipped && " 예정"}
          </span>
        ),
      }),
      col.accessor("phNow", {
        header: ({ column }) => <SortHeader label="현재 pH" onClick={() => column.toggleSorting()} />,
        cell: (c) => fmtPh(c.getValue()),
      }),
      col.accessor("phAtConsume", {
        header: ({ column }) => <SortHeader label="소비 시점 pH" onClick={() => column.toggleSorting()} />,
        cell: (c) => (
          <span className="flex items-center gap-2">
            <span className="w-10 font-medium">{fmtPh(c.getValue())}</span>
            <RipenessBadge status={c.row.original.ripeness} />
          </span>
        ),
      }),
      col.accessor("consumeAt", {
        header: "소비 예정",
        cell: (c) => fmtDate(c.getValue()),
      }),
      col.accessor("status", {
        header: "처리 상태",
        cell: (c) => <LotStatusBadge status={c.getValue()} />,
      }),
    ]),
    [],
  );

  const table = useTable({
    features,
    data,
    columns,
    state: { sorting, globalFilter: query },
    onSortingChange: setSorting,
    onGlobalFilterChange: setQuery,
    globalFilterFn: (row, _id, value: string) =>
      `${row.original.id} ${row.original.destination}`.toLowerCase().includes(value.toLowerCase()),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="로트 번호나 목적지로 찾기" className="pl-8" />
        </div>
        <div className="flex rounded-lg border bg-card p-0.5" role="tablist">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn("rounded-md px-3 py-1 text-sm", filter === f.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-sm text-muted-foreground">{table.getRowModel().rows.length}개</span>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((hg) => (
              <TableRow key={hg.id}>
                {hg.headers.map((h) => (
                  <TableHead key={h.id} className="text-muted-foreground">
                    {flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-10 text-center text-muted-foreground">조건에 맞는 로트가 없어요.</TableCell>
              </TableRow>
            )}
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} onClick={() => router.push(`/lots/${row.original.id}`)} className="cursor-pointer">
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
