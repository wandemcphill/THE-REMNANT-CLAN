"use client";

import { useState } from "react";
import { Download, Film, Share2, X } from "lucide-react";
import type { MatchTimelineEvent } from "@/lib/boxing/ecosystem-types";
import type { MatchMethod, MatchOutcome } from "@/lib/boxing/types";
import {
  generateBoxingHighlightBundle,
  type BoxingHighlightAspectRatio,
  type GeneratedHighlightBundle,
} from "@/games/trc-boxing/highlights/BoxingHighlightExporter";

interface MatchHighlightStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  fighterId: string;
  fighterName: string;
  opponentName: string;
  outcome: MatchOutcome;
  method: MatchMethod;
  endedRound: number;
  roundsScheduled: number;
  judgeScores: [string, string, string];
  events: MatchTimelineEvent[];
  replayFrames?: string[];
  roomId?: string | null;
  matchId?: string | null;
}

export function MatchHighlightStudioModal(props: MatchHighlightStudioModalProps) {
  const [aspectRatio, setAspectRatio] = useState<BoxingHighlightAspectRatio>("9:16");
  const [durationSec, setDurationSec] = useState(6);
  const [generating, setGenerating] = useState(false);
  const [bundle, setBundle] = useState<GeneratedHighlightBundle | null>(null);
  const [statusNote, setStatusNote] = useState("");

  if (!props.isOpen) return null;

  async function handleGenerate() {
    setGenerating(true);
    setStatusNote("");
    try {
      const res = await generateBoxingHighlightBundle({
        fighterName: props.fighterName,
        opponentName: props.opponentName,
        outcome: props.outcome,
        method: props.method,
        endedRound: props.endedRound,
        roundsScheduled: props.roundsScheduled,
        judgeScores: props.judgeScores,
        events: props.events,
        replayFrames: props.replayFrames,
        aspectRatio,
        durationSec,
      });
      setBundle(res);
      setStatusNote(
        res.videoBlob
          ? `Your ${res.fileExtension.toUpperCase()} highlight is ready to download or share.`
          : "This browser cannot encode a video file here. You can still download the PNG highlight poster.",
      );

      // Persist owner-authorized highlight record
      await fetch("/api/boxing/highlights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fighterId: props.fighterId,
          roomId: props.roomId ?? null,
          matchId: props.matchId ?? null,
          title: `${props.fighterName} ${props.outcome.toUpperCase()} (${props.method})`,
          aspectRatio,
          durationSec,
          eventsIncluded: props.events,
        }),
      }).catch(() => {});
    } catch {
      setStatusNote("The highlight could not be generated. Please try again, or use a supported modern browser.");
    } finally {
      setGenerating(false);
    }
  }

  function downloadFile(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Keep the object URL alive long enough for slower mobile download managers.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  async function handleNativeFileShare() {
    if (!bundle) return;
    const targetBlob = bundle.videoBlob ?? bundle.posterBlob;
    const ext = bundle.videoBlob ? bundle.fileExtension : "png";
    const file = new File([targetBlob], `trc-boxing-highlight.${ext}`, {
      type: bundle.videoMimeType ?? "image/png",
    });

    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `${props.fighterName} — TRC Boxing Highlights`,
          text: bundle.whatsappCaption,
        });
        setStatusNote("Opened system share sheet with generated highlight file.");
        return;
      } catch {
        // Fall through to honest manual save guidance
      }
    }
    downloadFile(targetBlob, `trc-boxing-highlight.${ext}`);
    setStatusNote(
      "Saved highlight file to your device. Web apps cannot automatically post directly to WhatsApp Status — open WhatsApp Status and select your saved video.",
    );
  }

  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/boxing/fighters/${props.fighterId}`
      : `/boxing/fighters/${props.fighterId}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/40 bg-slate-950 p-5 text-white shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-black text-amber-300">
            <Film className="h-4 w-4" /> Download & Share Bout Highlights
          </h3>
          <button type="button" onClick={props.onClose} aria-label="Close">
            <X className="h-4 w-4 text-slate-400" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div>
            <label className="block text-[11px] text-slate-400">Aspect Format</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as "9:16" | "16:9")}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
            >
              <option value="9:16">9:16 Vertical — WhatsApp Status, Reels, TikTok, Shorts</option>
              <option value="4:5">4:5 Portrait — Instagram / Facebook Feed</option>
              <option value="1:1">1:1 Square — Social Feed</option>
              <option value="16:9">16:9 Landscape — YouTube / Wide Video</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-slate-400">Clip Duration ({durationSec}s)</label>
            <input
              type="range"
              min={3}
              max={12}
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={handleGenerate}
          className="mt-3 w-full rounded-xl bg-amber-500 py-2 text-xs font-black text-slate-950"
        >
          {generating ? "Rendering highlight..." : "Generate Downloadable Video & Poster"}
        </button>

        {bundle && (
          <div className="mt-4 space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={bundle.posterDataUrl}
              alt="Highlight Poster"
              className="mx-auto max-h-48 rounded-xl border border-slate-800 object-contain"
            />
            <div className="grid grid-cols-2 gap-2 text-xs">
              {bundle.videoBlob ? (
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(bundle.videoBlob!, `trc-boxing-highlight.${bundle.fileExtension}`)
                  }
                  className="flex items-center justify-center gap-1 rounded-xl bg-slate-800 py-2 font-bold"
                >
                  <Download className="h-3.5 w-3.5" /> Download Video ({bundle.fileExtension.toUpperCase()})
                </button>
              ) : (
                <p className="col-span-2 rounded-xl border border-amber-500/30 bg-slate-900 p-2 text-center text-[11px] text-amber-200">
                  Video export is not supported by this browser. Download the poster below, or try a browser with MediaRecorder video support.
                </p>
              )}
              <button
                type="button"
                onClick={() => downloadFile(bundle.posterBlob, "trc-boxing-poster.png")}
                className="flex items-center justify-center gap-1 rounded-xl bg-slate-800 py-2 font-bold"
              >
                <Download className="h-3.5 w-3.5" /> Download Poster (PNG)
              </button>
              <button
                type="button"
                onClick={handleNativeFileShare}
                className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 font-black text-white"
              >
                <Share2 className="h-3.5 w-3.5" /> Share {bundle.videoBlob ? "Video" : "Poster"} to Device / Social Apps
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`${bundle.whatsappCaption} ${publicUrl}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="col-span-2 rounded-xl border border-emerald-500/40 bg-emerald-950/50 py-2 text-center font-bold text-emerald-300"
              >
                Open WhatsApp Chat with Caption & Fighter Link
              </a>
            </div>
            <p className="rounded-xl border border-amber-500/30 bg-slate-900 p-2 text-[11px] text-amber-200">
              {statusNote || "Download the video to your device, then upload it from your preferred social media app. TRC does not post automatically to external accounts."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
