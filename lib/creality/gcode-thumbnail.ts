import type { GcodeFileRef } from "./types";

/** Sizes offered to the browser, in pixels. The slicer embeds these sizes. */
export const THUMBNAIL_WIDTHS = [96, 300] as const;

export type ThumbnailWidth = (typeof THUMBNAIL_WIDTHS)[number];

/** Names one version of the file, so the image can be cached indefinitely. */
export function gcodeThumbnailUrl(
  { filename, size, modified }: GcodeFileRef,
  width: ThumbnailWidth,
): string {
  const params = new URLSearchParams({
    filename,
    size: String(size),
    modified: String(modified),
    width: String(width),
  });
  return `/api/printer/files/thumbnail?${params.toString()}`;
}
