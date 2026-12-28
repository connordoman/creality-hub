"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { DateTime } from "@/components/ui/datetime";
import { Input } from "@/components/ui/input";
import { useGcodeFiles } from "@/hooks/use-gcode-files";
import type {
  GcodeFile,
  PrinterTelemetry,
  PrintStatus,
} from "@/lib/creality/types";
import { formatFileName, formatFileSize, gcodeDownloadUrl } from "@/lib/fs";
import { cn } from "@/lib/utils";
import type { ColumnDef, PaginationState } from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowUp,
  Download,
  FolderIcon,
  ListChecks,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { FileBulkDeleteDialog } from "./file-bulk-delete-dialog";
import { FileDeleteDialog } from "./file-delete-dialog";
import { FileRenameDialog } from "./file-rename-dialog";
import { GcodeThumbnailPreview } from "./gcode-thumbnail";

type SortKey = "filename" | "size" | "modified";

interface Sort {
  key: SortKey;
  descending: boolean;
}

function compareFiles(a: GcodeFile, b: GcodeFile, key: SortKey): number {
  return key === "filename"
    ? a.filename.localeCompare(b.filename, undefined, { numeric: true })
    : a[key] - b[key];
}

const BUSY_STATUSES: PrintStatus[] = [
  "processing",
  "printing",
  "paused",
  "self-testing",
];

