"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { DateTime } from "@/components/ui/datetime";
import { Spinner } from "@/components/ui/spinner";
import { useDeleteGcodeFile } from "@/hooks/use-gcode-files";
import type { GcodeFile } from "@/lib/creality/types";
import { formatFileSize, gcodeDownloadUrl } from "@/lib/fs";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { GcodeThumbnail } from "./gcode-thumbnail";

/** Mounted while a file is being deleted; `isLocked` tracks live print state. */
export function FileDeleteDialog({
  file,
  isLocked,
  onClose,
}: {
  file: GcodeFile;
  isLocked: boolean;
  onClose: () => void;
}) {
  const { mutate, isPending, error } = useDeleteGcodeFile();

  const handleDelete = () => {
    mutate(file, {
      onSuccess: () => {
        toast.success(`Deleted ${file.filename}`);
        onClose();
      },
    });
  };

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this file?</AlertDialogTitle>
          <AlertDialogDescription>
            It will be permanently deleted from the printer. This cannot be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="flex min-w-0 items-center gap-3 border border-border/60 p-2 text-xs">
          <GcodeThumbnail file={file} width={300} className="size-20" />
          <div className="min-w-0 space-y-1">
            <p className="font-medium break-all">{file.filename}</p>
            <p className="text-muted-foreground">
              {formatFileSize(file.size)} · <DateTime date={file.modified} />
            </p>
          </div>
        </div>

        {isLocked ? (
          <p role="alert" className="text-xs text-destructive">
            This file is now in use, so it cannot be deleted.
          </p>
        ) : error ? (
          <p role="alert" className="text-xs text-destructive">
            {error.message}
          </p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <a
            href={gcodeDownloadUrl(file.filename)}
            download={file.filename}
            className={buttonVariants({ variant: "outline" })}
          >
            <Download data-icon="inline-start" />
            Save a copy
          </a>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending || isLocked}
            onClick={handleDelete}
          >
            {isPending ? <Spinner /> : <Trash2 data-icon="inline-start" />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
