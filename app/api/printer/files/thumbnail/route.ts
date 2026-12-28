import { THUMBNAIL_WIDTHS } from "@/lib/creality/gcode-thumbnail";
import { getThumbnail } from "@/lib/gcode/thumbnail-cache";
import { getPrinterHost } from "@/lib/settings/server";
import { NextRequest, NextResponse } from "next/server";

const NO_STORE = { "Cache-Control": "no-store" };

/** A model's thumbnail. The query names one version of one file. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const filename = searchParams.get("filename");
  const size = Number(searchParams.get("size") ?? NaN);
  const modified = Number(searchParams.get("modified") ?? NaN);
  const width = THUMBNAIL_WIDTHS.find(
    (value) => String(value) === searchParams.get("width"),
  );

  if (
    !filename ||
    !Number.isFinite(size) ||
    !Number.isFinite(modified) ||
    !width
  ) {
    return NextResponse.json(
      { error: "filename, size, modified and a supported width are required" },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const thumbnail = await getThumbnail(
      await getPrinterHost(),
      { filename, size, modified },
      width,
    );
    if (!thumbnail) {
      return NextResponse.json(
        { error: "No thumbnail for this file" },
        { status: 404, headers: NO_STORE },
      );
    }
    return new Response(thumbnail.bytes, {
      headers: {
        "Content-Type": thumbnail.contentType,
        "X-Content-Type-Options": "nosniff",
        // Safe because a changed file gets a different URL.
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    console.error("Failed to load thumbnail:", error);
    return NextResponse.json(
      { error: "Failed to load the thumbnail from the printer" },
      { status: 502, headers: NO_STORE },
    );
  }
}
