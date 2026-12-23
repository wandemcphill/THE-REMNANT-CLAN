"use client";

import { useCallback, useEffect, useState } from "react";
import { Box, Grid2X2 } from "lucide-react";

export type GameViewMode = "2d" | "3d";

/** Per-game presentation choice. Game state and the active match are deliberately not stored here. */
export function useGameViewPreference(gameId: string, fallback: GameViewMode = "2d") {
  const [mode, setMode] = useState<GameViewMode>(fallback);
  const [ready, setReady] = useState(false);
  const key = `trc:game-view:${gameId}`;

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved === "2d" || saved === "3d") setMode(saved);
    } catch {
      // Storage can be unavailable in private browsing; the in-memory choice still works.
    }
    setReady(true);
  }, [key]);

  const choose = useCallback((next: GameViewMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // Keep the current selection for this page even if persistence is unavailable.
    }
  }, [key]);

  return { mode, choose, ready };
}

export function GameViewSwitch({
  value,
  onChange,
  className = "",
}: {
  value: GameViewMode;
  onChange: (mode: GameViewMode) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label="Game appearance" className={`inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/20 p-1 ${className}`}>
      <button
        type="button"
        onClick={() => onChange("2d")}
        aria-pressed={value === "2d"}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${value === "2d" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:bg-white/5"}`}
      >
        <Grid2X2 className="h-3.5 w-3.5" aria-hidden />
        2D
      </button>
      <button
        type="button"
        onClick={() => onChange("3d")}
        aria-pressed={value === "3d"}
        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${value === "3d" ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:bg-white/5"}`}
      >
        <Box className="h-3.5 w-3.5" aria-hidden />
        3D
      </button>
    </div>
  );
}
