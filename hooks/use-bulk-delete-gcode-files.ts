"use client";

import {
  deleteGcodeFile,
  GcodeRequestError,
  useRefreshFiles,
} from "@/hooks/use-gcode-files";
import type { GcodeFile } from "@/lib/creality/types";
import { useEffect, useRef, useState } from "react";

export interface BulkDeleteRun {
  files: GcodeFile[];
  deleted: GcodeFile[];
  failed: { file: GcodeFile; message: string }[];
  isRunning: boolean;
  isStopping: boolean;
  /** Set when the printer had a problem, so the remaining files were left. */
  aborted: boolean;
}

/**
 * Deletes files one at a time, so that each passes the server's checks right
 * before it is deleted and the run can be stopped between files.
 */
export function useBulkDeleteGcodeFiles() {
  const refresh = useRefreshFiles();
  const [run, setRun] = useState<BulkDeleteRun | null>(null);
  const stopRequested = useRef(false);

  // Leaving the page must not keep deleting with nothing showing it.
  useEffect(() => {
    return () => {
      stopRequested.current = true;
    };
  }, []);

  const start = async (files: GcodeFile[]) => {
    stopRequested.current = false;
    let current: BulkDeleteRun = {
      files,
      deleted: [],
      failed: [],
      isRunning: true,
      isStopping: false,
      aborted: false,
    };
    const update = (changes: Partial<BulkDeleteRun>) => {
      current = { ...current, ...changes, isStopping: stopRequested.current };
      setRun(current);
    };
    update({});

    for (const file of files) {
      if (stopRequested.current) break;
      try {
        await deleteGcodeFile(file);
        update({ deleted: [...current.deleted, file] });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to delete";
        // A 4xx refusal concerns this file only. Anything else means the
        // printer or connection is in trouble, so do not carry on blindly.
        const isRefusal =
          error instanceof GcodeRequestError && error.status < 500;
        update({
          failed: [...current.failed, { file, message }],
          aborted: !isRefusal,
        });
        if (!isRefusal) break;
      }
    }

    update({ isRunning: false });
    await refresh();
  };

  const stop = () => {
    stopRequested.current = true;
    setRun((current) => current && { ...current, isStopping: true });
  };

  return { run, start, stop };
}
