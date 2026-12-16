import { MOONRAKER_PORT } from "@/lib/creality/config";
import {
  filterByScope,
  getHistorySnapshot,
  MoonrakerError,
  parseHistoryScope,
} from "@/lib/creality/history-store";
import { getPrinterHost } from "@/lib/settings/server";
import { NextRequest, NextResponse } from "next/server";

function readPositiveInt(value: string | null, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

/** One page of history: the printer's entries merged with saved ones. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const limit = Math.min(readPositiveInt(searchParams.get("limit"), 10), 500);
  const start = readPositiveInt(searchParams.get("start"), 0);
  const scope = parseHistoryScope(searchParams.get("scope"));
  const printerHost = await getPrinterHost();

  try {
    const snapshot = await getHistorySnapshot(printerHost);
    const jobs = filterByScope(snapshot.jobs, scope);

    return NextResponse.json({
      jobs: jobs.slice(start, start + limit),
      totalCount: jobs.length,
      printerReachable: snapshot.printerReachable,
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
