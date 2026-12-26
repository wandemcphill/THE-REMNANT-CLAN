/**
 * TRC Danfo — Swept Collision & Pedestrian Safety System
 *
 * - Vehicle-sized collision checks (OBB approximated by dual front/rear discs)
 * - Continuous sub-stepped swept collision checks (prevents tunneling at high speed!)
 * - Dynamic vehicle-to-vehicle collision separation & momentum damping
 * - Forward pedestrian hazard detection so vehicles slow/stop safely before impact
 */

import type { WorldObstacleBox } from '../vehicles/vehiclePhysics';

export interface DynamicCircleObstacle {
  id: string;
  x: number;
  z: number;
  radius: number;
  kind: 'vehicle' | 'pedestrian' | 'pole' | 'stall' | 'tree' | 'barrier';
}

export interface SweptCollisionResult {
  x: number;
  z: number;
  collided: boolean;
  hitKind: 'none' | 'static_box' | DynamicCircleObstacle['kind'];
  hitId: string | null;
  impactSpeedMps: number;
}

export interface PedestrianHazardResult {
  mustStop: boolean;
  mustSlow: boolean;
  nearestDistanceM: number;
  pedestrianId: string | null;
}

/**
 * Checks whether a vehicle body (dual front/rear discs matching length & width)
 * overlaps any static AABB or dynamic circle obstacle.
 */
function checkBodyOverlap(
  x: number,
  z: number,
  heading: number,
  halfWidth: number,
  halfLength: number,
  staticBoxes: readonly WorldObstacleBox[],
  dynamicObs: readonly DynamicCircleObstacle[],
): { hit: boolean; pushX: number; pushZ: number; kind: SweptCollisionResult['hitKind']; id: string | null } {
  const fwdX = Math.sin(heading);
  const fwdZ = Math.cos(heading);
  const discR = Math.max(0.6, halfWidth * 0.96);
  const offset = Math.max(0, halfLength - discR);
  const centres: [number, number][] =
    offset > 0.15
      ? [
          [x + fwdX * offset, z + fwdZ * offset],
          [x - fwdX * offset, z - fwdZ * offset],
        ]
      : [[x, z]];

  for (const [cx, cz] of centres) {
    // 1. Static AABBs (buildings, walls, market structures, terminal structures)
    for (let i = 0; i < staticBoxes.length; i++) {
      const b = staticBoxes[i];
      const closestX = Math.max(b.minX, Math.min(cx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(cz, b.maxZ));
      const dx = cx - closestX;
      const dz = cz - closestZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < discR * discR) {
        const d = Math.sqrt(dSq);
        if (d > 1e-4) {
          return {
            hit: true,
            pushX: (dx / d) * (discR - d + 0.03),
            pushZ: (dz / d) * (discR - d + 0.03),
            kind: 'static_box',
            id: b.id ?? `box_${i}`,
          };
        }
        return { hit: true, pushX: 0, pushZ: -discR - 0.05, kind: 'static_box', id: b.id ?? `box_${i}` };
      }
    }

    // 2. Dynamic obstacles (vehicles, pedestrians, poles, trees, barriers, stalls)
    for (let i = 0; i < dynamicObs.length; i++) {
      const o = dynamicObs[i];
      const dx = cx - o.x;
      const dz = cz - o.z;
      const minDist = discR + o.radius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist) {
        const d = Math.sqrt(dSq);
        const nx = d > 1e-4 ? dx / d : 1;
        const nz = d > 1e-4 ? dz / d : 0;
        return {
          hit: true,
          pushX: nx * (minDist - d + 0.03),
          pushZ: nz * (minDist - d + 0.03),
          kind: o.kind,
          id: o.id,
        };
      }
    }
  }

  return { hit: false, pushX: 0, pushZ: 0, kind: 'none', id: null };
}

/**
 * Continuous sub-stepped swept collision check from (fromX, fromZ) to (toX, toZ).
 * Prevents high-speed tunneling between simulation frames.
 */
