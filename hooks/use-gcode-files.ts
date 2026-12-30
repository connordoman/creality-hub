"use client";

import type {
  GcodeFileDetailsList,
  GcodeFileList,
  GcodeFileRef,
  PrintStatus,
} from "@/lib/creality/types";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

const ENDPOINT = "/api/printer/files/gcodes";
const PRINT_URL = "/api/printer/print";

export class GcodeRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  method: string,
  body?: unknown,
  url = ENDPOINT,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new GcodeRequestError(
      response.status,
      data?.error ?? `Printer file request failed (${response.status})`,
    );
  }
  return data as T;
}

/** The status is part of the key so that "in use" is re-read when it changes. */
export function useGcodeFiles(status: PrintStatus) {
  return useQuery({
    queryKey: ["gcode-files", status],
    queryFn: () => request<GcodeFileList>("GET"),
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });
}

/** Materials and last prints, which take the printer longer to gather. */
export function useGcodeFileDetails(status: PrintStatus) {
  return useQuery({
    queryKey: ["gcode-file-details", status],
    queryFn: () =>
      request<GcodeFileDetailsList>("GET", undefined, `${ENDPOINT}/details`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Refreshes on failure too: a refusal usually means the list is outdated. */
export function useRefreshFiles() {
  const queryClient = useQueryClient();
  return async () => {
    // Keyed by filename, which may now mean another file. They are not
    // refetched here because the open viewer's file may be the one removed.
    for (const key of ["gcode-layers", "gcode-analysis", "print-metadata"]) {
      void queryClient.invalidateQueries({
        queryKey: [key],
        refetchType: "none",
      });
    }
    void queryClient.invalidateQueries({ queryKey: ["print-history"] });
    void queryClient.invalidateQueries({ queryKey: ["gcode-file-details"] });
    await queryClient.invalidateQueries({ queryKey: ["gcode-files"] });
  };
}

function toRef({ filename, size, modified }: GcodeFileRef): GcodeFileRef {
  return { filename, size, modified };
}

export function deleteGcodeFile(file: GcodeFileRef) {
  return request<{ filename: string }>("DELETE", toRef(file));
}

export function useDeleteGcodeFile() {
  const refresh = useRefreshFiles();
  return useMutation({
    mutationFn: deleteGcodeFile,
    retry: false,
    onSettled: refresh,
  });
}

export function useRenameGcodeFile() {
  const refresh = useRefreshFiles();
  return useMutation({
    mutationFn: ({
      file,
      newFilename,
    }: {
      file: GcodeFileRef;
      newFilename: string;
    }) =>
      request<{ filename: string }>("PATCH", { ...toRef(file), newFilename }),
    retry: false,
    onSettled: refresh,
  });
}

/** Readiness beyond the live telemetry, such as whether filament is loaded. */
export function usePrintReadiness() {
  return useQuery({
    queryKey: ["print-readiness"],
    queryFn: () =>
      request<{ notReadyReason: string | null }>("GET", undefined, PRINT_URL),
    refetchInterval: 3_000,
    // An earlier answer says nothing about now.
    gcTime: 0,
    retry: false,
  });
}

export function useStartPrint() {
  const refresh = useRefreshFiles();
  return useMutation({
    mutationFn: ({
      file,
      calibrate,
    }: {
      file: GcodeFileRef;
      calibrate: boolean;
    }) =>
      request<{ filename: string }>(
        "POST",
        { ...toRef(file), calibrate },
        PRINT_URL,
      ),
    // A retry could start a second print.
    retry: false,
    onSettled: refresh,
  });
}
