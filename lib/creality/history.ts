import type {
  JobMaterial,
  MoonrakerHistoryJob,
  PrintHistoryJob,
} from "./types";

export function readMetadataNumber(
  metadata: Record<string, unknown> | undefined,
  keys: string[]
): number | null {
  if (!metadata) return null;

  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (
      typeof value === "string" &&
      value.trim() !== "" &&
      !Number.isNaN(Number(value))
    ) {
      return Number(value);
    }
  }

  return null;
}

/**
 * OrcaSlicer joins multi-material profile names as `A";"B` and types as
 * `A;B`; single values come through as plain strings.
 */
export function splitNames(value: unknown): string[] {
  if (typeof value !== "string" || value.trim() === "") return [];
  return value
    .split(/"?\s*;\s*"?/)
    .map((item) => item.replace(/^"|"$/g, "").trim())
    .filter(Boolean);
}

function splitNumbers(value: unknown): number[] {
  if (typeof value === "number") return [value];
  if (typeof value !== "string" || value.trim() === "") return [];
  return value.split(/[,;]/).map((item) => Number(item.trim()));
}

/**
 * Splits the job's filament use across the materials it was sliced with.
 *
 * Moonraker's metadata holds the slicer's planned weight for the whole file,
 * so it is scaled by how much filament was actually extruded: a print that
 * failed early used only a fraction of what was planned.
 */
function parseMaterials(
  metadata: Record<string, unknown> | undefined,
  usedMm: number | null
): JobMaterial[] {
  const names = splitNames(metadata?.filament_name);
  const types = splitNames(metadata?.filament_type);
  const count = Math.max(names.length, types.length);
  if (count === 0) return [];

  const plannedMm = readMetadataNumber(metadata, [
    "filament_total",
    "filament_used_total",
  ]);
  const plannedG = readMetadataNumber(metadata, [
    "filament_weight_total",
    "filament_weight",
    "filament_total_weight",
  ]);

  const usedFraction =
    usedMm != null && plannedMm != null && plannedMm > 0
      ? usedMm / plannedMm
      : usedMm == null
        ? 1
        : null;

  // Share of the planned filament each tool was sliced to use.
  const toolLengths = splitNumbers(metadata?.filament_color_used);
  const toolLengthSum = toolLengths.reduce((sum, length) => sum + length, 0);
  const useToolLengths =
    count > 1 &&
    toolLengths.length === count &&
    toolLengths.every(Number.isFinite) &&
    toolLengthSum > 0;

  const materials: JobMaterial[] = [];
  for (let index = 0; index < count; index++) {
    const share =
      count === 1
        ? 1
        : useToolLengths
          ? toolLengths[index] / toolLengthSum
          : 1 / count;

    const type = types[index] ?? null;
    materials.push({
      name: names[index] ?? type ?? "Unknown",
      type,
      grams:
        plannedG != null && usedFraction != null
          ? plannedG * share * usedFraction
          : null,
      lengthMm: usedMm != null ? usedMm * share : null,
    });
  }

  return materials;
}

export function normalizeJob(
  job: MoonrakerHistoryJob,
  { archived = false }: { archived?: boolean } = {}
): PrintHistoryJob {
  const filamentUsedMm =
    job.filament_used ??
    job.filament_used_total ??
    readMetadataNumber(job.metadata, [
      "filament_used",
      "filament_used_total",
      "filament_total",
    ]);

  const materials = parseMaterials(job.metadata, filamentUsedMm);
  const materialGrams = materials.map((material) => material.grams);
  const filamentUsedG =
    materialGrams.length > 0 && materialGrams.every((grams) => grams != null)
      ? materialGrams.reduce<number>((sum, grams) => sum + (grams ?? 0), 0)
      : null;

  return {
    id: job.job_id ?? job.filename ?? crypto.randomUUID(),
    filename: job.filename ?? "Unknown",
    status: job.status ?? "unknown",
    startTime: job.start_time ?? null,
    endTime: job.end_time ?? null,
    durationSeconds: job.print_duration ?? job.total_duration ?? null,
    filamentUsedMm,
    filamentUsedG,
    materials,
    archived,
    fileExists: typeof job.exists === "boolean" ? job.exists : null,
  };
}

export interface MaterialUsage {
  name: string;
  type: string | null;
  grams: number;
  lengthMm: number;
  jobCount: number;
}

export interface LifetimeTotals {
  totalJobs: number;
  totalPrintSeconds: number;
  totalFilamentMm: number;
}

export interface PrintHistorySummary {
  /** Jobs summarized: the printer's list plus saved entries, per the scope. */
  jobCount: number;
  /** Of jobCount, how many the printer no longer lists. */
  archivedCount: number;
  statusCounts: Record<string, number>;
  totalPrintSeconds: number;
  totalFilamentMm: number;
  totalFilamentG: number;
  longestPrintSeconds: number;
  /** Filament used per slicer profile, most used first. */
  materials: MaterialUsage[];
  /** False when the printer could not be reached and saved entries are shown. */
  printerReachable: boolean;
  /**
   * Moonraker's running totals. These outlive pruned history entries, so
   * they can be larger than the sums of the list above.
   */
  lifetime: LifetimeTotals | null;
}

export function summarizeJobs(
  jobs: PrintHistoryJob[],
  lifetime: LifetimeTotals | null,
  printerReachable: boolean
): PrintHistorySummary {
  const statusCounts: Record<string, number> = {};
  const materials = new Map<string, MaterialUsage>();
  let totalPrintSeconds = 0;
  let totalFilamentMm = 0;
  let totalFilamentG = 0;
  let longestPrintSeconds = 0;

  for (const job of jobs) {
    statusCounts[job.status] = (statusCounts[job.status] ?? 0) + 1;

    const duration = job.durationSeconds ?? 0;
    if (Number.isFinite(duration) && duration > 0) {
      totalPrintSeconds += duration;
      longestPrintSeconds = Math.max(longestPrintSeconds, duration);
    }
    if (job.filamentUsedMm != null && job.filamentUsedMm > 0) {
      totalFilamentMm += job.filamentUsedMm;
    }
    if (job.filamentUsedG != null && job.filamentUsedG > 0) {
      totalFilamentG += job.filamentUsedG;
    }

    for (const material of job.materials) {
      const usage = materials.get(material.name) ?? {
        name: material.name,
        type: material.type,
        grams: 0,
        lengthMm: 0,
        jobCount: 0,
      };
      usage.grams += material.grams ?? 0;
      usage.lengthMm += material.lengthMm ?? 0;
      usage.jobCount += 1;
      materials.set(material.name, usage);
    }
  }

  return {
    jobCount: jobs.length,
    archivedCount: jobs.filter((job) => job.archived).length,
    statusCounts,
    totalPrintSeconds,
    totalFilamentMm,
    totalFilamentG,
    longestPrintSeconds,
    materials: [...materials.values()].sort((a, b) => b.grams - a.grams),
    lifetime,
    printerReachable,
  };
}
