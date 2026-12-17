'use client';

import * as THREE from 'three';
import type { AnimationPhase, BroadcastCameraShot, CameraPresetId } from '@/lib/games/coin-pusher/types';

export interface CameraPresetDefinition {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface BroadcastShotDefinition {
  id: BroadcastCameraShot;
  label: string;
  shortLabel: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: CameraPresetDefinition[] = [
  {
    id: 'auto',
    label: 'Auto Cinematic Follow',
    shortLabel: 'Auto',
    position: [0, 3.85, 8.65],
    target: [0, 3.05, 0.0],
    fov: 44,
  },
  {
    id: 'studio',
    label: 'Full Studio Establishing',
    shortLabel: 'Studio',
    position: [0.4, 4.45, 11.4],
    target: [0, 3.0, 0.15],
    fov: 45,
  },
  {
    id: 'front',
    label: 'Front Machine View',
    shortLabel: 'Front',
    position: [0, 3.85, 8.6],
    target: [0, 3.05, 0.0],
    fov: 44,
  },
  {
    id: 'upper_drop',
    label: 'Upper Coin-Drop Close-Up',
    shortLabel: 'Upper',
    position: [0, 4.45, 3.85],
    target: [0, 4.15, -1.0],
    fov: 40,
  },
  {
    id: 'pegboard',
    label: 'Pegboard Travel View',
    shortLabel: 'Pegboard',
    position: [1.35, 3.9, 3.4],
    target: [0, 3.45, -1.05],
    fov: 42,
  },
  {
    id: 'playfield',
    label: 'Lower Playfield Close-Up',
    shortLabel: 'Playfield',
    position: [0, 3.35, 3.95],
    target: [0, 1.75, 0.55],
    fov: 40,
  },
  {
    id: 'accumulation',
    label: 'Coin Accumulation View',
    shortLabel: 'Coins',
    position: [-2.15, 2.85, 3.35],
    target: [0, 1.78, 0.72],
    fov: 38,
  },
  {
    id: 'pusher',
    label: 'Pusher Movement Close-Up',
    shortLabel: 'Pusher',
    position: [2.45, 2.75, 2.55],
    target: [0, 1.85, -0.05],
    fov: 38,
  },
  {
    id: 'pit',
    label: 'Front Collection Pit',
    shortLabel: 'Pit',
    position: [0, 2.38, 4.15],
    target: [0, 1.38, 1.55],
    fov: 40,
  },
  {
    id: 'collection',
    label: 'Coin Collection Close-Up',
    shortLabel: 'Cascade',
    position: [1.55, 2.18, 3.65],
    target: [0, 1.35, 1.48],
    fov: 36,
  },
  {
    id: 'score',
    label: 'Final Score Presentation',
    shortLabel: 'Score',
    position: [-1.45, 3.85, 8.8],
    target: [0, 2.5, 0.25],
    fov: 43,
  },
];

export const BROADCAST_SHOTS: BroadcastShotDefinition[] = [
  ...CAMERA_PRESETS,
  {
    id: 'active_podium',
    label: 'Active Player Podium',
    shortLabel: 'Podium',
    position: [-2.15, 2.35, 4.65],
    target: [-4.15, 1.18, 1.55],
    fov: 38,
  },
  {
    id: 'buzzer_closeup',
    label: 'Podium Buzzer Close-Up',
    shortLabel: 'Buzzer',
    position: [-2.85, 2.15, 3.25],
    target: [-4.12, 1.48, 1.65],
    fov: 34,
  },
  {
    id: 'edge_approach',
    label: 'Coins Approaching Collection Edge',
    shortLabel: 'Edge',
    position: [0.95, 2.35, 3.25],
    target: [0, 1.68, 1.24],
    fov: 34,
  },
  {
    id: 'winner_reveal',
    label: 'Final Winner Presentation',
    shortLabel: 'Winner',
    position: [0.85, 4.15, 10.9],
    target: [0, 2.85, 0.3],
    fov: 45,
  },
];

const BROADCAST_SHOT_MAP = new Map<BroadcastCameraShot, BroadcastShotDefinition>(
  BROADCAST_SHOTS.map((p) => [p.id, p]),
);

/**
 * Multi-angle cinematic camera rig with exponential damping, responsive
 * mobile/desktop framing, title-screen live studio orbit, automatic drop-phase
 * tracking, broadcast director shots, and decaying trauma micro-shake.
 */
export class DropZoneCameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private preset: BroadcastCameraShot = 'auto';
  private focusPlayerIndex = 0;
  private isTitleScreen = true;
  private trauma = 0;

