import { readMetadataNumber } from "./history";
import type { MoonrakerHistoryJob } from "./types";

export type HistoryExportFormat = "csv" | "json";

export type HistoryExportRecord = MoonrakerHistoryJob & { archived: boolean };

type ExportValue = string | number | boolean | null;

function text(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/** Moonraker reports Unix seconds. */
function isoTime(seconds: number | undefined): string | null {
  return seconds ? new Date(seconds * 1000).toISOString() : null;
}

/**
 * The exported fields, in column order. These are the printer's own values.
 * Those read from file metadata are empty when the printer had none.
 */
const COLUMNS: Record<string, (job: HistoryExportRecord) => ExportValue> = {
  job_id: (job) => job.job_id ?? null,
  filename: (job) => job.filename ?? null,
  status: (job) => job.status ?? null,
  start_time: (job) => isoTime(job.start_time),
  end_time: (job) => isoTime(job.end_time),
  print_duration_s: (job) => job.print_duration ?? null,
  total_duration_s: (job) => job.total_duration ?? null,
  filament_used_mm: (job) => job.filament_used ?? null,
  slicer: (job) => text(job.metadata?.slicer),
  estimated_time_s: (job) =>
    readMetadataNumber(job.metadata, ["estimated_time"]),
  filament_name: (job) => text(job.metadata?.filament_name),
  filament_type: (job) => text(job.metadata?.filament_type),
  planned_filament_mm: (job) =>
    readMetadataNumber(job.metadata, ["filament_total"]),
  planned_filament_g: (job) =>
    readMetadataNumber(job.metadata, ["filament_weight_total"]),
  layer_height_mm: (job) =>
    readMetadataNumber(job.metadata, ["layer_height"]),
  object_height_mm: (job) =>
    readMetadataNumber(job.metadata, ["object_height"]),
  file_exists: (job) => job.exists ?? null,
  archived: (job) => job.archived,
};

function toRow(job: HistoryExportRecord): Record<string, ExportValue> {
  return Object.fromEntries(
    Object.entries(COLUMNS).map(([name, read]) => [name, read(job)]),
  );
}

function csvCell(value: ExportValue): string {
  if (value == null) return "";
  let cell = String(value);
  // Spreadsheets run text starting with these characters as a formula.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(cell)) {
    cell = `'${cell}`;
  }
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

export function toHistoryCsv(jobs: HistoryExportRecord[]): string {
  const names = Object.keys(COLUMNS);
  const lines = [
    names.join(","),
    ...jobs.map((job) => {
      const row = toRow(job);
      return names.map((name) => csvCell(row[name])).join(",");
    }),
  ];
  // The byte order mark makes Excel read the file as UTF-8.
  return `﻿${lines.join("\r\n")}\r\n`;
}

export function toHistoryJson(jobs: HistoryExportRecord[]): string {
  return `${JSON.stringify(jobs.map(toRow), null, 2)}\n`;
}
