export type PrintStatus =
  | "idle"
  | "processing"
  | "printing"
  | "paused"
  | "stopped"
  | "completed"
  | "error"
  | "self-testing"
  | "disconnected";

export type PrinterCommand =
  | "pause"
  | "resume"
  | "stop"
  | "light-on"
  | "light-off";

export type HeaterPhase = "heating" | "cooling" | "static";

export interface HeaterReading {
  temperature: number | null;
  target: number | null;
  power: number | null;
}

export interface HeaterPhases {
  nozzle: HeaterPhase;
  bed: HeaterPhase;
  raw?: {
    nozzle: HeaterReading | undefined;
    bed: HeaterReading | undefined;
  };
}

export interface MoonrakerHeaterObject {
  temperature?: number;
  target?: number;
  power?: number;
}

export interface MoonrakerHeaterQueryResponse {
  result?: {
    status?: {
      extruder?: MoonrakerHeaterObject;
      heater_bed?: MoonrakerHeaterObject;
    };
  };
}

export interface PrinterError {
  errcode?: number;
  key?: number;
}

export interface PrinterTelemetry {
  nozzleTemp?: number;
  targetNozzleTemp?: number;
  bedTemp0?: number;
  targetBedTemp0?: number;
  boxTemp?: number;
  targetBoxTemp?: number;
  printProgress?: number;
  dProgress?: number;
  printJobTime?: number;
  printLeftTime?: number;
  printStartTime?: number;
  printFileName?: string;
  lightSw?: number;
  state?: number;
  deviceState?: number;
  withSelfTest?: number;
  pause?: number;
  paused?: number;
  isPaused?: number;
  err?: PrinterError;
  model?: string;
  modelVersion?: string;
  webrtcSupport?: number;
  curPosition?: string;
  autohome?: string;
  [key: string]: unknown;
}

/** One filament a job was sliced with, and how much of it the job used. */
export interface JobMaterial {
  /** Slicer filament profile name, e.g. "Elegoo PLA+ @System". */
  name: string;
  /** Filament type, e.g. "PLA". */
  type: string | null;
  /** Grams actually used, scaled down for prints that stopped early. */
  grams: number | null;
  /** Millimeters actually used. */
  lengthMm: number | null;
}

export interface PrintHistoryJob {
  id: string;
  filename: string;
  status: string;
  startTime: number | null;
  endTime: number | null;
  durationSeconds: number | null;
  /** Filament length used during the print, in millimeters. */
  filamentUsedMm: number | null;
  /**
   * Filament weight used during the print, in grams: the slicer's planned
   * weight scaled by the share of planned filament actually extruded.
   */
  filamentUsedG: number | null;
  materials: JobMaterial[];
  /** True when the printer no longer lists the entry and Creality Hub's saved copy is shown. */
  archived: boolean;
  /** Whether the gcode file was still on the printer when last listed. */
  fileExists: boolean | null;
}

/** Which history entries to show: all, the printer's current list, or saved-only. */
export type HistoryScope = "all" | "printer" | "archived";

export interface PrintFileMetadata {
  /** Total filament length for the job, in millimeters. */
  filamentTotalMm: number | null;
  /** Total filament weight for the job, in grams. */
  filamentTotalG: number | null;
  /** Slicer-estimated print duration, in seconds. */
  estimatedTimeSeconds: number | null;
  /** Unix timestamp when the current print job started. */
  printStartTime: number | null;
}

export interface MoonrakerMetadataResponse {
  result?: Record<string, unknown>;
}

export interface MoonrakerHistoryJob {
  job_id?: string;
  filename?: string;
  status?: string;
  start_time?: number;
  end_time?: number;
  print_duration?: number;
  total_duration?: number;
  filament_used?: number;
  filament_used_total?: number;
  metadata?: Record<string, unknown>;
  exists?: boolean;
}

/** Identifies the exact version of a file that the user was shown. */
export interface GcodeFileRef {
  filename: string;
  size: number;
  /** Unix seconds. */
  modified: number;
}

export interface GcodeFile extends GcodeFileRef {
  writable: boolean;
  /** Being printed, or queued to print. */
  inUse: boolean;
}

export interface GcodeFileDetails extends GcodeFileRef {
  /** Material types, such as PLA. Empty when the slicer did not record any. */
  materials: string[];
  /** Unix seconds when it was last printed, or null when there is no record. */
  lastPrinted: number | null;
}

export interface GcodeFileDetailsList {
  files: GcodeFileDetails[];
  /** Unix seconds of the oldest known print. Earlier ones are not recorded. */
  historyStart: number | null;
}

export interface GcodeFileList {
  files: GcodeFile[];
  /** Visible subfolders, whose contents are not listed. */
  folderCount: number;
  /** Free space on the printer in bytes, or null when not reported. */
  freeBytes: number | null;
  /** False when the print state is unknown, so no file is safe to change. */
  canModify: boolean;
}