  // Scratch vectors (zero GC in render loop)
  private readonly desiredPos = new THREE.Vector3(0.4, 4.35, 10.6);
  private readonly desiredTarget = new THREE.Vector3(0, 2.6, 0.2);
  private readonly currentTarget = new THREE.Vector3(0, 2.6, 0.2);
  private readonly shakeOffset = new THREE.Vector3();
  private desiredFov = 44;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.1, 80);
    this.camera.position.set(2.4, 4.3, 10.2);
    this.camera.lookAt(this.currentTarget);
  }

  public setTitleMode(isTitle: boolean): void {
    this.isTitleScreen = isTitle;
  }

  public setPreset(preset: BroadcastCameraShot, focusPlayerIndex?: number): void {
    this.preset = preset;
    if (focusPlayerIndex !== undefined) {
      this.focusPlayerIndex = focusPlayerIndex;
    }
  }

  public getPreset(): BroadcastCameraShot {
    return this.preset;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public resize(width: number, height: number): void {
    const safeH = Math.max(1, height);
    this.camera.aspect = width / safeH;
    this.camera.updateProjectionMatrix();
  }

  public update(
    dt: number,
    elapsed: number,
    phase: AnimationPhase,
    trackedCoinPos: { x: number; y: number; z: number } | null,
    reducedMotion: boolean,
  ): void {
    const isPortrait = this.camera.aspect < 0.85;
    const portraitDistScale = isPortrait ? 1.66 : this.camera.aspect < 1.2 ? 1.18 : 1.0;

    if (this.isTitleScreen) {
      // Live TV studio sweeping orbit camera framing the illuminated cabinet right-of-center
      // so the Title Lockup sits comfortably over calm left-side negative space with full marquee headroom
      const sweep = reducedMotion ? 0.12 : Math.sin(elapsed * 0.24) * 0.38;
      const orbitDist = 10.6 * portraitDistScale;
      const xOffset = isPortrait ? 0 : -1.25;
      this.desiredPos.set(
        Math.sin(sweep) * orbitDist + xOffset,
        4.15 + (reducedMotion ? 0 : Math.sin(elapsed * 0.35) * 0.2),
        Math.cos(sweep) * orbitDist,
      );
      this.desiredTarget.set(isPortrait ? 0 : -0.78, 3.12, 0.0);
      this.desiredFov = isPortrait ? 52 : 44;
    } else if (this.preset !== 'auto') {
      const def = BROADCAST_SHOT_MAP.get(this.preset) ?? BROADCAST_SHOT_MAP.get('front')!;
      // Mirror X automatically when framing player #2 / #4 on the right flanking podium
      const mirrorPodium =
        (this.preset === 'active_podium' || this.preset === 'buzzer_closeup') &&
        this.focusPlayerIndex % 2 === 1;
      const xSign = mirrorPodium ? -1 : 1;
      this.desiredPos.set(
        def.position[0] * xSign * (isPortrait ? 0.85 : 1),
        def.position[1],
        def.position[2] * portraitDistScale,
      );
      this.desiredTarget.set(def.target[0] * xSign, def.target[1], def.target[2]);
      this.desiredFov = isPortrait ? def.fov + 8 : def.fov;
    } else {
      // Auto cinematic follow driven by drop/collection phase without losing machine context
      if ((phase === 'release' || phase === 'upper_descent') && trackedCoinPos) {
        this.desiredPos.set(
          trackedCoinPos.x * 0.28,
          Math.max(3.35, trackedCoinPos.y * 0.72 + 1.05),
          6.15 * portraitDistScale,
        );
        this.desiredTarget.set(
          trackedCoinPos.x * 0.35,
          Math.max(2.25, trackedCoinPos.y * 0.82),
          -0.65,
        );
        this.desiredFov = isPortrait ? 50 : 42;
      } else if (phase === 'shelf_impact' || phase === 'pusher_sweep') {
        this.desiredPos.set(0.15, 3.35, 5.45 * portraitDistScale);
        this.desiredTarget.set(0, 1.9, 0.45);
        this.desiredFov = isPortrait ? 49 : 41;
      } else if (phase === 'pit_cascade') {
        this.desiredPos.set(0.45, 2.65, 4.95 * portraitDistScale);
        this.desiredTarget.set(0, 1.52, 1.28);
        this.desiredFov = isPortrait ? 48 : 40;
      } else if (phase === 'score_reveal') {
        this.desiredPos.set(-0.55, 3.85, 8.6 * portraitDistScale);
        this.desiredTarget.set(0, 2.85, 0.2);
        this.desiredFov = isPortrait ? 50 : 43;
      } else {
        // Default balanced front machine + full marquee crown + flanking podiums
        this.desiredPos.set(0, 3.85, 8.65 * portraitDistScale);
        this.desiredTarget.set(0, 3.05, 0.05);
        this.desiredFov = isPortrait ? 52 : 44;
      }
    }

    // Smooth exponential damping
    const dampK = reducedMotion ? 10 : 4.2;
    const alpha = 1 - Math.exp(-dampK * dt);
    this.camera.position.lerp(this.desiredPos, alpha);
    this.currentTarget.lerp(this.desiredTarget, alpha);

    if (Math.abs(this.camera.fov - this.desiredFov) > 0.05) {
      this.camera.fov += (this.desiredFov - this.camera.fov) * alpha;
      this.camera.updateProjectionMatrix();
    }

    // Decaying trauma^2 camera micro-shake on heavy pit cascades
    if (this.trauma > 0.001 && !reducedMotion) {
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
      const mag = this.trauma * this.trauma * 0.075;
      this.shakeOffset.set(
        Math.sin(elapsed * 43) * mag,
        Math.cos(elapsed * 37) * mag * 0.8,
        0,
      );
      this.camera.position.add(this.shakeOffset);
      this.camera.lookAt(this.currentTarget);
      this.camera.position.sub(this.shakeOffset);
    } else {
      this.camera.lookAt(this.currentTarget);
    }
  }
}
