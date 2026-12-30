import { GcodeFileError } from "@/lib/creality/gcode-files";
import {
  getKlipperNotReadyReason,
  startPrint,
} from "@/lib/creality/start-print";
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

/**
 * Readiness that a browser cannot see in the printer's telemetry. POST makes
 * the full check itself.
 */
export async function GET() {
  try {
    const reason = await getKlipperNotReadyReason(await getPrinterHost());
    return NextResponse.json({ notReadyReason: reason });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Starts a print. */
export async function POST(request: NextRequest) {
  try {
    // Browsers let any website post other types here without asking first.
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.split(";")[0].trim() !== "application/json") {
      throw new GcodeFileError(415, "Content-Type must be application/json");
    }

    const body = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    const { filename, size, modified, calibrate } = body ?? {};
    if (
      typeof filename !== "string" ||
      typeof size !== "number" ||
      typeof modified !== "number" ||
      typeof calibrate !== "boolean"
    ) {
      throw new GcodeFileError(
        400,
        "filename, size, modified and calibrate are required",
      );
    }
    await startPrint(
      await getPrinterHost(),
      { filename, size, modified },
      calibrate,
    );
    return NextResponse.json({ filename });
  } catch (error) {
    return errorResponse(error);
  }
}
