import { Emitter } from '../emitter';
import { createDefaultWinnerMetadata } from '../config';
import { SoundEngine } from '../audio/SoundEngine';
import { CelebrationEffects } from '../celebration/CelebrationEffects';
import { PointerPhysics } from '../physics/PointerPhysics';
import { RotationPhysics } from '../physics/RotationPhysics';
import { LEDAnimator } from '../visuals/LEDAnimator';
import {
  BroadcastSettings,
  SpinMode,
  SpinOptions,
  SpinResult,
  WheelState,
  WinnerMetadata,
} from '../types';

export interface ControllerEvents {
  spinStart: (payload: { targetIndex: number; mode: SpinMode }) => void;
  pegHit: (payload: { angularVelocity: number; pointerIndex: number }) => void;
  spinComplete: (result: SpinResult) => void;
  stateChange: (state: WheelState, mode: SpinMode) => void;
  settingsChange: (settings: BroadcastSettings) => void;
  error: (message: string) => void;
}

interface ActiveSpin {
  targetIndex: number;
  mode: SpinMode;
  winner: WinnerMetadata;
  rotations: number;
  durationSeconds: number;
  sliceOffsetRatio: number;
  resolve: (result: SpinResult) => void;
}

/**
 * Deterministic Winner Controller.
 * Strictly validates externally supplied target slice indices and orchestrates
 * RotationPhysics, PointerPhysics, LEDAnimator, SoundEngine, and CelebrationEffects.
 * Never determines winners internally and never falls back to Math.random().
 */
export class WinnerController extends Emitter<ControllerEvents> {
  public readonly rotation: RotationPhysics;
  public readonly pointer: PointerPhysics;
  public readonly leds: LEDAnimator;
  public readonly sound: SoundEngine;
  public readonly celebration: CelebrationEffects;

  private state: WheelState = 'idle';
  private mode: SpinMode = 'warmup';
  private settings: BroadcastSettings;
  private activeSpin: ActiveSpin | null = null;
  private lastSpinRequest: { targetIndex: number; options: SpinOptions } | null = null;
  private winningIndex: number | null = null;

  constructor(
    rotation: RotationPhysics,
    pointer: PointerPhysics,
    leds: LEDAnimator,
    sound: SoundEngine,
    celebration: CelebrationEffects,
    initialSettings: BroadcastSettings
  ) {
    super();
    this.rotation = rotation;
    this.pointer = pointer;
    this.leds = leds;
    this.sound = sound;
    this.celebration = celebration;
    this.settings = { ...initialSettings };
    this.sound.setMuted(this.settings.muted);
  }

  /**
   * Deterministic primary API: validates `targetIndex` (0..23), spins through
   * smooth acceleration + quintic deceleration, simulates peg impacts, stops
   * accurately inside `targetIndex`, and triggers the winner celebration.
   */
  public spinToSliceIndex(targetIndex: number, options: SpinOptions = {}): Promise<SpinResult> {
    // Strict validation — never silently replace an invalid index with a random result
    try {
      RotationPhysics.validateTargetIndex(targetIndex);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid targetIndex.';
      this.emit('error', message);
      return Promise.reject(err);
    }

    if (this.state === 'spinning') {
      const msg = 'Wheel is already spinning. Wait for the active spin to complete.';
      this.emit('error', msg);
      return Promise.reject(new Error(msg));
    }

    this.sound.unlock();
    this.celebration.hide();

    const mode: SpinMode = options.mode ?? 'warmup';
    const winner: WinnerMetadata =
      options.winner ?? createDefaultWinnerMetadata(targetIndex, mode);
    const rotations = options.rotations ?? (this.settings.reducedMotion ? 3 : 7);
    const durationSeconds = options.durationSeconds ?? (this.settings.reducedMotion ? 3.2 : 7.2);
    const sliceOffsetRatio = options.sliceOffsetRatio ?? 0;

    this.lastSpinRequest = {
      targetIndex,
      options: {
        mode,
        winner,
        rotations,
        durationSeconds,
        sliceOffsetRatio,
      },
    };

    this.mode = mode;
    this.state = 'spinning';
    this.winningIndex = null;
    this.sound.setMusicDucked(true);
    this.emit('stateChange', this.state, this.mode);
    this.emit('spinStart', { targetIndex, mode });

    this.rotation.startSpin(targetIndex, rotations, durationSeconds, sliceOffsetRatio);

    return new Promise<SpinResult>((resolve) => {
      this.activeSpin = {
        targetIndex,
        mode,
        winner,
        rotations,
        durationSeconds,
        sliceOffsetRatio,
        resolve,
      };
    });
  }

  /**
   * Replays the exact same deterministic spin and supplied winner metadata.
   */
  public replayLastSpin(): Promise<SpinResult | null> {
    if (!this.lastSpinRequest || this.state === 'spinning') {
      return Promise.resolve(null);
    }
    return this.spinToSliceIndex(this.lastSpinRequest.targetIndex, this.lastSpinRequest.options);
  }

  public dismissCelebration(): void {
    this.celebration.hide();
    if (this.state === 'celebrating') {
      this.state = 'idle';
      this.sound.setMusicDucked(false);
      this.emit('stateChange', this.state, this.mode);
    }
  }

  public setSettings(partial: Partial<BroadcastSettings>): void {
    this.settings = {
      ...this.settings,
      ...partial,
    };
    this.sound.setMuted(this.settings.muted);
    this.emit('settingsChange', { ...this.settings });
  }

  public getSettings(): BroadcastSettings {
    return { ...this.settings };
  }

  public getState(): WheelState {
    return this.state;
  }

  public getMode(): SpinMode {
    return this.mode;
  }

  public getWinningIndex(): number | null {
    return this.winningIndex;
  }

  public getTargetIndex(): number | null {
    return this.activeSpin ? this.activeSpin.targetIndex : this.winningIndex;
  }

  /**
   * Fixed/variable simulation tick used by both requestAnimationFrame and window.game.sim().
   */
  public step(dt: number): void {
    const rotStep = this.rotation.step(dt);

    if (rotStep.pegsCrossed > 0) {
      this.pointer.onPegHit(rotStep.angularVelocity);
      this.sound.playPegImpact(rotStep.angularVelocity);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(8);
        } catch {
          // Ignore unsupported haptic environments
        }
      }
      this.emit('pegHit', {
        angularVelocity: rotStep.angularVelocity,
        pointerIndex: this.rotation.getSliceIndexAtPointer(),
      });
    }

    this.pointer.step(dt, this.settings.reducedMotion);
    this.leds.update(dt, rotStep.angularVelocity, this.state, this.settings.reducedMotion);
    this.celebration.updateAndRender(dt, this.settings.reducedMotion);

    if (rotStep.completed && this.activeSpin) {
      const finished = this.activeSpin;
      this.activeSpin = null;

      const landedIndex = this.rotation.getSliceIndexAtPointer();
      this.winningIndex = landedIndex;
      this.state = 'celebrating';
      this.sound.setMusicDucked(false);
      this.sound.playWinnerFanfare();

      const result: SpinResult = {
        targetIndex: finished.targetIndex,
        landedIndex,
        mode: finished.mode,
        winner: finished.winner,
        finalAngleRadians: rotStep.angle,
      };

      this.celebration.show(result, this.settings);
      this.emit('stateChange', this.state, this.mode);
      this.emit('spinComplete', result);
      finished.resolve(result);
    }
  }
}
