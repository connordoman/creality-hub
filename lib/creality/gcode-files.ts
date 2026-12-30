import "server-only";

import { moonrakerUrl } from "./config";
import {
  GCODE_EXTENSION,
  gcodeFilenameKey,
  getGcodeFilenameError,
  normalizeGcodeFilename,
} from "./gcode-filename";
import type { GcodeFile, GcodeFileList, GcodeFileRef } from "./types";

const REQUEST_TIMEOUT_MS = 10_000;

/** A request that was refused or failed, with a message for the user. */
export class GcodeFileError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function queryPrinter<T>(printerHost: string, path: string): Promise<T> {
  const response = await fetch(moonrakerUrl(printerHost, path), {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new GcodeFileError(502, `Printer returned ${response.status}`);
  }
  const data = (await response.json()) as { result?: T };
  if (data.result == null) {
    throw new GcodeFileError(502, "Printer sent an unexpected response");
  }
  return data.result;
}

export interface Listing {
  files: Omit<GcodeFile, "inUse">[];
  folderCount: number;
  freeBytes: number | null;
}

export async function fetchListing(printerHost: string): Promise<Listing> {
  const result = await queryPrinter<{
    dirs?: { dirname: string }[];
    files?: {
      filename: string;
      size: number;
      modified: number;
      permissions?: string;
    }[];
    disk_usage?: { free?: number };
  }>(printerHost, "/server/files/directory?path=gcodes&extended=false");

  if (!Array.isArray(result.files)) {
    throw new GcodeFileError(502, "Printer sent an unexpected file list");
  }

  return {
    files: result.files
      .filter((file) => file.filename.endsWith(GCODE_EXTENSION))
      .map(({ filename, size, modified, permissions }) => ({
        filename,
        size,
        modified,
        // U+FFFD means the real name was not valid UTF-8, so it cannot be
        // sent back to the printer reliably.
        writable:
          (permissions ?? "rw").includes("w") && !filename.includes("\ufffd"),
      })),
    folderCount: (result.dirs ?? []).filter(
      (dir) => !dir.dirname.startsWith("."),
    ).length,
    freeBytes: result.disk_usage?.free ?? null,
  };
}

function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

const STARTING_FILE_TTL_MS = 5 * 60_000;

// Route handlers can be bundled separately, hence globalThis.
const stateKey = Symbol.for("creality-hub.gcode-files.state");
const globalStore = globalThis as typeof globalThis & {
  [stateKey]?: {
    lock: Promise<unknown>;
    starting: { printerHost: string; filename: string; until: number } | null;
  };
};
const shared = (globalStore[stateKey] ??= {
  lock: Promise.resolve(),
  starting: null,
});

/**
 * Protects a file whose print was just started. The printer spends a minute or
 * more preparing before it reports which file it is going to print.
 */
export function markFileStarting(printerHost: string, filename: string): void {
  shared.starting = {
    printerHost,
    filename,
    until: Date.now() + STARTING_FILE_TTL_MS,
  };
}

/**
 * Names of files that are loaded or queued. Throws when that cannot be
 * determined, so that callers never mistake "unknown" for "not in use".
 */
async function fetchFilesInUse(printerHost: string): Promise<Set<string>> {
  const { status } = await queryPrinter<{
    status?: {
      print_stats?: { state?: string; filename?: string };
      virtual_sdcard?: { file_path?: string | null; is_active?: boolean };
    };
  }>(printerHost, "/printer/objects/query?print_stats&virtual_sdcard");

  const state = status?.print_stats?.state;
  if (!state) {
    throw new GcodeFileError(502, "Printer did not report its print state");
  }

  const inUse = new Set<string>();
  const loadedPath = status?.virtual_sdcard?.file_path;
  if (loadedPath) {
    inUse.add(basename(loadedPath));
  }

  const isBusy =
    state === "printing" ||
    state === "paused" ||
    status?.virtual_sdcard?.is_active === true;
  if (isBusy) {
    const printing = status?.print_stats?.filename;
    if (printing) {
      inUse.add(basename(printing));
    }
    if (inUse.size === 0) {
      throw new GcodeFileError(
        502,
        "Printer is busy but did not report which file it is using",
      );
    }
    shared.starting = null;
  } else if (
    shared.starting?.printerHost === printerHost &&
    shared.starting.until > Date.now()
  ) {
    inUse.add(shared.starting.filename);
  }

  const response = await fetch(
    moonrakerUrl(printerHost, "/server/job_queue/status"),
    { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
  // The job queue is an optional component; 404 means there is no queue.
  if (response.status !== 404) {
    if (!response.ok) {
      throw new GcodeFileError(502, "Could not read the print queue");
    }
    const queue = (await response.json()) as {
      result?: { queued_jobs?: { filename?: string }[] };
    };
    for (const job of queue.result?.queued_jobs ?? []) {
      if (job.filename) inUse.add(basename(job.filename));
    }
  }

  return inUse;
}

export async function listGcodeFiles(
  printerHost: string,
): Promise<GcodeFileList> {
  const [{ files, folderCount, freeBytes }, inUse] = await Promise.all([
    fetchListing(printerHost),
    fetchFilesInUse(printerHost).catch(() => null),
  ]);

  return {
    files: files.map((file) => ({
      ...file,
      inUse: inUse?.has(file.filename) ?? false,
    })),
    folderCount,
    freeBytes,
    canModify: inUse != null,
  };
}

/**
 * Creality's Moonraker replacement ("nexusp") percent-decodes paths inside
 * JSON-RPC parameters, so "a%41.gcode" would act on "aA.gcode". Moonraker
 * itself does not, so the escape is only applied where it is needed.
 */
async function getPathEncoder(
  printerHost: string,
): Promise<(filename: string) => string> {
  const info = await queryPrinter<{ nexusp_version?: string }>(
    printerHost,
    "/server/info",
  );
  const decodesPaths = info.nexusp_version != null;
  return (filename) =>
    `gcodes/${decodesPaths ? filename.replaceAll("%", "%25") : filename}`;
}

/**
 * Calls a method over Moonraker's websocket. File changes use this rather
 * than HTTP because nexusp does not decode the URL of HTTP deletes, which
 * makes names containing spaces or "+" impossible to delete that way.
 */
function callRpc(
  printerHost: string,
  method: string,
  params: Record<string, string>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e9);
    const url = moonrakerUrl(printerHost, "/websocket");
    const ws = new WebSocket(url.replace(/^http/, "ws"));

    const finish = (error?: Error) => {
      clearTimeout(timer);
      ws.onclose = null;
      ws.close();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(
      () => finish(new GcodeFileError(504, "Printer did not respond in time")),
      REQUEST_TIMEOUT_MS,
    );

    ws.onopen = () =>
      ws.send(JSON.stringify({ jsonrpc: "2.0", method, params, id }));
    ws.onerror = () =>
      finish(new GcodeFileError(502, "Lost connection to the printer"));
    ws.onclose = () =>
      finish(new GcodeFileError(502, "Lost connection to the printer"));
    ws.onmessage = (event) => {
      let message: { id?: number; error?: { message?: string } };
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      // Other messages are status notifications.
      if (message.id !== id) return;
      finish(
        message.error
          ? new GcodeFileError(
              502,
              `Printer refused: ${message.error.message ?? "unknown error"}`,
            )
          : undefined,
      );
    };
  });
}

// Changes run one at a time so that one cannot invalidate another's checks.
export function runExclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = shared.lock.then(task);
  shared.lock = run.catch(() => undefined);
  return run;
}

