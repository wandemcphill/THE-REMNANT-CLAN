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
 * Keeps gameplay visibility rock-steady during live combat exchanges while delivering
 * cinematic framing on entrances, knockdowns, round breaks, and victories.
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
  zoomPunch?: number;
  winnerPos?: THREE.Vector3;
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
    zoomPunch = 0,
    winnerPos,
  } = params;

  const isPortrait = aspect < 0.78;
  const midX = (playerPos.x + opponentPos.x) * 0.5;
  const midZ = (playerPos.z + opponentPos.z) * 0.5;
  let dx = opponentPos.x - playerPos.x;
  let dz = opponentPos.z - playerPos.z;
  const sep = Math.max(0.85, Math.hypot(dx, dz));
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
    // Gameplay-first smart broadcast angle: stays consistent so controls never flip unexpectedly!
    activeRig = "elevated_broadcast";
  }

  switch (activeRig) {
    case "entrance_cam": {
      // Sweeping TV establishing view showcasing full stadium bowl, lighting trusses, crowd & both fighters
      const sweep = Math.sin(elapsedSec * 0.45) * 0.45;
      outPos.set(
        midX + px * (isPortrait ? 4.4 : 3.85) - dx * (1.2 + sweep),
        ringSurfaceY + (isPortrait ? 2.15 : 1.85),
        midZ + pz * (isPortrait ? 4.4 : 3.85) - dz * (1.2 + sweep),
      );
      outLook.set(midX, ringSurfaceY + 1.25, midZ);
      break;
    }
    case "knockdown_cam": {
      // Low dramatic broadcast angle framing both downed boxer, standing opponent, and referee count
      const kdDist = isPortrait ? 3.85 : 3.1;
      outPos.set(
        midX + px * kdDist - dx * 0.5,
        ringSurfaceY + 1.28,
        midZ + pz * kdDist - dz * 0.5,
      );
      outLook.set(midX, ringSurfaceY + 0.72, midZ);
      break;
    }
    case "victory_cam": {
      const target = winnerPos ?? playerPos;
      const orbit = elapsedSec * 0.55;
      const rad = isPortrait ? 3.2 : 2.65;
      outPos.set(
        target.x + Math.cos(orbit) * rad,
        ringSurfaceY + 1.62,
        target.z + Math.sin(orbit) * rad,
      );
      outLook.set(target.x, ringSurfaceY + 1.25, target.z);
      break;
    }
    case "overhead_tactical":
      // Positioned cleanly beneath the overhead jumbotron (bottom ~y=5.52m) so canvas & fighters are never occluded
      outPos.set(midX, ringSurfaceY + (isPortrait ? 4.3 : 4.1), midZ + 1.45);
      outLook.set(midX, ringSurfaceY + 0.65, midZ);
      break;
    case "ringside_left":
      outPos.set(
        midX + px * (isPortrait ? 4.1 : 3.55),
        ringSurfaceY + 1.52,
        midZ + pz * (isPortrait ? 4.1 : 3.55),
      );
      outLook.set(midX, ringSurfaceY + 1.24, midZ);
      break;
    case "ringside_right":
      outPos.set(
        midX - px * (isPortrait ? 4.1 : 3.55),
        ringSurfaceY + 1.52,
        midZ - pz * (isPortrait ? 4.1 : 3.55),
      );
      outLook.set(midX, ringSurfaceY + 1.24, midZ);
      break;
    case "fighter_closeup":
      outPos.set(
        playerPos.x + px * 2.1 - dx * 1.15,
        ringSurfaceY + 1.5,
        playerPos.z + pz * 2.1 - dz * 1.15,
      );
      outLook.set(opponentPos.x, ringSurfaceY + 1.32, opponentPos.z);
      break;
    case "corner_cam":
      outPos.set(-3.35, ringSurfaceY + 1.72, 3.35);
      outLook.set(midX, ringSurfaceY + 1.1, midZ);
      break;
    case "referee_cam":
      outPos.set(midX + px * 2.35, ringSurfaceY + 1.68, midZ + pz * 2.35);
      outLook.set(midX, ringSurfaceY + 1.22, midZ);
      break;
    case "elevated_broadcast":
    default: {
      // Adaptive framing that pulls back cleanly when boxers separate and subtly punches in on heavy hits!
      const zoomOffset = Math.max(0, Math.min(0.45, zoomPunch));
      const baseLat = isPortrait ? 4.05 : 3.52;
      const lat = baseLat + Math.max(0, sep - 1.25) * 0.55 - zoomOffset * 0.55;
      const behind = (isPortrait ? 1.48 : 1.62) - zoomOffset * 0.25;
      outPos.set(
        midX + px * lat - dx * behind,
        ringSurfaceY + (isPortrait ? 2.04 : 1.76) - zoomOffset * 0.14,
        midZ + pz * lat - dz * behind,
      );
      outPos.x = THREE.MathUtils.clamp(outPos.x, -5.2, 5.2);
      outPos.z = THREE.MathUtils.clamp(outPos.z, -5.2, 5.2);
      outLook.set(midX, ringSurfaceY + 1.22, midZ);
      break;
    }
  }

  return activeRig;
}
