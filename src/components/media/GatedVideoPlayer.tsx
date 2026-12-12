"use client";

import { useRef, useState } from "react";
import { Lock, RotateCcw } from "lucide-react";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";

interface GatedVideoPlayerProps {
  src: string;
  poster?: string | null;
  isRegistered: boolean;
  previewSeconds?: number;
  className?: string;
}

export function GatedVideoPlayer({
  src,
  poster,
  isRegistered,
  previewSeconds,
  className = "max-h-[480px] w-full object-contain bg-black",
}: GatedVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);

  const hasPreview = !isRegistered && typeof previewSeconds === "number" && previewSeconds > 0;

  function enforcePreviewLimit() {
    if (!hasPreview || !previewSeconds) return;
    const el = videoRef.current;
    if (!el) return;
    if (el.currentTime >= previewSeconds) {
      el.pause();
      el.currentTime = previewSeconds;
      setPreviewEnded(true);
    }
  }

  function replayPreview() {
    const el = videoRef.current;
    setPreviewEnded(false);
    if (el) {
      el.currentTime = 0;
      void el.play().catch(() => {});
    }
  }

  if (!isRegistered && !hasPreview) {
    return (
      <div className="relative bg-black overflow-hidden">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" className={`${className} opacity-70`} />
        ) : (
          <div className={`${className} min-h-48`} />
        )}
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 p-5 text-center">
          <Lock className="h-6 w-6 text-amber-300" />
          <p className="mt-2 text-sm font-semibold text-white">
            Watching this video needs a clan account.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-3 trc-gold-btn rounded-xl px-4 py-2.5 text-sm cursor-pointer"
          >
            Register to watch
          </button>
        </div>
        <RegistrationPromptModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          reason="watch this video"
        />
      </div>
    );
  }

  return (
    <div className="relative bg-black overflow-hidden">
      <video
        ref={videoRef}
        src={src}
        poster={poster || undefined}
        controls={!previewEnded}
        playsInline
        preload="metadata"
        onTimeUpdate={hasPreview ? enforcePreviewLimit : undefined}
        onSeeking={hasPreview ? enforcePreviewLimit : undefined}
        className={className}
      />

      {hasPreview && !previewEnded && (
        <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/75 border border-white/20 px-2.5 py-1 text-[11px] font-bold text-white">
          Free {previewSeconds}s preview
        </div>
      )}

      {hasPreview && previewEnded && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 p-5 text-center">
          <Lock className="h-6 w-6 text-amber-300" />
          <p className="mt-2 text-sm font-semibold text-white">
            Your {previewSeconds}-second preview ended. Register free to watch the full video.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="trc-gold-btn rounded-xl px-4 py-2.5 text-sm cursor-pointer"
            >
              Register to continue
            </button>
            <button
              type="button"
              onClick={replayPreview}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Replay preview
            </button>
          </div>
        </div>
      )}

      <RegistrationPromptModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        reason="watch the full video"
      />
    </div>
  );
}