export function resolveSweptVehicleCollision(params: {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  heading: number;
  speedMps: number;
  halfWidth: number;
  halfLength: number;
  staticBoxes: readonly WorldObstacleBox[];
  dynamicObs: readonly DynamicCircleObstacle[];
}): SweptCollisionResult {
  const { fromX, fromZ, toX, toZ, heading, speedMps, halfWidth, halfLength, staticBoxes, dynamicObs } = params;
  const moveDist = Math.hypot(toX - fromX, toZ - fromZ);
  const steps = Math.max(1, Math.min(12, Math.ceil(moveDist / 0.45)));

  let prevX = fromX;
  let prevZ = fromZ;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const tx = fromX + (toX - fromX) * t;
    const tz = fromZ + (toZ - fromZ) * t;
    const res = checkBodyOverlap(tx, tz, heading, halfWidth, halfLength, staticBoxes, dynamicObs);
    if (res.hit) {
      return {
        x: prevX + res.pushX * 0.5,
        z: prevZ + res.pushZ * 0.5,
        collided: true,
        hitKind: res.kind,
        hitId: res.id,
        impactSpeedMps: Math.abs(speedMps),
      };
    }
    prevX = tx;
    prevZ = tz;
  }

  return { x: toX, z: toZ, collided: false, hitKind: 'none', hitId: null, impactSpeedMps: 0 };
}

export interface HumanHazardActor {
  id: string;
  x: number;
  z: number;
  vx?: number;
  vz?: number;
  kind?: 'passenger' | 'alighting_walker' | 'roadside_npc' | 'mechanic' | 'trader';
}

export interface DrivingSafetyControlResult {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  mustStopApplied: boolean;
  stoppedReason: string | null;
}

/**
 * Scans forward swept braking corridor for stationary and moving pedestrians / human actors.
 * Projects moving actors across short prediction horizons (0s..1.05s) so a pedestrian
 * walking into the lane triggers automatic slow-down or emergency stop before contact.
 */
export function evaluatePedestrianHazard(params: {
  x: number;
  z: number;
  heading: number;
  speedMps: number;
  vehicleWidthM: number;
  vehicleLengthM: number;
  pedestrians: readonly HumanHazardActor[];
}): PedestrianHazardResult {
  const { x, z, heading, speedMps, vehicleWidthM, vehicleLengthM, pedestrians } = params;
  const fwdX = Math.sin(heading);
  const fwdZ = Math.cos(heading);
  const rightX = -fwdZ;
  const rightZ = fwdX;
  const halfCorridor = vehicleWidthM * 0.5 + 0.9;
  const lookAhead = Math.max(9, Math.abs(speedMps) * 1.45 + vehicleLengthM * 0.5);
  const horizons = [0, 0.35, 0.7, 1.05];

  let nearest = Infinity;
  let hitId: string | null = null;
  for (let i = 0; i < pedestrians.length; i++) {
    const p = pedestrians[i];
    const vx = p.vx ?? 0;
    const vz = p.vz ?? 0;
    const isMoving = Math.abs(vx) > 0.05 || Math.abs(vz) > 0.05;
    const sampleCount = isMoving ? horizons.length : 1;

    for (let h = 0; h < sampleCount; h++) {
      const t = horizons[h];
      const px = p.x + vx * t;
      const pz = p.z + vz * t;
      const dx = px - x;
      const dz = pz - z;
      const along = dx * fwdX + dz * fwdZ;
      if (along < 0 || along > lookAhead) continue;
      const lateral = Math.abs(dx * rightX + dz * rightZ);
      if (lateral <= halfCorridor && along < nearest) {
        nearest = along;
        hitId = p.id;
      }
    }
  }

  if (hitId === null) {
    return { mustStop: false, mustSlow: false, nearestDistanceM: Infinity, pedestrianId: null };
  }
  return {
    mustStop: nearest <= vehicleLengthM * 0.65 + 4.5,
    mustSlow: nearest <= lookAhead,
    nearestDistanceM: Number(nearest.toFixed(1)),
    pedestrianId: hitId,
  };
}

/**
 * Integrates driving mode (Auto-Drive vs Self-Drive) with mandatory `mustStop`
 * pedestrian emergency braking.
 * - When `pedHazard.mustStop` is true in EITHER mode, throttle is forced to 0,
 *   maximum braking + handbrake are applied while moving (> 0.6 m/s), and
 *   handbrake-hold (brake = 0, handbrake = true) holds 0 m/s once stopped
 *   so `stepVehiclePhysics` never shifts into reverse.
 */
