"use client";

import { useEffect, useRef, useState } from "react";

const STALE_AFTER_MS = 4_000;

/**
 * Shows a camera stream that is already connected elsewhere. A stalled stream
 * is covered up, because its last picture could pass for a live one.
 */
export function CameraPreview({ stream }: { stream: MediaStream }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isLive, setIsLive] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let callbackId = 0;
    let staleTimer: ReturnType<typeof setTimeout>;
    const handleFrame = () => {
      setIsLive(true);
      clearTimeout(staleTimer);
      staleTimer = setTimeout(() => setIsLive(false), STALE_AFTER_MS);
      callbackId = video.requestVideoFrameCallback(handleFrame);
    };
    callbackId = video.requestVideoFrameCallback(handleFrame);

    video.srcObject = stream;
    // Rejects when the dialog closes first, which is fine.
    void video.play().catch(() => undefined);

    return () => {
      clearTimeout(staleTimer);
      video.cancelVideoFrameCallback(callbackId);
      video.srcObject = null;
    };
  }, [stream]);

  return (
    <div className="relative aspect-video overflow-hidden border border-border/60 bg-black">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="Live view of the print bed"
        className="size-full object-contain"
      />
      {!isLive ? (
        <div className="absolute inset-0 flex items-center justify-center bg-black text-muted-foreground">
          Waiting for live video…
        </div>
      ) : null}
    </div>
  );
}
