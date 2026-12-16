/**
 * TRC ARENA — PENALTY CLASH
 * Goalkeeper 3D Human Character Controller
 * Uses ONLY TRC-DANFO Mixamo skinned humanoid with grounded athletic ready stance,
 * clean cohesive lateral dive, glove parry extension, landing, recovery, and live customisation.
 */

import * as THREE from 'three';
import {
  applyAppearanceToRig,
  createClonedFootballCharacter,
  onSecondaryMixamoClipsReady,
  resolveCharacterAppearance,
  type LoadedCharacterRig,
} from './CharacterLoader';
import { MixamoAnimationController } from './MixamoAnimationController';
import {
  applyProceduralBoneOffsets,
  evaluateGoalkeeperDivePose,
  evaluateGoalkeeperReadyPose,
  evaluatePostOutcomePose,
} from './ProceduralFootballAnimations';
import type { AuthorisedRevealPayload, CharacterAppearance, PlayerIdentity } from '../types';

export class GoalkeeperCharacter {
  public readonly group = new THREE.Group();
  private readonly bodyPivot = new THREE.Group();
  private rig: LoadedCharacterRig | null = null;
  private anim: MixamoAnimationController | null = null;
  private unsubSecondary: (() => void) | null = null;
  private disposed = false;

  private appearance: CharacterAppearance;
  private appearanceKey = '';

  // Goalkeeper stands squarely on the goal line facing +Z toward the penalty spot
  private readonly startPos = new THREE.Vector3(0, 0, 0.36);
  private idleElapsed = 0;

  constructor(identity: PlayerIdentity) {
    this.group.name = 'GoalkeeperCharacterContainer';
    this.group.position.copy(this.startPos);
    this.group.add(this.bodyPivot);
    this.appearance = resolveCharacterAppearance(identity, 'goalkeeper');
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
      this.bodyPivot.add(rig.root);
      this.anim = new MixamoAnimationController(rig.modelRoot, rig.clips);
      this.anim.play('idle', { fadeDuration: 0.12 });
      applyAppearanceToRig(this.rig, this.appearance, 'goalkeeper');

      this.unsubSecondary = onSecondaryMixamoClipsReady((extraClips) => {
        if (this.disposed || !this.anim) return;
        this.anim.registerClips(extraClips);
      });
    } catch {
      // Handled gracefully
    }
  }

  public syncIdentity(identity: PlayerIdentity): void {
    const next = resolveCharacterAppearance(identity, 'goalkeeper');
    const key = JSON.stringify(next);
    if (key === this.appearanceKey) return;
    this.appearanceKey = key;
    this.appearance = next;
    if (this.rig) {
      applyAppearanceToRig(this.rig, next, 'goalkeeper');
    }
  }

  public isLoaded(): boolean {
    return this.rig !== null;
  }

  public reset(): void {
    this.group.position.copy(this.startPos);
    this.group.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.anim?.play('idle', { fadeDuration: 0.2, timeScale: 0.9 });
  }

  public updateIdle(dt: number, locked: boolean): void {
    this.idleElapsed += dt;
    // Calm, grounded goalkeeper line readiness (subtle side-to-side poise, never chaotic)
    const swayX = Math.sin(this.idleElapsed * (locked ? 2.4 : 1.35)) * (locked ? 0.14 : 0.22);
    this.group.position.set(swayX, 0, this.startPos.z);
    this.bodyPivot.position.set(0, 0, 0);
    this.bodyPivot.rotation.set(0, 0, 0);

    if (this.anim) {
      this.anim.play('idle', { fadeDuration: 0.25, timeScale: locked ? 0.95 : 0.8 });
      this.anim.update(dt);
    }

    if (this.rig) {
      applyProceduralBoneOffsets(this.rig.bones, evaluateGoalkeeperReadyPose(this.idleElapsed), locked ? 0.75 : 0.45);
    }
  }

  public updateReveal(dt: number, t: number, reveal: AuthorisedRevealPayload): void {
    const contactTime = reveal.timing.approachDurationSec + reveal.timing.kickSwingDurationSec * 0.55;
    const dive = reveal.goalkeeperDive;
    const diveStart = contactTime + dive.reactionDelaySec;
    const diveEnd = diveStart + dive.diveDurationSec;
    const recoveryEnd = diveEnd + dive.recoveryDurationSec;

    if (t < diveStart) {
      const prepU = Math.min(1, t / Math.max(0.1, diveStart));
      this.group.position.set(Math.sin(prepU * Math.PI * 2) * 0.06, 0, this.startPos.z);
      this.bodyPivot.position.set(0, 0, 0);
      this.bodyPivot.rotation.set(0, 0, 0);

      if (this.anim) {
        this.anim.play('idle', { fadeDuration: 0.12, timeScale: 0.9 });
        this.anim.update(dt);
      }
      if (this.rig) {
        applyProceduralBoneOffsets(this.rig.bones, evaluateGoalkeeperReadyPose(t * 1.8), 0.85);
      }
      return;
    }

    const dirSign = dive.direction === 'right' ? 1 : dive.direction === 'left' ? -1 : 0;
    const targetLateralX =
      dive.direction === 'center'
        ? dive.reachTarget.x * 0.35
        : dirSign * Math.max(0.95, dive.lateralDistanceMeters);

    if (t <= diveEnd) {
      const u = Math.min(1, Math.max(0, (t - diveStart) / Math.max(0.1, dive.diveDurationSec)));
      const lateralEase = 1 - Math.pow(1 - u, 2.2);
      const liftArc = Math.sin(u * Math.PI) * dive.peakLiftMeters;
      const bodyRoll =
        dive.direction === 'center'
          ? 0
          : -dirSign * (dive.height === 'high' ? 1.25 : dive.height === 'mid' ? 1.38 : 1.46) * Math.sin(Math.min(1, u * 1.15) * (Math.PI / 2));

      this.group.position.set(
        targetLateralX * lateralEase,
        Math.max(0, liftArc),
        this.startPos.z + (dive.reachTarget.z - this.startPos.z) * lateralEase,
      );

      const rollProgress = Math.abs(bodyRoll) / 1.46;
      this.bodyPivot.position.set(0, 0.22 * rollProgress, 0);
      this.bodyPivot.rotation.set(0.08 * rollProgress, -dirSign * 0.12 * rollProgress, bodyRoll);

      if (this.anim) {
        this.anim.play('idle', { fadeDuration: 0.08, timeScale: 0.15 });
        this.anim.update(dt);
      }
      if (this.rig) {
        applyProceduralBoneOffsets(
          this.rig.bones,
          evaluateGoalkeeperDivePose(u, dive.direction, dive.height, reveal.impact.gloveContact),
          1.0,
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

      if (this.anim) {
        this.anim.play('idle', { fadeDuration: 0.2, timeScale: 0.8 });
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

    if (this.anim) {
      this.anim.play(isSave ? 'happy_hand_gesture' : 'idle', { fadeDuration: 0.25, timeScale: 0.9 });
      this.anim.update(dt);
    }
    if (this.rig) {
      applyProceduralBoneOffsets(this.rig.bones, evaluatePostOutcomePose(isSave, postT), Math.min(1, postT * 2.0));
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
  }
}
