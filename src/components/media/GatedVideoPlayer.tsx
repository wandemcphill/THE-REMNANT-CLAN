"use client";

import { useRef, useState } from "react";
import { Lock, Play } from "lucide-react";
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
  previewSeconds = 8,
  className = "max-h-[480px] w-full object-contain bg-black",
}: GatedVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [gated, setGated] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  function handleTimeUpdate() {
    if (isRegistered) return;
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.currentTime >= previewSeconds) {
      vid.pause();
      vid.currentTime = previewSeconds;
      setGated(true);
      setModalOpen(true);
    }
  }

  return (
    <div className="relative bg-black overflow-hidden">
      <video
        ref={videoRef}
        src={src}
        poster={poster || undefined}
        controls={!gated}
        playsInline
        preload="metadata"
        onTimeUpdate={handleTimeUpdate}
        onSeeking={handleTimeUpdate}
        className={`${className} ${gated ? "blur-sm opacity-45" : ""}`}
      />

      {!isRegistered && !gated && (
        <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/75 backdrop-blur-md border border-amber-400/40 px-3 py-1 text-[10px] font-bold text-amber-200 flex items-center gap-1.5">
          <Play className="h-3 w-3 fill-amber-300 text-amber-300" />
          <span>{previewSeconds}s Free Preview · Register to Watch Full Video</span>
        </div>
      )}

      {!isRegistered && gated && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 backdrop-blur-sm p-5 text-center">
          <div className="rounded-2xl bg-amber-400/15 border border-amber-400/45 p-3 text-amber-300 mb-3">
            <Lock className="h-6 w-6" />
          </div>
          <h4 className="text-sm sm:text-base font-black text-white">
            Register Free to Watch the Full Video
          </h4>
          <p className="mt-1 text-xs text-zinc-300 max-w-xs">
            Create your TRC username in 10 seconds to unlock full tutorials, Verified Coin Vendors, Giveaways &amp; the Help Queue.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-4 trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            Register Free &amp; Watch Full Video
          </button>
        </div>
      )}

      <RegistrationPromptModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        reason="watch the full video tutorial and unlock all Remnant Clan features"
      />
    </div>
  );
}
