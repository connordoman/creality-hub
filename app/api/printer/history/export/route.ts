import { MOONRAKER_PORT } from "@/lib/creality/config";
import { toHistoryCsv, toHistoryJson } from "@/lib/creality/history-export";
import {
  getHistorySnapshot,
  MoonrakerError,
} from "@/lib/creality/history-store";
import { getPrinterHost } from "@/lib/settings/server";
import { NextRequest, NextResponse } from "next/server";

/** Downloads the entire history, printer and saved entries, as CSV or JSON. */
export async function GET(request: NextRequest) {
  const format = request.nextUrl.searchParams.get("format") ?? "csv";
  if (format !== "csv" && format !== "json") {
    return NextResponse.json(
      { error: "format must be csv or json" },
      { status: 400 },
    );
  }
  const printerHost = await getPrinterHost();

  try {
    const { records } = await getHistorySnapshot(printerHost);
    const body =
      format === "csv" ? toHistoryCsv(records) : toHistoryJson(records);
    const date = new Date().toISOString().slice(0, 10);

    return new Response(body, {
      headers: {
        "Content-Type":
          format === "csv"
            ? "text/csv; charset=utf-8"
            : "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="print-history-${date}.${format}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof MoonrakerError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to reach printer";
    return NextResponse.json(
      { error: message, host: printerHost, port: MOONRAKER_PORT },
      { status: 502 },
    );
  }
}
