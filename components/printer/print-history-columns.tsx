"use client";

import { Badge } from "@/components/ui/badge";
import { formatFilamentUsed } from "@/lib/creality/status";
import type { PrintHistoryJob } from "@/lib/creality/types";
import { estimateFilamentCost, formatCost } from "@/lib/filament-cost";
import type { FilamentPrices } from "@/lib/settings/types";
import type { ColumnDef } from "@tanstack/react-table";
import { Duration } from "../ui/duration";
import { DateTime } from "../ui/datetime";
import { PrintJobStatusBadge } from "./print-job-status";

const DASH = "—";

export function getPrintHistoryColumns(
  prices: FilamentPrices,
): ColumnDef<PrintHistoryJob>[] {
  return [
    {
      accessorKey: "filename",
      header: "File",
      cell: ({ row }) => {
        const { archived, fileExists } = row.original;
        return (
          <div className="flex max-w-80 items-center gap-1.5">
            <span className="truncate font-medium">
              {row.getValue("filename")}
            </span>
            {archived ? (
              <Badge
                variant="outline"
                className="text-muted-foreground"
                title="The printer no longer lists this print; Creality Hub kept a copy"
              >
                Archived
              </Badge>
            ) : null}
            {fileExists === false ? (
              <Badge
                variant="ghost"
                className="text-muted-foreground"
                title="The gcode file has been deleted from the printer"
              >
                File deleted
              </Badge>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <PrintJobStatusBadge status={String(row.getValue("status"))} />
      ),
    },
    {
      accessorKey: "startTime",
      header: "Started",
      cell: ({ row }) => <DateTime date={Number(row.getValue("startTime"))} />,
    },
    {
      accessorKey: "durationSeconds",
      header: "Duration",
      cell: ({ row }) => {
        const duration = Number(row.getValue("durationSeconds")) ?? 0;
        if (duration === 0) {
          return `${DASH}:${DASH}:${DASH}`;
        }
        return <Duration duration={duration} realTime={false} />;
      },
    },
    {
      id: "material",
      header: "Material",
      cell: ({ row }) => {
        const { materials } = row.original;
        if (materials.length === 0) return DASH;
        return (
          <span
            className="block max-w-40 truncate"
            title={materials.map((material) => material.name).join("\n")}
          >
            {materials
              .map((material) => material.type ?? material.name)
              .join(" + ")}
          </span>
        );
      },
    },
    {
      id: "filamentUsed",
      header: "Filament",
      cell: ({ row }) => {
        const { length, weight } = formatFilamentUsed(
          row.original.filamentUsedMm,
          row.original.filamentUsedG,
        );

        return (
          <span>
            {`${length?.value?.toFixed(2) ?? DASH} ${length?.unit ?? "m"} · ${
              weight?.value?.toFixed(1) ?? DASH
            } ${weight?.unit ?? "g"}`}
          </span>
        );
      },
    },
    {
      id: "cost",
      header: "Est. cost",
      cell: ({ row }) => {
        const { materials } = row.original;
        if (materials.length === 0) return DASH;

        const estimate = estimateFilamentCost(materials, prices);
        if (!estimate) {
          return (
            <span
              className="text-muted-foreground"
              title={`No price set for ${materials
                .map((material) => material.name)
                .join(", ")}`}
            >
              {DASH}
            </span>
          );
        }

        const partial = estimate.unpriced.length > 0;
        return (
          <span
            className="tabular-nums"
            title={
              partial
                ? `Excludes ${estimate.unpriced.join(", ")} (no price set)`
                : undefined
            }
          >
            {formatCost(estimate.cost)}
            {partial ? "*" : null}
          </span>
        );
      },
    },
  ];
}
