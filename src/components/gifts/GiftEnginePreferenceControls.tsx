"use client";

import { useGiftEnginePreferences } from "@/lib/gift-engine/preferences/use-gift-engine-preferences";
import { updateGiftEnginePreferences } from "@/lib/gift-engine/preferences/gift-engine-preferences";
import type { AnimationQuality } from "@/lib/gift-engine/shared/types";

const QUALITIES: AnimationQuality[] = ["high", "medium", "low"];

/**
 * Viewer-level gift animation settings (sound, voice-overs, low-data, reduced motion, quality).
 * Presentation only. Stored in this browser and applied to every gift stage immediately.
 */
export function GiftEnginePreferenceControls({ className = "" }: { className?: string }) {
  const prefs = useGiftEnginePreferences();

  const toggle = (label: string, checked: boolean, onChange: (next: boolean) => void, hint?: string) => (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-1.5">
      <span>
        <span className="block text-xs font-semibold text-zinc-100">{label}</span>
        {hint ? <span className="block text-[11px] text-zinc-400">{hint}</span> : null}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-amber-400"
      />
    </label>
  );

  return (
    <details className={`rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 ${className}`}>
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
        Animation settings
      </summary>
      <div className="mt-2 divide-y divide-white/5">
        {toggle("Gift sounds", !prefs.muted, (on) => updateGiftEnginePreferences({ muted: !on }), "Off by default until you turn it on.")}
        {toggle("Pidgin voice-overs", prefs.voiceOversEnabled, (on) => updateGiftEnginePreferences({ voiceOversEnabled: on }), "Spoken lines on big gifts.")}
        {toggle("Low data", prefs.lowData, (on) => updateGiftEnginePreferences({ lowData: on }), "Fewer particles, no heavy effects.")}
        {toggle("Reduce motion", prefs.reducedMotion, (on) => updateGiftEnginePreferences({ reducedMotion: on }), "Calmer animations with clear feedback.")}
        <div className="flex items-center justify-between gap-3 py-1.5">
          <label htmlFor="trc-gift-quality" className="text-xs font-semibold text-zinc-100">
            Animation quality
          </label>
          <select
            id="trc-gift-quality"
            value={prefs.animationQuality}
            onChange={(e) => updateGiftEnginePreferences({ animationQuality: e.target.value as AnimationQuality })}
            className="rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-xs text-white"
          >
            {QUALITIES.map((q) => (
              <option key={q} value={q}>
                {q[0].toUpperCase() + q.slice(1)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-between gap-3 py-1.5">
          <label htmlFor="trc-gift-volume" className="text-xs font-semibold text-zinc-100">
            Volume
          </label>
          <input
            id="trc-gift-volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={prefs.volume}
            onChange={(e) => updateGiftEnginePreferences({ volume: Number(e.target.value) })}
            className="w-32 accent-amber-400"
          />
        </div>
      </div>
    </details>
  );
}