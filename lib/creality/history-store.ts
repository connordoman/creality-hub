import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";

import { moonrakerUrl } from "@/lib/creality/config";
import { normalizeJob, type LifetimeTotals } from "@/lib/creality/history";
import type { HistoryExportRecord } from "@/lib/creality/history-export";
import type {
  HistoryScope,
  MoonrakerHistoryJob,
  PrintHistoryJob,
} from "@/lib/creality/types";
import { getDataDir } from "@/lib/settings/server";

/**
 * Moonraker drops history entries after `[history] max_stored_days` (90 on
 * the K1C), so every entry seen is kept in the data directory. An entry the
 * printer no longer lists stays here, marked as archived.
 */
const ARCHIVE_FILENAME = "history-archive.json";
const ARCHIVE_VERSION = 1;
const PAGE_SIZE = 500;
const MAX_PAGES = 40;
/** Table pages and the summary load together; one printer fetch serves both. */
const SYNC_TTL_MS = 10_000;

interface StoredJob extends MoonrakerHistoryJob {
  printer_host: string;
  /** True once the printer stopped listing the entry. */
  archived: boolean;
  /** Unix seconds when the printer last listed the entry. */
  last_seen: number;
}

interface ArchiveFile {
  version: number;
  jobs: StoredJob[];
}

export interface HistorySnapshot {
  jobs: PrintHistoryJob[];
  /** The same entries as jobs, with the fields as the printer reported them. */
  records: HistoryExportRecord[];
  lifetime: LifetimeTotals | null;
  /** False when the printer could not be reached and only saved entries are shown. */
  printerReachable: boolean;
}

class MoonrakerError extends Error {
  constructor(readonly status: number) {
    super(`Moonraker returned ${status}`);
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new MoonrakerError(response.status);
  }
  return (await response.json()) as T;
}

async function fetchPrinterJobs(
  printerHost: string,
): Promise<MoonrakerHistoryJob[]> {
  const jobs: MoonrakerHistoryJob[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await fetchJson<{ result?: { jobs?: MoonrakerHistoryJob[] } }>(
      moonrakerUrl(
        printerHost,
        `/server/history/list?limit=${PAGE_SIZE}&start=${page * PAGE_SIZE}&order=desc`,
      ),
    );
    const pageJobs = data.result?.jobs ?? [];
    jobs.push(...pageJobs);
    if (pageJobs.length < PAGE_SIZE) break;
  }

  return jobs;
}

async function fetchLifetimeTotals(
  printerHost: string,
): Promise<LifetimeTotals | null> {
  try {
    const data = await fetchJson<{
      result?: {
        job_totals?: {
          total_jobs?: number;
          total_print_time?: number;
          total_filament_used?: number;
        };
      };
    }>(moonrakerUrl(printerHost, "/server/history/totals"));
    const totals = data.result?.job_totals;
    if (typeof totals?.total_jobs !== "number") return null;
    return {
      totalJobs: totals.total_jobs,
      totalPrintSeconds: totals.total_print_time ?? 0,
      totalFilamentMm: totals.total_filament_used ?? 0,
    };
  } catch {
    return null;
  }
}

function archivePath(): string {
  return path.join(getDataDir(), ARCHIVE_FILENAME);
}

/** Job ids restart if the printer's database is reset, so the start time is part of the key. */
function jobKey(printerHost: string, job: MoonrakerHistoryJob): string {
  return `${printerHost}\0${job.job_id ?? job.filename}\0${job.start_time ?? ""}`;
}

/** Thumbnail paths go stale with the file and are not used here. */
function toStoredJob(
  printerHost: string,
  job: MoonrakerHistoryJob,
  now: number,
): StoredJob {
  const metadata = job.metadata ? { ...job.metadata } : undefined;
  delete metadata?.thumbnails;
  return {
    ...job,
    metadata,
    printer_host: printerHost,
    archived: false,
    last_seen: now,
  };
}

async function readArchive(): Promise<StoredJob[]> {
  try {
    const raw = await fs.readFile(archivePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<ArchiveFile>;
    return Array.isArray(parsed.jobs) ? parsed.jobs : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("Failed to read history archive:", error);
    }
    return [];
  }
}

