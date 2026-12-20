/**
 * TRC ARENA — PENALTY CLASH
 * Goalkeeper 3D Human Character Controller
 * Uses ONLY TRC-DANFO Mixamo skinned humanoid with grounded athletic ready stance,
 * clean cohesive lateral dive, glove parry extension, landing, recovery, and live customisation.
 */

import * as THREE from 'three';
import { createFallbackFootballer, disposeFallbackFootballer } from './ProceduralFootballCharacter';
import {
  applyAppearanceToRig,
  createClonedFootballCharacter,
  onSecondaryMixamoClipsReady,
  resolveCharacterAppearance,
  type LoadedCharacterRig,
} from './CharacterLoader';
import { MixamoAnimationController } from './MixamoAnimationController';
import {
  clipPlaybackForContact,
  keeperSaveClip,
  locomotionTimeScale,
  SOCCER_CLIP_CUE,
  stepGroundSpeed,
  strafeClipForWorldX,
} from './MixamoAssetManifest';
import {
  applyProceduralBoneOffsets,
  evaluateGoalkeeperDivePose,
  evaluateGoalkeeperReadyPose,
} from './ProceduralFootballAnimations';
import type { AuthorisedRevealPayload, CharacterAppearance, PlayerIdentity } from '../types';

export class GoalkeeperCharacter {
  public readonly group = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private rig: LoadedCharacterRig | null = null;
  private anim: MixamoAnimationController | null = null;
  private unsubSecondary: (() => void) | null = null;
  private disposed = false;
  private fallback: THREE.Group | null = null;

  private appearance: CharacterAppearance;
  private appearanceKey = '';

  // Goalkeeper stands squarely on the goal line facing +Z toward the penalty spot
  private readonly startPos = new THREE.Vector3(0, 0, 0.36);
  private readonly speedSample = new THREE.Vector3();
  private idleElapsed = 0;

  constructor(identity: PlayerIdentity) {
    this.group.name = 'GoalkeeperCharacterContainer';
    this.group.position.copy(this.startPos);
    this.speedSample.copy(this.group.position);
    this.group.add(this.bodyPivot);
    this.appearance = resolveCharacterAppearance(identity, 'goalkeeper');
    this.fallback = createFallbackFootballer('goalkeeper', this.appearance);
    this.bodyPivot.add(this.fallback);
    void this.init(identity);
  }

  private async init(identity: PlayerIdentity): Promise<void> {
    try {
      const rig = await createClonedFootballCharacter('goalkeeper', identity);
      if (this.disposed) {
        for (const d of rig.disposables) d.dispose();
        return;
      }
      this.rig = rig;
      if (this.fallback) {
        this.bodyPivot.remove(this.fallback);
        disposeFallbackFootballer(this.fallback);
        this.fallback = null;
      }
      this.bodyPivot.add(rig.root);
      this.anim = new MixamoAnimationController(rig.modelRoot, rig.clips);
      this.anim.play(this.readyClip(), { fadeDuration: 0.12 });
      applyAppearanceToRig(this.rig, this.appearance, 'goalkeeper');

      this.unsubSecondary = onSecondaryMixamoClipsReady((extraClips) => {
        if (this.disposed || !this.anim) return;
        this.anim.registerClips(extraClips);
      });
    } catch (err) {
      console.error('[PenaltyClash] Goalkeeper character failed to load:', err);
    }
  }

  public syncIdentity(identity: PlayerIdentity): void {
    const next = resolveCharacterAppearance(identity, 'goalkeeper');
    const key = JSON.stringify(next);
    if (key === this.appearanceKey) return;
    this.appearanceKey = key;
    this.appearance = next;
    if (this.fallback) {
      this.bodyPivot.remove(this.fallback);
      disposeFallbackFootballer(this.fallback);
      this.fallback = createFallbackFootballer('goalkeeper', next);
      this.bodyPivot.add(this.fallback);
    }
    if (this.rig) {
      applyAppearanceToRig(this.rig, next, 'goalkeeper');
    }
  }

  /** True while either the production rig or its visible humanoid fallback is on the goal line. */
  public isLoaded(): boolean {
    return this.rig !== null || this.fallback !== null;
  }

  public reset(): void {
    this.group.position.copy(this.startPos);
    this.group.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.speedSample.copy(this.group.position);
    this.anim?.play(this.readyClip(), { fadeDuration: 0.2, timeScale: 0.9 });
  }

