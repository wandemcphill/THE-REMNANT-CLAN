/**
 * TRC ARENA — PENALTY CLASH
 * Penalty Shooter 3D Human Character Controller
 * Supports live character appearance swapping (up to 5 customised shooters),
 * Left/Right footed approach mirroring, all 7 run-up styles, 6 shot techniques,
 * and Championship Victory Ceremony (dance -> trophy pickup -> overhead lift).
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
  chooseApproachClip,
  clipPlaybackForContact,
  locomotionTimeScale,
  SOCCER_CLIP_CUE,
  stepGroundSpeed,
} from './MixamoAssetManifest';
import {
  applyProceduralBoneOffsets,
  evaluateShooterKickPose,
  evaluateTrophyCeremonyPose,
} from './ProceduralFootballAnimations';
import {
  GOAL_DIMENSIONS,
  RUN_UP_STYLE_META,
  getZoneMetadata,
  type AuthorisedRevealPayload,
  type CharacterAppearance,
  type PlayerIdentity,
  type RunUpStyle,
} from '../types';

/**
 * The jump file is 2.17 s. The body is in the air only around 0.8–1.2 s and has landed
 * (hips back near walk height) by 1.35 s of clip time. 1.35 / 1.25 = 1.08 s on the clock,
 * then the walk-off starts. The standing recovery at the end of the file is not played.
 */
const GOAL_LEAP_TIMESCALE = 1.25;
const GOAL_LEAP_SEC = 1.08;

export function computeRunUpProgress(style: RunUpStyle, uRaw: number): number {
  const u = Math.max(0, Math.min(1, uRaw));
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  switch (style) {
    case 'stutter_step':
      // Smooth run -> stutter hesitation around 50-68% -> sharp burst to ball
      if (u < 0.48) return (u / 0.48) * 0.56;
      if (u < 0.68) return 0.56 + ((u - 0.48) / 0.2) * 0.06;
      return 0.62 + ((u - 0.68) / 0.32) * 0.38;
    case 'stop_and_go':
      // Steady stride -> dramatic freeze around 68-82% -> explosive final step
      if (u < 0.68) return (u / 0.68) * 0.76;
      if (u < 0.82) return 0.76 + ((u - 0.68) / 0.14) * 0.02;
      return 0.78 + ((u - 0.82) / 0.18) * 0.22;
    case 'long_accelerating':
      return Math.pow(u, 1.55);
    case 'slow_deliberate':
      return u * 0.85 + u * u * 0.15;
    case 'short_quick':
      return 1 - Math.pow(1 - u, 1.7);
    case 'angled':
    case 'classic':
    default:
      return u * u * (1.85 - 0.85 * u);
  }
}

export class ShooterCharacter {
  public readonly group = new THREE.Group();
  private rig: LoadedCharacterRig | null = null;
  private anim: MixamoAnimationController | null = null;
  private unsubSecondary: (() => void) | null = null;
  private disposed = false;
  private fallback: THREE.Group | null = null;

  private appearance: CharacterAppearance;
  private appearanceKey = '';

  private readonly startPos = new THREE.Vector3(-1.35, 0, GOAL_DIMENSIONS.penaltySpotZ + 3.7);
  private readonly strikePos = new THREE.Vector3(-0.34, 0, GOAL_DIMENSIONS.penaltySpotZ + 0.18);
  private readonly followThroughPos = new THREE.Vector3(0.18, 0, GOAL_DIMENSIONS.penaltySpotZ - 0.95);
  private startYaw = Math.PI - 0.28;

  private idleElapsed = 0;
  private readonly speedSample = new THREE.Vector3();

  constructor(identity: PlayerIdentity) {
    this.group.name = 'ShooterCharacterContainer';
    this.appearance = resolveCharacterAppearance(identity, 'shooter');
    this.recomputeApproachGeometry();
    this.group.position.copy(this.startPos);
    this.group.rotation.y = this.startYaw;
    this.speedSample.copy(this.group.position);
    this.fallback = createFallbackFootballer('shooter', this.appearance);
    this.group.add(this.fallback);
    void this.init(identity);
  }

  private recomputeApproachGeometry(): void {
    const meta = RUN_UP_STYLE_META[this.appearance.runUpStyle] ?? RUN_UP_STYLE_META.classic;
    // Right-footed approaches from left (-X); Left-footed approaches from right (+X)
    const sideSign = this.appearance.dominantFoot === 'right' ? -1 : 1;
    this.startPos.set(
      sideSign * meta.sideOffsetMeters,
      0,
      GOAL_DIMENSIONS.penaltySpotZ + meta.startBackMeters,
    );
    this.strikePos.set(sideSign * 0.34, 0, GOAL_DIMENSIONS.penaltySpotZ + 0.18);
    this.followThroughPos.set(-sideSign * 0.22, 0, GOAL_DIMENSIONS.penaltySpotZ - 0.95);
    this.startYaw = Math.PI + sideSign * 0.26;
  }

