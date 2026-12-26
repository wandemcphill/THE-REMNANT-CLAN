/**
 * TRC Danfo — Deterministic 3D Vehicle Dynamics & Suspension Physics
 *
 * Models vehicle-class-specific acceleration, braking, reverse, automatic gear ratios,
 * speed-sensitive steering, handbrake slip, suspension pitch/roll, pothole jolts,
 * wet-road/flood traction & drag, fuel consumption, mechanical wear, and collision response.
 */

import type { VehicleClassId, VehicleUpgradeId, WeatherType } from '../../types';
import { VEHICLE_SPECS } from '../config/gameData';
import { getRoadSurfacePhysics } from '../clock/worldClock';
import { getVehicleUpgradeModifiers } from '../maintenance/autoPartsService';
import { getRoadElevationAt, isOverLagoonWater } from '../roads/roadGraph';

export interface VehicleInputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
}

export interface VehiclePhysicsState {
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = +Z
  speedMps: number; // signed forward speed
  lateralSpeedMps: number;
  steerAngle: number;
  wheelSpinRad: number;
  pitchRad: number;
  rollRad: number;
  suspensionBounceY: number;
  gear: string;
  rpmRatio: number;
  distanceDeltaKm: number;
  fuelBurnedLiters: number;
  wearDelta: number;
  collidedThisStep: boolean;
  collisionImpact: number;
  collisionKind?: 'none' | 'lagoon_water' | 'static_aabb';
  collisionObstacleId?: string | null;
  inFloodZone: boolean;
  potholeJolt: number;
}

export interface WorldObstacleBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  id?: string;
  source?: 'fuel_mart' | 'dealership_hall' | 'glb_house' | 'procedural_building' | 'v9_structure';
}

export function createInitialVehiclePhysics(x: number, z: number, heading = 0): VehiclePhysicsState {
  return {
    x,
    y: getRoadElevationAt(x, z),
    z,
    heading,
    speedMps: 0,
    lateralSpeedMps: 0,
    steerAngle: 0,
    wheelSpinRad: 0,
    pitchRad: 0,
    rollRad: 0,
    suspensionBounceY: 0,
    gear: 'N',
    rpmRatio: 0.15,
    distanceDeltaKm: 0,
    fuelBurnedLiters: 0,
    wearDelta: 0,
    collidedThisStep: false,
    collisionImpact: 0,
    collisionKind: 'none',
    collisionObstacleId: null,
    inFloodZone: false,
    potholeJolt: 0,
  };
}

