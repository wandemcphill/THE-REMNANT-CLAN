import type {
  AnimationPhase,
  CoinFrameSnapshot,
  CoinSimulationEvent,
  SimulationFrame,
} from '../types';

export interface InterpolatedPlaybackState {
  time: number;
  progress: number;
  pusherZ: number;
  pusherPhase: number;
  pusherDirection: SimulationFrame['pusherDirection'];
  coins: CoinFrameSnapshot[];
  phase: AnimationPhase;
  firedEvents: CoinSimulationEvent[];
  isComplete: boolean;
}

/**
 * Smoothly interpolates precomputed authoritative SimulationFrame[] at arbitrary
 * display framerates without ever snapping or teleporting coins, and dispatches
 * timed audio/particle/score events exactly once per playback pass.
 */
export class TurnAnimationController {
  private frames: SimulationFrame[] = [];
  private events: CoinSimulationEvent[] = [];
  private duration = 0;
  private elapsed = 0;
  private nextEventIdx = 0;
  private active = false;
  private simulationId: string | null = null;
  private droppedCoinId: string | null = null;
  private hasLanded = false;
  private hasCollected = false;

  public loadSimulation(
    simulationId: string,
    frames: SimulationFrame[],
    events: CoinSimulationEvent[],
    droppedCoinId: string | null,
  ): void {
    this.simulationId = simulationId;
    this.frames = frames;
    this.events = [...events].sort((a, b) => a.time - b.time);
    this.duration = frames.length > 0 ? frames[frames.length - 1].time : 0;
    this.elapsed = 0;
    this.nextEventIdx = 0;
    this.active = frames.length > 1;
    this.droppedCoinId = droppedCoinId;
    this.hasLanded = false;
    this.hasCollected = false;
  }

  public getSimulationId(): string | null {
    return this.simulationId;
  }

  public isActive(): boolean {
    return this.active;
  }

  public reset(): void {
    this.active = false;
    this.elapsed = 0;
    this.nextEventIdx = 0;
    this.frames = [];
    this.events = [];
    this.simulationId = null;
  }

  public step(dt: number): InterpolatedPlaybackState | null {
    if (!this.active || this.frames.length === 0) return null;

    this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, dt));

    // Collect all events up to current elapsed timestamp
    const firedEvents: CoinSimulationEvent[] = [];
    while (
      this.nextEventIdx < this.events.length &&
      this.events[this.nextEventIdx].time <= this.elapsed + 0.001
    ) {
      const ev = this.events[this.nextEventIdx];
      firedEvents.push(ev);
      if (ev.type === 'shelf_land') this.hasLanded = true;
      if (ev.type === 'pit_collect') this.hasCollected = true;
      this.nextEventIdx += 1;
    }

    // Binary search surrounding frames for O(log N) lookup
    let lo = 0;
    let hi = this.frames.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.frames[mid].time <= this.elapsed) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const f0 = this.frames[lo];
    const f1 = this.frames[hi];
    const span = Math.max(1e-6, f1.time - f0.time);
    const alpha = Math.max(0, Math.min(1, (this.elapsed - f0.time) / span));

    const pusherZ = f0.pusherZ + (f1.pusherZ - f0.pusherZ) * alpha;
    const pusherPhase = f0.pusherPhase + (f1.pusherPhase - f0.pusherPhase) * alpha;

    // Interpolate coins by matching index (same coin array order within a simulation)
    const coins: CoinFrameSnapshot[] = new Array(f0.coins.length);
    for (let i = 0; i < f0.coins.length; i++) {
      const c0 = f0.coins[i];
      const c1 = f1.coins[i] ?? c0;
      if (c0.state === 'collected' && c1.state === 'collected') {
        coins[i] = c1;
      } else {
        coins[i] = {
          coinId: c0.coinId,
          x: c0.x + (c1.x - c0.x) * alpha,
          y: c0.y + (c1.y - c0.y) * alpha,
          z: c0.z + (c1.z - c0.z) * alpha,
          rx: c0.rx + (c1.rx - c0.rx) * alpha,
          ry: c0.ry + (c1.ry - c0.ry) * alpha,
          rz: c0.rz + (c1.rz - c0.rz) * alpha,
          state: alpha > 0.5 ? c1.state : c0.state,
        };
      }
    }

    const isComplete = this.elapsed >= this.duration - 1e-4;
    if (isComplete) {
      this.active = false;
    }

    // Derive semantic animation phase for camera & broadcast overlays
    let phase: AnimationPhase = 'pusher_sweep';
    if (isComplete) {
      phase = 'complete';
    } else if (this.elapsed < 0.14) {
      phase = 'release';
    } else if (!this.hasLanded) {
      phase = 'upper_descent';
    } else if (this.hasCollected && this.elapsed > this.duration - 0.65) {
      phase = 'score_reveal';
    } else if (
      this.hasCollected ||
      coins.some((c) => c.state === 'tipping' || c.state === 'pit_falling')
    ) {
      phase = 'pit_cascade';
    } else if (this.elapsed < 1.55) {
      phase = 'shelf_impact';
    } else {
      phase = 'pusher_sweep';
    }

    return {
      time: this.elapsed,
      progress: this.duration > 0 ? this.elapsed / this.duration : 1,
      pusherZ,
      pusherPhase,
      pusherDirection: f1.pusherDirection,
      coins,
      phase,
      firedEvents,
      isComplete,
    };
  }

  public getDroppedCoinId(): string | null {
    return this.droppedCoinId;
  }
}
