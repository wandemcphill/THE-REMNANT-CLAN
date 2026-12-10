/**
 * Penalty Clash 2D Stage Geometry & Frame Interpolation Bridge.
 *
 * Adapts exact virtual coordinates (`800x600`, `GOAL = { x: 250, y: 170, w: 300, h: 82 }`),
 * ball flight parabolic arc, perspective ball scale shrink, and easeOut keeper dive
 * formulas from:
 *   CarlosSardo/padishooter89@a059b048843311b758cff2e732ec64b9f4b53e20 (js/game.js:663-680)
 * Owner-approved for Penalty Clash reuse (stripped of unrelated football clubs & Google Font CDN).
 */

import {
  PADI_SHOOTER_89_STAGE,
  padiZoneRect,
  type PadiRendererCue,
  type PenaltyZone,
} from "./penalty-clash";

export const PADI_ZONE_LABELS: readonly string[] = [
  "Top Left",
  "Top Center",
  "Top Right",
  "Mid Left",
  "Center",
  "Mid Right",
  "Bottom Left",
  "Bottom Center",
  "Bottom Right",
];

export interface PenaltyZoneBox {
  zone: PenaltyZone;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export function getAllPenaltyZoneBoxes(): PenaltyZoneBox[] {
  return PADI_ZONE_LABELS.map((label, idx) => {
    const zone = idx as PenaltyZone;
    const rect = padiZoneRect(zone);
    return { zone, label, x: rect.x, y: rect.y, w: rect.w, h: rect.h };
  });
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export interface PenaltyStageFrame {
  progress: number;
  ballX: number;
  ballY: number;
  ballScale: number;
  keeperX: number;
  keeperY: number;
  keeperDive: number;
  keeperLean: number;
}

/**
 * Deterministic animation frame matching `padishooter89` `js/game.js:663-680`:
 * computes ball arc & perspective shrink + easeOut keeper dive at normalized `progress` in `[0, 1]`.
 */
export function computePenaltyStageFrame(
  cue: PadiRendererCue,
  progress: number
): PenaltyStageFrame {
  const p = Math.max(0, Math.min(1, progress));
  const { KEEPER_HOME } = PADI_SHOOTER_89_STAGE;

  const arcHeight = 95;
  const ballX = lerp(cue.ballFrom.x, cue.ballTo.x, p);
  const baseBallY = lerp(cue.ballFrom.y, cue.ballTo.y, p);
  const ballY = baseBallY - Math.sin(p * Math.PI) * arcHeight * 0.4;
  const ballScale = lerp(1, 0.42, p);

  const kp = easeOutCubic(Math.min(1, p * 1.15));
  const keeperX = lerp(KEEPER_HOME.x, cue.keeperTo.x, kp);
  const keeperY = lerp(KEEPER_HOME.y, cue.keeperTo.y, kp);

  return {
    progress: p,
    ballX,
    ballY,
    ballScale,
    keeperX,
    keeperY,
    keeperDive: cue.keeperTo.dive * kp,
    keeperLean: cue.keeperTo.lean * kp,
  };
}
