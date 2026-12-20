import * as THREE from "three";

export type BroadcastCameraRig =
  | "auto"
  | "elevated_broadcast"
  | "ringside_left"
  | "ringside_right"
  | "overhead_tactical"
  | "fighter_closeup"
  | "corner_cam"
  | "entrance_cam"
  | "referee_cam"
  | "knockdown_cam"
  | "victory_cam";

export const BROADCAST_RIG_LABELS: ReadonlyArray<{ id: BroadcastCameraRig; label: string }> = [
  { id: "auto", label: "Auto Director" },
  { id: "elevated_broadcast", label: "Main Broadcast" },
  { id: "ringside_left", label: "Ringside L" },
  { id: "ringside_right", label: "Ringside R" },
  { id: "overhead_tactical", label: "Overhead" },
  { id: "fighter_closeup", label: "Close-Up" },
  { id: "corner_cam", label: "Corner" },
  { id: "entrance_cam", label: "Entrance" },
  { id: "referee_cam", label: "Referee" },
  { id: "knockdown_cam", label: "Knockdown" },
  { id: "victory_cam", label: "Victory" },
];

/**
 * Pure presentation-only camera director isolated from match physics/state.
 * Automatically cuts between TV rigs on fight triggers or respects manual spectator choice.
 */
export function resolveBroadcastPose(params: {
  selectedRig: BroadcastCameraRig;
  phase: "entrance" | "fighting" | "knockdown" | "round_break" | "celebration";
  elapsedSec: number;
  playerPos: THREE.Vector3;
  opponentPos: THREE.Vector3;
  ringSurfaceY: number;
  aspect: number;
  outPos: THREE.Vector3;
  outLook: THREE.Vector3;
}): Exclude<BroadcastCameraRig, "auto"> {
  const {
    selectedRig,
    phase,
    elapsedSec,
    playerPos,
    opponentPos,
    ringSurfaceY,
    aspect,
    outPos,
    outLook,
  } = params;

  const isPortrait = aspect < 0.78;
  const midX = (playerPos.x + opponentPos.x) * 0.5;
  const midZ = (playerPos.z + opponentPos.z) * 0.5;
  let dx = opponentPos.x - playerPos.x;
  let dz = opponentPos.z - playerPos.z;
  const sep = Math.max(0.8, Math.hypot(dx, dz));
  dx /= sep;
  dz /= sep;
  const px = -dz;
  const pz = dx;

  let activeRig: Exclude<BroadcastCameraRig, "auto">;
  if (selectedRig !== "auto") {
    activeRig = selectedRig;
  } else if (phase === "entrance") {
    activeRig = "entrance_cam";
  } else if (phase === "knockdown") {
    activeRig = "knockdown_cam";
  } else if (phase === "celebration") {
    activeRig = "victory_cam";
  } else if (phase === "round_break") {
    activeRig = "corner_cam";
  } else {
    // Smooth broadcast rotation every 18 seconds between main & side broadcast angles
    const slot = Math.floor(elapsedSec / 18) % 3;
    activeRig =
      slot === 0 ? "elevated_broadcast" : slot === 1 ? "ringside_left" : "ringside_right";
  }

  switch (activeRig) {
    case "entrance_cam":
      // Establish the shared ring first; do not crop the opposing corner out of the entrance shot.
      outPos.set(
        midX + (isPortrait ? 1.1 : 2.0),
        ringSurfaceY + (isPortrait ? 4.4 : 3.2),
        midZ + (isPortrait ? 8.2 : 6.8),
      );
      outLook.set(midX, ringSurfaceY + 1.22, midZ);
      break;
    case "knockdown_cam":
      outPos.set(midX + px * (isPortrait ? 3.8 : 2.95), ringSurfaceY + 1.22, midZ + pz * (isPortrait ? 3.8 : 2.95));
      outLook.set(midX, ringSurfaceY + 0.55, midZ);
      break;
    case "victory_cam":
      outPos.set(
        playerPos.x + px * 2.0 - dx * 2.0,
        ringSurfaceY + 1.62,
        playerPos.z + pz * 2.0 - dz * 2.0,
      );
      outLook.set(playerPos.x, ringSurfaceY + 1.2, playerPos.z);
      break;
    case "overhead_tactical":
      outPos.set(midX, ringSurfaceY + (isPortrait ? 6.4 : 5.4), midZ + 0.9);
      outLook.set(midX, ringSurfaceY + 0.85, midZ);
      break;
    case "ringside_left":
      outPos.set(midX + px * (isPortrait ? 3.9 : 3.35), ringSurfaceY + 1.45, midZ + pz * (isPortrait ? 3.9 : 3.35));
      outLook.set(midX, ringSurfaceY + 1.25, midZ);
      break;
    case "ringside_right":
      outPos.set(midX - px * (isPortrait ? 3.9 : 3.35), ringSurfaceY + 1.45, midZ - pz * (isPortrait ? 3.9 : 3.35));
      outLook.set(midX, ringSurfaceY + 1.25, midZ);
      break;
    case "fighter_closeup":
      outPos.set(playerPos.x + px * 2.1 - dx * 1.15, ringSurfaceY + 1.5, playerPos.z + pz * 2.1 - dz * 1.15);
      outLook.set(opponentPos.x, ringSurfaceY + 1.32, opponentPos.z);
      break;
    case "corner_cam":
      outPos.set(-3.15, ringSurfaceY + 1.65, 3.15);
      outLook.set(midX, ringSurfaceY + 1.05, midZ);
      break;
    case "referee_cam":
      outPos.set(midX + px * 2.25, ringSurfaceY + 1.68, midZ + pz * 2.25);
      outLook.set(midX, ringSurfaceY + 1.22, midZ);
      break;
    case "elevated_broadcast":
    default: {
      const lat = (isPortrait ? 3.65 : 3.18) + (sep - 1.3) * 0.4;
      const behind = isPortrait ? 1.55 : 1.72;
      outPos.set(midX + px * lat - dx * behind, ringSurfaceY + (isPortrait ? 1.92 : 1.64), midZ + pz * lat - dz * behind);
      outPos.x = THREE.MathUtils.clamp(outPos.x, -4.6, 4.6);
      outPos.z = THREE.MathUtils.clamp(outPos.z, -4.6, 4.6);
      outLook.set(midX, ringSurfaceY + 1.2, midZ);
      break;
    }
  }

  return activeRig;
}
