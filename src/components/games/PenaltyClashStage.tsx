"use client";

import type { ProjectedPenaltyRoundView } from "@/lib/arena/projection";
import type { SpectatorViewMode } from "@/lib/arena/projection";
import { PADI_SHOOTER_89_STAGE, toPadiShooterRendererCue, type PenaltyZone } from "@/lib/games/penalty-clash";
import {
  computePenaltyStageFrame,
  getAllPenaltyZoneBoxes,
  PADI_ZONE_LABELS,
} from "@/lib/games/penalty-clash-stage";

export interface PenaltyClashStageProps {
  projection: ProjectedPenaltyRoundView;
  mode: SpectatorViewMode;
  viewerUserId?: string;
  playerLabels?: Record<string, string>;
  onSelectZone?: (zone: PenaltyZone) => void;
  disabled?: boolean;
}

/**
 * Unified Penalty Clash 9-Zone Stage supporting BOTH Full Broadcast (lightweight SVG adapted
 * from `CarlosSardo/padishooter89`'s 800x600 geometry, stripped of third-party clubs/fonts)
 * and Low-Data View (zero heavy SVG/animations). Conceals unrevealed picks automatically.
 */
export function PenaltyClashStage({
  projection,
  mode,
  viewerUserId,
  playerLabels = {},
  onSelectZone,
  disabled = false,
}: PenaltyClashStageProps) {
  const shooterLabel = playerLabels[projection.shooterId] || "Shooter";
  const keeperLabel = playerLabels[projection.keeperId] || "Goalkeeper";
  const isViewerParticipant =
    viewerUserId === projection.shooterId || viewerUserId === projection.keeperId;
  const canPick = Boolean(onSelectZone && !disabled && !projection.revealed && isViewerParticipant);
  const mySelectedZone =
    viewerUserId === projection.shooterId
      ? projection.shooterZone
      : viewerUserId === projection.keeperId
        ? projection.keeperZone
        : null;

  const outcomeBanner = projection.revealed
    ? projection.outcome === "goal"
      ? "GOAL!"
      : "SAVED!"
    : projection.shooterLocked && projection.keeperLocked
      ? "Both choices locked — resolving..."
      : "Make hidden simultaneous 9-zone selection";

  if (mode === "low_data") {
    return (
      <section
        data-low-data="true"
        className="rounded-2xl border border-white/15 bg-zinc-950 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
          <span>
            Round {projection.round} · <strong>{shooterLabel}</strong> vs{" "}
            <strong>{keeperLabel}</strong>
          </span>
          <span className="font-semibold text-amber-300">{outcomeBanner}</span>
        </div>

        <div className="grid grid-cols-3 gap-2" role="group" aria-label="9-zone goal grid">
          {PADI_ZONE_LABELS.map((label, idx) => {
            const zone = idx as PenaltyZone;
            const isShooterPick = projection.revealed && projection.shooterZone === zone;
            const isKeeperPick = projection.revealed && projection.keeperZone === zone;
            const isMine = mySelectedZone === zone;

            return (
              <button
                key={zone}
                type="button"
                disabled={!canPick}
                onClick={() => onSelectZone?.(zone)}
                className={`rounded-xl border px-2 py-2.5 text-xs font-medium ${
                  isShooterPick && isKeeperPick
                    ? "border-amber-400 bg-amber-500/20 text-amber-200"
                    : isShooterPick
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : isKeeperPick
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : isMine
                          ? "border-amber-300 bg-amber-400/15 text-amber-100"
                          : "border-white/10 bg-white/5 text-zinc-200 disabled:opacity-60"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const boxes = getAllPenaltyZoneBoxes();
  const cue =
    projection.revealed &&
    projection.outcome &&
    typeof projection.shooterZone === "number" &&
    typeof projection.keeperZone === "number"
      ? toPadiShooterRendererCue(
          {
            outcome: projection.outcome,
            shooterZone: projection.shooterZone as PenaltyZone,
            keeperZone: projection.keeperZone as PenaltyZone,
          },
          false
        )
      : null;
  const endFrame = cue ? computePenaltyStageFrame(cue, 1) : null;
  const ballX = endFrame?.ballX ?? PADI_SHOOTER_89_STAGE.SPOT.x;
  const ballY = endFrame?.ballY ?? PADI_SHOOTER_89_STAGE.SPOT.y;
  const ballRadius = (endFrame?.ballScale ?? 1) * 14;
  const keeperX = endFrame?.keeperX ?? PADI_SHOOTER_89_STAGE.KEEPER_HOME.x;
  const keeperY = endFrame?.keeperY ?? PADI_SHOOTER_89_STAGE.KEEPER_HOME.y;

  return (
    <section className="rounded-3xl border border-amber-400/30 bg-zinc-950 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-200">
        <span>
          Penalty Clash · Round {projection.round} · <strong>{shooterLabel}</strong> (Shooter) vs{" "}
          <strong>{keeperLabel}</strong> (Keeper)
        </span>
        <span className="rounded-full bg-amber-400/15 px-3 py-1 font-bold text-amber-200">
          {outcomeBanner}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${PADI_SHOOTER_89_STAGE.VW} ${PADI_SHOOTER_89_STAGE.VH}`}
        className="w-full max-w-2xl mx-auto rounded-2xl border border-emerald-700/40 bg-emerald-950"
        role="img"
        aria-label="TRC Penalty Clash 9-Zone Stage"
      >
        <defs>
          <linearGradient id="trcPitchGrass" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#0f5132" />
            <stop offset="100%" stopColor="#146c43" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="800" height="165" fill="#09090b" />
        <rect x="0" y="165" width="800" height="435" fill="url(#trcPitchGrass)" />
        <polygon points="150,252 650,252 750,550 50,550" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="3" />
        <rect
          x={PADI_SHOOTER_89_STAGE.GOAL.x}
          y={PADI_SHOOTER_89_STAGE.GOAL.y}
          width={PADI_SHOOTER_89_STAGE.GOAL.w}
          height={PADI_SHOOTER_89_STAGE.GOAL.h}
          fill="rgba(0,0,0,0.45)"
          stroke="#f4f4f5"
          strokeWidth="6"
        />

        {boxes.map((box) => {
          const isShooterPick = projection.revealed && projection.shooterZone === box.zone;
          const isKeeperPick = projection.revealed && projection.keeperZone === box.zone;
          const isMine = mySelectedZone === box.zone;
          const fill = isShooterPick
            ? "rgba(16,185,129,0.35)"
            : isMine
              ? "rgba(251,191,36,0.28)"
              : "rgba(255,255,255,0.06)";

          return (
            <g
              key={box.zone}
              onClick={canPick ? () => onSelectZone?.(box.zone) : undefined}
              className={canPick ? "cursor-pointer" : undefined}
            >
              <rect
                x={box.x + 2}
                y={box.y + 2}
                width={box.w - 4}
                height={box.h - 4}
                fill={fill}
                stroke={isKeeperPick ? "#38bdf8" : "rgba(255,255,255,0.2)"}
                strokeWidth={isKeeperPick ? 3 : 1}
              />
              <text
                x={box.x + box.w / 2}
                y={box.y + box.h / 2 + 4}
                textAnchor="middle"
                fill="#e4e4e7"
                fontSize="11"
                fontWeight="600"
              >
                {box.zone + 1}
              </text>
            </g>
          );
        })}

        {/* Keeper */}
        <circle cx={keeperX} cy={keeperY - 14} r="13" fill="#38bdf8" stroke="#09090b" strokeWidth="2" />
        {/* Penalty spot & ball */}
        <circle cx={PADI_SHOOTER_89_STAGE.SPOT.x} cy={PADI_SHOOTER_89_STAGE.SPOT.y} r="4" fill="rgba(255,255,255,0.75)" />
        <circle cx={ballX} cy={ballY} r={ballRadius} fill="#fafafa" stroke="#18181b" strokeWidth="2.5" />
      </svg>
    </section>
  );
}
