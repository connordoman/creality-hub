"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRenameGcodeFile } from "@/hooks/use-gcode-files";
import {
  GCODE_EXTENSION,
  gcodeFilenameKey,
  getGcodeFilenameError,
  normalizeGcodeFilename,
} from "@/lib/creality/gcode-filename";
import type { GcodeFile } from "@/lib/creality/types";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

/** Mounted while a file is being renamed; `isLocked` tracks live print state. */
export function FileRenameDialog({
  file,
  files,
  isLocked,
  onClose,
}: {
  file: GcodeFile;
  files: GcodeFile[];
  isLocked: boolean;
  onClose: () => void;
}) {
  // The extension is fixed: the printer only offers .gcode files for printing.
  const [stem, setStem] = useState(
    file.filename.slice(0, -GCODE_EXTENSION.length),
  );
  const { mutate, isPending, error } = useRenameGcodeFile();

  const newFilename = normalizeGcodeFilename(stem.trim() + GCODE_EXTENSION);
  const isUnchanged = newFilename === file.filename;
  const conflict = files.find(
    ({ filename }) =>
      filename !== file.filename &&
      gcodeFilenameKey(filename) === gcodeFilenameKey(newFilename),
  );
  const nameError = isUnchanged
    ? null
    : (getGcodeFilenameError(newFilename) ??
      (conflict ? `"${conflict.filename}" already exists` : null));
  const message = isLocked
    ? "This file is now in use, so it cannot be renamed."
    : (nameError ?? error?.message);
  const canSubmit = !isUnchanged && !nameError && !isLocked && !isPending;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    mutate(
      { file, newFilename },
      {
        onSuccess: (result) => {
          toast.success(`Renamed to ${result.filename}`);
          onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
          <DialogHeader>
            <DialogTitle>Rename file</DialogTitle>
            <DialogDescription className="break-all">
              {file.filename}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="gcode-file-name">New name</Label>
            <div className="flex items-center gap-2">
              <Input
                id="gcode-file-name"
                value={stem}
                autoComplete="off"
                spellCheck={false}
                disabled={isPending}
                aria-invalid={nameError != null}
                aria-describedby="gcode-file-name-help"
                onChange={(event) => setStem(event.target.value)}
              />
              <span className="text-muted-foreground">{GCODE_EXTENSION}</span>
            </div>
            <div id="gcode-file-name-help" className="space-y-1">
              {message ? (
                <p role="alert" className="text-destructive">
                  {message}
                </p>
              ) : null}
              <p className="text-muted-foreground">
                Past prints in the history keep the old name.
              </p>
            </div>
          </div>

          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="outline" disabled={isPending} />
              }
            >
              Cancel
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              {isPending ? "Renaming..." : "Rename"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
