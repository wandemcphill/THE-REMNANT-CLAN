import type { PusherConfig, PusherState } from '../types';

export class PusherController {
  private readonly config: PusherConfig;

  constructor(config: PusherConfig) {
    this.config = config;
  }

  public getConfig(): PusherConfig {
    return this.config;
  }

  /**
   * Maps phase in [0, 1) to smooth mechanical reciprocating stroke:
   * 0.0 -> minZ (fully retracted)
   * 0.5 -> maxZ (fully extended)
   * 1.0 -> minZ (fully retracted)
   * Uses raised cosine with slight mechanical dwell at ends.
   */
  public evaluateAtPhase(phase: number, isRunning = true): PusherState {
    const wrapped = ((phase % 1) + 1) % 1;
    const rad = wrapped * Math.PI * 2;
    const norm = 0.5 - 0.5 * Math.cos(rad);
    const zPosition = this.config.minZ + norm * (this.config.maxZ - this.config.minZ);
    const omega = (Math.PI * 2) / this.config.cycleDurationSeconds;
    const rawVel =
      0.5 * Math.sin(rad) * omega * (this.config.maxZ - this.config.minZ);
    const velocityZ = isRunning ? rawVel : 0;

    let direction: PusherState['direction'] = 'paused';
    if (isRunning) {
      direction = rawVel >= 0 ? 'forward' : 'retracting';
    }

    return {
      phase: wrapped,
      zPosition,
      velocityZ,
      direction,
      isRunning,
    };
  }

  public step(state: PusherState, dt: number): PusherState {
    if (!state.isRunning || dt <= 0) {
      return {
        ...state,
        velocityZ: 0,
        direction: 'paused',
      };
    }
    const nextPhase = (state.phase + dt / this.config.cycleDurationSeconds) % 1;
    return this.evaluateAtPhase(nextPhase, true);
  }
}
