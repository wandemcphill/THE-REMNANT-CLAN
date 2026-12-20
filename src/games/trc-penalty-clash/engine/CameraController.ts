/**
 * TRC ARENA — PENALTY CLASH
 * 12-Preset Cinematic Broadcast Camera Controller
 * Supports Establishing, Penalty Broadcast, Shooter Closeup, Goalkeeper Closeup,
 * Behind Shooter, Goalkeeper View, Ball Tracking, Goal Impact, Save Impact,
 * Slow-Motion Replay, Result Presentation, and Trophy Ceremony cameras.
 */

import * as THREE from 'three';
import type { AuthorisedRevealPayload, CameraPresetId, MatchPhase, ParticipantRole } from '../types';

export class CameraController {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly desiredPos = new THREE.Vector3(0, 2.65, 20.6);
  private readonly desiredLook = new THREE.Vector3(0, 3.0, 0.5);
  private readonly currentLook = new THREE.Vector3(0, 3.0, 0.5);
  private desiredFov = 48;

  private activePreset: CameraPresetId = 'wide_establishing';
  private userOverridePreset: CameraPresetId | null = null;
  private shakeIntensity = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.2, 340);
    this.camera.position.copy(this.desiredPos);
    this.camera.lookAt(this.desiredLook);
  }

  public setAspect(width: number, height: number): void {
    if (height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public getActivePreset(): CameraPresetId {
    return this.activePreset;
  }

  public requestOverridePreset(preset: CameraPresetId | null): void {
    this.userOverridePreset = preset;
    if (preset) this.activePreset = preset;
  }

  public triggerImpactShake(intensity = 0.22): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  public update(params: {
    dt: number;
    elapsed: number;
    phase: MatchPhase;
    role: ParticipantRole;
    reveal: AuthorisedRevealPayload | null;
    revealTime: number;
    playbackRate: number;
    ballPos: THREE.Vector3;
    cameraVariant?: number;
  }): void {
    const { dt, elapsed, phase, role, reveal, revealTime, playbackRate, ballPos } = params;
    const variant = ((Math.trunc(params.cameraVariant ?? 0) % 3) + 3) % 3;
    const isPortrait = this.camera.aspect < 0.85;

    let chosenPreset: CameraPresetId;
    if (phase === 'trophy_ceremony') {
      chosenPreset = 'trophy_ceremony';
    } else if (this.userOverridePreset) {
      chosenPreset = this.userOverridePreset;
    } else if (phase === 'title') {
      chosenPreset = 'wide_establishing';
    } else if (phase === 'team_intro') {
      chosenPreset = 'main_broadcast';
    } else if (phase === 'selection') {
      chosenPreset =
        variant === 2
          ? 'main_broadcast'
          : variant === 1
            ? role === 'goalkeeper' ? 'goalkeeper_closeup' : 'shooter_closeup'
            : role === 'goalkeeper' ? 'goalkeeper_view' : 'behind_shooter';
    } else if (phase === 'locked_waiting') {
      chosenPreset = 'main_broadcast';
    } else if (phase === 'reveal_approach') {
      chosenPreset =
        variant === 2
          ? 'main_broadcast'
          : variant === 1
            ? 'goalkeeper_closeup'
            : revealTime < 0.5 ? 'shooter_closeup' : 'behind_shooter';
    } else if (phase === 'reveal_flight') {
      chosenPreset =
        playbackRate < 0.85
          ? 'slow_motion_replay'
          : variant === 1 ? 'main_broadcast' : variant === 2 ? 'slow_motion_replay' : 'ball_tracking';
    } else if (phase === 'reveal_impact') {
      if (playbackRate < 0.85) chosenPreset = 'slow_motion_replay';
      else if (variant === 2) chosenPreset = 'main_broadcast';
      else if (variant === 1) chosenPreset = reveal?.officialOutcome === 'SAVE' ? 'impact_closeup' : 'save_impact';
      else chosenPreset = reveal?.officialOutcome === 'SAVE' ? 'save_impact' : 'impact_closeup';
    } else {
      chosenPreset = variant === 1 ? 'main_broadcast' : 'result_presentation';
    }

    this.activePreset = chosenPreset;
    this.computePresetPose(chosenPreset, elapsed, ballPos, reveal, isPortrait, variant);

    const damp =
      chosenPreset === 'ball_tracking' || chosenPreset === 'impact_closeup' || chosenPreset === 'save_impact'
        ? 8.5
        : chosenPreset === 'shooter_closeup' || chosenPreset === 'goalkeeper_closeup'
          ? 12.0
          : 4.4;
    const alpha = 1 - Math.exp(-damp * Math.max(0.001, dt));
    this.camera.position.lerp(this.desiredPos, alpha);
    this.currentLook.lerp(this.desiredLook, alpha);

    if (this.shakeIntensity > 0.002) {
      this.camera.position.x += Math.sin(elapsed * 58) * this.shakeIntensity;
      this.camera.position.y += Math.cos(elapsed * 47) * this.shakeIntensity * 0.7;
      this.shakeIntensity *= Math.exp(-9.0 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    if (Math.abs(this.camera.fov - this.desiredFov) > 0.05) {
      this.camera.fov += (this.desiredFov - this.camera.fov) * alpha;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.currentLook);
  }

  private computePresetPose(
    preset: CameraPresetId,
    elapsed: number,
    ballPos: THREE.Vector3,
    reveal: AuthorisedRevealPayload | null,
    isPortrait = false,
    cameraVariant = 0,
  ): void {
    const portraitZBoost = isPortrait ? 4.4 : 0;
    const portraitFovBoost = isPortrait ? 10 : 0;

    switch (preset) {
      case 'wide_establishing': {
        const orbitX = Math.sin(elapsed * 0.22) * 4.8;
        const orbitY = 2.65 + Math.cos(elapsed * 0.16) * 0.3;
        this.desiredPos.set(orbitX, orbitY, 20.6 + portraitZBoost);
        this.desiredLook.set(0, 3.0, 0.5);
        this.desiredFov = 48 + portraitFovBoost;
        break;
      }

      case 'main_broadcast': {
        const side = cameraVariant === 1 ? -1 : 1;
        this.desiredPos.set(side * (4.6 + Math.sin(elapsed * 0.35) * 0.35), 3.2, 18.6 + portraitZBoost);
        this.desiredLook.set(0, 1.85, 2.0);
        this.desiredFov = 45 + portraitFovBoost;
        break;
      }

      case 'behind_shooter': {
        this.desiredPos.set(Math.sin(elapsed * 0.4) * 0.16, 2.35, 18.8 + portraitZBoost);
        this.desiredLook.set(0, 1.85, 0.2);
        this.desiredFov = 46 + portraitFovBoost;
        break;
      }

      case 'goalkeeper_view': {
        // True keeper POV: behind the goal line looking out toward the penalty spot.
        this.desiredPos.set(0.0, 2.55, -3.35 - (isPortrait ? 0.4 : 0));
        this.desiredLook.set(0, 1.45, 9.2);
        this.desiredFov = 49 + portraitFovBoost;
        break;
      }

      case 'goalkeeper_closeup': {
        this.desiredPos.set(0.65, 1.48, 4.35 + portraitZBoost * 0.35);
        this.desiredLook.set(-0.55, 1.05, 0.36);
        this.desiredFov = 38 + portraitFovBoost * 0.6;
        break;
      }

      case 'shooter_closeup': {
        // Shooter stands near (-1.35, 0, 14.7) facing -Z; looking toward +Z puts -X on screen RIGHT!
        this.desiredPos.set(-1.75, 1.38, 10.1 + portraitZBoost * 0.35);
        this.desiredLook.set(-0.98, 1.0, 14.7);
        this.desiredFov = 39 + portraitFovBoost * 0.6;
        break;
      }

      case 'ball_tracking': {
        const trackX = THREE.MathUtils.clamp(ballPos.x * 0.65 + 1.4, -4.5, 4.5);
        const trackZ = THREE.MathUtils.clamp(ballPos.z + 6.4, 5.8, 16.0) + portraitZBoost * 0.5;
        this.desiredPos.set(trackX, 2.35, trackZ);
        this.desiredLook.set(ballPos.x * 0.72, Math.max(1.0, ballPos.y * 0.85), Math.min(ballPos.z, 1.0));
        this.desiredFov = 42 + portraitFovBoost * 0.7;
        break;
      }

      case 'impact_closeup': {
        const ix = reveal?.impact.position.x ?? 0;
        const iy = reveal?.impact.position.y ?? 1.2;
        const sideSign = ix >= 0 ? -1 : 1;
        this.desiredPos.set(sideSign * 4.2, 2.05, 6.2 + portraitZBoost * 0.45);
        this.desiredLook.set(ix * 0.55, Math.max(0.85, iy * 0.85), -0.35);
        this.desiredFov = 40 + portraitFovBoost * 0.6;
        break;
      }

      case 'save_impact': {
        const ix = reveal?.impact.position.x ?? 0;
        const iy = reveal?.impact.position.y ?? 1.2;
        const sideSign = ix >= 0 ? 1 : -1;
        this.desiredPos.set(sideSign * 3.8, 1.75, 5.4 + portraitZBoost * 0.45);
        this.desiredLook.set(ix * 0.5, Math.max(0.8, iy * 0.85), 0.35);
        this.desiredFov = 39 + portraitFovBoost * 0.6;
        break;
      }

      case 'slow_motion_replay': {
        const sweep = Math.sin(elapsed * 0.55) * 2.2;
        this.desiredPos.set(-5.6 + sweep, 2.2, 6.6 + portraitZBoost * 0.45);
        this.desiredLook.set(ballPos.x * 0.55, Math.max(0.95, ballPos.y * 0.8), Math.max(-0.9, ballPos.z * 0.55));
        this.desiredFov = 38 + portraitFovBoost * 0.6;
        break;
      }

      case 'result_presentation': {
        const isGoal = reveal?.officialOutcome === 'GOAL';
        const orbit = Math.sin(elapsed * 0.35) * 1.6;
        const side = cameraVariant === 2 ? 1 : isGoal ? -1 : 1;
        this.desiredPos.set(side * 4.3 + orbit, 2.85, 11.4 + portraitZBoost * 0.6);
        this.desiredLook.set(0, 1.35, isGoal ? 1.8 : 0.8);
        this.desiredFov = 43 + portraitFovBoost * 0.8;
        break;
      }

      case 'trophy_ceremony': {
        const orbit = Math.sin(elapsed * 0.42) * 2.1;
        this.desiredPos.set(orbit, 2.05, 12.1 + portraitZBoost * 0.5);
        this.desiredLook.set(0, 1.48, 7.8);
        this.desiredFov = 40 + portraitFovBoost * 0.6;
        break;
      }
    }
  }
}
