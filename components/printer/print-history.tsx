"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { usePrinterSettings } from "@/context/printer-settings";
import {
  usePrintHistory,
  type PrintHistoryPagination,
} from "@/hooks/use-print-history";
import { usePrintHistorySummary } from "@/hooks/use-print-history-summary";
import type { HistoryScope } from "@/lib/creality/types";
import { EMPTY_FILAMENT_PRICES } from "@/lib/filament-cost";
import { Download, HistoryIcon, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { FilamentPricesDialog } from "./filament-prices-dialog";
import { getPrintHistoryColumns } from "./print-history-columns";
import { PrintHistorySummaryPanel } from "./print-history-summary";
import { Spinner } from "../ui/spinner";
import { cn } from "@/lib/utils";

const SCOPES: { value: HistoryScope; label: string }[] = [
  { value: "all", label: "All" },
  { value: "printer", label: "On printer" },
  { value: "archived", label: "Archived" },
];

const EXPORT_FORMATS = ["csv", "json"] as const;

export function PrintHistory() {
  const [scope, setScope] = useState<HistoryScope>("all");
  const [pagination, setPagination] = useState<PrintHistoryPagination>({
    pageIndex: 0,
    pageSize: 10,
  });

  const {
    data,
    isLoading: isFirstLoad,
    isPlaceholderData,
    isFetching,
    error,
    refetch,
  } = usePrintHistory(pagination, scope);
  // The placeholder is an empty page, so show it as loading, not as no history.
  const isLoading = isFirstLoad || isPlaceholderData;
  const summary = usePrintHistorySummary(scope);
  const { filamentPrices } = usePrinterSettings();
  const prices = filamentPrices ?? EMPTY_FILAMENT_PRICES;

  const columns = useMemo(() => getPrintHistoryColumns(prices), [prices]);

  const totalCount = data?.totalCount ?? 0;
  const pageCount = useMemo(
    () => Math.ceil(totalCount / pagination.pageSize),
    [totalCount, pagination.pageSize],
  );

  const isRefreshing = isFetching || summary.isFetching;
  const errorMessage = error?.message ?? summary.error?.message;
  const printerUnreachable = data?.printerReachable === false;

  const changeScope = (next: HistoryScope) => {
    setScope(next);
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2">
          <HistoryIcon className="size-4" />
          Print History
        </CardTitle>
        <CardDescription>
          {isLoading ? (
            <Spinner />
          ) : totalCount > 0 ? (
            `${totalCount} print${totalCount === 1 ? "" : "s"}`
          ) : (
            ""
          )}
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <FilamentPricesDialog materials={summary.data?.materials ?? []} />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void refetch();
              void summary.refetch();
            }}
            disabled={isLoading}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(isRefreshing ? "animate-spin" : "")}
            />
            Refresh
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {errorMessage ? (
          <Alert variant="destructive">
            <AlertTitle>History unavailable</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : printerUnreachable ? (
          <Alert>
            <AlertTitle>Printer unreachable</AlertTitle>
            <AlertDescription>
              Showing the history Creality Hub has saved. New prints appear
              once the printer is back online.
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <ButtonGroup aria-label="Which history entries to show">
            {SCOPES.map((option) => (
              <Button
                key={option.value}
                size="sm"
                variant={scope === option.value ? "default" : "outline"}
                aria-pressed={scope === option.value}
                onClick={() => changeScope(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </ButtonGroup>

          <ButtonGroup aria-label="Export the entire print history">
            {EXPORT_FORMATS.map((format) => (
              <a
                key={format}
                href={`/api/printer/history/export?format=${format}`}
                download
                className={buttonVariants({ variant: "outline", size: "sm" })}
                title="Downloads every print, whichever filter is selected"
              >
                <Download data-icon="inline-start" />
                Export {format.toUpperCase()}
              </a>
            ))}
          </ButtonGroup>
        </div>

        <PrintHistorySummaryPanel
          summary={summary.data}
          prices={prices}
          scope={scope}
          isLoading={summary.isLoading}
        />

        <DataTable
          fillEmptyRows
          emptyMessage="No print history found."
          columns={columns}
          data={data?.jobs ?? []}
          pageCount={pageCount}
          totalCount={totalCount}
          pagination={pagination}
          onPaginationChange={(next) =>
            setPagination({
              pageIndex: next.pageIndex,
              pageSize: next.pageSize,
            })
          }
          isLoading={isLoading}
        />
      </CardContent>
    </Card>
  );
}
