import { deriveHeaterPhases } from "./heater-phase";
import { readMetadataNumber, type PrintHistorySummary } from "./history";
import type {
  HeaterPhases,
  HeaterReading,
  HistoryScope,
  MoonrakerHeaterObject,
  MoonrakerHeaterQueryResponse,
  MoonrakerMetadataResponse,
  PrintFileMetadata,
  PrintHistoryJob,
} from "./types";

export interface PrintHistoryPage {
  jobs: PrintHistoryJob[];
  totalCount: number;
  /** False when the printer could not be reached and saved entries are shown. */
  printerReachable: boolean;
}

export async function fetchPrintHistoryPage({
  limit,
  start,
  scope,
}: {
  limit: number;
  start: number;
  scope: HistoryScope;
}): Promise<PrintHistoryPage> {
  const params = new URLSearchParams({
    limit: String(limit),
    start: String(start),
    scope,
  });

  const response = await fetch(`/api/printer/history?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`Failed to fetch print history (${response.status})`);
  }

  return (await response.json()) as PrintHistoryPage;
}

export async function fetchPrintHistorySummary(
  scope: HistoryScope
): Promise<PrintHistorySummary> {
  const params = new URLSearchParams({ scope });
  const response = await fetch(
    `/api/printer/history/summary?${params.toString()}`
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch print history totals (${response.status})`);
  }

  return (await response.json()) as PrintHistorySummary;
}

function normalizeHeaterReading(heater?: MoonrakerHeaterObject): HeaterReading {
  return {
    temperature:
      typeof heater?.temperature === "number" ? heater.temperature : null,
    target: typeof heater?.target === "number" ? heater.target : null,
    power: typeof heater?.power === "number" ? heater.power : null,
  };
}

function normalizePrintMetadata(
  metadata: Record<string, unknown> | undefined
): PrintFileMetadata {
  return {
    filamentTotalMm: readMetadataNumber(metadata, [
      "filament_total",
      "filament_used_total",
    ]),
    filamentTotalG: readMetadataNumber(metadata, [
      "filament_weight_total",
      "filament_weight",
      "filament_total_weight",
    ]),
    estimatedTimeSeconds: readMetadataNumber(metadata, ["estimated_time"]),
    printStartTime: readMetadataNumber(metadata, ["print_start_time"]),
  };
}

export async function fetchPrintMetadata(
  filename: string
): Promise<PrintFileMetadata | null> {
  const params = new URLSearchParams({ filename });
  const response = await fetch(`/api/printer/metadata?${params.toString()}`);

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch print metadata (${response.status})`);
  }

  const data = (await response.json()) as MoonrakerMetadataResponse;
  return normalizePrintMetadata(data.result);
}

export async function fetchHeaterPhases(): Promise<HeaterPhases> {
  const response = await fetch("/api/printer/heaters");

  if (!response.ok) {
    throw new Error(`Failed to fetch heater state (${response.status})`);
  }

  const data = (await response.json()) as MoonrakerHeaterQueryResponse;
  const status = data.result?.status;

  const normalizedNozzle = normalizeHeaterReading(status?.extruder);
  const normalizedBed = normalizeHeaterReading(status?.heater_bed);
  return {
    ...deriveHeaterPhases({ nozzle: normalizedNozzle, bed: normalizedBed }),
    raw: { nozzle: normalizedNozzle, bed: normalizedBed },
  };
}