export function stepVehiclePhysics(params: {
  state: VehiclePhysicsState;
  input: VehicleInputState;
  vehicleClass: VehicleClassId;
  engineRunning: boolean;
  fuelLiters: number;
  engineHealth: number; // 0..100
  tyreHealth: number; // 0..100
  brakeHealth: number; // 0..100
  weather: WeatherType;
  inFloodZone: boolean;
  potholeDensity: number;
  obstacles: WorldObstacleBox[];
  dt: number;
  installedUpgrades?: VehicleUpgradeId[];
  worldBounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
}): VehiclePhysicsState {
  const {
    state,
    input,
    vehicleClass,
    engineRunning,
    fuelLiters,
    engineHealth,
    tyreHealth,
    brakeHealth,
    weather,
    inFloodZone,
    potholeDensity,
    obstacles,
    installedUpgrades,
    worldBounds,
  } = params;

  const dt = Math.min(Math.max(params.dt, 0.001), 0.05);
  const spec = VEHICLE_SPECS[vehicleClass];
  const surface = getRoadSurfacePhysics(weather, inFloodZone);
  const upgradeMods = getVehicleUpgradeModifiers(installedUpgrades);

  const canDrive = engineRunning && fuelLiters > 0.01 && engineHealth > 5;
  const engineWearRatio = Math.max(0, Math.min(1, (100 - engineHealth) / 100));
  const sputterDrop =
    engineHealth < 30 && Math.sin(state.wheelSpinRad * 2.1 + state.x * 0.5) > 0.55 ? 0.58 : 1.0;
  const engineFactor = (0.55 + (engineHealth / 100) * 0.45) * sputterDrop;
  const tyreFactor = 0.62 + (tyreHealth / 100) * 0.38;
  const brakeFactor = (0.55 + (brakeHealth / 100) * 0.45) * upgradeMods.brakingPowerMultiplier;

  const maxForwardMps = (spec.topSpeedKmh / 3.6) * engineFactor * (inFloodZone ? 0.58 : 1);
  const maxReverseMps = maxForwardMps * 0.32;

  let speed = state.speedMps;
  let accelLong = 0;

  // Throttle & Brake / Reverse logic
  if (canDrive && input.throttle > 0.01) {
    const speedRatio = Math.max(0, speed / maxForwardMps);
    const torqueCurve = Math.max(0.18, 1 - speedRatio * 0.82);
    accelLong += spec.acceleration * torqueCurve * engineFactor * surface.tractionFactor * input.throttle;
  }

  if (input.brake > 0.01) {
    if (speed > 0.6) {
      // Service braking
      accelLong -= spec.braking * brakeFactor * surface.brakingFactor * input.brake;
    } else if (canDrive) {
      // Engage reverse
      accelLong -= spec.acceleration * 0.65 * engineFactor * surface.tractionFactor * input.brake;
    }
  }

  if (input.handbrake) {
    const hbForce = spec.braking * 1.15 * surface.brakingFactor;
    if (Math.abs(speed) < hbForce * dt) speed = 0;
    else speed -= Math.sign(speed) * hbForce * dt;
  }

  // Rolling resistance & aerodynamic + flood drag
  const drag = (0.35 + 0.014 * Math.abs(speed) * Math.abs(speed)) * surface.dragFactor;
  if (Math.abs(speed) > 0.05) {
    accelLong -= Math.sign(speed) * drag;
  } else if (Math.abs(accelLong) < 0.25) {
    speed = 0;
  }

  speed += accelLong * dt;
  speed = Math.max(-maxReverseMps, Math.min(maxForwardMps, speed));

  // Speed-dependent steering sensitivity (more responsive at low speed, stable at highway speed)
  const absSpeed = Math.abs(speed);
  const speedSteerScale = 1 / (1 + absSpeed * 0.065);
  const targetSteer = input.steer * 0.58 * speedSteerScale * tyreFactor;
  const steerAngle = state.steerAngle + (targetSteer - state.steerAngle) * Math.min(1, 10 * dt);

  // Heading angular velocity via bicycle model
  const wheelbase = Math.max(1.8, spec.dimensions.length * 0.62);
  const angularVel =
    absSpeed > 0.15
      ? (speed / wheelbase) * Math.tan(steerAngle) * spec.handling * 0.55 * surface.tractionFactor
      : 0;
  const heading = state.heading + angularVel * dt;

  // Proposed next position
  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);
  let nextX = state.x + forwardX * speed * dt;
  let nextZ = state.z + forwardZ * speed * dt;

  // Guard Lagos Lagoon water edges (prevent driving off bridge guardrails into water)
  const onTmb = Math.abs(nextX - 118) <= 9.2 && nextZ >= 95 && nextZ <= 355;
  const onCarter = Math.abs(nextX - -45) <= 7.8 && nextZ >= 190 && nextZ <= 368;
  let collidedThisStep = false;
  let collisionImpact = 0;
  let collisionKind: 'none' | 'lagoon_water' | 'static_aabb' = 'none';
  let collisionObstacleId: string | null = null;

  if (isOverLagoonWater(nextX, nextZ) && !onTmb && !onCarter) {
    // Clamp gently to bridge guardrail if already on a bridge
    if (Math.abs(state.x - 118) < 12) {
      nextX = Math.max(118 - 7.4, Math.min(118 + 7.4, nextX));
    } else if (Math.abs(state.x - -45) < 12) {
      nextX = Math.max(-45 - 6.0, Math.min(-45 + 6.0, nextX));
    } else {
      nextZ = state.z;
    }
    collisionImpact = Math.abs(speed) * 0.4;
    speed *= 0.45;
    collidedThisStep = true;
    collisionKind = 'lagoon_water';
    collisionObstacleId = 'lagoon_water_edge';
  }

  // World playable perimeter bounds (expands dynamically with mapped real-OSM corridor!)
  const minBX = worldBounds?.minX ?? -210;
  const maxBX = worldBounds?.maxX ?? 235;
  const minBZ = worldBounds?.minZ ?? -245;
  const maxBZ = worldBounds?.maxZ ?? 485;
  nextX = Math.max(minBX, Math.min(maxBX, nextX));
  nextZ = Math.max(minBZ, Math.min(maxBZ, nextZ));

  // AABB collision check against buildings / structures
  const halfW = spec.dimensions.width * 0.52;
  const halfL = spec.dimensions.length * 0.45;
  const radius = Math.max(halfW, halfL * 0.65);

  for (let i = 0; i < obstacles.length; i++) {
    const box = obstacles[i];
    if (
      nextX + radius > box.minX &&
      nextX - radius < box.maxX &&
      nextZ + radius > box.minZ &&
      nextZ - radius < box.maxZ
    ) {
      // Push out along minimum penetration axis
      const penLeft = Math.abs(nextX + radius - box.minX);
      const penRight = Math.abs(box.maxX - (nextX - radius));
      const penTop = Math.abs(nextZ + radius - box.minZ);
      const penBottom = Math.abs(box.maxZ - (nextZ - radius));
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);

      if (minPen === penLeft) nextX = box.minX - radius - 0.02;
      else if (minPen === penRight) nextX = box.maxX + radius + 0.02;
      else if (minPen === penTop) nextZ = box.minZ - radius - 0.02;
      else nextZ = box.maxZ + radius + 0.02;

      collidedThisStep = true;
      collisionImpact = Math.max(collisionImpact, Math.abs(speed));
      collisionKind = 'static_aabb';
      collisionObstacleId = box.id ?? `static_box_${i}`;
      speed *= -0.22;
      break;
    }
  }

  const nextY = getRoadElevationAt(nextX, nextZ);

  // Suspension pitch (squat on accel, dive on brake), body roll on turns, pothole jolts
  const targetPitch = Math.max(-0.075, Math.min(0.075, -accelLong * 0.0045));
  const targetRoll = Math.max(-0.09, Math.min(0.09, angularVel * speed * 0.011));
  const pitchRad = state.pitchRad + (targetPitch - state.pitchRad) * Math.min(1, 8 * dt);
  const rollRad = state.rollRad + (targetRoll - state.rollRad) * Math.min(1, 8 * dt);

  const potholeWave =
    absSpeed > 2.5
      ? Math.sin(nextX * 0.9 + nextZ * 0.85) * Math.cos(nextZ * 1.3) * potholeDensity * 0.065
      : 0;
  const suspensionBounceY =
    state.suspensionBounceY + (potholeWave - state.suspensionBounceY) * Math.min(1, 14 * dt);

  // Automatic transmission gear & RPM
  const speedKmh = absSpeed * 3.6;
  let gear = 'N';
  let rpmRatio = engineRunning ? 0.16 : 0;
  if (speed < -0.3) {
    gear = 'R';
    rpmRatio = Math.min(0.92, 0.25 + speedKmh / 30);
  } else if (speed > 0.3) {
    if (speedKmh < 18) {
      gear = '1';
      rpmRatio = 0.22 + (speedKmh / 18) * 0.68;
    } else if (speedKmh < 36) {
      gear = '2';
      rpmRatio = 0.3 + ((speedKmh - 18) / 18) * 0.62;
    } else if (speedKmh < 56) {
      gear = '3';
      rpmRatio = 0.34 + ((speedKmh - 36) / 20) * 0.58;
    } else if (speedKmh < 78) {
      gear = '4';
      rpmRatio = 0.38 + ((speedKmh - 56) / 22) * 0.54;
    } else {
      gear = '5';
      rpmRatio = Math.min(0.98, 0.42 + ((speedKmh - 78) / 28) * 0.5);
    }
  } else if (canDrive && input.throttle > 0.05) {
    gear = '1';
    rpmRatio = 0.28 + input.throttle * 0.25;
  }

  // Fuel & mechanical wear calculations (worn engines burn up to +28% more; eco-injector cuts 20%)
  const distanceDeltaM = Math.hypot(nextX - state.x, nextZ - state.z);
  const distanceDeltaKm = (distanceDeltaM * 4.5) / 1000; // World-scale to Lagos km
  const idleBurn = engineRunning ? 0.00025 * dt : 0;
  const fuelBurnedLiters =
    distanceDeltaKm * spec.fuelBurnPerKm * (1 + engineWearRatio * 0.28) * upgradeMods.fuelBurnMultiplier +
    idleBurn;
  const wearDelta =
    distanceDeltaKm * (0.35 + potholeDensity * 0.55) +
    (collidedThisStep && collisionImpact > 3 ? collisionImpact * 0.9 : 0);

  return {
    x: nextX,
    y: nextY,
    z: nextZ,
    heading,
    speedMps: speed,
    lateralSpeedMps: 0,
    steerAngle,
    wheelSpinRad: state.wheelSpinRad + (speed * dt) / 0.34,
    pitchRad,
    rollRad,
    suspensionBounceY,
    gear,
    rpmRatio,
    distanceDeltaKm,
    fuelBurnedLiters,
    wearDelta,
    collidedThisStep,
    collisionImpact,
    collisionKind,
    collisionObstacleId,
    inFloodZone,
    potholeJolt: Math.abs(potholeWave),
  };
}
