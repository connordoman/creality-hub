import { listGcodeFileDetails } from "@/lib/creality/gcode-file-details";
import { GcodeFileError } from "@/lib/creality/gcode-files";
import { getPrinterHost } from "@/lib/settings/server";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    return NextResponse.json(
      await listGcodeFileDetails(await getPrinterHost()),
    );
  } catch (error) {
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
}