export function computeDrivingSafetyControls(params: {
  drivingMode: 'self' | 'auto';
  autoDriveActive: boolean;
  autoDriveTargetSpeedKmh: number;
  speedMps: number;
  playerThrottle: number;
  playerBrake: number;
  playerSteer: number;
  playerHandbrake: boolean;
  pedHazard: PedestrianHazardResult;
  edgeClosed: boolean;
  redLight: boolean;
  redLightNodeName?: string;
  vehicleAhead: boolean;
  autoSteer: number;
  edgeSpeedMultiplier: number;
}): DrivingSafetyControlResult {
  const {
    drivingMode,
    autoDriveActive,
    autoDriveTargetSpeedKmh,
    speedMps,
    playerThrottle,
    playerBrake,
    playerSteer,
    playerHandbrake,
    pedHazard,
    edgeClosed,
    redLight,
    redLightNodeName,
    vehicleAhead,
    autoSteer,
    edgeSpeedMultiplier,
  } = params;

  // Above 1.2 m/s, apply full service brake + handbrake; below 1.2 m/s, use handbrake-only
  // so `stepVehiclePhysics` clamps cleanly to 0 m/s without overshooting or engaging reverse.
  const stopWithoutReverse = (): { brake: number; handbrake: boolean } =>
    speedMps > 1.2 ? { brake: 1.0, handbrake: true } : { brake: 0, handbrake: true };

  if (drivingMode === 'auto') {
    if (!autoDriveActive) {
      const hold = stopWithoutReverse();
      return {
        throttle: 0,
        brake: hold.brake,
        steer: 0,
        handbrake: hold.handbrake,
        mustStopApplied: false,
        stoppedReason: 'STOPPED — Click DRIVE to resume',
      };
    }
    if (edgeClosed) {
      const hold = stopWithoutReverse();
      return {
        throttle: 0,
        brake: hold.brake,
        steer: 0,
        handbrake: hold.handbrake,
        mustStopApplied: false,
        stoppedReason: 'Flood closure ahead — replan route',
      };
    }
    if (pedHazard.mustStop) {
      const hold = stopWithoutReverse();
      return {
        throttle: 0,
        brake: hold.brake,
        steer: 0,
        handbrake: hold.handbrake,
        mustStopApplied: true,
        stoppedReason: `Yielding — pedestrian ${pedHazard.nearestDistanceM}m ahead`,
      };
    }
    if (redLight) {
      const hold = stopWithoutReverse();
      return {
        throttle: 0,
        brake: hold.brake,
        steer: 0,
        handbrake: hold.handbrake,
        mustStopApplied: false,
        stoppedReason: `Red light at ${redLightNodeName ?? 'junction'}`,
      };
    }
    if (vehicleAhead) {
      const hold = speedMps > 0.6 ? { brake: 0.85, handbrake: false } : { brake: 0, handbrake: true };
      return {
        throttle: 0,
        brake: hold.brake,
        steer: 0,
        handbrake: hold.handbrake,
        mustStopApplied: false,
        stoppedReason: 'Braking safely for traffic ahead',
      };
    }

    const pedSlowFactor = pedHazard.mustSlow ? 0.52 : 1;
    const speedCapKmh =
      autoDriveTargetSpeedKmh * Math.max(0.35, edgeSpeedMultiplier) * pedSlowFactor;
    const currKmh = Math.abs(speedMps) * 3.6;
    return {
      throttle: currKmh < speedCapKmh - 2 ? 0.72 : 0,
      brake: currKmh > speedCapKmh + 3 ? 0.55 : 0,
      steer: autoSteer,
      handbrake: false,
      mustStopApplied: false,
      stoppedReason: null,
    };
  }

  // Self-Drive mode: full player control, EXCEPT `pedHazard.mustStop` enforces safe braking
  if (pedHazard.mustStop) {
    const hold = stopWithoutReverse();
    return {
      throttle: 0,
      brake: hold.brake,
      steer: playerSteer,
      handbrake: hold.handbrake,
      mustStopApplied: true,
      stoppedReason: `EMERGENCY STOP — pedestrian ${pedHazard.nearestDistanceM}m ahead`,
    };
  }

  return {
    throttle: playerThrottle,
    brake: playerBrake,
    steer: playerSteer,
    handbrake: playerHandbrake,
    mustStopApplied: false,
    stoppedReason: null,
  };
}
