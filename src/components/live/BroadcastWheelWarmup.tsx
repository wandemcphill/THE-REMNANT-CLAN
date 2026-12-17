"use client";

import { useMemo, useRef, useState } from "react";
import { Sparkles, Tv } from "lucide-react";
import {
  BroadcastWheel,
  type BroadcastWheelHandle,
} from "@/components/broadcast-wheel/BroadcastWheel";
import { BROADCAST_WHEEL_SLICE_COUNT } from "@/lib/finance/raffle-wheel-presentation";
import type { StageWheelSlice } from "@/lib/live/stage-wheel";

export interface BroadcastWheelWarmupProps {
  slices: StageWheelSlice[];
  poolLabel: string;
  soundEnabled: boolean;
  /** Disable while the main stage wheel / an official server draw is animating. */
  busy?: boolean;
}

/**
 * Studio broadcast wheel in WARM-UP mode for the Live Stage.
 * Entertainment only: the on-air banner reads "WARM-UP ENTERTAINMENT SPIN" and the card says it is
 * not a prize draw. Official prize winners are decided by the server (`draw_giveaway_winners`).
 */
export function BroadcastWheelWarmup({
  slices,
  poolLabel,
  soundEnabled,
  busy = false,
}: BroadcastWheelWarmupProps) {
  const [open, setOpen] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const wheelRef = useRef<BroadcastWheelHandle>(null);

  const visible = useMemo(() => slices.slice(0, BROADCAST_WHEEL_SLICE_COUNT), [slices]);
  const labels = useMemo(
    () =>
      visible.length === 0
        ? null
        : Array.from(
            { length: BROADCAST_WHEEL_SLICE_COUNT },
            (_, i) => {
              const s = visible[i % visible.length];
              return s.handle || s.label;
            },
          ),
    [visible],
  );

  function spin() {
    const wheel = wheelRef.current;
    if (!wheel || visible.length === 0 || spinning || busy) return;
    // Entertainment-only client pick (same rule as the main stage wheel): never used to award prizes.
    const entrantIndex = Math.floor(Math.random() * visible.length);
    const entrant = visible[entrantIndex];
    setSpinning(true);
    wheel
      .spinToSliceIndex(entrantIndex, {
        mode: "warmup",
        winner: {
          name: entrant.handle || entrant.label,
          subtitle: "Entertainment warm-up · not a prize draw",
          details: [
            { label: "Pool", value: poolLabel },
            { label: "Prize", value: "None — TV fun only" },
          ],
        },
        rotations: 6,
        durationSeconds: 6.2,
      })
      .catch(() => {})
      .finally(() => setSpinning(false));
  }

  return (
    <div className="mt-4 w-full max-w-[440px] space-y-3">
      <button
        type="button"
        onClick={() => {
          // Closing unmounts the wheel, so a pending spin promise never settles: reset here.
          if (open) setSpinning(false);
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        className="trc-btn-quiet inline-flex w-full items-center justify-center gap-2 cursor-pointer"
      >
        <Tv className="h-4 w-4" />
        <span>{open ? "Hide broadcast wheel" : "Open studio broadcast wheel (warm-up)"}</span>
      </button>

      {open ? (
        <div className="space-y-3">
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-amber-400/35">
            <BroadcastWheel
              ref={wheelRef}
              className="bw-fill"
              compact
              sliceLabels={labels}
              muted={!soundEnabled}
              fallback={
                <p className="p-4 text-center text-xs text-zinc-400">
                  The broadcast wheel needs canvas support. Use the TV wheel above.
                </p>
              }
            />
          </div>
          <button
            type="button"
            disabled={spinning || busy || visible.length === 0}
            onClick={spin}
            className="trc-gold-btn inline-flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-black disabled:opacity-60 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {visible.length === 0
                ? "ADD REAL ENTRANTS TO SPIN"
                : spinning
                  ? "SPINNING..."
                  : "WARM-UP SPIN (ENTERTAINMENT)"}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