export function FileBrowser({
  status,
  telemetry,
}: {
  status: PrintStatus;
  telemetry: PrinterTelemetry;
}) {
  const { data, isLoading, isFetching, error, refetch } = useGcodeFiles(status);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>({ key: "modified", descending: true });
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 10,
  });
  const [dialog, setDialog] = useState<{
    type: "rename" | "delete";
    file: GcodeFile;
  } | null>(null);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Live telemetry notices a new print before the file list is refetched.
  const activeFilename = BUSY_STATUSES.includes(status)
    ? formatFileName(telemetry.printFileName)
    : undefined;

  const files = useMemo(
    () =>
      (data?.files ?? []).map((file) => ({
        ...file,
        inUse: file.inUse || file.filename === activeFilename,
      })),
    [data, activeFilename],
  );

  const sortedFiles = useMemo(
    () =>
      files.toSorted(
        (a, b) => compareFiles(a, b, sort.key) * (sort.descending ? -1 : 1),
      ),
    [files, sort],
  );

  const visibleFiles = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sortedFiles.filter(({ filename }) =>
      filename.toLowerCase().includes(term),
    );
  }, [sortedFiles, search]);

  // Deleting or searching can leave the current page past the end.
  const pageCount = Math.ceil(visibleFiles.length / pagination.pageSize);
  const pageIndex = Math.min(pagination.pageIndex, Math.max(pageCount - 1, 0));
  const pageStart = pageIndex * pagination.pageSize;

  const canModify = data?.canModify ?? false;

  const columns = useMemo<ColumnDef<GcodeFile>[]>(() => {
    const sortableHeader = (key: SortKey, label: string) => {
      const isActive = sort.key === key;
      const Arrow = sort.descending ? ArrowDown : ArrowUp;
      return (
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2.5"
          aria-label={`Sort by ${label.toLowerCase()}${
            isActive
              ? `, currently ${sort.descending ? "descending" : "ascending"}`
              : ""
          }`}
          onClick={() => {
            setSort({
              key,
              descending: isActive ? !sort.descending : key !== "filename",
            });
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          }}
        >
          {label}
          {isActive ? <Arrow data-icon="inline-end" /> : null}
        </Button>
      );
    };

    return [
      {
        accessorKey: "filename",
        header: () => sortableHeader("filename", "Name"),
        cell: ({ row: { original: file } }) => (
          <div className="flex max-w-md items-center gap-2">
            <GcodeThumbnailPreview file={file} />
            <span className="truncate font-medium" title={file.filename}>
              {file.filename}
            </span>
            {file.inUse ? (
              <Badge
                variant="secondary"
                title="Being printed or queued, so it cannot be renamed or deleted"
              >
                In use
              </Badge>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "size",
        header: () => sortableHeader("size", "Size"),
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatFileSize(row.original.size)}
          </span>
        ),
      },
      {
        accessorKey: "modified",
        header: () => sortableHeader("modified", "Modified"),
        cell: ({ row }) => <DateTime date={row.original.modified} />,
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        cell: ({ row: { original: file } }) => {
          const isDisabled = !canModify || !file.writable || file.inUse;
          return (
            <div className="flex justify-end gap-1">
              <a
                href={gcodeDownloadUrl(file.filename)}
                download={file.filename}
                className={buttonVariants({
                  variant: "ghost",
                  size: "icon-sm",
                })}
                aria-label={`Download ${file.filename}`}
                title="Download"
              >
                <Download />
              </a>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={isDisabled}
                aria-label={`Rename ${file.filename}`}
                title="Rename"
                onClick={() => setDialog({ type: "rename", file })}
              >
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-destructive hover:text-destructive"
                disabled={isDisabled}
                aria-label={`Delete ${file.filename}`}
                title="Delete"
                onClick={() => setDialog({ type: "delete", file })}
              >
                <Trash2 />
              </Button>
            </div>
          );
        },
      },
    ];
  }, [sort, canModify]);

  const isDialogFileLocked =
    dialog != null &&
    (!canModify ||
      files.some(
        ({ filename, inUse }) => inUse && filename === dialog.file.filename,
      ));

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2">
          <FolderIcon className="size-4" />
          Files
        </CardTitle>
        <CardDescription>
          {data
            ? `${files.length} file${files.length === 1 ? "" : "s"} · ${formatFileSize(
                files.reduce((total, { size }) => total + size, 0),
              )}`
            : null}
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!canModify || files.length === 0}
            onClick={() => setIsBulkDeleting(true)}
          >
            <ListChecks data-icon="inline-start" />
            Bulk delete
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(isFetching && "animate-spin")}
            />
            Refresh
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Files unavailable</AlertTitle>
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : data && !canModify ? (
          <Alert>
            <AlertTitle>Renaming and deleting are off</AlertTitle>
            <AlertDescription>
              The printer did not report which file it is printing, so no file
              is known to be safe to change.
            </AlertDescription>
          </Alert>
        ) : null}

        <Input
          type="search"
          className="max-w-sm"
          placeholder="Search files"
          aria-label="Search files"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPagination((current) => ({ ...current, pageIndex: 0 }));
          }}
        />

        <DataTable
          columns={columns}
          data={visibleFiles.slice(pageStart, pageStart + pagination.pageSize)}
          pageCount={pageCount}
          totalCount={visibleFiles.length}
          pagination={{ ...pagination, pageIndex }}
          onPaginationChange={setPagination}
          isLoading={isLoading}
          fillEmptyRows
          rowClassName="h-[57px]"
          emptyMessage={search ? "No matching files." : "No files found."}
        />

        {data && data.folderCount > 0 ? (
          <p className="text-xs text-muted-foreground">
            {data.folderCount} folder{data.folderCount === 1 ? "" : "s"} on the
            printer not shown.
          </p>
        ) : null}
      </CardContent>

      {isBulkDeleting ? (
        <FileBulkDeleteDialog
          files={sortedFiles}
          freeBytes={data?.freeBytes ?? null}
          canModify={canModify}
          onClose={() => setIsBulkDeleting(false)}
        />
      ) : null}
      {dialog?.type === "rename" ? (
        <FileRenameDialog
          file={dialog.file}
          files={files}
          isLocked={isDialogFileLocked}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.type === "delete" ? (
        <FileDeleteDialog
          file={dialog.file}
          isLocked={isDialogFileLocked}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </Card>
  );
}
