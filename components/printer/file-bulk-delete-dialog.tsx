"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateTime } from "@/components/ui/datetime";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  useBulkDeleteGcodeFiles,
  type BulkDeleteRun,
} from "@/hooks/use-bulk-delete-gcode-files";
import type { GcodeFile } from "@/lib/creality/types";
import { formatFileSize } from "@/lib/fs";
import { modifiedTime } from "@/lib/gcode/file-table";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { GcodeThumbnail } from "./gcode-thumbnail";

const LIST_CLASS =
  "max-h-[45vh] divide-y divide-border/60 overflow-y-auto border border-border/60";

function countFiles(count: number): string {
  return `${count} file${count === 1 ? "" : "s"}`;
}

function totalSize(files: GcodeFile[]): number {
  return files.reduce((total, { size }) => total + size, 0);
}

function RunSummary({ run }: { run: BulkDeleteRun }) {
  const skipped = run.files.length - run.deleted.length - run.failed.length;
  return (
    <div className="space-y-3" role="status">
      <p>
        Deleted {countFiles(run.deleted.length)}, freeing about{" "}
        {formatFileSize(totalSize(run.deleted))}.
      </p>
      {run.aborted ? (
        <p className="text-destructive">
          Stopped early because of a problem reaching the printer.
        </p>
      ) : null}
      {skipped > 0 ? (
        <p>{countFiles(skipped)} not attempted, and still on the printer.</p>
      ) : null}
      {run.failed.length > 0 ? (
        <>
          <p>{countFiles(run.failed.length)} could not be deleted:</p>
          <ul className={LIST_CLASS}>
            {run.failed.map(({ file, message }) => (
              <li key={file.filename} className="p-2">
                <p className="font-medium break-all">{file.filename}</p>
                <p className="text-destructive">{message}</p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/**
 * Mounted while open. `files` is every file, in the order to list them, and
 * `filteredFiles` those matching the table's filters, or null without any.
 */
export function FileBulkDeleteDialog({
  files,
  filteredFiles,
  freeBytes,
  canModify,
  onClose,
}: {
  files: GcodeFile[];
  filteredFiles: GcodeFile[] | null;
  freeBytes: number | null;
  canModify: boolean;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<ReadonlyMap<string, GcodeFile>>(
    new Map(),
  );
  const [search, setSearch] = useState("");
  const [onlyFiltered, setOnlyFiltered] = useState(true);
  const [isConfirming, setIsConfirming] = useState(false);
  const { run, start, stop } = useBulkDeleteGcodeFiles();

  const isSelectable = (file: GcodeFile) =>
    canModify && file.writable && !file.inUse;

  // The list can refresh while the dialog is open. A file that has started
  // printing or been replaced since it was picked is no longer selected.
  const isSelected = (file: GcodeFile) => {
    const pick = picked.get(file.filename);
    return (
      pick != null &&
      isSelectable(file) &&
      pick.size === file.size &&
      pick.modified === file.modified
    );
  };
  const selected = files.filter(isSelected);
  const selectedSize = totalSize(selected);

  const term = search.trim().toLowerCase();
  const isNarrowed = filteredFiles != null && onlyFiltered;
  const listed = isNarrowed ? filteredFiles : files;
  const visible = listed.filter(({ filename }) =>
    filename.toLowerCase().includes(term),
  );
  const visibleSelectable = visible.filter(isSelectable);
  const visibleSelectedCount = visibleSelectable.filter(isSelected).length;
  const allVisibleSelected =
    visibleSelectable.length > 0 &&
    visibleSelectedCount === visibleSelectable.length;
  const hiddenSelectedCount = selected.length - visibleSelectedCount;

  const setSelected = (targets: GcodeFile[], checked: boolean) => {
    setPicked((current) => {
      const next = new Map(current);
      for (const file of targets) {
        if (checked) next.set(file.filename, file);
        else next.delete(file.filename);
      }
      return next;
    });
  };

  const storage = (
    <p className="text-muted-foreground tabular-nums">
      Frees about {formatFileSize(selectedSize)}
      {freeBytes != null
        ? ` · ${formatFileSize(freeBytes)} free now, about ${formatFileSize(
            freeBytes + selectedSize,
          )} after`
        : null}
    </p>
  );

  const attempted = run ? run.deleted.length + run.failed.length : 0;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !run?.isRunning) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-2xl *:min-w-0"
        showCloseButton={!run?.isRunning}
      >
        {run ? (
          <>
            <DialogHeader>
              <DialogTitle>
                {run.isRunning ? "Deleting files" : "Finished"}
              </DialogTitle>
              <DialogDescription>
                {run.isRunning
                  ? "Keep this page open. Files already deleted cannot be restored."
                  : `${attempted} of ${countFiles(run.files.length)} processed.`}
              </DialogDescription>
            </DialogHeader>
            {run.isRunning ? (
              <div className="space-y-2">
                <Progress
                  value={(attempted / run.files.length) * 100}
                  aria-label="Files processed"
                />
                <p className="text-muted-foreground tabular-nums">
                  {attempted} of {run.files.length}
                </p>
              </div>
            ) : (
              <RunSummary run={run} />
            )}
            <DialogFooter>
              {run.isRunning ? (
                <Button
                  key="stop"
                  variant="outline"
                  disabled={run.isStopping}
                  onClick={stop}
                >
                  {run.isStopping ? "Stopping..." : "Stop"}
                </Button>
              ) : (
                <Button key="close" onClick={onClose}>
                  Close
                </Button>
              )}
            </DialogFooter>
          </>
        ) : isConfirming ? (
          <>
            <DialogHeader>
              <DialogTitle>Delete {countFiles(selected.length)}?</DialogTitle>
              <DialogDescription>
                They will be permanently deleted from the printer. This cannot
                be undone.
              </DialogDescription>
            </DialogHeader>
            <ul className={LIST_CLASS} aria-label="Files to delete">
              {selected.map((file) => (
                <li
                  key={file.filename}
                  className="flex items-center gap-3 p-2"
                >
                  <GcodeThumbnail file={file} />
                  <span className="min-w-0 flex-1 font-medium break-all">
                    {file.filename}
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {formatFileSize(file.size)}
                  </span>
                </li>
              ))}
            </ul>
            {storage}
            <DialogFooter>
              <Button
                key="back"
                variant="outline"
                autoFocus
                onClick={() => setIsConfirming(false)}
              >
                Back
              </Button>
              <Button
                key="delete"
                variant="destructive"
                disabled={selected.length === 0}
                onClick={() => void start(selected)}
              >
                <Trash2 data-icon="inline-start" />
                Delete {countFiles(selected.length)}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Bulk delete</DialogTitle>
              <DialogDescription>
                Choose files to delete. You can review them before anything is
                deleted.
              </DialogDescription>
            </DialogHeader>
            <Input
              type="search"
              placeholder="Search files"
              aria-label="Search files to delete"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {filteredFiles ? (
              <label className="flex items-center gap-3">
                <Checkbox
                  checked={onlyFiltered}
                  onCheckedChange={setOnlyFiltered}
                />
                {`Only show the ${countFiles(filteredFiles.length)} matching the table's filters`}
              </label>
            ) : null}
            <div>
              <label className="flex items-center gap-3 border border-b-0 border-border/60 p-2 font-medium">
                <Checkbox
                  checked={allVisibleSelected}
                  indeterminate={!allVisibleSelected && visibleSelectedCount > 0}
                  disabled={visibleSelectable.length === 0}
                  onCheckedChange={(checked) =>
                    setSelected(visibleSelectable, checked)
                  }
                />
                {term || isNarrowed
                  ? `Select ${visibleSelectable.length} matching`
                  : `Select all ${visibleSelectable.length}`}
              </label>
              <ul className={LIST_CLASS} aria-label="Files">
                {visible.map((file) => (
                  <li key={file.filename}>
                    <label className="flex items-center gap-3 p-2 hover:bg-muted/50 has-data-disabled:opacity-60">
                      <Checkbox
                        checked={isSelected(file)}
                        disabled={!isSelectable(file)}
                        onCheckedChange={(checked) =>
                          setSelected([file], checked)
                        }
                      />
                      <GcodeThumbnail file={file} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-all">
                          {file.filename}
                        </span>
                        <span className="text-muted-foreground">
                          {modifiedTime(file) != null ? (
                            <DateTime date={file.modified} />
                          ) : (
                            "Unknown date"
                          )}
                        </span>
                      </span>
                      {file.inUse ? (
                        <Badge variant="secondary">In use</Badge>
                      ) : null}
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {formatFileSize(file.size)}
                      </span>
                    </label>
                  </li>
                ))}
                {visible.length === 0 ? (
                  <li className="p-4 text-center text-muted-foreground">
                    No matching files.
                  </li>
                ) : null}
              </ul>
            </div>
            <div className="space-y-1">
              <p>
                {countFiles(selected.length)} selected
                {hiddenSelectedCount > 0
                  ? `, including ${hiddenSelectedCount} not shown above`
                  : null}
              </p>
              {storage}
            </div>
            <DialogFooter>
              <Button key="cancel" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                key="review"
                disabled={selected.length === 0}
                onClick={() => setIsConfirming(true)}
              >
                Review {countFiles(selected.length)}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
