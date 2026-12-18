'use client';

import type {
  AnimationPhase,
  CoinSimulationEvent,
  DropZoneVisualData,
  PusherState,
} from '@/lib/games/coin-pusher/types';
import { PusherController, TurnAnimationController } from '@/lib/games/coin-pusher/engine';

export interface CoinPhysicsTickOutput {
  pusherZ: number;
  pusherDirection: PusherState['direction'];
  pusherRunning: boolean;
  animationPhase: AnimationPhase;
  trackedCoinPos: { x: number; y: number; z: number } | null;
  firedEvents: CoinSimulationEvent[];
  completedSimulationId: string | null;
  frameCoins:
    | Array<{
        coinId: string;
        x: number;
        y: number;
        z: number;
        rx: number;
        ry: number;
        rz: number;
        state: string;
      }>
    | null;
}

/**
 * Coordinates continuous idle pusher cycling and authoritative deterministic
 * turn simulation playback inside the 3D scene loop.
 */
export class CoinPhysicsVisualBridge {
  private readonly turnAnim = new TurnAnimationController();
  private pusherController: PusherController;
  private idlePusherState: PusherState;
  private anchorPusher: PusherState;
  private anchorAtMs = 0;
  private lastLoadedSimKey = '';

  constructor(data: DropZoneVisualData) {
    this.pusherController = new PusherController(data.pusherConfig);
    this.anchorPusher = { ...data.pusherState };
    this.anchorAtMs = data.pusherAtMs ?? 0;
    this.idlePusherState = { ...data.pusherState };
  }

  public syncData(data: DropZoneVisualData): { startedNewSimulation: boolean } {
    this.pusherController = new PusherController(data.pusherConfig);
    this.anchorPusher = { ...data.pusherState };
    this.anchorAtMs = data.pusherAtMs ?? 0;
    this.idlePusherState.isRunning = data.pusherState.isRunning;

    const simKey = data.simulationId ? `${data.simulationId}:${data.replayNonce ?? 0}` : '';
    if (
      simKey &&
      simKey !== this.lastLoadedSimKey &&
      data.simulationFrames &&
      data.simulationFrames.length > 1
    ) {
      this.lastLoadedSimKey = simKey;
      const droppedCoinId = data.coinToDrop?.coinId ?? null;
      this.turnAnim.loadSimulation(
        data.simulationId!,
        data.simulationFrames,
        data.coinEvents,
        droppedCoinId,
      );
      return { startedNewSimulation: true };
    }

    if (!simKey) {
      this.lastLoadedSimKey = '';
      this.turnAnim.reset();
      this.idlePusherState = { ...data.pusherState };
    }

    return { startedNewSimulation: false };
  }

  public isAnimatingDrop(): boolean {
    return this.turnAnim.isActive();
  }

  public step(dt: number, paused: boolean): CoinPhysicsTickOutput {
    if (paused) {
      return {
        pusherZ: this.idlePusherState.zPosition,
        pusherDirection: 'paused',
        pusherRunning: false,
        animationPhase: this.turnAnim.isActive() ? 'pusher_sweep' : 'idle',
        trackedCoinPos: null,
        firedEvents: [],
        completedSimulationId: null,
        frameCoins: null,
      };
    }

    if (this.turnAnim.isActive()) {
      const playback = this.turnAnim.step(dt);
      if (playback) {
        this.idlePusherState = {
          phase: playback.pusherPhase,
          zPosition: playback.pusherZ,
          velocityZ: 0,
          direction: playback.pusherDirection,
          isRunning: this.anchorAtMs > 0 ? this.anchorPusher.isRunning : this.idlePusherState.isRunning,
        };

        const droppedId = this.turnAnim.getDroppedCoinId();
        let trackedCoinPos: { x: number; y: number; z: number } | null = null;
        if (droppedId) {
          const found = playback.coins.find((c) => c.coinId === droppedId);
          if (found) {
            trackedCoinPos = { x: found.x, y: found.y, z: found.z };
          }
        }

        return {
          pusherZ: playback.pusherZ,
          pusherDirection: playback.pusherDirection,
          pusherRunning: true,
          animationPhase: playback.phase,
          trackedCoinPos,
          firedEvents: playback.firedEvents,
          completedSimulationId: playback.isComplete ? this.turnAnim.getSimulationId() : null,
          frameCoins: playback.coins,
        };
      }
    }

    // A live table holds the committed pose. Sliding the bar alone would pass through the coin bed.
    if (this.anchorAtMs <= 0) {
      this.idlePusherState = this.pusherController.step(this.idlePusherState, dt);
    }
    return {
      pusherZ: this.idlePusherState.zPosition,
      pusherDirection: this.idlePusherState.direction,
      pusherRunning: this.idlePusherState.isRunning,
      animationPhase: 'idle',
      trackedCoinPos: null,
      firedEvents: [],
      completedSimulationId: null,
      frameCoins: null,
    };
  }
}
