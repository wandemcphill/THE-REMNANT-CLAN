"use client";

import { useState } from "react";
import Link from "next/link";
import { Radio, X } from "lucide-react";
import { useTrcWorld } from "@/components/theme/ThemeProvider";

/**
 * Twitch / UXDA-inspired persistent mini-strip rendered across Clan & Vault
 * whenever Mumcy Imisi is LIVE, allowing 1-tap return to the Stage World.
 */
export function LivePipBar({
  isLiveNow,
  liveTitle,
  founderName,
}: {
  isLiveNow: boolean;
  liveTitle: string;
  founderName: string;
}) {
  const { world } = useTrcWorld();
  const [dismissed, setDismissed] = useState(false);

  if (!isLiveNow || world === "stage" || dismissed) return null;

  return (
    <div
      data-surface="dark"
      className="border-b border-white/10 bg-[#121417] text-[#F4F6F8] px-3 sm:px-6 py-2"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FF4D2E] px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
          <span className="truncate font-semibold text-zinc-200">
            {founderName} · {liveTitle}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/live"
            className="inline-flex items-center gap-1 rounded-full bg-[#FF4D2E] px-3 py-1 text-[11px] font-extrabold text-white transition hover:brightness-110"
          >
            <Radio className="h-3 w-3" />
            <span>Enter Stage</span>
          </Link>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss live bar"
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
