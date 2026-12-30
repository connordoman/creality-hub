import { isPaused } from "./status";
import type { PrinterTelemetry } from "./types";

/**
 * Why the printer cannot start a print, or null when it is ready. Anything
 * not known to be the idle state counts as not ready.
 *
 * Covers what the printer reports on its own websocket. `deviceState` 3 is
 * bed leveling, but the printer keeps reporting it for minutes afterwards, so
 * that is left to the server's check of whether the printer is moving.
 */
export function getNotReadyReason(telemetry: PrinterTelemetry): string | null {
  const { state, deviceState, withSelfTest = 0 } = telemetry;
  const errorCode = telemetry.err?.errcode ?? 0;

  if (state === undefined) {
    return "The printer has not reported its state yet.";
  }
  if (Number(telemetry.upgradeStatus ?? 0) !== 0) {
    return "The printer is updating its firmware.";
  }
  if (Number(telemetry.repoPlrStatus ?? 0) !== 0) {
    return "The printer is asking whether to resume an interrupted print. Answer on its screen first.";
  }
  if (errorCode !== 0) {
    return `The printer reports error ${errorCode}. Clear it on its screen first.`;
  }
  if (isPaused(telemetry)) return "A print is paused.";
  if (state === 1) return "The printer is printing.";
  if (state === 9) return "The printer is preparing a print.";
  if (withSelfTest >= 1 && withSelfTest <= 99) {
    return "The printer is running a self-test.";
  }
  if (state === 2 || state === 4) {
    return "The printer still shows its last print. Close it on the printer's screen first.";
  }
  if (state !== 0) return "The printer is busy.";
  if (String(telemetry.printFileName ?? "").trim() !== "") {
    return "The printer still has a print loaded.";
  }
  if (deviceState === 7) return "The printer is homing.";
  if (deviceState !== undefined && deviceState !== 0 && deviceState !== 3) {
    return "The printer is busy.";
  }
  return null;
}
