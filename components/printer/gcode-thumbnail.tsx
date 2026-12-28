"use client";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  gcodeThumbnailUrl,
  type ThumbnailWidth,
} from "@/lib/creality/gcode-thumbnail";
import type { GcodeFileRef } from "@/lib/creality/types";
import { cn } from "@/lib/utils";
import { BoxIcon } from "lucide-react";
import { useState } from "react";

/** Decorative: always shown next to the file's name. Size it by class. */
export function GcodeThumbnail({
  file,
  width = 96,
  className,
}: {
  file: GcodeFileRef;
  width?: ThumbnailWidth;
  className?: string;
}) {
  const url = gcodeThumbnailUrl(file, width);
  // Remembers which URL failed, so that a changed file is tried again.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const hasFailed = failedUrl === url;

  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center overflow-hidden",
        // Images are transparent and drawn in the filament's color. Mid-grey
        // keeps both black and white filament visible in either theme.
        hasFailed ? "bg-muted text-muted-foreground" : "bg-zinc-400",
        className,
      )}
    >
      {hasFailed ? (
        <BoxIcon className="size-1/2 opacity-50" />
      ) : (
        // The images are already small and cached, so next/image adds nothing.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-contain"
          onError={() => setFailedUrl(url)}
        />
      )}
    </span>
  );
}

/** A thumbnail that shows a larger version on hover or keyboard focus. */
export function GcodeThumbnailPreview({ file }: { file: GcodeFileRef }) {
  return (
    <Tooltip>
      <TooltipTrigger
        delay={200}
        className="shrink-0 cursor-default outline-none focus-visible:ring-1 focus-visible:ring-ring"
        aria-label={`Preview ${file.filename}`}
      >
        <GcodeThumbnail file={file} />
      </TooltipTrigger>
      <TooltipContent
        side="right"
        className="border border-border bg-popover p-1 [&>:last-child]:hidden"
      >
        <GcodeThumbnail file={file} width={300} className="size-60" />
      </TooltipContent>
    </Tooltip>
  );
}
