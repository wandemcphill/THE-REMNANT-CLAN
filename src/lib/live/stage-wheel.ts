/**
 * Live Stage wheel helpers.
 *
 * Product separation:
 * - Paid TRC raffle (`/raffle`) uses commit-reveal server draws.
 * - Legacy giveaways (`/giveaways`) use server RPCs (`draw_giveaway_winners`).
 * - Live Stage wheel is a TV entertainment surface. Client Math.random() may
 *   animate a spin, but must never authorise valuable prizes, and real prize
 *   pools must never be padded with fabricated fallback entrants.
 */

export type StageWheelSlice = {
  userId?: string;
  label: string;
  handle: string;
};

export type StageWheelPoolKind = "giveaway" | "subscribers" | "custom";

export function classifyWheelSource(wheelSource: string): StageWheelPoolKind {
  if (wheelSource === "__subscribers__") return "subscribers";
  if (wheelSource === "__custom__") return "custom";
  return "giveaway";
}

/** Real giveaway / prize journeys refuse fabricated filler handles. */
export function isPrizeWheelJourney(kind: StageWheelPoolKind): boolean {
  return kind === "giveaway";
}

/**
 * Build the visible wheel slices.
 * Prize journeys return [] when empty — never invent demo contestants.
 * Entertainment pools may show an empty list; callers render a CTA instead.
 */
export function resolveStageWheelSlices(input: {
  wheelSource: string;
  entrants: { giveawayId: string; userId: string; label: string; handle: string; isWinner: boolean }[];
  subscriberWheels: StageWheelSlice[];
  customEntries: StageWheelSlice[];
}): { kind: StageWheelPoolKind; slices: StageWheelSlice[]; emptyReason: string | null } {
  const kind = classifyWheelSource(input.wheelSource);

  if (kind === "custom") {
    return {
      kind,
      slices: input.customEntries,
      emptyReason:
        input.customEntries.length === 0
          ? "Add live chat @handles before spinning this entertainment pool."
          : null,
    };
  }

  if (kind === "subscribers") {
    return {
      kind,
      slices: input.subscriberWheels,
      emptyReason:
        input.subscriberWheels.length === 0
          ? "No verified subscribers are available for this entertainment spin."
          : null,
    };
  }

  const fromGa = input.entrants
    .filter((e) => e.giveawayId === input.wheelSource && !e.isWinner)
    .map((e) => ({
      userId: e.userId,
      label: e.label,
      handle: e.handle,
    }));

  return {
    kind,
    slices: fromGa,
    emptyReason:
      fromGa.length === 0
        ? "This giveaway has no remaining real entrants. Do not fabricate fillers — open entries or run the official server draw from /giveaways."
        : null,
  };
}

/** Spin animation may use client RNG only when crowning prizes is impossible. */
export function canSpinEntertainmentWheel(sliceCount: number): boolean {
  return sliceCount > 0;
}

/**
 * Official prize recording must never use the client spin result.
 * Hosts run `draw_giveaway_winners` (server) for valuable prizes.
 */
export function canOfferOfficialServerDraw(input: {
  kind: StageWheelPoolKind;
  isAdmin: boolean;
  remainingEntrantCount: number;
}): boolean {
  return input.isAdmin && input.kind === "giveaway" && input.remainingEntrantCount > 0;
}

export function stageWheelProductDisclaimer(): string {
  return "Live Stage wheel is TV entertainment only. Paid TRC raffles settle on /raffle. Legacy giveaway prizes settle via the official server draw — never via client Math.random().";
}

const TAU = Math.PI * 2;
const POINTER_RAD = -Math.PI / 2;

export function normalizeWheelAngle(rad: number): number {
  const m = rad % TAU;
  return m < 0 ? m + TAU : m;
}

/** Match the exact canvas slice geometry under the top pointer (`-PI / 2`). */
export function sliceIndexAtPointer(rotationRad: number, sliceCount: number): number {
  if (sliceCount <= 0) return 0;
  const arc = TAU / sliceCount;
  const pointerAngle = normalizeWheelAngle(POINTER_RAD - rotationRad);
  return Math.floor(pointerAngle / arc) % sliceCount;
}

/**
 * Compute a strictly increasing wheel rotation (`targetAngle > startAngle`)
 * that lands inside `targetIndex` under the top pointer (`-PI / 2`).
 * Used when visually displaying an already-decided official server winner.
 */
export function computeTargetWheelAngle(input: {
  startAngle: number;
  targetIndex: number;
  sliceCount: number;
  extraTurns?: number;
  jitterRatio?: number;
}): number {
  const count = Math.max(1, Math.floor(input.sliceCount));
  const idx = ((Math.floor(input.targetIndex) % count) + count) % count;
  const arc = TAU / count;
  const clampedJitter = Math.max(-0.32, Math.min(0.32, input.jitterRatio ?? 0));
  const desiredNorm = normalizeWheelAngle(
    POINTER_RAD - (idx + 0.5 + clampedJitter) * arc
  );
  const startNorm = normalizeWheelAngle(input.startAngle);
  let delta = desiredNorm - startNorm;
  if (delta <= 0.15) delta += TAU;
  const turns = Math.max(3, Math.floor(input.extraTurns ?? 7));
  return input.startAngle + turns * TAU + delta;
}
