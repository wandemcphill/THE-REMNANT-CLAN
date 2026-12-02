"use client";

import { useState } from "react";
import { Lock } from "lucide-react";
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
  className = "max-h-[480px] w-full object-contain bg-black",
}: GatedVideoPlayerProps) {
  const [modalOpen, setModalOpen] = useState(false);

  if (!isRegistered) {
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
        src={src}
        poster={poster || undefined}
        controls
        playsInline
        preload="metadata"
        className={className}
      />
    </div>
  );
}
