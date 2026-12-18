"use client";

import { useState } from "react";
import { Check, Copy, Share2, X } from "lucide-react";
import { GoldButton, NavyButton } from "./DesignSystem";

export function ShareRoomModal({
  roomName,
  roomCode,
  shareUrlPath,
  onClose,
}: {
  roomName: string;
  roomCode: string;
  shareUrlPath: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const fullUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${shareUrlPath}`
      : shareUrlPath;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Share ${roomName}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-[#0E1729] p-5 text-slate-100 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37]">
              Permanent Room Link
            </p>
            <h3 className="text-lg font-extrabold text-white">{roomName}</h3>
            <p className="text-xs text-slate-400">Code: {roomCode}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">
          Every TRC Ajo room keeps its permanent URL across cycles. Unauthenticated
          visitors see only a sanitized public summary — never member identities,
          financial schedules, or cycle chat.
        </p>

        <div className="rounded-xl border border-slate-700 bg-[#070D19] p-3">
          <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
            Shareable URL
          </p>
          <p className="font-mono text-xs text-[#F5D061] break-all">{fullUrl}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <GoldButton onClick={handleCopy} className="flex-1">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied Link" : "Copy Room Link"}
          </GoldButton>
          {typeof navigator !== "undefined" && "share" in navigator ? (
            <NavyButton
              onClick={() => {
                void navigator
                  .share({
                    title: `${roomName} — TRC Ajo`,
                    text: `Join our TRC Ajo savings circle (${roomCode})`,
                    url: fullUrl,
                  })
                  .catch(() => undefined);
              }}
            >
              <Share2 className="h-4 w-4" /> Share
            </NavyButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}
