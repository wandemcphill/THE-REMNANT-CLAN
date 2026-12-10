"use client";

import type { SpectatorViewMode } from "@/lib/arena/projection";
import type { DropZoneState } from "@/lib/games/drop-zone";
import { projectDropZoneLanes } from "@/lib/games/board-stage";

export interface DropZoneStageProps {
  state: DropZoneState;
  playerNames?: Record<string, string>;
  mode: SpectatorViewMode;
  activeUserId?: string | null;
  hybridBanner?: { lastRoll: number | null; activeMultiplier: number; dropsRemaining: number } | null;
  onDropLane?: (lane: number) => void;
  disabled?: boolean;
}

export function DropZoneStage({
  state,
  playerNames = {},
  mode,
  activeUserId,
  hybridBanner = null,
  onDropLane,
  disabled = false,
}: DropZoneStageProps) {
  const isLowData = mode === "low_data";
  const lanes = projectDropZoneLanes(state);
  const tokensLeft = activeUserId
    ? hybridBanner
      ? hybridBanner.dropsRemaining
      : state.tokensByPlayer[activeUserId] ?? 0
    : 0;
  const nameOf = (id: string) => playerNames[id] || id.slice(0, 8);
  const title = state.gameType === "roll_and_drop" ? "Roll & Drop" : "Drop Zone";

  if (isLowData) {
    return (
      <section
        aria-label={`${title} low-data deck`}
        className="rounded-3xl border border-amber-400/25 bg-black/75 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200/90">
          <span className="font-semibold uppercase tracking-wider">{title} · Low-Data</span>
          <span>Phase {state.pusherPhase} · Drops {state.dropCount}</span>
        </div>

        {hybridBanner ? (
          <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
            Roll: <strong>{hybridBanner.lastRoll ?? "Pending"}</strong> · x
            {hybridBanner.activeMultiplier} Golden Multiplier · {hybridBanner.dropsRemaining} drops left
          </p>
        ) : null}

        <div className="grid grid-cols-5 gap-1.5 text-center">
          {lanes.map((lane) => (
            <button
              key={lane.lane}
              type="button"
              disabled={disabled || !onDropLane || tokensLeft < 1 || state.status !== "live"}
              onClick={() => onDropLane?.(lane.lane)}
              className="rounded-xl border border-white/15 bg-white/[0.04] px-2 py-2.5 text-xs text-zinc-100 disabled:opacity-45"
            >
              <div className="font-bold text-amber-300">L{lane.lane + 1}</div>
              <div className="text-[11px] text-zinc-300">x{lane.multiplier}</div>
              <div className="mt-0.5 text-[10px] text-zinc-400">{lane.frontEdgeCoins} edge</div>
            </button>
          ))}
        </div>

        <ul className="flex flex-wrap gap-2 text-xs">
          {Object.entries(state.scores).map(([pid, score]) => (
            <li key={pid} className="rounded-lg bg-white/5 px-2.5 py-1 text-zinc-200">
              {nameOf(pid)}: <strong className="text-amber-300">{score}</strong>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section
      aria-label={`${title} 2D coin-pusher`}
      className="rounded-3xl border border-amber-400/25 bg-gradient-to-b from-zinc-900 to-black p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
        <span className="font-semibold uppercase tracking-wider text-amber-200">
          {title} · Cycle {state.pusherPhase}/{state.config.pusherCycleLength}
        </span>
        <span>Drops {state.dropCount}</span>
      </div>

      {hybridBanner ? (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-2 text-xs text-amber-100">
          Last Hybrid Dice Roll: <strong>{hybridBanner.lastRoll ?? "—"}</strong> · Multiplier{" "}
          <strong>x{hybridBanner.activeMultiplier}</strong> · Drops Remaining:{" "}
          <strong>{hybridBanner.dropsRemaining}</strong>
        </div>
      ) : null}

      <div className="grid grid-cols-5 gap-2">
        {lanes.map((lane) => (
          <div
            key={lane.lane}
            className="flex flex-col items-center justify-between rounded-2xl border border-white/10 bg-zinc-950/90 p-2.5"
          >
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Lane {lane.lane + 1}
            </div>
            <div className="my-2 flex w-full flex-col gap-1">
              {lane.cells.map((coins, rowIdx) => (
                <div
                  key={rowIdx}
                  className="flex h-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.03] gap-1"
                >
                  {Array.from({ length: coins }).map((_, cIdx) => (
                    <span
                      key={cIdx}
                      className="h-3 w-3 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.5)]"
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="mb-2 text-[11px] text-zinc-400">Pocket x{lane.multiplier}</div>
            {onDropLane ? (
              <button
                type="button"
                disabled={disabled || tokensLeft < 1 || state.status !== "live"}
                onClick={() => onDropLane(lane.lane)}
                className="w-full rounded-xl bg-amber-400 px-2 py-1.5 text-xs font-bold text-black hover:bg-amber-300 disabled:opacity-45"
              >
                Drop
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-200">
        <div className="flex flex-wrap gap-2">
          {Object.entries(state.scores).map(([pid, score]) => (
            <span key={pid} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1">
              {nameOf(pid)}: <strong className="text-amber-300">{score} pts</strong>
            </span>
          ))}
        </div>
        {activeUserId ? <span className="text-zinc-400">Available tokens: {tokensLeft}</span> : null}
      </div>
    </section>
  );
}