  private readyClip(): 'keeper_idle' | 'offensive_idle' | 'idle' {
    if (this.anim?.hasClip('keeper_idle')) return 'keeper_idle';
    if (this.anim?.hasClip('offensive_idle')) return 'offensive_idle';
    return 'idle';
  }

  private playReady(dt: number, locked: boolean): void {
    if (!this.anim) return;
    const ready = this.readyClip();
    this.anim.play(ready, { fadeDuration: 0.3, timeScale: locked ? 1 : 0.92 });
    this.anim.update(dt);
    // Keeper idle and offensive idle are already crouched. A second crouch folds the knees.
    if (this.rig && ready === 'idle') {
      applyProceduralBoneOffsets(this.rig.bones, evaluateGoalkeeperReadyPose(this.idleElapsed), locked ? 0.7 : 0.4);
    }
  }

  public updateIdle(dt: number, locked: boolean): void {
    this.idleElapsed += dt;
    // Stay on the line. Sliding the root under a planted clip is what made the feet skate.
    this.group.position.set(0, 0, this.startPos.z);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.speedSample.copy(this.group.position);
    this.playReady(dt, locked);
  }

  /**
   * The recorded dive keeps its hip travel, so the group stays on the goal line.
   * The clip is started early enough that its landing meets the ball, then held on the get-up.
   */
  private playRecordedSave(
    dt: number,
    t: number,
    impactTime: number,
    clip: 'keeper_dive_right' | 'keeper_dive_left' | 'keeper_block' | 'keeper_leap',
  ): void {
    const cue = SOCCER_CLIP_CUE[clip];
    const play = clipPlaybackForContact(cue.contactSec, impactTime);
    const clipEnd = play.startSec + cue.durationSec / play.timeScale;
    this.group.position.set(0, 0, this.startPos.z);
    this.group.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.speedSample.copy(this.group.position);
    if (!this.anim) return;
    if (t < play.startSec) {
      this.playReady(dt, true);
      return;
    }
    this.anim.play(clip, {
      fadeDuration: 0.16,
      timeScale: t < clipEnd ? play.timeScale : 0,
    });
    this.anim.update(dt);
  }

