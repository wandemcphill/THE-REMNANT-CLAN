/**
 * TRC ARENA — PENALTY CLASH
 * Top-Level 3D Broadcast Engine Controller
 * Manages WebGL loop, software-GL fenceSync frame pacing, 9-zone pointer raycasting,
 * ResizeObserver responsiveness, privacy data sanitization, and deterministic updates.
 */

import * as THREE from 'three';
import {
  canParticipantSelectTarget,
  isValidPenaltyZone,
  sanitizePublicPenaltyData,
  type MatchPhase,
  type PenaltyClashData,
  type PenaltyZone,
} from '../types';
import { buildPenaltyClashScene, type BuiltPenaltyScene } from './SceneBuilder';
import { AnimationController, type EngineSnapshot } from './AnimationController';
import { PenaltyAudioEngine } from '../audio/PenaltyAudioEngine';

export interface EngineCallbacks {
  onTargetSelect?: (zone: PenaltyZone) => void;
  onPhaseChange?: (phase: MatchPhase) => void;
  onStatusTick?: (snapshot: EngineSnapshot) => void;
  onFatalError?: (error: Error) => void;
}

export class PenaltyClashEngine {
  private readonly container: HTMLElement;
  private readonly built: BuiltPenaltyScene;
  private readonly animator: AnimationController;
  public readonly audio: PenaltyAudioEngine;
  private readonly callbacks: EngineCallbacks;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly resizeObserver: ResizeObserver | null;

  private currentData: PenaltyClashData;
  private rafId: number | null = null;
  private timerId: number | null = null;
  private lastTimestamp = 0;
  private paused = false;
  private failed = false;
  private lastStatusEmit = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialData: PenaltyClashData,
    options: { lowData: boolean; muted: boolean; showTitleScreen: boolean },
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.currentData = sanitizePublicPenaltyData(initialData);
    this.callbacks = callbacks;
    this.audio = new PenaltyAudioEngine(options.muted);

    this.built = buildPenaltyClashScene(container, this.currentData, options.lowData);
    this.animator = new AnimationController({
      goal: this.built.goal,
      pitch: this.built.pitch,
      stadium: this.built.stadium,
      crowd: this.built.crowd,
      lighting: this.built.lighting,
      ball: this.built.ball,
      camera: this.built.camera,
      shooter: this.built.shooter,
      goalkeeper: this.built.goalkeeper,
      trophyCeremony: this.built.trophyCeremony,
      audio: this.audio,
      onPhaseChange: callbacks.onPhaseChange,
    });

    this.animator.setShowTitleMode(options.showTitleScreen);
    this.animator.syncData(this.currentData);