/** Checks that the file is still the one the user saw. */
export function assertCurrent(
  files: Listing["files"],
  ref: GcodeFileRef,
): Listing["files"][number] {
  const file = files.find(({ filename }) => filename === ref.filename);
  if (!file) {
    throw new GcodeFileError(404, "This file is no longer on the printer");
  }
  if (file.size !== ref.size || file.modified !== ref.modified) {
    throw new GcodeFileError(
      409,
      "This file has changed since the list was loaded. Check it and try again.",
    );
  }
  return file;
}

/** Checks that the file is the one the user saw and may be changed. */
function assertModifiable(files: Listing["files"], ref: GcodeFileRef): void {
  if (!assertCurrent(files, ref).writable) {
    throw new GcodeFileError(403, "This file cannot be changed");
  }
}

/** Reads the print state last, to keep the gap before the change short. */
async function assertNotInUse(
  printerHost: string,
  filename: string,
): Promise<void> {
  let inUse: Set<string>;
  try {
    inUse = await fetchFilesInUse(printerHost);
  } catch {
    throw new GcodeFileError(
      503,
      "Could not confirm that the file is not being printed, so nothing was changed",
    );
  }
  if (inUse.has(filename)) {
    throw new GcodeFileError(
      409,
      "This file is being printed or is queued to print",
    );
  }
}