  private async init(identity: PlayerIdentity): Promise<void> {
    try {
      const rig = await createClonedFootballCharacter('shooter', identity);
      if (this.disposed) {
        for (const d of rig.disposables) d.dispose();
        return;
      }
      this.rig = rig;
      if (this.fallback) {
        this.group.remove(this.fallback);
        disposeFallbackFootballer(this.fallback);
        this.fallback = null;
      }
      this.group.add(rig.root);
      this.anim = new MixamoAnimationController(rig.modelRoot, rig.clips);
      this.anim.play('idle', { fadeDuration: 0.12 });

      // Apply latest appearance if updated during async load
      applyAppearanceToRig(this.rig, this.appearance, 'shooter');

      this.unsubSecondary = onSecondaryMixamoClipsReady((extraClips) => {
        if (this.disposed || !this.anim) return;
        this.anim.registerClips(extraClips);
      });
    } catch (err) {
      console.error('[PenaltyClash] Shooter character failed to load:', err);
    }
  }

  public syncIdentity(identity: PlayerIdentity): void {
    const next = resolveCharacterAppearance(identity, 'shooter');
    const key = JSON.stringify(next);
    if (key === this.appearanceKey) return;
    this.appearanceKey = key;
    this.appearance = next;
    this.recomputeApproachGeometry();
    if (this.fallback) {
      this.group.remove(this.fallback);
      disposeFallbackFootballer(this.fallback);
      this.fallback = createFallbackFootballer('shooter', next);
      this.group.add(this.fallback);
    }
    if (this.rig) {
      applyAppearanceToRig(this.rig, next, 'shooter');
    }
  }

  /** True while either the production rig or its visible humanoid fallback is on the pitch. */
  /** True only after the production Mixamo rig has loaded; fallback geometry is not a successful rig load. */
  public isLoaded(): boolean {
    return this.rig !== null;
  }

  public getHandsWorldMidpoint(target: THREE.Vector3): THREE.Vector3 {
    if (this.rig) {
      const lh = this.rig.bones.get('LeftHand');
      const rh = this.rig.bones.get('RightHand');
      if (lh && rh) {
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        lh.getWorldPosition(a);
        rh.getWorldPosition(b);
        return target.copy(a).add(b).multiplyScalar(0.5);
      }
    }
    return target.copy(this.group.position).add(new THREE.Vector3(0, 1.9, 0));
  }

  public reset(): void {
    this.recomputeApproachGeometry();
    this.group.position.copy(this.startPos);
    this.group.rotation.set(0, this.startYaw, 0);
    this.speedSample.copy(this.group.position);
    this.setFootMirror(false);
    this.anim?.play(this.anim.hasClip('offensive_idle') ? 'offensive_idle' : 'idle', { fadeDuration: 0.2, timeScale: 1 });
  }

  /** The penalty-kick clip is right-footed. Mirroring the rig swaps the foot without flipping the run. */
  private setFootMirror(leftFooted: boolean): void {
    if (!this.rig) return;
    const scale = this.rig.modelRoot.scale;
    const width = Math.abs(scale.x) || Math.abs(scale.y) || 1;
    scale.x = leftFooted ? -width : width;
  }

  public updateIdle(dt: number, locked: boolean): void {
    this.idleElapsed += dt;
    this.group.position.copy(this.startPos);
    this.group.rotation.set(0, this.startYaw + Math.sin(this.idleElapsed * 0.85) * 0.025, 0);
    this.speedSample.copy(this.group.position);

    if (!this.anim) return;
    if (locked && this.anim.hasClip('offensive_idle')) {
      this.anim.play('offensive_idle', { fadeDuration: 0.28, timeScale: 0.95 });
    } else if (!locked && this.anim.hasClip('weight_shift') && this.idleElapsed % 11 > 7.5) {
      this.anim.play('weight_shift', { fadeDuration: 0.45, timeScale: 0.9 });
    } else {
      this.anim.play('idle', { fadeDuration: 0.35, timeScale: 0.95 });
    }
    this.anim.update(dt);
  }

