"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { usePrintReadiness, useStartPrint } from "@/hooks/use-gcode-files";
import { usePrintMetadata } from "@/hooks/use-print-metadata";
import type { PrinterCommandContext } from "@/hooks/use-printer-command";
import { formatFilamentUsed } from "@/lib/creality/status";
import type { PrinterTelemetry } from "@/lib/creality/types";
import type { FileRow } from "@/lib/gcode/file-table";
import { parseDuration } from "@/lib/time";
import { Printer } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CameraPreview } from "./camera-preview";
import { GcodeThumbnail } from "./gcode-thumbnail";
import { ChamberLightOption } from "./options/chamber-light-option";

function formatPrintTime(seconds: number): string {
  const { hours, minutes } = parseDuration(seconds + 30);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return minutes > 0 ? `${minutes}m` : "Under 1m";
}

/** Mounted while open; `notReadyReason` tracks the live printer state. */
export function FilePrintDialog({
  file,
  notReadyReason,
  telemetry,
  commandContext,
  cameraStream,
  onClose,
}: {
  file: FileRow;
  notReadyReason: string | null;
  telemetry: PrinterTelemetry;
  commandContext: PrinterCommandContext;
  cameraStream: MediaStream | null;
  onClose: () => void;
}) {
  const [calibrate, setCalibrate] = useState(true);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const metadata = usePrintMetadata(file.filename, file.modified);
  const readiness = usePrintReadiness();
  const startPrint = useStartPrint();
  const { isPending } = startPrint;

  const materials = file.materials?.join(", ");
  const estimatedTime = metadata.data?.estimatedTimeSeconds;
  const { weight } = formatFilamentUsed(null, metadata.data?.filamentTotalG);
  const amount = weight?.value
    ? `${weight.value.toFixed(1)} ${weight.unit}`
    : null;
  const unknown = metadata.isPlaceholderData ? "Loading…" : "Unknown";

  const blockedReason =
    notReadyReason ??
    (readiness.error
      ? `Could not confirm that the printer is ready: ${readiness.error.message}`
      : readiness.data?.notReadyReason);
  // After a failure the print may still be about to start, so trying again
  // takes reopening the dialog.
  const canStart =
    !blockedReason && readiness.data != null && startPrint.isIdle;

  const handleStart = () => {
    startPrint.mutate(
      { file, calibrate },
      {
        onSuccess: () => {
          toast.success(`Starting ${file.filename}`, {
            description: "The printer prepares for a minute or more first.",
          });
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
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        showCloseButton={!isPending}
        initialFocus={cancelRef}
      >
        <DialogHeader>
          <DialogTitle>Print this file?</DialogTitle>
          <DialogDescription>
            The printer will heat up and start moving right away.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 items-center gap-3 border border-border/60 p-2">
          <GcodeThumbnail file={file} width={300} className="size-20" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium break-all">{file.filename}</p>
            <dl className="grid grid-cols-3 gap-2 [&_dt]:text-muted-foreground">
              <div>
                <dt>Filament</dt>
                <dd>{materials || "Unknown"}</dd>
              </div>
              <div>
                <dt>Weight</dt>
                <dd>{amount ?? unknown}</dd>
              </div>
              <div>
                <dt>Print time</dt>
                <dd>
                  {estimatedTime ? formatPrintTime(estimatedTime) : unknown}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {cameraStream ? (
          <div className="space-y-2">
            <CameraPreview stream={cameraStream} />
            <ChamberLightOption
              telemetry={telemetry}
              commandContext={commandContext}
              disabled={telemetry.state === undefined}
            />
          </div>
        ) : (
          <p className="text-muted-foreground">
            The camera is not available, so check the printer in person.
          </p>
        )}

        <div className="space-y-1">
          <p className="font-medium">Before you print</p>
          <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
            <li>The last print is removed and the bed is clear and clean.</li>
            <li>The build plate is in place and lies flat.</li>
            <li>
              {materials
                ? `The loaded filament matches the file: ${materials}.`
                : "The loaded filament is the type the file was sliced for."}
            </li>
            <li>
              {amount
                ? `At least ${amount} of filament is left on the spool.`
                : "Enough filament is left on the spool."}
            </li>
            <li>Nothing blocks the print head or the spool.</li>
          </ul>
        </div>

        <Label className="cursor-pointer items-start gap-2">
          <Checkbox
            checked={calibrate}
            disabled={isPending}
            onCheckedChange={setCalibrate}
          />
          <span className="space-y-1">
            <span className="block">Calibrate before printing</span>
            <span className="block font-normal text-muted-foreground">
              Measures the bed where the model goes. Takes a little longer.
            </span>
          </span>
        </Label>

        {isPending ? (
          <p role="status" className="text-muted-foreground">
            Waiting for the printer to confirm…
          </p>
        ) : startPrint.error ? (
          <p role="alert" className="text-destructive">
            {startPrint.error.message}
          </p>
        ) : blockedReason ? (
          <p role="alert" className="text-destructive">
            {blockedReason}
          </p>
        ) : null}

        <DialogFooter>
          <Button
            ref={cancelRef}
            variant="outline"
            disabled={isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button disabled={!canStart} onClick={handleStart}>
            {isPending ? <Spinner /> : <Printer data-icon="inline-start" />}
            Start print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
