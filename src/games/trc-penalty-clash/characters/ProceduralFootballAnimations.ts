/**
 * TRC ARENA — PENALTY CLASH
 * Procedural Skeletal Animation Layer for Genuine Mixamo Humanoid Bones
 * Supports:
 *  - Left-footed AND Right-footed penalty strikes (plant foot, hip rotation, backswing, contact, follow-through)
 *  - 6 Distinct Shot Techniques (Panenka, Power, Placed, Low Driven, Finesse, Delayed Chip)
 *  - Grounded Human Goalkeeper crouch, clean lateral dive, glove extension, landing, recovery
 *  - Victory Dance & Trophy Pickup / Overhead Lift Ceremony
 */

import * as THREE from 'three';
import type { DominantFoot, ShotTechnique } from '../types';

export interface BoneEulerDelta {
  x?: number;
  y?: number;
  z?: number;
}

export type ProceduralPoseMap = Partial<Record<string, BoneEulerDelta>>;

const tempEuler = new THREE.Euler();
const tempQuat = new THREE.Quaternion();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

export function applyProceduralBoneOffsets(
  bones: Map<string, THREE.Bone>,
  pose: ProceduralPoseMap,
  weight: number,
): void {
  const w = clamp01(weight);
  if (w <= 0.001) return;

  for (const [boneName, delta] of Object.entries(pose)) {
    if (!delta) continue;
    const bone = bones.get(boneName);
    if (!bone) continue;
    tempEuler.set((delta.x ?? 0) * w, (delta.y ?? 0) * w, (delta.z ?? 0) * w, 'XYZ');
    tempQuat.setFromEuler(tempEuler);
    bone.quaternion.multiply(tempQuat);
  }
}

/**
 * Evaluates anatomically grounded Left-Footed OR Right-Footed penalty kick skeletal offsets
 * differentiated across all 6 shot techniques.
 */
export function evaluateShooterKickPose(
  u: number,
  dominantFoot: DominantFoot,
  technique: ShotTechnique,
  aimBiasX: number,
): ProceduralPoseMap {
  const t = clamp01(u);
  const backswing = smoothstep(0.0, 0.36, t) * (1 - smoothstep(0.36, 0.56, t));
  const strike = smoothstep(0.34, 0.64, t);
  const follow = smoothstep(0.60, 1.0, t);

  // Technique-specific kinematic intensity
  const isPanenka = technique === 'panenka' || technique === 'delayed_chip';
  const isPower = technique === 'power';
  const isLow = technique === 'low_driven';
  const isFinesse = technique === 'finesse' || technique === 'placed';

  const backAmp = isPower ? 1.12 : isPanenka ? 0.55 : isLow ? 0.92 : 0.78;
  const strikeAmp = isPower ? 1.24 : isPanenka ? 0.68 : isLow ? 0.88 : 0.96;
  const leanChest = isLow ? 0.32 : isPanenka ? -0.14 : isPower ? 0.18 : 0.1;

  // Mirror cleanly between Right-footed (+1) and Left-footed (-1)
  const footSign = dominantFoot === 'right' ? 1 : -1;
  const kickLegPrefix = dominantFoot === 'right' ? 'Right' : 'Left';
  const plantLegPrefix = dominantFoot === 'right' ? 'Left' : 'Right';
  const counterArmPrefix = dominantFoot === 'right' ? 'Left' : 'Right';
  const kickArmPrefix = dominantFoot === 'right' ? 'Right' : 'Left';

  const hipSwing = -backAmp * backswing + strikeAmp * strike + 0.18 * follow;
  const kneeBend = (isPower ? 1.25 : 0.92) * backswing + 0.12 * (1 - follow) + (isPanenka ? 0.25 : 0.38) * follow;
  const torsoTwist = footSign * (-0.3 * backswing + 0.42 * strike) + aimBiasX * 0.08;
  const leanSide = -footSign * 0.16 * (backswing + strike * 0.75);
  const ankleTurn = isFinesse ? footSign * 0.35 * strike : 0;

  return {
    Spine: { x: leanChest * strike, y: torsoTwist * 0.45, z: leanSide },
    Spine1: { x: 0.08 * backswing - 0.04 * follow, y: torsoTwist * 0.45, z: leanSide * 0.45 },
    [`${kickLegPrefix}UpLeg`]: {
      x: -hipSwing,
      y: ankleTurn,
      z: footSign * (-0.12 * backswing + 0.14 * follow),
    },
    [`${kickLegPrefix}Leg`]: { x: kneeBend },
    [`${kickLegPrefix}Foot`]: { x: isPanenka ? -0.25 * strike : 0.32 * strike, y: ankleTurn },
    [`${plantLegPrefix}UpLeg`]: { x: 0.18 * (backswing + strike * 0.6), z: footSign * 0.1 * strike },
    [`${plantLegPrefix}Leg`]: { x: 0.24 * (backswing + strike * 0.5) },
    [`${counterArmPrefix}Arm`]: { x: -0.28 * strike, z: -footSign * 0.55 * (backswing + strike * 0.75) },
    [`${counterArmPrefix}ForeArm`]: { x: -0.35 * (backswing + strike) },
    [`${kickArmPrefix}Arm`]: { x: 0.32 * backswing - 0.42 * strike, z: footSign * 0.35 * (backswing + follow) },
    [`${kickArmPrefix}ForeArm`]: { x: -0.4 * strike },
  };
}

