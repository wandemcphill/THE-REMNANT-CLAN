import { NUM_SLICES, POINTER_ANGLE, SLICE_ANGLE } from '../config';

const TWO_PI = Math.PI * 2;
const ACCEL_FRACTION = 0.14; // Smooth 14% ramp-up, 86% quintic deceleration

export function normalizeAngle(angle: number): number {
  const m = angle % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

export interface RotationStepResult {
  angle: number;
  angularVelocity: number;
  pegsCrossed: number;
  completed: boolean;
  progress: number;
}

/**
 * Deterministic rotation physics engine.
 * Never uses Math.random(). Calculates exact clockwise landing angle for a
 * validated slice index, accelerates smoothly, and decelerates via a quintic curve.
 */
export class RotationPhysics {
  private angle: number;
  private angularVelocity = 0;
  private spinning = false;

  private startAngle = 0;
  private totalDelta = 0;
  private elapsed = 0;
  private duration = 7.2;
  private lastPegPhase = 0;

  constructor(initialSliceIndex = 0) {
    // Position slice #0 centered at 12 o'clock on initial load
    this.angle = this.computeTargetModAngle(initialSliceIndex, 0);
    this.lastPegPhase = this.computePegPhase(this.angle);
  }

  public static validateTargetIndex(targetIndex: number): void {
    if (
      typeof targetIndex !== 'number' ||
      !Number.isInteger(targetIndex) ||
      targetIndex < 0 ||
      targetIndex >= NUM_SLICES
    ) {
      throw new RangeError(
        `Invalid targetIndex (${String(targetIndex)}). Expected an integer between 0 and ${NUM_SLICES - 1}.`
      );
    }
  }

  /**
   * Computes the exact wheel angle (mod 2π) so `targetIndex` sits under the 12 o'clock pointer.
   * `sliceOffsetRatio` is deterministically clamped to [-0.32, +0.32] to stay safely away from pegs.
   */
  public computeTargetModAngle(targetIndex: number, sliceOffsetRatio = 0): number {
    RotationPhysics.validateTargetIndex(targetIndex);
    const clampedOffset = Math.max(-0.32, Math.min(0.32, sliceOffsetRatio));
    const localTargetAngle = (targetIndex + 0.5 + clampedOffset) * SLICE_ANGLE;
    return normalizeAngle(POINTER_ANGLE - localTargetAngle);
  }

  /**
   * Starts a deterministic clockwise spin to `targetIndex`.
   */
  public startSpin(
    targetIndex: number,
    rotations = 7,
    durationSeconds = 7.2,
    sliceOffsetRatio = 0
  ): number {
    RotationPhysics.validateTargetIndex(targetIndex);
    const safeRotations = Math.max(3, Math.min(14, Math.floor(rotations)));
    const safeDuration = Math.max(2.0, Math.min(15.0, durationSeconds));

    const currentMod = normalizeAngle(this.angle);
    const targetMod = this.computeTargetModAngle(targetIndex, sliceOffsetRatio);
    const forwardDelta = normalizeAngle(targetMod - currentMod);

    this.startAngle = this.angle;
    this.totalDelta = safeRotations * TWO_PI + forwardDelta;
    this.duration = safeDuration;
    this.elapsed = 0;
    this.spinning = true;
    this.angularVelocity = 0;
    this.lastPegPhase = this.computePegPhase(this.angle);

    return this.startAngle + this.totalDelta;
  }

  /**
   * Advances simulation by `dt` seconds.
   * Acceleration phase (u < a): smooth quadratic ease-in matching peak velocity at u = a.
   * Deceleration phase (u >= a): exact quintic ease-out curve `1 - (1 - s)^5`.
   */
  public step(dt: number): RotationStepResult {
    if (!this.spinning) {
      return {
        angle: this.angle,
        angularVelocity: 0,
        pegsCrossed: 0,
        completed: false,
        progress: 1,
      };
    }

    const clampedDt = Math.max(0, Math.min(dt, 0.25));
    this.elapsed = Math.min(this.duration, this.elapsed + clampedDt);
    const u = this.duration > 0 ? this.elapsed / this.duration : 1;

    const a = ACCEL_FRACTION;
    const vPeak = 1 / (0.5 * a + (1 - a) / 5);
    const pAtA = 0.5 * vPeak * a;

    let progress: number;
    let normalizedSpeed: number;

    if (u < a) {
      // Smooth acceleration ramp
      progress = (vPeak / (2 * a)) * u * u;
      normalizedSpeed = (vPeak / a) * u;
    } else if (u < 1) {
      // Pure quintic deceleration curve: 1 - (1 - s)^5
      const s = (u - a) / (1 - a);
      const oneMinusS = 1 - s;
      const quintic = 1 - Math.pow(oneMinusS, 5);
      progress = pAtA + (1 - pAtA) * quintic;
      normalizedSpeed = vPeak * Math.pow(oneMinusS, 4);
    } else {
      progress = 1;
      normalizedSpeed = 0;
    }

    this.angle = this.startAngle + this.totalDelta * progress;
    this.angularVelocity = (this.totalDelta / this.duration) * normalizedSpeed;

    // Detect chrome divider pegs crossing 12 o'clock
    const currPegPhase = this.computePegPhase(this.angle);
    const prevFloor = Math.floor(this.lastPegPhase);
    const currFloor = Math.floor(currPegPhase);
    const pegsCrossed = Math.abs(prevFloor - currFloor);
    this.lastPegPhase = currPegPhase;

    const completed = u >= 1;
    if (completed) {
      this.spinning = false;
      this.angle = this.startAngle + this.totalDelta;
      this.angularVelocity = 0;
    }

    return {
      angle: this.angle,
      angularVelocity: this.angularVelocity,
      pegsCrossed,
      completed,
      progress,
    };
  }

  public getAngle(): number {
    return this.angle;
  }

  public getAngularVelocity(): number {
    return this.angularVelocity;
  }

  public isSpinning(): boolean {
    return this.spinning;
  }

  /**
   * Returns the exact slice index currently underneath the 12 o'clock pointer.
   */
  public getSliceIndexAtPointer(angleOverride?: number): number {
    const theta = angleOverride !== undefined ? angleOverride : this.angle;
    const localAtPointer = normalizeAngle(POINTER_ANGLE - theta);
    return Math.floor(localAtPointer / SLICE_ANGLE) % NUM_SLICES;
  }

  private computePegPhase(theta: number): number {
    return (POINTER_ANGLE - theta) / SLICE_ANGLE;
  }
}