    // Bind pointer events for 3D raycast selection on the 9-zone goal grid
    const dom = this.built.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('webglcontextlost', this.handleContextLost);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        this.built.resize(entry.contentRect.width, entry.contentRect.height);
      });
      this.resizeObserver.observe(container);
    } else {
      // Older embedded/mobile browsers can still keep the field responsive via window resize.
      this.resizeObserver = null;
      window.addEventListener('resize', this.handleWindowResize);
      this.handleWindowResize();
    }

    this.lastTimestamp = performance.now();
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.scheduleNextFrame();
  }

  public updateData(rawData: PenaltyClashData, showTitleScreen: boolean): void {
    this.currentData = sanitizePublicPenaltyData(rawData);
    this.animator.setShowTitleMode(showTitleScreen);
    this.animator.syncData(this.currentData);
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  private getRaycastZone(clientX: number, clientY: number): PenaltyZone | null {
    if (!canParticipantSelectTarget(this.currentData) || this.animator.getPhase() === 'title') {
      return null;
    }
    const rect = this.built.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.built.camera.camera);

    const hits = this.raycaster.intersectObjects(this.built.goal.targetHitMeshes, false);
    if (hits.length === 0) return null;
    const candidate = hits[0].object.userData.penaltyZone;
    return isValidPenaltyZone(candidate) ? candidate : null;
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const zone = this.getRaycastZone(e.clientX, e.clientY);
    this.animator.setHoveredZone(zone);
    this.built.renderer.domElement.style.cursor = zone !== null ? 'crosshair' : 'default';
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    const zone = this.getRaycastZone(e.clientX, e.clientY);
    if (zone !== null) {
      this.audio.playTargetSelect();
      this.callbacks.onTargetSelect?.(zone);
    }
  };

  private readonly handlePointerLeave = (): void => {
    this.animator.setHoveredZone(null);
    this.built.renderer.domElement.style.cursor = 'default';
  };

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.fail(new Error('The stadium graphics context was lost. Retry the 3D scene to continue.'));
  };

  private fail(error: unknown): void {
    if (this.disposed || this.failed) return;
    this.failed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.timerId !== null) clearTimeout(this.timerId);
    this.rafId = null;
    this.timerId = null;
    const safeError = error instanceof Error ? error : new Error('The 3D stadium stopped unexpectedly.');
    console.error('[PenaltyClash] 3D scene stopped:', safeError);
    this.callbacks.onFatalError?.(safeError);
  }

  private readonly handleWindowResize = (): void => {
    if (this.disposed || this.failed) return;
    this.built.resize(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
  };

  /** A hidden tab renders nothing: stop the loop (and its software-GL timers) and resume cleanly when visible. */
  private readonly handleVisibility = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      if (this.timerId !== null) clearTimeout(this.timerId);
      this.rafId = null;
      this.timerId = null;
      this.paused = true;
      return;
    }
    if (!this.paused) return;
    this.paused = false;
    this.lastTimestamp = performance.now(); // no huge dt jump after a long background period
    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed || this.paused || this.failed) return;
    try {
      if (this.built.isSoftwareGl) {
        // Software-GL friendly pacing so main thread stays responsive for clicks and headless inspection.
        this.afterSoftwareDraw(() => {
          if (this.disposed || this.paused || this.failed) return;
          this.timerId = window.setTimeout(() => {
            if (!this.disposed && !this.paused && !this.failed) {
              this.rafId = requestAnimationFrame(this.tick);
            }
          }, 72);
        });
      } else {
        this.rafId = requestAnimationFrame(this.tick);
      }
    } catch (error) {
      this.fail(error);
    }
  }

  private afterSoftwareDraw(cb: () => void): void {
    try {
      const gl = this.built.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          const poll = () => {
            if (this.disposed || this.failed) {
              try { gl.deleteSync(sync); } catch { /* context may already be lost */ }
              return;
            }
            try {
              const status = gl.clientWaitSync(sync, 0, 0);
              if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
                gl.deleteSync(sync);
                cb();
              } else {
                window.setTimeout(poll, 16);
              }
            } catch (error) {
              try { gl.deleteSync(sync); } catch { /* context may already be lost */ }
              this.fail(error);
            }
          };
          window.setTimeout(poll, 8);
          return;
        }
      }
      cb();
    } catch (error) {
      this.fail(error);
    }
  }

  private readonly tick = (now: number): void => {
    if (this.disposed || this.failed) return;
    try {
      const maxStep = this.built.isSoftwareGl ? 0.25 : 0.05;
      const dt = Math.min(maxStep, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;

      const snapshot = this.animator.update(dt, this.currentData);
      this.built.renderFrame();

      if (now - this.lastStatusEmit >= 200) {
        this.lastStatusEmit = now;
        this.callbacks.onStatusTick?.(snapshot);
      }

      this.scheduleNextFrame();
    } catch (error) {
      this.fail(error);
    }
  };

  public dispose(): void {
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.handleVisibility);
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.timerId !== null) clearTimeout(this.timerId);

    const dom = this.built.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    if (this.resizeObserver) this.resizeObserver.disconnect();
    else window.removeEventListener('resize', this.handleWindowResize);
    this.audio.dispose();
    this.built.dispose();
  }
}
