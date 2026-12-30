import "server-only";

import { wsUrl } from "./config";
import { getGcodeFilenameError } from "./gcode-filename";
import {
  assertCurrent,
  fetchListing,
  GcodeFileError,
  markFileStarting,
  queryPrinter,
  runExclusive,
} from "./gcode-files";
import { getNotReadyReason } from "./print-readiness";
import { coerceNumbers } from "./status";
import type { GcodeFileRef, PrinterTelemetry } from "./types";

const STATUS_TIMEOUT_MS = 8_000;
const CONFIRM_TIMEOUT_MS = 20_000;

/** A connection to the printer's own websocket that tracks what it reports. */
class StatusSocket {
  telemetry: PrinterTelemetry = {};
  private isClosed = false;
  private readonly ws: WebSocket;
  private readonly listeners = new Set<() => void>();

  constructor(printerHost: string) {
    this.ws = new WebSocket(wsUrl(printerHost));
    this.ws.onmessage = ({ data }) => {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(String(data));
      } catch {
        return;
      }
      if (payload.ModeCode === "heart_beat") {
        this.ws.send("ok");
        return;
      }
      this.telemetry = { ...this.telemetry, ...coerceNumbers(payload) };
      this.notify();
    };
    this.ws.onerror = this.ws.onclose = () => {
      this.isClosed = true;
      this.notify();
    };
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  /** Resolves to false on timeout or when the connection is lost. */
  waitFor(
    condition: (telemetry: PrinterTelemetry) => boolean,
    timeoutMs: number,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (result: boolean) => {
        clearTimeout(timer);
        this.listeners.delete(check);
        resolve(result);
      };
      const check = () => {
        if (condition(this.telemetry)) finish(true);
        else if (this.isClosed) finish(false);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      this.listeners.add(check);
      check();
    });
  }

  /** Returns false when the message could not be sent. */
  send(message: unknown): boolean {
    if (this.isClosed || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  close() {
    this.ws.close();
  }
}

/**
 * Why Klipper, which runs the motors, is not ready, or null when it is. This
 * also covers what the printer's own websocket does not report reliably, such
 * as movement outside of a print and missing filament.
 */
export async function getKlipperNotReadyReason(
  printerHost: string,
): Promise<string | null> {
  const { status } = await queryPrinter<{
    status?: {
      print_stats?: { state?: string };
      virtual_sdcard?: { is_active?: boolean };
      idle_timeout?: { state?: string };
      pause_resume?: { is_paused?: boolean };
      webhooks?: { state?: string };
      "filament_switch_sensor filament_sensor"?: {
        enabled?: boolean;
        filament_detected?: boolean;
      };
    };
  }>(
    printerHost,
    "/printer/objects/query?print_stats&virtual_sdcard&idle_timeout&pause_resume&webhooks&filament_switch_sensor%20filament_sensor",
  );

  if (status?.webhooks?.state !== "ready") {
    return "The printer is starting up or has shut down.";
  }
  if (status.pause_resume?.is_paused) return "A print is paused.";
  if (
    status.print_stats?.state !== "standby" ||
    status.virtual_sdcard?.is_active !== false
  ) {
    return "The printer is not idle.";
  }
  // Klipper reports "Printing" here whenever it is moving or heating.
  const activity = status.idle_timeout?.state;
  if (activity !== "Idle" && activity !== "Ready") {
    return "The printer is moving.";
  }
  const sensor = status["filament_switch_sensor filament_sensor"];
  if (sensor?.enabled && sensor.filament_detected === false) {
    return "The printer does not detect any filament. Load some first.";
  }
  return null;
}

/**
 * Starts printing a file, but only when the printer is idle.
 *
 * This uses the command that the printer's own screen and Creality's slicer
 * use. Moonraker's `print/start` would skip Creality's preparation of the
 * printer, including the calibration.
 */
export function startPrint(
  printerHost: string,
  ref: GcodeFileRef,
  calibrate: boolean,
): Promise<void> {
  return runExclusive(async () => {
    // The printer puts the name in a G-code command, so names that rename
    // would not allow are not safe to print either.
    const nameError = getGcodeFilenameError(ref.filename);
    if (nameError) {
      throw new GcodeFileError(400, `Rename this file first. ${nameError}`);
    }
    // Klipper reads the rest of a command after either of these as a comment.
    if (/[;#]/.test(ref.filename)) {
      throw new GcodeFileError(
        400,
        "Rename this file first. The printer cannot print names containing ; or #",
      );
    }

    const socket = new StatusSocket(printerHost);
    try {
      const [{ files }, roots, hasStatus] = await Promise.all([
        fetchListing(printerHost),
        queryPrinter<{ name: string; path: string }[]>(
          printerHost,
          "/server/files/roots",
        ),
        socket.waitFor(
          ({ state, deviceState }) =>
            state !== undefined && deviceState !== undefined,
          STATUS_TIMEOUT_MS,
        ),
      ]);
      assertCurrent(files, ref);
      const root = roots.find(({ name }) => name === "gcodes")?.path;
      if (!root) {
        throw new GcodeFileError(502, "Printer did not report its file folder");
      }

      const klipperReason = await getKlipperNotReadyReason(printerHost).catch(
        () => undefined,
      );
      if (!hasStatus || klipperReason === undefined) {
        throw new GcodeFileError(
          503,
          "Could not confirm that the printer is ready, so nothing was started",
        );
      }
      // The socket kept receiving updates, so this is the latest state. There
      // must be no waiting between this check and sending the command.
      const reason = klipperReason ?? getNotReadyReason(socket.telemetry);
      if (reason) {
        throw new GcodeFileError(409, reason);
      }

      const isSent = socket.send({
        method: "set",
        // The printer ignores enableSelfTest unless it comes first.
        params: {
          enableSelfTest: calibrate ? 1 : 0,
          opGcodeFile: `printprt:${root.replace(/\/+$/, "")}/${ref.filename}`,
        },
      });
      if (!isSent) {
        throw new GcodeFileError(
          502,
          "Lost connection to the printer, so nothing was started",
        );
      }
      markFileStarting(printerHost, ref.filename);

      // Never sent again on failure: the print may be about to start.
      const isConfirmed = await socket.waitFor(
        ({ state, err }) => state !== 0 || (err?.errcode ?? 0) !== 0,
        CONFIRM_TIMEOUT_MS,
      );
      if (!isConfirmed) {
        throw new GcodeFileError(
          504,
          "The printer did not confirm the print, but may still start it. Check the printer before trying again.",
        );
      }
      const errorCode = socket.telemetry.err?.errcode ?? 0;
      if (errorCode !== 0) {
        throw new GcodeFileError(
          502,
          `The printer reported error ${errorCode} when starting the print`,
        );
      }
    } finally {
      socket.close();
    }
  });
}
