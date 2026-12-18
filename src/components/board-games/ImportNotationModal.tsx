"use client";

import { type ChangeEvent, useRef, useState } from "react";
import { AlertCircle, FileUp, Sparkles, Upload, X } from "lucide-react";
import type { ReplayMatchPayload } from "@/lib/board-games/replay-engine";
import { parseExternalNotation, SAMPLE_IMPORT_GCG, SAMPLE_IMPORT_PDN } from "@/lib/board-games/notation-analyzer";

interface ImportNotationModalProps {
  onClose: () => void;
  onImported: (payload: ReplayMatchPayload) => void;
}

export function ImportNotationModal({ onClose, onImported }: ImportNotationModalProps) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setText(content);
      setError(null);
    };
    reader.readAsText(file);
  };

  const handleParseAndOpen = () => {
    const res = parseExternalNotation(text);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    onImported(res.payload);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import PDN, PGN, or GCG Match Notation"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#131820] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#0F131A] px-5 py-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Import Match Notation (PDN / PGN / GCG)</h3>
            <p className="text-xs text-slate-400">
              Auto-detects Checkers PDN, Algebraic PGN, Scrabble PGN, or Scrabble GCG for visual replay &amp; engine analysis.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import notation modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
              >
                <Upload className="h-3.5 w-3.5 text-[#D4A359]" />
                <span>Upload .pdn / .pgn / .gcg</span>
              </button>
              <input ref={fileRef} type="file" accept=".pdn,.pgn,.gcg,.txt" onChange={handleFileChange} className="hidden" />
            </div>

            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="text-slate-400">Load sample:</span>
              <button
                type="button"
                onClick={() => {
                  setText(SAMPLE_IMPORT_PDN);
                  setError(null);
                }}
                className="rounded-md bg-[#D4A359]/15 px-2.5 py-1 font-medium text-[#F2D399] hover:bg-[#D4A359]/25"
              >
                Checkers PDN
              </button>
              <button
                type="button"
                onClick={() => {
                  setText(SAMPLE_IMPORT_GCG);
                  setError(null);
                }}
                className="rounded-md bg-[#D4A359]/15 px-2.5 py-1 font-medium text-[#F2D399] hover:bg-[#D4A359]/25"
              >
                Scrabble GCG
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="notation-import-textarea" className="block text-xs font-medium text-slate-300">
              Paste Match Transcript
            </label>
            <textarea
              id="notation-import-textarea"
              rows={9}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Paste Checkers PDN (e.g. 1. 21-17 10-14 2. 17x10 ...), Algebraic PGN (1. a3-b4 d6-c5), Scrabble PGN, or Scrabble GCG..."
              className="w-full resize-y rounded-xl border border-white/15 bg-[#0B0E14] p-3.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#D4A359] focus:outline-none"
            />
          </div>

          {error ? (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <FileUp className="h-3.5 w-3.5 text-[#D4A359]" />
              Private racks in Scrabble files are automatically discarded on import.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-white/10 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleParseAndOpen}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14] hover:bg-[#E2B56E]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Analyze &amp; Open Replay</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
