"use client";

import { fetchPrintHistorySummary } from "@/lib/creality/moonraker-client";
import type { HistoryScope } from "@/lib/creality/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

export function usePrintHistorySummary(scope: HistoryScope) {
  return useQuery({
    // Under "print-history" so refetching history on print start covers it.
    queryKey: ["print-history", "summary", scope],
    queryFn: () => fetchPrintHistorySummary(scope),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: true,
  });
}
