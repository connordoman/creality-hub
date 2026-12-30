export const GCODE_EXTENSION = ".gcode";

/** Leaves room for the suffixes the printer adds when naming thumbnails. */
const MAX_FILENAME_BYTES = 200;

const FORBIDDEN_CHARACTERS = /[/\\:*?"<>|%]/;
// Control characters, bidi overrides, and the replacement character.
const UNPRINTABLE_CHARACTERS =
  /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff\ufffd]/;

export function normalizeGcodeFilename(name: string): string {
  return name.normalize("NFC").trim();
}

/** Key for spotting names that are the same or too easy to confuse. */
export function gcodeFilenameKey(name: string): string {
  return normalizeGcodeFilename(name).toLowerCase();
}

/**
 * Why a normalized name cannot be given to a file, or null when it can. Only
 * for new names: files already on the printer may break these rules.
 */
export function getGcodeFilenameError(name: string): string | null {
  if (!name.endsWith(GCODE_EXTENSION)) {
    return `The name must end in ${GCODE_EXTENSION}`;
  }
  if (name.slice(0, -GCODE_EXTENSION.length).trim() === "") {
    return "Enter a name";
  }
  if (name.startsWith(".")) {
    return "The name cannot start with a dot, which would hide the file";
  }
  if (FORBIDDEN_CHARACTERS.test(name)) {
    return 'The name cannot contain / \\ : * ? " < > | or %';
  }
  if (UNPRINTABLE_CHARACTERS.test(name)) {
    return "The name contains invisible or invalid characters";
  }
  if (new TextEncoder().encode(name).length > MAX_FILENAME_BYTES) {
    return "The name is too long";
  }
  return null;
}