/**
 * Runs a change, then judges it by the file list rather than the reply: a
 * change can succeed even though its reply was lost.
 */
async function applyAndVerify(
  printerHost: string,
  change: () => Promise<void>,
  isApplied: (files: Listing["files"]) => boolean,
): Promise<void> {
  let changeError: unknown = null;
  try {
    await change();
  } catch (error) {
    changeError = error;
  }

  let after: Listing;
  try {
    after = await fetchListing(printerHost);
  } catch {
    throw new GcodeFileError(
      502,
      "Lost contact with the printer, so the result is unknown. Refresh before trying again.",
    );
  }
  if (!isApplied(after.files)) {
    throw (
      changeError ??
      new GcodeFileError(
        502,
        "The printer reported success, but the file list does not show the change",
      )
    );
  }
}

export function deleteGcodeFile(
  printerHost: string,
  ref: GcodeFileRef,
): Promise<void> {
  return runExclusive(async () => {
    const [{ files }, toPath] = await Promise.all([
      fetchListing(printerHost),
      getPathEncoder(printerHost),
    ]);
    assertModifiable(files, ref);
    await assertNotInUse(printerHost, ref.filename);

    await applyAndVerify(
      printerHost,
      () =>
        callRpc(printerHost, "server.files.delete_file", {
          path: toPath(ref.filename),
        }),
      (after) => !after.some(({ filename }) => filename === ref.filename),
    );
  });
}

/** Renames a file and returns the name it was given. */
export function renameGcodeFile(
  printerHost: string,
  ref: GcodeFileRef,
  requestedName: string,
): Promise<string> {
  return runExclusive(async () => {
    const newName = normalizeGcodeFilename(requestedName);
    const nameError = getGcodeFilenameError(newName);
    if (nameError) {
      throw new GcodeFileError(400, nameError);
    }
    if (newName === ref.filename) {
      throw new GcodeFileError(400, "The file already has this name");
    }

    const [{ files }, toPath] = await Promise.all([
      fetchListing(printerHost),
      getPathEncoder(printerHost),
    ]);
    assertModifiable(files, ref);

    // The printer silently overwrites the destination, so this check is all
    // that protects an existing file.
    const newKey = gcodeFilenameKey(newName);
    const conflict = files.find(
      ({ filename }) =>
        filename !== ref.filename && gcodeFilenameKey(filename) === newKey,
    );
    if (conflict) {
      throw new GcodeFileError(
        409,
        `A file named "${conflict.filename}" already exists`,
      );
    }
    await assertNotInUse(printerHost, ref.filename);

    await applyAndVerify(
      printerHost,
      () =>
        callRpc(printerHost, "server.files.move", {
          source: toPath(ref.filename),
          dest: toPath(newName),
        }),
      (after) =>
        after.some(({ filename }) => filename === newName) &&
        !after.some(({ filename }) => filename === ref.filename),
    );
    return newName;
  });
}