  public updateReveal(dt: number, t: number, reveal: AuthorisedRevealPayload): void {
    const approachDur = reveal.timing.approachDurationSec;
    const kickDur = reveal.timing.kickSwingDurationSec;
    const contactTime = approachDur + kickDur * 0.55;
    const shotMeta = getZoneMetadata(reveal.revealedShooterZone);
    const aimBiasX = shotMeta.worldCenter.x / 2.35;
    const sideSign = reveal.dominantFoot === 'right' ? -1 : 1;
    const impactTime = contactTime + reveal.ballTrajectory.flightDurationSec;
    if (this.anim?.hasClip('penalty_kick') && t < impactTime) {
      this.playRecordedKick(dt, t, reveal, approachDur, contactTime, sideSign);
      return;
    }
    this.setFootMirror(false);

    if (t < approachDur) {
      const u = Math.min(1, Math.max(0, t / approachDur));
      const prog = computeRunUpProgress(reveal.runUpStyle, u);
      this.group.position.lerpVectors(this.startPos, this.strikePos, prog);

      const arcAmp = reveal.runUpStyle === 'angled' ? 0.45 : 0.22;
      this.group.position.x += sideSign * Math.sin(prog * Math.PI) * arcAmp;
      this.group.rotation.y = this.startYaw - sideSign * prog * 0.14;

      const isPaused =
        (reveal.runUpStyle === 'stutter_step' && u > 0.48 && u < 0.68) ||
        (reveal.runUpStyle === 'stop_and_go' && u > 0.68 && u < 0.82);
      this.playApproach(reveal.runUpStyle, isPaused, dt);
      return;
    }

    if (t < approachDur + kickDur + 0.42) {
      const uKick = Math.min(1, (t - approachDur) / (kickDur + 0.25));
      const postContact = Math.max(0, (t - contactTime) / 0.52);
      this.group.position.lerpVectors(this.strikePos, this.followThroughPos, Math.min(1, postContact));
      this.group.rotation.y = this.startYaw - sideSign * (0.14 + Math.min(1, postContact) * 0.26) + aimBiasX * 0.08;

      this.speedSample.copy(this.group.position);
      if (this.anim) {
        // A running cycle under the kick twists a different leg every frame. Hold the standing pose.
        this.anim.hold('idle', 0.1);
        this.anim.update(dt);
      }
      if (this.rig) {
        applyProceduralBoneOffsets(
          this.rig.bones,
          evaluateShooterKickPose(0.28 + uKick * 0.72, reveal.dominantFoot, reveal.shotTechnique, aimBiasX),
          1.0,
        );
      }
      return;
    }

    // Post-shot celebration or reaction. Hold the strike until the ball arrives.
    const postT = t - impactTime;
    const isGoal = reveal.officialOutcome === 'GOAL';

    this.group.position.copy(this.followThroughPos);
    if (postT <= 0) {
      this.speedSample.copy(this.group.position);
      if (this.anim) {
        this.anim.hold('idle', 0.12);
        this.anim.update(dt);
      }
      if (this.rig) {
        const settle = Math.max(0, 1 - (t - (approachDur + kickDur + 0.42)) / 0.35);
        applyProceduralBoneOffsets(
          this.rig.bones,
          evaluateShooterKickPose(1, reveal.dominantFoot, reveal.shotTechnique, aimBiasX),
          0.85 * settle,
        );
      }
      return;
    }
    if (isGoal && postT < GOAL_LEAP_SEC) {
      this.group.rotation.y = Math.PI * 0.4;
      this.speedSample.copy(this.group.position);
      if (this.anim) {
        const leap = this.anim.hasClip('jump') ? 'jump' : 'happy_hand_gesture';
        this.anim.play(leap, { fadeDuration: 0.18, timeScale: GOAL_LEAP_TIMESCALE });
        this.anim.update(dt);
      }
    } else if (isGoal) {
      const jogU = Math.min(1, (postT - GOAL_LEAP_SEC) / 1.15);
      this.group.position.x = this.followThroughPos.x + jogU * 1.5;
      this.group.position.z = this.followThroughPos.z - jogU * 0.75;
      this.group.rotation.y = Math.PI * 0.4;
      if (this.anim) {
        const speed = stepGroundSpeed(this.speedSample, this.group.position, dt);
        const jogClip = this.anim.hasClip('jog_forward') ? 'jog_forward' : 'walking';
        this.anim.play(jogClip, { fadeDuration: 0.24, timeScale: locomotionTimeScale(speed, jogClip) });
        this.anim.update(dt);
      }
    } else {
      this.group.rotation.y = Math.PI;
      this.speedSample.copy(this.group.position);
      if (this.anim) {
        const miss = this.anim.hasClip('shaking_head') ? 'shaking_head' : 'idle';
        this.anim.play(miss, { fadeDuration: 0.28, timeScale: 1 });
        this.anim.update(dt);
      }
    }
  }

