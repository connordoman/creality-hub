import { MOONRAKER_PORT } from "@/lib/creality/config";
import { summarizeJobs } from "@/lib/creality/history";
import {
  filterByScope,
  getHistorySnapshot,
  MoonrakerError,
  parseHistoryScope,
} from "@/lib/creality/history-store";
import { getPrinterHost } from "@/lib/settings/server";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const scope = parseHistoryScope(request.nextUrl.searchParams.get("scope"));
  const printerHost = await getPrinterHost();

  try {
    const snapshot = await getHistorySnapshot(printerHost);
    return NextResponse.json(
      summarizeJobs(
        filterByScope(snapshot.jobs, scope),
        snapshot.lifetime,
        snapshot.printerReachable,
      ),
    );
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