/**
 * Natural, grounded athletic goalkeeper ready stance (subtle knee flex + ready hands, never distorted).
 */
export function evaluateGoalkeeperReadyPose(elapsed: number): ProceduralPoseMap {
  const breath = Math.sin(elapsed * 3.4) * 0.025;
  return {
    Spine: { x: 0.14 + breath * 0.5 },
    Spine1: { x: 0.08 },
    Head: { x: -0.14 },
    LeftUpLeg: { x: -0.24 - breath, z: -0.1 },
    LeftLeg: { x: 0.44 + breath },
    RightUpLeg: { x: -0.24 - breath, z: 0.1 },
    RightLeg: { x: 0.44 + breath },
    LeftArm: { x: -0.35, z: -0.24 },
    LeftForeArm: { x: -0.52, y: 0.22 },
    RightArm: { x: -0.35, z: 0.24 },
    RightForeArm: { x: -0.52, y: -0.22 },
  };
}

/**
 * Cohesive human goalkeeper dive pose: arms reach smoothly overhead/outward along torso axis.
 */
export function evaluateGoalkeeperDivePose(
  u: number,
  direction: 'left' | 'center' | 'right',
  height: 'high' | 'mid' | 'low',
  gloveContact: boolean,
): ProceduralPoseMap {
  const t = clamp01(u);
  const extend = smoothstep(0.05, 0.52, t) * (1 - smoothstep(0.8, 1.0, t) * 0.4);
  const brace = gloveContact ? smoothstep(0.42, 0.62, t) * (1 - smoothstep(0.65, 0.9, t)) : 0;

  if (direction === 'center') {
    const armRaise = height === 'high' ? -1.85 : height === 'mid' ? -1.15 : -0.52;
    return {
      Spine: { x: height === 'low' ? 0.34 * extend : -0.06 * extend },
      LeftArm: { x: armRaise * extend, z: -0.18 * extend },
      RightArm: { x: armRaise * extend, z: 0.18 * extend },
      LeftForeArm: { x: -0.22 * brace },
      RightForeArm: { x: -0.22 * brace },
      LeftUpLeg: { x: -0.22 * extend },
      LeftLeg: { x: 0.36 * extend },
      RightUpLeg: { x: -0.22 * extend },
      RightLeg: { x: 0.36 * extend },
    };
  }

  const sign = direction === 'right' ? 1 : -1;
  return {
    Spine: { x: -0.04 * extend, z: sign * 0.08 * extend },
    Spine1: { x: -0.04 * extend, y: -sign * 0.08 * extend },
    Head: { y: sign * 0.12 * extend, x: -0.08 * extend },
    LeftArm: { x: -1.95 * extend, z: -0.14 * extend + 0.1 * brace },
    RightArm: { x: -1.95 * extend, z: 0.14 * extend - 0.1 * brace },
    LeftForeArm: { x: -0.12 * extend - 0.18 * brace },
    RightForeArm: { x: -0.12 * extend - 0.18 * brace },
    LeftUpLeg: { x: 0.12 * extend, z: -0.08 * extend },
    LeftLeg: { x: 0.2 * extend },
    RightUpLeg: { x: 0.16 * extend, z: 0.08 * extend },
    RightLeg: { x: 0.24 * extend },
  };
}

