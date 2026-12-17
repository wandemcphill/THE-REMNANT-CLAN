/**
 * TRC ARENA — PENALTY CLASH
 * Mixamo AnimationMixer Wrapper with Clean Crossfade & Deterministic Time Stepping
 */

import * as THREE from 'three';
import type { MixamoClipKey } from './MixamoAssetManifest';

export class MixamoAnimationController {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<MixamoClipKey, THREE.AnimationAction>();
  private currentKey: MixamoClipKey | null = null;
  private currentAction: THREE.AnimationAction | null = null;

  constructor(modelRoot: THREE.Object3D, initialClips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>) {
    this.mixer = new THREE.AnimationMixer(modelRoot);
    this.registerClips(initialClips);
  }

  public registerClips(clips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>): void {
    for (const [key, clip] of Object.entries(clips) as [MixamoClipKey, THREE.AnimationClip | undefined][]) {
      if (!clip || this.actions.has(key)) continue;
      const action = this.mixer.clipAction(clip);
      action.setLoop(key === 'jump' ? THREE.LoopOnce : THREE.LoopRepeat, key === 'jump' ? 1 : Infinity);
      action.clampWhenFinished = key === 'jump';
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
    const resolvedKey: MixamoClipKey = this.actions.has(key)
      ? key
      : this.actions.has('idle')
        ? 'idle'
        : (Array.from(this.actions.keys())[0] ?? key);

    const nextAction = this.actions.get(resolvedKey);
    if (!nextAction) return;

    const fade = options?.fadeDuration ?? 0.22;
    const timeScale = options?.timeScale ?? 1.0;

    if (this.currentKey === resolvedKey && !options?.forceRestart) {
      nextAction.setEffectiveTimeScale(timeScale);
      return;
    }

    nextAction.enabled = true;
    nextAction.setEffectiveWeight(1);
    nextAction.setEffectiveTimeScale(timeScale);
    if (options?.forceRestart || !nextAction.isRunning()) {
      nextAction.reset();
    }
    nextAction.play();

    if (this.currentAction && this.currentAction !== nextAction) {
      this.currentAction.crossFadeTo(nextAction, fade, false);
    }

    this.currentKey = resolvedKey;
    this.currentAction = nextAction;
  }

  public setTimeScale(scale: number): void {
    if (this.currentAction) {
      this.currentAction.setEffectiveTimeScale(scale);
    }
  }

  public update(dt: number): void {
    this.mixer.update(Math.max(0, dt));
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.actions.clear();
  }
}