  /**
   * The recorded penalty kick includes the run and the strike. Contact in the file is at 1.17 s.
   */
  private playRecordedKick(
    dt: number,
    t: number,
    reveal: AuthorisedRevealPayload,
    approachDur: number,
    contactTime: number,
    sideSign: number,
  ): void {
    const cue = SOCCER_CLIP_CUE.penalty_kick;
    const play = clipPlaybackForContact(cue.contactSec, contactTime);
    const clipTime = (t - play.startSec) * play.timeScale;

    if (t < approachDur) {
      const u = Math.min(1, Math.max(0, t / approachDur));
      const prog = computeRunUpProgress(reveal.runUpStyle, u);
      this.group.position.lerpVectors(this.startPos, this.strikePos, prog);
      const arcAmp = reveal.runUpStyle === 'angled' ? 0.45 : 0.22;
      this.group.position.x += sideSign * Math.sin(prog * Math.PI) * arcAmp;
      this.group.rotation.y = this.startYaw - sideSign * prog * 0.14;
    } else {
      const postContact = Math.max(0, (t - contactTime) / 0.52);
      this.group.position.lerpVectors(this.strikePos, this.followThroughPos, Math.min(1, postContact));
      this.group.rotation.y = this.startYaw - sideSign * 0.14;
    }
    this.speedSample.copy(this.group.position);
    if (t < play.startSec) {
      // A long run-up waits, then plays the kick at normal speed so the foot is not early.
      const u = approachDur > 0 ? Math.min(1, Math.max(0, t / approachDur)) : 1;
      const paused =
        (reveal.runUpStyle === 'stutter_step' && u > 0.48 && u < 0.68) ||
        (reveal.runUpStyle === 'stop_and_go' && u > 0.68 && u < 0.82);
      this.setFootMirror(false);
      this.playApproach(reveal.runUpStyle, paused, dt);
      return;
    }
    this.setFootMirror(reveal.dominantFoot === 'left');
    this.anim?.play('penalty_kick', {
      fadeDuration: 0.18,
      timeScale: clipTime < cue.durationSec ? play.timeScale : 0,
    });
    this.anim?.update(dt);
  }

  private playApproach(style: RunUpStyle, paused: boolean, dt: number): void {
    if (!this.anim) {
      this.speedSample.copy(this.group.position);
      return;
    }
    const speed = stepGroundSpeed(this.speedSample, this.group.position, dt);
    const clip = chooseApproachClip(style, paused, speed);
    this.anim.play(clip, {
      fadeDuration: paused ? 0.16 : 0.22,
      timeScale: paused ? 0.92 : locomotionTimeScale(speed, clip),
    });
    this.anim.update(dt);
  }

  /**
   * Drives the 5-stage Championship Victory Ceremony on the pitch center-spot:
   *  t < 2.2s: Victory dance facing the crowd
   *  2.2s <= t < 3.8s: Approach & pick up physical 3D trophy
   *  t >= 3.8s: Lift trophy high overhead in champion pose
   */
  public updateCeremony(dt: number, ceremonyElapsed: number): 'dance' | 'pickup' | 'lift' {
    this.group.position.set(0, 0, 7.6);
    this.group.rotation.set(0, 0, 0); // Face the broadcast ceremony camera at +Z

    let stage: 'dance' | 'pickup' | 'lift';
    let stageU: number;

    const gestureReady = Boolean(this.anim?.hasClip('happy_hand_gesture') || this.anim?.hasClip('being_cocky'));
    if (ceremonyElapsed < 2.2) {
      stage = 'dance';
      stageU = ceremonyElapsed / 2.2;
      const dance = this.anim?.hasClip('happy_hand_gesture') ? 'happy_hand_gesture' : 'being_cocky';
      this.anim?.play(dance, { fadeDuration: 0.28, timeScale: 1 });
    } else if (ceremonyElapsed < 3.8) {
      stage = 'pickup';
      stageU = (ceremonyElapsed - 2.2) / 1.6;
      this.anim?.hold('idle', 0.16);
    } else {
      stage = 'lift';
      stageU = Math.min(1, (ceremonyElapsed - 3.8) / 1.2);
      this.anim?.hold('idle', 0.16);
    }

    this.anim?.update(dt);
    // The dance clip already moves the arms. The pickup clip walks 5.1 m, so the reach stays procedural.
    if (this.rig && (stage !== 'dance' || !gestureReady)) {
      applyProceduralBoneOffsets(this.rig.bones, evaluateTrophyCeremonyPose(stage, stageU), 1.0);
    }
    return stage;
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
      this.group.remove(this.fallback);
      disposeFallbackFootballer(this.fallback);
      this.fallback = null;
    }
  }
}
