import { AABB2D, VehicleHandlingProfile } from '../contracts/types';
import { clampToBounds, resolveCircleVsAABBs } from './collision';

export interface VehicleControlInput {
  throttle: number; // 0..1 (W / Up)
  brakeReverse: number; // 0..1 (S / Down)
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
}

export interface VehicleRuntimeState {
  vehicleId: string;
  x: number;
  z: number;
  heading: number; // radians, 0 faces +Z, PI faces -Z
  speed: number; // signed forward m/s
  steerAngle: number; // front wheel visual angle radians
  wheelSpin: number; // cumulative wheel rotation radians
  pitch: number; // suspension pitch radians
  roll: number; // suspension roll radians
  collidedLastStep: boolean;
}

export function createVehicleState(
  vehicleId: string,
  x: number,
  z: number,
  heading: number,
): VehicleRuntimeState {
  return {
    vehicleId,
    x,
    z,
    heading,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    pitch: 0,
    roll: 0,
    collidedLastStep: false,
  };
}

export function stepVehiclePhysics(
  state: VehicleRuntimeState,
  input: VehicleControlInput,
  profile: VehicleHandlingProfile,
  dt: number,
  colliders: readonly AABB2D[],
  worldBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): VehicleRuntimeState {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  let speed = state.speed;
  const prevSpeed = speed;

  // Longitudinal forces: throttle, braking, reverse, handbrake, rolling drag
  if (input.handbrake) {
    const decel = profile.braking * 1.45 * safeDt;
    if (Math.abs(speed) <= decel) speed = 0;
    else speed -= Math.sign(speed) * decel;
  } else {
    if (input.throttle > 0) {
      if (speed < -0.1) {
        speed = Math.min(0, speed + profile.braking * input.throttle * safeDt);
      } else {
        speed += profile.acceleration * input.throttle * safeDt;
      }
    }
    if (input.brakeReverse > 0) {
      if (speed > 0.1) {
        speed = Math.max(0, speed - profile.braking * input.brakeReverse * safeDt);
      } else {
        speed -= profile.acceleration * 0.65 * input.brakeReverse * safeDt;
      }
    }
  }

  // Rolling resistance & aerodynamic drag when coasting
  if (input.throttle === 0 && input.brakeReverse === 0 && !input.handbrake) {
    const dragFactor = Math.exp(-profile.drag * safeDt);
    speed *= dragFactor;
    if (Math.abs(speed) < 0.04) speed = 0;
  }

  speed = Math.max(-profile.maxReverseSpeed, Math.min(profile.maxSpeed, speed));

  // Smooth front wheel visual steer angle (max +/- 0.52 rad ~30 deg)
  const targetSteerAngle = input.steer * 0.52;
  const steerLerp = 1 - Math.exp(-10 * safeDt);
  const steerAngle = state.steerAngle + (targetSteerAngle - state.steerAngle) * steerLerp;

  // Turn rate scales smoothly with speed (zero turn when stationary, reverses when backing up)
  const speedRatio = Math.min(1, Math.abs(speed) / 3.5);
  const highSpeedStability = 1 / (1 + Math.abs(speed) * 0.035);
  const directionSign = speed >= 0 ? 1 : -1;
  const yawRate = input.steer * profile.turnRate * speedRatio * highSpeedStability * directionSign;
  const heading = state.heading + yawRate * safeDt;

  // Integrate XZ motion along heading (forward = (sin(heading), cos(heading)))
  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);
  const proposedX = state.x + forwardX * speed * safeDt;
  const proposedZ = state.z + forwardZ * speed * safeDt;

  // Collision check using vehicle's effective radius
  const collisionRadius = Math.max(profile.halfWidth * 1.15, profile.halfLength * 0.62);
  const resolved = resolveCircleVsAABBs(proposedX, proposedZ, collisionRadius, colliders, state.vehicleId);
  const bounded = clampToBounds(resolved.x, resolved.z, worldBounds, collisionRadius);

  const collidedLastStep = resolved.collided || bounded.clamped;
  if (collidedLastStep) {
    // Dampen impact velocity without sticking permanently
    speed *= 0.25;
    if (Math.abs(speed) < 0.3) speed = 0;
  }

  // Wheel rotation synced to distance traveled (wheel radius ~0.36m)
  const wheelRadius = profile.category === 'bus' ? 0.46 : 0.36;
  const wheelSpin = state.wheelSpin + (speed * safeDt) / wheelRadius;

  // Suspension pitch (squat on accel, dive on brake) & body roll on turns
  const accelActual = safeDt > 1e-4 ? (speed - prevSpeed) / safeDt : 0;
  const targetPitch = Math.max(-0.08, Math.min(0.08, -accelActual * 0.0045 * (profile.suspensionPitch / 0.05)));
  const targetRoll = Math.max(-0.1, Math.min(0.1, -yawRate * Math.abs(speed) * 0.0055 * (profile.suspensionRoll / 0.055)));
  const suspLerp = 1 - Math.exp(-8 * safeDt);
  const pitch = state.pitch + (targetPitch - state.pitch) * suspLerp;
  const roll = state.roll + (targetRoll - state.roll) * suspLerp;

  return {
    vehicleId: state.vehicleId,
    x: bounded.x,
    z: bounded.z,
    heading,
    speed,
    steerAngle,
    wheelSpin,
    pitch,
    roll,
    collidedLastStep,
  };
}

export function getVehicleSpeedKmh(speedMetersPerSec: number): number {
  return Math.round(Math.abs(speedMetersPerSec) * 3.6);
}

export function getVehicleGear(speedMetersPerSec: number): 'P' | 'D' | 'R' {
  if (speedMetersPerSec > 0.2) return 'D';
  if (speedMetersPerSec < -0.2) return 'R';
  return 'P';
}
