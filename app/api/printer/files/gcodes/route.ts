import {
  deleteGcodeFile,
  GcodeFileError,
  listGcodeFiles,
  renameGcodeFile,
} from "@/lib/creality/gcode-files";
import type { GcodeFileRef } from "@/lib/creality/types";
import { getPrinterHost } from "@/lib/settings/server";
import { NextRequest, NextResponse } from "next/server";

function errorResponse(error: unknown) {
  if (error instanceof GcodeFileError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  }
  console.error(error);
  return NextResponse.json(
    { error: "Failed to reach printer" },
    { status: 502 },
  );
}

async function readBody(request: NextRequest): Promise<{
  ref: GcodeFileRef;
  newFilename: unknown;
}> {
  let body: Record<string, unknown> | null;
  try {
    body = await request.json();
  } catch {
    throw new GcodeFileError(400, "Invalid JSON body");
  }

  const { filename, size, modified, newFilename } = body ?? {};
  if (
    typeof filename !== "string" ||
    typeof size !== "number" ||
    typeof modified !== "number"
  ) {
    throw new GcodeFileError(400, "filename, size and modified are required");
  }
  return { ref: { filename, size, modified }, newFilename };
}

export async function GET() {
  try {
    return NextResponse.json(await listGcodeFiles(await getPrinterHost()));
  } catch (error) {
    return errorResponse(error);
  }
}

// The file is named in the body, not the URL, so that no layer in between
// can decode or normalize it into the name of another file.

/** Renames a file. */
export async function PATCH(request: NextRequest) {
  try {
    const { ref, newFilename } = await readBody(request);
    if (typeof newFilename !== "string") {
      throw new GcodeFileError(400, "newFilename is required");
    }
    const filename = await renameGcodeFile(
      await getPrinterHost(),
      ref,
      newFilename,
    );
    return NextResponse.json({ filename });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { ref } = await readBody(request);
    await deleteGcodeFile(await getPrinterHost(), ref);
    return NextResponse.json({ filename: ref.filename });
  } catch (error) {
    return errorResponse(error);
  }
}
