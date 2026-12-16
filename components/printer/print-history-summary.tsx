"use client";

import { Skeleton } from "@/components/ui/skeleton";
import type { PrintHistorySummary } from "@/lib/creality/history";
import type { HistoryScope } from "@/lib/creality/types";
import { estimateFilamentCost, formatCost } from "@/lib/filament-cost";
import type { FilamentPrices } from "@/lib/settings/types";
import type { ReactNode } from "react";
import { PrintJobStatusBadge } from "./print-job-status";

const numberFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

export function formatFilamentLength(mm: number): string {
  if (mm >= 1_000_000) return `${numberFormat.format(mm / 1_000_000)} km`;
  if (mm >= 1000) return `${numberFormat.format(mm / 1000)} m`;
  return `${numberFormat.format(mm)} mm`;
}

export function formatFilamentWeight(grams: number): string {
  if (grams >= 1000) return `${numberFormat.format(grams / 1000)} kg`;
  return `${numberFormat.format(grams)} g`;
}

function formatHours(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 100) return `${hours.toLocaleString()}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5 border border-border/60 p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
      {detail ? (
        <span className="truncate text-xs text-muted-foreground">{detail}</span>
      ) : null}
    </div>
  );
}

export function PrintHistorySummaryPanel({
  summary,
  prices,
  scope,
  isLoading,
}: {
  summary: PrintHistorySummary | undefined;
  prices: FilamentPrices;
  scope: HistoryScope;
  isLoading: boolean;
}) {
  if (!summary) {
    if (!isLoading) return null;
    return (
      <div className="space-y-3">
        <Skeleton className="h-5 w-64" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-20" />
          ))}
        </div>
      </div>
    );
  }

  const statuses = Object.entries(summary.statusCounts).sort(
    ([, a], [, b]) => b - a,
  );

  const completed = summary.statusCounts.completed ?? 0;
  const finished = summary.jobCount - (summary.statusCounts.in_progress ?? 0);
  const successRate = finished > 0 ? (completed / finished) * 100 : null;

  const estimate = estimateFilamentCost(summary.materials, prices);
  const unpricedGrams = summary.materials
    .filter((material) => estimate?.unpriced.includes(material.name) ?? true)
    .reduce((sum, material) => sum + material.grams, 0);

  const lifetime = summary.lifetime;
  const showLifetime =
    scope === "all" && lifetime != null && lifetime.totalJobs > summary.jobCount;
  const scopeText =
    scope === "printer"
      ? "still in the printer's history"
      : scope === "archived"
        ? "the printer no longer lists, kept by Creality Hub"
        : summary.archivedCount > 0
          ? `in the printer's history and Creality Hub's archive (${summary.archivedCount} archived)`
          : "in the printer's history";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {statuses.map(([status, count]) => (
          <PrintJobStatusBadge key={status} status={status} count={count} />
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat
          label="Print time"
          value={formatHours(summary.totalPrintSeconds)}
          detail={
            summary.longestPrintSeconds > 0
              ? `Longest ${formatHours(summary.longestPrintSeconds)}`
              : undefined
          }
        />
        <Stat
          label="Filament length"
          value={formatFilamentLength(summary.totalFilamentMm)}
          detail={
            summary.jobCount > 0
              ? `${formatFilamentLength(
                  summary.totalFilamentMm / summary.jobCount,
                )} per print`
              : undefined
          }
        />
        <Stat
          label="Filament weight"
          value={formatFilamentWeight(summary.totalFilamentG)}
          detail={
            summary.materials[0]
              ? `Most used: ${summary.materials[0].name}`
              : undefined
          }
        />
        <Stat
          label="Est. filament cost"
          value={estimate ? formatCost(estimate.cost) : "—"}
          detail={
            !estimate
              ? "Set filament prices"
              : unpricedGrams > 0
                ? `Excludes ${formatFilamentWeight(unpricedGrams)} unpriced`
                : summary.jobCount > 0
                  ? `${formatCost(estimate.cost / summary.jobCount)} per print`
                  : undefined
          }
        />
        <Stat
          label="Success rate"
          value={successRate != null ? `${successRate.toFixed(1)}%` : "—"}
          detail={`${completed} of ${finished} finished`}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Totals cover the {summary.jobCount} print
        {summary.jobCount === 1 ? "" : "s"} {scopeText}. Weight for prints that stopped early is scaled to the filament they
        used.
        {showLifetime
          ? ` Moonraker's lifetime count is ${lifetime.totalJobs.toLocaleString()} jobs, ${formatHours(
              lifetime.totalPrintSeconds,
            )} and ${formatFilamentLength(
              lifetime.totalFilamentMm,
            )}; entries it dropped before Creality Hub saved them cannot be recovered.`
          : null}
      </p>
    </div>
  );
}
