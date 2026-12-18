"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, Crown, Grid, Swords, Volume1, Volume2, VolumeX } from "lucide-react";
import { soundEngine, type SoundEngineSettings } from "@/lib/board-games/sound-engine";

export function AudioControlsPopover() {
  const [settings, setSettings] = useState<SoundEngineSettings>(() => soundEngine.getSettings());
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => soundEngine.subscribe(setSettings), []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const VolumeIcon =
    settings.muted || settings.volume === 0 ? VolumeX : settings.volume < 0.45 ? Volume1 : Volume2;

  const volumePct = Math.round(settings.volume * 100);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={settings.muted ? "Game audio muted — open audio controls" : "Open game audio controls"}
        data-testid="audio-controls-trigger"
        className={`inline-flex items-center gap-1.5 rounded-lg p-2 transition-colors cursor-pointer ${
          open
            ? "bg-white/10 text-[#D4A359]"
            : settings.muted
              ? "text-slate-500 hover:bg-white/10 hover:text-slate-200"
              : "text-slate-300 hover:bg-white/10 hover:text-white"
        }`}
      >
        <VolumeIcon className="h-4 w-4" />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Tabletop Audio Controls"
          data-testid="audio-controls-popover"
          className="absolute right-0 z-50 mt-2 w-72 space-y-3.5 rounded-xl border border-white/15 bg-[#131820] p-4 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-white">Tabletop Audio</h3>
              <p className="text-[11px] text-slate-400">Web Audio Synthesizer · Key M</p>
            </div>
            <button
              type="button"
              onClick={() => soundEngine.toggleMute()}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                settings.muted
                  ? "bg-rose-950/70 text-rose-200 hover:bg-rose-900/70"
                  : "bg-[#D4A359]/15 text-[#F2D399] hover:bg-[#D4A359]/25"
              }`}
            >
              {settings.muted ? "Unmute" : "Mute"}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Master Volume</span>
              <span className="font-mono tabular-nums text-slate-200">
                {settings.muted ? "Muted" : `${volumePct}%`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.muted ? 0 : volumePct}
              aria-label="Master sound effects volume"
              onChange={(e) => soundEngine.setVolume(Number(e.target.value) / 100)}
              className="h-1.5 w-full cursor-pointer rounded-lg bg-white/10 accent-[#D4A359]"
            />
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
            <div className="flex items-center gap-2 text-xs text-slate-200">
              {settings.turnAlertsEnabled ? (
                <Bell className="h-3.5 w-3.5 text-[#D4A359]" />
              ) : (
                <BellOff className="h-3.5 w-3.5 text-slate-500" />
              )}
              <span>Turn Chime Alerts</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.turnAlertsEnabled}
              onClick={() => {
                const next = !settings.turnAlertsEnabled;
                soundEngine.setTurnAlertsEnabled(next);
                if (next) soundEngine.playTurnNotify("normal");
              }}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                settings.turnAlertsEnabled
                  ? "border border-emerald-500/35 bg-emerald-950/70 text-emerald-300"
                  : "border border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              {settings.turnAlertsEnabled ? "On" : "Off"}
            </button>
          </div>

          <div className="space-y-2 border-t border-white/10 pt-2.5">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Preview Tabletop SFX</p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => soundEngine.playTilePlace({ isPremium: true })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-[11px] text-slate-200 transition-colors hover:bg-white/10"
              >
                <Grid className="h-3 w-3 text-[#D4A359]" />
                <span>Tile Place</span>
              </button>
              <button
                type="button"
                onClick={() => soundEngine.playCapture(2)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-[11px] text-slate-200 transition-colors hover:bg-white/10"
              >
                <Swords className="h-3 w-3 text-rose-400" />
                <span>Capture</span>
              </button>
              <button
                type="button"
                onClick={() => soundEngine.playKingCrown()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-[11px] text-slate-200 transition-colors hover:bg-white/10"
              >
                <Crown className="h-3 w-3 text-amber-300" />
                <span>King Crown</span>
              </button>
              <button
                type="button"
                onClick={() => soundEngine.playTurnNotify("normal")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-[11px] text-slate-200 transition-colors hover:bg-white/10"
              >
                <Bell className="h-3 w-3 text-emerald-400" />
                <span>Turn Chime</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
