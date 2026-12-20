/**
 * TRC ARENA — PENALTY CLASH
 * Mixamo AnimationMixer. Crossfades start at weight 0 (setEffectiveWeight cancels a fade)
 * and walk/run keep the same foot phase so the stride does not pop.
 */

import * as THREE from 'three';
import {
  clipsShareLocomotionPhase,
  MIXAMO_CLIP_MANIFEST,
  type MixamoClipKey,
} from './MixamoAssetManifest';

const LOOP_ONCE: ReadonlySet<MixamoClipKey> = new Set(
  MIXAMO_CLIP_MANIFEST.filter((entry) => !entry.loop).map((entry) => entry.key),
);

export class MixamoAnimationController {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<MixamoClipKey, THREE.AnimationAction>();
  private currentKey: MixamoClipKey | null = null;
  private currentAction: THREE.AnimationAction | null = null;
  private readonly warnedMissingClips = new Set<MixamoClipKey>();

  constructor(modelRoot: THREE.Object3D, initialClips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>) {
    this.mixer = new THREE.AnimationMixer(modelRoot);
    this.registerClips(initialClips);
  }

  public registerClips(clips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>): void {
    for (const [key, clip] of Object.entries(clips) as [MixamoClipKey, THREE.AnimationClip | undefined][]) {
      if (!clip || this.actions.has(key)) continue;
      const action = this.mixer.clipAction(clip);
      const once = LOOP_ONCE.has(key);
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      action.clampWhenFinished = once;
      this.actions.set(key, action);
    }
  }

  public hasClip(key: MixamoClipKey): boolean {
    return this.actions.has(key);
  }

  public getCurrentKey(): MixamoClipKey | null {
    return this.currentKey;
  }

  public play(
    key: MixamoClipKey,
    options?: { fadeDuration?: number; timeScale?: number; forceRestart?: boolean },
  ): void {
    // Never disguise a missing kick/dive/idle motion by silently playing the idle clip.
    const resolvedKey = key;
    const nextAction = this.actions.get(resolvedKey);
    if (!nextAction) {
      if (!this.warnedMissingClips.has(key)) {
        this.warnedMissingClips.add(key);
        console.error(`[PenaltyClash] Mixamo motion "${key}" is missing from the loaded animation pack.`);
      }
      return;
    }

    const fade = options?.fadeDuration ?? 0.24;
    const timeScale = options?.timeScale ?? 1;

    if (this.currentKey === resolvedKey && this.currentAction && !options?.forceRestart) {
      this.currentAction.setEffectiveTimeScale(timeScale);
      return;
    }

    const phaseSync =
      !options?.forceRestart &&
      clipsShareLocomotionPhase(this.currentKey, resolvedKey) &&
      this.currentAction !== null;

    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(timeScale);
    if (phaseSync && this.currentAction) {
      const prevDur = Math.max(0.001, this.currentAction.getClip().duration);
      const nextDur = Math.max(0.001, nextAction.getClip().duration);
      nextAction.time = ((this.currentAction.time % prevDur) / prevDur) * nextDur;
    } else if (options?.forceRestart || !nextAction.isRunning()) {
      nextAction.reset();
      nextAction.setEffectiveTimeScale(timeScale);
    }
    nextAction.play();

    if (this.currentAction && this.currentAction !== nextAction) {
      // fadeIn schedules weight 0 → 1. Setting the weight first would cancel that fade.
      this.currentAction.crossFadeTo(nextAction, fade, false);
    } else {
      nextAction.setEffectiveWeight(1);
    }

    this.currentKey = resolvedKey;
    this.currentAction = nextAction;
  }

  /** Fade to a clip and hold its current pose. A new clip starts from frame 0, which is the plant. */
  public hold(key: MixamoClipKey, fadeDuration = 0.1): void {
    this.play(key, {
      fadeDuration,
      timeScale: 0,
      forceRestart: this.currentKey !== key,
    });
  }

  public update(dt: number): void {
    this.mixer.update(Math.max(0, dt));
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.actions.clear();
    this.currentAction = null;
    this.currentKey = null;
  }
}
