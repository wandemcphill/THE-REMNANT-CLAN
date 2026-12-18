"use client";

import type { CSSProperties } from "react";
import { type FloatingReactionItem, QUICK_REACTION_EMOJIS } from "@/lib/board-games/reactions";

export function FloatingReactionOverlay({ reactions }: { reactions: FloatingReactionItem[] }) {
  if (reactions.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Live match reactions"
      data-testid="floating-reaction-overlay"
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden select-none"
    >
      {reactions.map((item) => {
        const style = {
          left: `${item.lanePercent}%`,
          "--rx-drift": `${item.driftPx}px`,
          "--rx-scale": String(item.scale),
          "--rx-duration": `${item.durationMs}ms`,
        } as CSSProperties;

        return (
          <div
            key={item.id}
            data-testid="floating-reaction-item"
            style={style}
            className="animate-reaction-float absolute bottom-6 flex -translate-x-1/2 flex-col items-center gap-1 will-change-transform"
          >
            <span
              className="text-3xl leading-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.65)] sm:text-4xl"
              role="img"
              aria-label={`${item.senderName} reacted ${item.emoji}`}
            >
              {item.emoji}
            </span>
            <span
              className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-[10px] font-medium backdrop-blur-sm ${
                item.senderRole === "spectator"
                  ? "border-emerald-400/35 bg-[#0C0F14]/80 text-emerald-200"
                  : "border-[#D4A359]/40 bg-[#0C0F14]/85 text-amber-100"
              }`}
            >
              {item.senderName}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function QuickReactionBar({
  disabled = false,
  cooldownActive = false,
  onReact,
}: {
  disabled?: boolean;
  cooldownActive?: boolean;
  onReact: (emoji: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Quick match reactions"
      data-testid="quick-reaction-bar"
      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#131820] px-3 py-1.5"
    >
      <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-400">Quick React</span>
      <div className="flex items-center gap-1">
        {QUICK_REACTION_EMOJIS.map((opt) => (
          <button
            key={opt.emoji}
            type="button"
            disabled={disabled || cooldownActive}
            onClick={() => onReact(opt.emoji)}
            aria-label={`Send ${opt.label} reaction (${opt.emoji})`}
            title={opt.label}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-white/5 text-base transition-all hover:bg-[#D4A359]/20 active:scale-90 disabled:opacity-40"
          >
            {opt.emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
