import "server-only";

import { GcodeFileError, queryPrinter } from "./gcode-files";
import { splitNames } from "./history";
import { getHistorySnapshot } from "./history-store";
import type { GcodeFileDetailsList, GcodeFileRef } from "./types";

interface ExtendedFile extends GcodeFileRef {
  filament_type?: string;
  print_start_time?: number | null;
}

/** File times are floats that can lose precision between the printer's APIs. */
const MODIFIED_TOLERANCE_S = 1;

/**
 * Material and last print of every file. Separate from the file list because
 * the printer takes over a second to read the metadata of a few hundred files.
 */
export async function listGcodeFileDetails(
  printerHost: string,
): Promise<GcodeFileDetailsList> {
  const [listing, history] = await Promise.all([
    queryPrinter<{ files?: ExtendedFile[] }>(
      printerHost,
      "/server/files/directory?path=gcodes&extended=true",
    ),
    getHistorySnapshot(printerHost),
  ]);
  if (!Array.isArray(listing.files)) {
    throw new GcodeFileError(502, "Printer sent an unexpected file list");
  }

  // Prints are matched by size and modification time, not by name: those stay
  // the same when a file is renamed and differ when it is replaced.
  const printsBySize = new Map<number, { modified: number; start: number }[]>();
  let historyStart: number | null = null;
  for (const { start_time: start, metadata } of history.records) {
    if (!start) continue;
    historyStart = Math.min(historyStart ?? start, start);
    const { size, modified } = metadata ?? {};
    if (typeof size !== "number" || typeof modified !== "number") continue;
    const prints = printsBySize.get(size) ?? [];
    prints.push({ modified, start });
    printsBySize.set(size, prints);
  }

  const files = listing.files.map((file) => {
    const { filename, size, modified } = file;
    const starts = (printsBySize.get(size) ?? [])
      .filter(
        (print) => Math.abs(print.modified - modified) < MODIFIED_TOLERANCE_S,
      )
      .map(({ start }) => start);
    // The printer also remembers a file's last print itself, which can
    // outlive its history entry.
    if (
      file.print_start_time &&
      file.print_start_time >= modified - MODIFIED_TOLERANCE_S
    ) {
      starts.push(file.print_start_time);
    }
    return {
      filename,
      size,
      modified,
      materials: [...new Set(splitNames(file.filament_type))].filter(
        (type) => type !== "(null)",
      ),
      lastPrinted: starts.length > 0 ? Math.max(...starts) : null,
    };
  });

  return { files, historyStart };
}
