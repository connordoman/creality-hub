"use client";

import { fetchPrintHistoryPage } from "@/lib/creality/moonraker-client";
import type { HistoryScope } from "@/lib/creality/types";
import { useQuery } from "@tanstack/react-query";

export interface PrintHistoryPagination {
  pageIndex: number;
  pageSize: number;
}

export function usePrintHistory(
  pagination: PrintHistoryPagination,
  scope: HistoryScope,
) {
  return useQuery({
    queryKey: ["print-history", "page", scope, pagination],
    queryFn: async () => {
      const page = await fetchPrintHistoryPage({
        limit: pagination.pageSize,
        start: pagination.pageIndex * pagination.pageSize,
        scope,
      });

      if (process.env.NODE_ENV === "development") {
        await new Promise(resolve => setTimeout(resolve, 2000))
      }
      return page;
    },
    placeholderData: {
      jobs: [],
      totalCount: 0,
      printerReachable: true,
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });
}