async function writeArchive(jobs: StoredJob[]): Promise<void> {
  const file: ArchiveFile = { version: ARCHIVE_VERSION, jobs };
  const target = archivePath();
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.mkdir(getDataDir(), { recursive: true });
  try {
    await fs.writeFile(temp, `${JSON.stringify(file)}\n`, "utf8");
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true });
    throw error;
  }
}

/** Merges the printer's current list into the archive and saves it. */
async function syncArchive(
  printerHost: string,
  printerJobs: MoonrakerHistoryJob[],
): Promise<StoredJob[]> {
  const now = Math.floor(Date.now() / 1000);
  const stored = await readArchive();
  const byKey = new Map(stored.map((job) => [jobKey(job.printer_host, job), job]));
  const seen = new Set<string>();

  for (const job of printerJobs) {
    const key = jobKey(printerHost, job);
    seen.add(key);
    byKey.set(key, toStoredJob(printerHost, job, now));
  }

  for (const [key, job] of byKey) {
    if (job.printer_host === printerHost && !seen.has(key)) {
      job.archived = true;
    }
  }

  const merged = [...byKey.values()];
  await writeArchive(merged);
  return merged;
}

function toSnapshotEntries(
  printerHost: string,
  stored: StoredJob[],
): Pick<HistorySnapshot, "jobs" | "records"> {
  const records = stored
    .filter((job) => job.printer_host === printerHost)
    .sort((a, b) => (b.start_time ?? 0) - (a.start_time ?? 0));
  return {
    jobs: records.map((job) => normalizeJob(job, { archived: job.archived })),
    records,
  };
}

// Route handlers can be bundled as separate module instances, so the
// in-flight sync and recent result are shared on globalThis.
const stateKey = Symbol.for("creality-hub.history-store");
const globalStore = globalThis as typeof globalThis & {
  [stateKey]?: {
    writes: Promise<unknown>;
    recent: Map<string, { at: number; snapshot: Promise<HistorySnapshot> }>;
  };
};
const state = (globalStore[stateKey] ??= {
  writes: Promise.resolve(),
  recent: new Map(),
});

async function loadSnapshot(printerHost: string): Promise<HistorySnapshot> {
  let printerJobs: MoonrakerHistoryJob[];
  let lifetime: LifetimeTotals | null;
  try {
    [printerJobs, lifetime] = await Promise.all([
      fetchPrinterJobs(printerHost),
      fetchLifetimeTotals(printerHost),
    ]);
  } catch (error) {
    const stored = await readArchive();
    const entries = toSnapshotEntries(printerHost, stored);
    if (entries.jobs.length === 0) throw error;
    return { ...entries, lifetime: null, printerReachable: false };
  }

  // Serialize writes so two syncs cannot interleave read-merge-write.
  const write = state.writes.then(() => syncArchive(printerHost, printerJobs));
  state.writes = write.catch(() => undefined);

  let stored: StoredJob[];
  try {
    stored = await write;
  } catch (error) {
    // Still show the printer's list if the archive cannot be saved.
    console.error("Failed to save history archive:", error);
    stored = printerJobs.map((job) => toStoredJob(printerHost, job, 0));
  }

  return {
    ...toSnapshotEntries(printerHost, stored),
    lifetime,
    printerReachable: true,
  };
}

/** Printer history merged with every saved entry, newest first. */
export async function getHistorySnapshot(
  printerHost: string,
): Promise<HistorySnapshot> {
  const recent = state.recent.get(printerHost);
  if (recent && Date.now() - recent.at < SYNC_TTL_MS) {
    return recent.snapshot;
  }

  const snapshot = loadSnapshot(printerHost);
  state.recent.set(printerHost, { at: Date.now(), snapshot });
  snapshot.catch(() => state.recent.delete(printerHost));
  return snapshot;
}

export function filterByScope(
  jobs: PrintHistoryJob[],
  scope: HistoryScope,
): PrintHistoryJob[] {
  if (scope === "printer") return jobs.filter((job) => !job.archived);
  if (scope === "archived") return jobs.filter((job) => job.archived);
  return jobs;
}

export function parseHistoryScope(value: string | null): HistoryScope {
  return value === "printer" || value === "archived" ? value : "all";
}

export { MoonrakerError };