export function evaluatePostOutcomePose(celebrate: boolean, u: number): ProceduralPoseMap {
  const t = smoothstep(0, 0.35, clamp01(u));
  if (celebrate) {
    const pump = Math.sin(u * 8.5) * 0.12;
    return {
      Spine: { x: -0.1 * t },
      LeftArm: { x: (-1.75 + pump) * t, z: -0.36 * t },
      RightArm: { x: (-1.85 - pump) * t, z: 0.36 * t },
      LeftForeArm: { x: -0.32 * t },
      RightForeArm: { x: -0.32 * t },
    };
  }
  return {
    Spine: { x: 0.24 * t },
    Head: { x: 0.28 * t },
    LeftArm: { x: 0.16 * t, z: -0.18 * t },
    RightArm: { x: 0.16 * t, z: 0.18 * t },
  };
}

/**
 * Championship Victory Ceremony Pose:
 *  - 'dance': celebratory raised arms + rhythmic torso sway
 *  - 'pickup': bends forward with both arms reaching toward trophy handles
 *  - 'lift': thrusts both arms straight overhead lifting physical 3D trophy skyward
 */
export function evaluateTrophyCeremonyPose(
  stage: 'dance' | 'pickup' | 'lift',
  u: number,
): ProceduralPoseMap {
  if (stage === 'dance') {
    const groove = Math.sin(u * 9.0);
    return {
      Spine: { x: -0.08, y: groove * 0.18, z: groove * 0.08 },
      LeftArm: { x: -1.65 + groove * 0.28, z: -0.45 },
      RightArm: { x: -1.65 - groove * 0.28, z: 0.45 },
      LeftForeArm: { x: -0.45 },
      RightForeArm: { x: -0.45 },
      LeftUpLeg: { x: -0.12 * Math.max(0, groove) },
      RightUpLeg: { x: -0.12 * Math.max(0, -groove) },
    };
  }
  if (stage === 'pickup') {
    const bend = smoothstep(0, 0.6, u) * (1 - smoothstep(0.7, 1.0, u));
    return {
      Spine: { x: 0.52 * bend },
      Spine1: { x: 0.28 * bend },
      LeftArm: { x: -0.85 * bend, z: 0.18 * bend },
      RightArm: { x: -0.85 * bend, z: -0.18 * bend },
      LeftUpLeg: { x: -0.32 * bend },
      LeftLeg: { x: 0.54 * bend },
      RightUpLeg: { x: -0.32 * bend },
      RightLeg: { x: 0.54 * bend },
    };
  }
  // Overhead trophy lift holding both handles firmly
  const raise = smoothstep(0, 0.45, clamp01(u));
  const sway = Math.sin(u * 3.5) * 0.05;
  return {
    Spine: { x: -0.14 * raise, z: sway },
    Head: { x: -0.22 * raise },
    LeftArm: { x: -2.42 * raise, z: 0.14 * raise },
    RightArm: { x: -2.42 * raise, z: -0.14 * raise },
    LeftForeArm: { x: -0.22 * raise },
    RightForeArm: { x: -0.22 * raise },
  };
}
