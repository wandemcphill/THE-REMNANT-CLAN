export type HybridPunchAction =
  | "jab"
  | "cross"
  | "hook_left"
  | "hook_right"
  | "uppercut_left"
  | "uppercut_right"
  | "body_hook_left"
  | "body_hook_right"
  | "power_punch";

export type PunchHand = "lead" | "rear";

export interface PunchGesture {
  dx: number;
  dy: number;
  durationMs: number;
}

export interface MappedPunchGesture {
  action: HybridPunchAction;
  nextHand: PunchHand;
}

/**
 * Maps a right-thumb gesture to a deterministic boxing action.
 * Small movements are treated as taps; longer holds charge a power punch.
 * Gesture thresholds are intentionally forgiving for small phone screens.
 */
export function mapPunchGesture(
  gesture: PunchGesture,
  nextHand: PunchHand,
): MappedPunchGesture | null {
  const { dx, dy, durationMs } = gesture;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const dominant = Math.max(absX, absY);

  if (durationMs >= 480 && dominant < 34) {
    return { action: "power_punch", nextHand: nextHand === "lead" ? "rear" : "lead" };
  }

  if (dominant < 22) {
    const action = nextHand === "lead" ? "jab" : "cross";
    return { action, nextHand: nextHand === "lead" ? "rear" : "lead" };
  }

  if (absX > absY) {
    return { action: dx < 0 ? "hook_left" : "hook_right", nextHand };
  }

  if (dy < 0) {
    const action = nextHand === "lead" ? "uppercut_left" : "uppercut_right";
    return { action, nextHand: nextHand === "lead" ? "rear" : "lead" };
  }

  const action = nextHand === "lead" ? "body_hook_left" : "body_hook_right";
  return { action, nextHand: nextHand === "lead" ? "rear" : "lead" };
}
