export interface BuildVolume {
  x: number;
  y: number;
  z: number;
}

/** Filament prices per kilogram. A profile price overrides its type's. */
export interface FilamentPrices {
  /** Keyed by filament type, e.g. "PLA". */
  byType: Record<string, number>;
  /** Keyed by slicer profile name, e.g. "Elegoo PLA+ @System". */
  byName: Record<string, number>;
}

export interface AppSettings {
  printerHost: string;
  printerName: string;
  motorStepSizes: number[];
  buildVolume: BuildVolume;
  filamentPrices: FilamentPrices;
}

export interface UpdateAppSettingsRequest {
  printerHost?: string;
  printerName?: string;
  motorStepSizes?: number[];
  buildVolume?: BuildVolume;
  filamentPrices?: FilamentPrices;
}
