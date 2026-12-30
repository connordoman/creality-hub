import type { GcodeFile, GcodeFileDetails } from "@/lib/creality/types";

/** A file with its details, which are undefined while they are not known. */
export type FileRow = GcodeFile & {
  materials?: string[];
  /** Unix seconds, or null when there is no record of a print. */
  lastPrinted?: number | null;
};

export type FileSortKey =
  | "filename"
  | "materials"
  | "size"
  | "modified"
  | "lastPrinted";

export interface FileSort {
  key: FileSortKey;
  descending: boolean;
}

export const ANY = "any";
export const NO_MATERIAL = "none";

const AGE_LABELS = {
  within7: "Last 7 days",
  within30: "Last 30 days",
  over30: "Over 30 days ago",
  over90: "Over 90 days ago",
};

export const MODIFIED_LABELS = { [ANY]: "Any time", ...AGE_LABELS };
export const PRINTED_LABELS = {
  [ANY]: "Any time",
  ...AGE_LABELS,
  never: "No recorded print",
};

export interface FileFilters {
  /** A material, ANY or NO_MATERIAL. */
  material: string;
  modified: keyof typeof MODIFIED_LABELS;
  printed: keyof typeof PRINTED_LABELS;
}

export const NO_FILTERS: FileFilters = {
  material: ANY,
  modified: ANY,
  printed: ANY,
};

export function hasFilters(filters: FileFilters): boolean {
  return Object.values(filters).some((value) => value !== ANY);
}

/** Adds details to each file, but only those read from that exact version. */
export function toFileRows(
  files: GcodeFile[],
  details: GcodeFileDetails[] | undefined,
): FileRow[] {
  const byName = new Map(details?.map((detail) => [detail.filename, detail]));
  return files.map((file) => {
    const detail = byName.get(file.filename);
    return detail &&
      detail.size === file.size &&
      Math.abs(detail.modified - file.modified) < 1
      ? {
          ...file,
          materials: detail.materials,
          lastPrinted: detail.lastPrinted,
        }
      : file;
  });
}

/**
 * When the file was modified, or null for files written while the printer's
 * clock was not set, such as the factory samples, which are dated 1970.
 */
export function modifiedTime({ modified }: GcodeFile): number | null {
  return modified < 1e9 ? null : modified;
}

function matchesAge(
  seconds: number | null | undefined,
  filter: keyof typeof AGE_LABELS,
  nowMs: number,
): boolean {
  if (seconds == null) return false;
  const days = (nowMs / 1000 - seconds) / 86_400;
  switch (filter) {
    case "within7":
      return days <= 7;
    case "within30":
      return days <= 30;
    case "over30":
      return days > 30;
    case "over90":
      return days > 90;
  }
}

/** A file never matches a filter on something that is not known about it. */
export function matchesFilters(
  file: FileRow,
  { material, modified, printed }: FileFilters,
  nowMs: number,
): boolean {
  if (material === NO_MATERIAL) {
    if (file.materials?.length !== 0) return false;
  } else if (material !== ANY && !file.materials?.includes(material)) {
    return false;
  }

  if (modified !== ANY && !matchesAge(modifiedTime(file), modified, nowMs)) {
    return false;
  }

  if (printed === ANY) return true;
  if (printed === "never") return file.lastPrinted === null;
  return matchesAge(file.lastPrinted, printed, nowMs);
}

function sortValue(file: FileRow, key: FileSortKey): string | number | null {
  if (key === "materials") return file.materials?.join(", ") || null;
  if (key === "modified") return modifiedTime(file);
  return file[key] ?? null;
}

/** Files without a value come last in either direction. */
export function compareFiles(
  a: FileRow,
  b: FileRow,
  { key, descending }: FileSort,
): number {
  const x = sortValue(a, key);
  const y = sortValue(b, key);
  if (x === null || y === null) {
    return Number(x === null) - Number(y === null);
  }
  const order =
    typeof x === "number" && typeof y === "number"
      ? x - y
      : String(x).localeCompare(String(y), undefined, { numeric: true });
  return descending ? -order : order;
}
