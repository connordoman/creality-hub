import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { moonrakerUrl } from "@/lib/creality/config";
import type { ThumbnailWidth } from "@/lib/creality/gcode-thumbnail";
import type { GcodeFileRef } from "@/lib/creality/types";
import { fetchGcodeMetadata } from "@/lib/gcode/file-cache";
import { getDataDir } from "@/lib/settings/server";

/** Thumbnails are at most ~30 KB each, so this stays well under 60 MB. */
const MAX_CACHED_THUMBNAILS = 2000;
const MAX_THUMBNAIL_BYTES = 2_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
/** The printer takes ~0.5 s to recreate thumbnails after a rename. */
const METADATA_ATTEMPTS = 4;
const METADATA_RETRY_MS = 500;
/** The printer rounds times differently in file lists and in metadata. */
const MODIFIED_TOLERANCE_S = 0.01;

export interface Thumbnail {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

function cacheDir(): string {
  return path.join(getDataDir(), "thumbnail-cache");
}

function cachePath(
  printerHost: string,
  ref: GcodeFileRef,
  width: ThumbnailWidth,
): string {
  const hash = createHash("sha256")
    .update(
      [printerHost, ref.filename, ref.size, ref.modified, width].join("\0"),
    )
    .digest("hex");
  return path.join(cacheDir(), hash);
}

/** The image type by its leading bytes, or null if it is not an image. */
function detectContentType(bytes: Uint8Array): string | null {
  const signature = Buffer.from(bytes.subarray(0, 4)).toString("hex");
  if (signature === "89504e47") return "image/png";
  if (signature.startsWith("ffd8ff")) return "image/jpeg";
  return null;
}

// Requests for the same image share one download. Route handlers can be
// bundled as separate module instances, hence globalThis.
const inflightKey = Symbol.for("creality-hub.thumbnail-cache.inflight");
const globalStore = globalThis as typeof globalThis & {
  [inflightKey]?: Map<string, Promise<Thumbnail | null>>;
};
const inflight = (globalStore[inflightKey] ??= new Map());

/**
 * The thumbnail for exactly this version of a file, from the cache if
 * possible. Null when it has none, or when the file has since changed.
 */
export async function getThumbnail(
  printerHost: string,
  ref: GcodeFileRef,
  width: ThumbnailWidth,
): Promise<Thumbnail | null> {
  const target = cachePath(printerHost, ref, width);

  const cached = await fs.readFile(target).catch(() => null);
  const contentType = cached && detectContentType(cached);
  if (cached && contentType) {
    // Touch it so eviction treats it as recently used.
    const now = new Date();
    await fs.utimes(target, now, now).catch(() => undefined);
    return { bytes: new Uint8Array(cached), contentType };
  }

  let pending = inflight.get(target);
  if (!pending) {
    pending = download(printerHost, ref, width, target).finally(() =>
      inflight.delete(target),
    );
    inflight.set(target, pending);
  }
  return pending;
}

async function fetchMetadata(printerHost: string, filename: string) {
  for (let attempt = 1; ; attempt++) {
    const metadata = await fetchGcodeMetadata(printerHost, filename);
    if (metadata || attempt === METADATA_ATTEMPTS) return metadata;
    await new Promise((resolve) => setTimeout(resolve, METADATA_RETRY_MS));
  }
}

interface ThumbnailInfo {
  width: number;
  size: number;
  relative_path: string;
}

/** The smallest image that is large enough, else the largest there is. */
function chooseThumbnail(
  thumbnails: ThumbnailInfo[],
  width: ThumbnailWidth,
): ThumbnailInfo | undefined {
  const bySize = thumbnails
    .filter(({ relative_path }) => typeof relative_path === "string")
    .sort((a, b) => a.width - b.width);
  return bySize.find((thumbnail) => thumbnail.width >= width) ?? bySize.at(-1);
}

async function download(
  printerHost: string,
  ref: GcodeFileRef,
  width: ThumbnailWidth,
  target: string,
): Promise<Thumbnail | null> {
  const metadata = await fetchMetadata(printerHost, ref.filename);
  // Another version's image must not be stored under this version's key.
  if (
    !metadata ||
    Number(metadata.size) !== ref.size ||
    !(
      Math.abs(Number(metadata.modified) - ref.modified) < MODIFIED_TOLERANCE_S
    )
  ) {
    return null;
  }

  const info = chooseThumbnail(
    Array.isArray(metadata.thumbnails) ? metadata.thumbnails : [],
    width,
  );
  if (!info || info.size > MAX_THUMBNAIL_BYTES) return null;

  const urlPath = info.relative_path
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const response = await fetch(
    moonrakerUrl(printerHost, `/server/files/gcodes/${urlPath}`),
    { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Printer returned ${response.status}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  const contentType = detectContentType(bytes);
  // A size mismatch means the printer was still writing the image.
  if (!contentType || bytes.length !== info.size) return null;

  // The image is still good to show if it cannot be cached.
  await store(target, bytes).catch((error) => {
    console.error("Failed to cache thumbnail:", error);
  });
  return { bytes, contentType };
}

async function store(target: string, bytes: Uint8Array): Promise<void> {
  await fs.mkdir(cacheDir(), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, bytes);
    await fs.rename(temp, target);
  } catch (error) {
    await fs.rm(temp, { force: true });
    throw error;
  }
  await evictOldThumbnails();
}

async function evictOldThumbnails(): Promise<void> {
  const names = await fs.readdir(cacheDir());
  if (names.length <= MAX_CACHED_THUMBNAILS) return;

  const entries = await Promise.all(
    names.map(async (name) => {
      const file = path.join(cacheDir(), name);
      const stat = await fs.stat(file).catch(() => null);
      return { file, mtime: stat?.mtimeMs ?? 0 };
    }),
  );
  entries.sort((a, b) => b.mtime - a.mtime);
  // Drop a tenth extra so that not every new image triggers an eviction.
  await Promise.all(
    entries
      .slice(Math.floor(MAX_CACHED_THUMBNAILS * 0.9))
      .map(({ file }) => fs.rm(file, { force: true })),
  );
}