  public updateReveal(dt: number, t: number, reveal: AuthorisedRevealPayload): void {
    const contactTime = reveal.timing.approachDurationSec + reveal.timing.kickSwingDurationSec * 0.55;
    const dive = reveal.goalkeeperDive;
    const saveClip = keeperSaveClip(dive.direction, dive.height);
    if (this.anim?.hasClip(saveClip)) {
      this.playRecordedSave(dt, t, contactTime + reveal.ballTrajectory.flightDurationSec, saveClip);
      return;
    }
    const diveStart = contactTime + dive.reactionDelaySec;
    const diveEnd = diveStart + dive.diveDurationSec;
    const recoveryEnd = diveEnd + dive.recoveryDurationSec;

    if (t < diveStart) {
      this.group.position.set(0, 0, this.startPos.z);
      this.bodyPivot.position.set(0, 0, 0);
      this.bodyPivot.rotation.set(0, 0, 0);
      this.speedSample.copy(this.group.position);
      this.playReady(dt, true);
      return;
    }

    const dirSign = dive.direction === 'right' ? 1 : dive.direction === 'left' ? -1 : 0;
    const targetLateralX =
      dive.direction === 'center'
        ? dive.reachTarget.x * 0.35
        : dirSign * Math.max(0.95, dive.lateralDistanceMeters);

    if (t <= diveEnd) {
      const u = Math.min(1, Math.max(0, (t - diveStart) / Math.max(0.1, dive.diveDurationSec)));
      const stepWindow = dive.direction === 'center' ? 0 : 0.42;
      const stepU = stepWindow === 0 ? 1 : Math.min(1, u / stepWindow);
      const commitU = u <= stepWindow ? 0 : (u - stepWindow) / (1 - stepWindow);
      const lateralEase = stepWindow === 0 ? 1 - Math.pow(1 - u, 2.2) : 0.55 * stepU + 0.45 * commitU;
      const liftArc = Math.sin(Math.min(1, commitU) * Math.PI) * dive.peakLiftMeters;
      const maxRoll = dive.direction === 'center' ? 0 : dive.height === 'high' ? 1.25 : dive.height === 'mid' ? 1.38 : 1.46;
      const bodyRoll = maxRoll === 0 ? 0 : -dirSign * maxRoll * Math.sin(Math.min(1, commitU * 1.05) * (Math.PI / 2));

      this.group.position.set(
        targetLateralX * lateralEase,
        Math.max(0, liftArc),
        this.startPos.z + (dive.reachTarget.z - this.startPos.z) * lateralEase,
      );

      const rollProgress = maxRoll === 0 ? 0 : Math.abs(bodyRoll) / maxRoll;
      this.bodyPivot.position.set(0, 0.22 * rollProgress, 0);
      this.bodyPivot.rotation.set(0.08 * rollProgress, -dirSign * 0.12 * rollProgress, bodyRoll);

      if (this.anim) {
        const stepping = dive.direction !== 'center' && commitU < 0.12;
        if (stepping) {
          const clip = strafeClipForWorldX(dirSign);
          const speed = stepGroundSpeed(this.speedSample, this.group.position, dt);
          this.anim.play(clip, { fadeDuration: 0.12, timeScale: locomotionTimeScale(speed, clip) });
        } else {
          this.speedSample.copy(this.group.position);
          this.anim.hold(this.anim.hasClip('offensive_idle') ? 'offensive_idle' : 'idle', 0.1);
        }
        this.anim.update(dt);
      } else {
        this.speedSample.copy(this.group.position);
      }
      if (this.rig) {
        const poseU = dive.direction === 'center' ? u : commitU;
        applyProceduralBoneOffsets(
          this.rig.bones,
          evaluateGoalkeeperDivePose(poseU, dive.direction, dive.height, reveal.impact.gloveContact),
          dive.direction === 'center' ? 1 : Math.min(1, commitU * 1.15),
        );
      }
      return;
    }

    if (t <= recoveryEnd) {
      const uRec = Math.min(1, (t - diveEnd) / Math.max(0.1, dive.recoveryDurationSec));
      const standEase = uRec < 0.35 ? 0 : (uRec - 0.35) / 0.65;
      const smoothStand = standEase * standEase * (3 - 2 * standEase);
      const slideX = targetLateralX + dirSign * Math.min(0.4, uRec * 0.4);
      const maxRoll =
        dive.direction === 'center' ? 0 : -dirSign * (dive.height === 'high' ? 1.25 : dive.height === 'mid' ? 1.38 : 1.46);

      this.group.position.set(slideX, 0, dive.reachTarget.z);
      this.bodyPivot.position.set(0, 0.2 * (1 - smoothStand), 0);
      this.bodyPivot.rotation.set(0.08 * (1 - smoothStand), 0, maxRoll * (1 - smoothStand));

      this.speedSample.copy(this.group.position);
      if (this.anim) {
        const ready = this.anim.hasClip('offensive_idle') ? 'offensive_idle' : 'idle';
        if (smoothStand < 0.45) {
          this.anim.hold(ready, 0.12);
        } else {
          this.anim.play(ready, { fadeDuration: 0.22, timeScale: 0.85 });
        }
        this.anim.update(dt);
      }
      if (this.rig) {
        applyProceduralBoneOffsets(
          this.rig.bones,
          evaluateGoalkeeperDivePose(1 - smoothStand * 0.85, dive.direction, dive.height, false),
          1 - smoothStand,
        );
      }
      return;
    }

    const postT = t - recoveryEnd;
    const isSave = reveal.officialOutcome === 'SAVE';
    const finalX = targetLateralX + dirSign * 0.4;
    this.group.position.set(finalX, 0, dive.reachTarget.z);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);

    this.speedSample.copy(this.group.position);
    if (this.anim) {
      const clip = isSave
        ? this.anim.hasClip('being_cocky')
          ? 'being_cocky'
          : 'happy_hand_gesture'
        : this.anim.hasClip('relieved_sigh')
          ? 'relieved_sigh'
          : 'idle';
      this.anim.play(clip, { fadeDuration: 0.28, timeScale: 1 });
      this.anim.update(dt);
    }
  }

  public getWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.group.position);
  }

  public dispose(): void {
    this.disposed = true;
    this.unsubSecondary?.();
    this.anim?.dispose();
    if (this.rig) {
      for (const d of this.rig.disposables) d.dispose();
    }
    if (this.fallback) {
      this.bodyPivot.remove(this.fallback);
      disposeFallbackFootballer(this.fallback);
      this.fallback = null;
    }
  }
}
