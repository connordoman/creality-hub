export function formatFileName(
  filePath: string | undefined
): string | undefined {
  if (!filePath) return undefined;
  return filePath.split("/").pop()?.trim();
}

export function formatFileSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

/** URL a gcode file can be downloaded from. */
export function gcodeDownloadUrl(filename: string): string {
  return `/api/printer/files/gcodes/${encodeURIComponent(filename)}/raw`;
}
