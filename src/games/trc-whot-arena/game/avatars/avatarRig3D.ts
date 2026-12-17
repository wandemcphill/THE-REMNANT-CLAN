/**
 * Real Ara 3D (`ara3d@0.29.1`) Rigged & Animated Adult Nigerian Human Avatar Loader.
 *
 * Loads authentic MakeHuman + Ara 3D `.glb` human character assets exported from
 * `NIGERIAN_AVATAR_REGISTRY` into `/public/assets/avatars/glb/<avatarId>.glb`.
 *
 * Architecture:
 *  - Singleton GLTF cache (`Map<string, Promise<CachedAraModel>>`) so each Nigerian character
 *    GLB is downloaded and parsed once per session.
 *  - Official Three.js `SkeletonUtils.clone` for independent per-seat / per-preview skinned rigs
 *    with completely independent `THREE.AnimationMixer` instances.
 *  - Seated upper-body clip composition: seated Whot table players retain the exact
 *    `Sit idle (chair)` lower-body tracks (`Hips`, `UpLeg`, `Leg`, `Foot`, `Toe`) while
 *    smoothly playing expressive upper-body animations (`Talk with gestures`, `Laugh`, `Cheer`,
 *    `Clap`, `Point`, `Cry`, `Look around`) so characters never pop out of their chairs.
 *  - Real-time live customisation (skin tone tint, primary garment color, headwear/trim accent,
 *    height proportion, and traditional jewellery/beads visibility) applied directly to cloned
 *    per-instance PBR materials without mutating the shared cache.
 */

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import type {
  AvatarAnimationState,
  AvatarCustomisationState,
  NigerianAvatarSpec,
} from '@/lib/games/whot/avatars/registry';

export interface ArticulatedAvatarInstance {
  readonly avatarId: string;
  readonly root: THREE.Group;
  readonly isRealAraModel: true;
  setAnimationState(state: AvatarAnimationState): void;
  getAnimationState(): AvatarAnimationState;
  setSeated(seated: boolean): void;
  applyCustomisation(custom?: Partial<AvatarCustomisationState>): void;
  update(delta: number, elapsed: number): void;
  dispose(): void;
}

interface CachedAraModel {
  gltf: GLTF;
  clipsByName: Map<string, THREE.AnimationClip>;
  seatedClipsByName: Map<string, THREE.AnimationClip>;
}

const gltfLoader = new GLTFLoader();
const modelCache = new Map<string, Promise<CachedAraModel>>();

/** Maps app animation states to the exact clip names embedded in our exported Ara 3D GLBs. */
const STATE_TO_CLIP_NAME: Readonly<Record<AvatarAnimationState, string>> = {
  standing_idle: 'Idle',
  seated_idle: 'Sit idle (chair)',
  looking_around: 'Look around',
  talking: 'Talk with gestures',
  smiling: 'Idle',
  laughing: 'Laugh',
  celebrating: 'Cheer',
  clapping: 'Clap',
  thinking: 'Look around',
  react_card: 'Point',
  disappointed: 'Cry',
  victory: 'Cheer',
  defeat: 'Cry',
  walking: 'Walk',
};

const LOWER_BODY_TRACK_PREFIXES = [
  'Hips.',
  'LeftUpLeg.',
  'LeftLeg.',
  'LeftFoot.',
  'LeftToeBase.',
  'LeftToe_End.',
  'RightUpLeg.',
  'RightLeg.',
  'RightFoot.',
  'RightToeBase.',
  'RightToe_End.',
];

function isLowerBodyTrack(trackName: string): boolean {
  return LOWER_BODY_TRACK_PREFIXES.some((prefix) => trackName.startsWith(prefix));
}

/**
 * Builds a seated-safe version of any standing reaction clip by preserving the
 * `Sit idle (chair)` lower-body & hips tracks while taking spine/head/arm/hand
 * tracks from the reaction clip.
 */
function buildSeatedUpperBodyClip(
  sitClip: THREE.AnimationClip,
  reactionClip: THREE.AnimationClip
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const t of sitClip.tracks) {
    if (isLowerBodyTrack(t.name)) {
      tracks.push(t.clone());
    }
  }
  for (const t of reactionClip.tracks) {
    if (!isLowerBodyTrack(t.name)) {
      tracks.push(t.clone());
    }
  }
  const duration = Math.max(reactionClip.duration, 0.5);
  return new THREE.AnimationClip(`Seated_${reactionClip.name}`, duration, tracks);
}

function loadCachedAraModel(modelUrl: string): Promise<CachedAraModel> {
  const existing = modelCache.get(modelUrl);
  if (existing) return existing;

  const promise = new Promise<CachedAraModel>((resolve, reject) => {
    gltfLoader.load(
      modelUrl,
      (gltf) => {
        const clipsByName = new Map<string, THREE.AnimationClip>();
        for (const clip of gltf.animations) {
          clipsByName.set(clip.name, clip);
        }

        const seatedClipsByName = new Map<string, THREE.AnimationClip>();
        const sitClip =
          clipsByName.get('Sit idle (chair)') ??
          gltf.animations.find((c) => /sit/i.test(c.name)) ??
          clipsByName.get('Idle');

        if (sitClip) {
          seatedClipsByName.set('Sit idle (chair)', sitClip);
          for (const [name, clip] of clipsByName.entries()) {
            if (name === 'Sit idle (chair)') continue;
            seatedClipsByName.set(name, buildSeatedUpperBodyClip(sitClip, clip));
          }
        }

        resolve({ gltf, clipsByName, seatedClipsByName });
      },
      undefined,
      (err) => {
        modelCache.delete(modelUrl);
        reject(err);
      }
    );
  });

  modelCache.set(modelUrl, promise);
  return promise;
}

/** Pre-warms avatar GLBs in the background (e.g., for the lounge table seats). */
export function preloadNigerianAvatars(specs: readonly NigerianAvatarSpec[]): void {
  for (const spec of specs) {
    void loadCachedAraModel(spec.modelUrl).catch(() => {
      // Non-fatal preload catch; individual callers handle load rejections.
    });
  }
}

interface MaterialMeta {
  material: THREE.MeshStandardMaterial;
  originalColor: THREE.Color;
  category: 'skin' | 'primary' | 'accent' | 'accessory' | 'other';
}

function classifyMaterial(name: string): MaterialMeta['category'] {
  const lower = name.toLowerCase();
  if (lower === 'skin' || lower === 'skin details') return 'skin';
  if (
    /coral|bead|bangle|ring|watch|necklace|earring|pearl|spacer|rhinestone/.test(lower) ||
    lower === 'gold'
  ) {
    return 'accessory';
  }
  if (/gele|fila|scarf|band|knot|appliqu/.test(lower)) {
    return 'accent';
  }
  if (
    /tunic|skirt|blouse|top|gown|peplum|shirt|thobe|wrapper|jeans|trouser|aso|outfit|drape|dress/.test(
      lower
    )
  ) {
    return 'primary';
  }
  return 'other';
}

/**
 * Loads an independent, real Ara 3D rigged & animated adult Nigerian human character.
 */
export async function loadNigerianAvatar3D(
  spec: NigerianAvatarSpec,
  custom?: Partial<AvatarCustomisationState>,
  options?: { seated?: boolean; showShadowDisc?: boolean }
): Promise<ArticulatedAvatarInstance> {
  const cached = await loadCachedAraModel(spec.modelUrl);

  const root = new THREE.Group();
  root.name = `avatar_${spec.avatarId}`;

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];
  const materialMetas: MaterialMeta[] = [];

  // Grounding contact shadow disc
  if (options?.showShadowDisc !== false) {
    const shadowGeo = new THREE.CircleGeometry(0.44, 28);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050507,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    geometriesToDispose.push(shadowGeo);
    materialsToDispose.push(shadowMat);
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.012;
    root.add(shadowDisc);
  }

  // Clone skinned skeleton cleanly via SkeletonUtils so every seat & preview has independent bones
  const modelClone = SkeletonUtils.clone(cached.gltf.scene);
  modelClone.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const cloneMat = (m: THREE.Material): THREE.Material => {
      const cloned = m.clone();
      materialsToDispose.push(cloned);
      if (cloned instanceof THREE.MeshStandardMaterial) {
        const category = classifyMaterial(cloned.name || '');
        const maxAniso = 8;
        for (const tex of [cloned.map, cloned.normalMap, cloned.roughnessMap, cloned.metalnessMap, cloned.emissiveMap]) {
          if (tex) tex.anisotropy = Math.max(tex.anisotropy, maxAniso);
        }
        // Keep the authored Ara colours. Only lift how gold, skin and cloth respond to the lounge lights.
        if (category === 'skin') {
          cloned.metalness = 0;
          cloned.roughness = Math.min(Math.max(cloned.roughness, 0.42), 0.62);
          cloned.envMapIntensity = 0.28;
        } else if (category === 'accessory' && /gold|horsebit/.test((cloned.name || '').toLowerCase())) {
          cloned.metalness = Math.max(cloned.metalness, 0.82);
          cloned.roughness = Math.min(cloned.roughness, 0.32);
          cloned.envMapIntensity = 1;
        } else if (category === 'primary' || category === 'accent') {
          cloned.envMapIntensity = 0.42;
        } else {
          cloned.envMapIntensity = Math.min(cloned.envMapIntensity ?? 1, 0.55);
        }
        materialMetas.push({
          material: cloned,
          originalColor: cloned.color.clone(),
          category,
        });
      }
      return cloned;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(cloneMat);
    } else if (mesh.material) {
      mesh.material = cloneMat(mesh.material);
    }
  });

  // Holder applies height proportion and seated alignment offset
  const holder = new THREE.Group();
  holder.name = `avatar_holder_${spec.avatarId}`;
  holder.add(modelClone);
  root.add(holder);

  const mixer = new THREE.AnimationMixer(modelClone);
  let isSeated = Boolean(options?.seated);
  let animState: AvatarAnimationState = isSeated ? 'seated_idle' : 'standing_idle';
  let activeAction: THREE.AnimationAction | null = null;
  let disposed = false;

  const applySeatedTransform = () => {
    if (isSeated) {
      // CMU `Sit idle (chair)` shifts hips back by -0.57m in local Z and down to y≈0.58m.
      // Shifting the holder forward +0.54m and down -0.05m seats the character naturally on the lounge chair cushion.
      modelClone.position.set(0, -0.05, 0.54);
    } else {
      modelClone.position.set(0, 0, 0);
    }
  };

  const resolveClip = (state: AvatarAnimationState): THREE.AnimationClip | undefined => {
    const targetName = STATE_TO_CLIP_NAME[state] ?? 'Idle';
    if (isSeated) {
      return (
        cached.seatedClipsByName.get(targetName) ??
        cached.seatedClipsByName.get('Sit idle (chair)') ??
        cached.clipsByName.get('Idle')
      );
    }
    return cached.clipsByName.get(targetName) ?? cached.clipsByName.get('Idle');
  };

  const playStateClip = (state: AvatarAnimationState, fadeSeconds = 0.25) => {
    const clip = resolveClip(state);
    if (!clip) return;
    const nextAction = mixer.clipAction(clip);
    if (activeAction === nextAction && nextAction.isRunning()) return;

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(1);
    nextAction.setEffectiveWeight(1);
    const once = state === 'react_card' || state === 'laughing' || state === 'clapping';
    nextAction.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    nextAction.clampWhenFinished = once;
    nextAction.play();

    if (activeAction && activeAction !== nextAction && fadeSeconds > 0) {
      activeAction.crossFadeTo(nextAction, fadeSeconds, true);
    } else if (activeAction && activeAction !== nextAction) {
      activeAction.stop();
    }
    activeAction = nextAction;
  };

  mixer.addEventListener('finished', (event) => {
    if (disposed) return;
    const finished = (event as { action?: THREE.AnimationAction }).action;
    if (!finished || finished !== activeAction) return;
    const back: AvatarAnimationState = isSeated ? 'seated_idle' : 'standing_idle';
    animState = back;
    playStateClip(back, 0.3);
  });

  const defaultSkin = new THREE.Color(spec.visualPalette.skinHex);
  const defaultPrimary = new THREE.Color(spec.visualPalette.primaryGarmentHex);
  const defaultAccent = new THREE.Color(spec.visualPalette.accentHex);

  const applyCustomisation = (next?: Partial<AvatarCustomisationState>) => {
    const heightScale = next?.heightScale ?? spec.visualPalette.heightScale;
    const normalizedScale = heightScale / Math.max(0.85, spec.visualPalette.heightScale);
    holder.scale.setScalar(THREE.MathUtils.clamp(normalizedScale, 0.9, 1.12));

    const showAccessories = next?.accessoriesEnabled ?? true;
    const skinHex = next?.skinTint;
    const primaryHex = next?.outfitPrimaryHex;
    const accentHex = next?.outfitAccentHex;

    const skinChanged = Boolean(skinHex && skinHex.toLowerCase() !== spec.visualPalette.skinHex.toLowerCase());
    const primaryChanged = Boolean(
      primaryHex && primaryHex.toLowerCase() !== spec.visualPalette.primaryGarmentHex.toLowerCase()
    );
    const accentChanged = Boolean(
      accentHex && accentHex.toLowerCase() !== spec.visualPalette.accentHex.toLowerCase()
    );

    const targetSkin = skinHex ? new THREE.Color(skinHex) : defaultSkin;
    const targetPrimary = primaryHex ? new THREE.Color(primaryHex) : defaultPrimary;
    const targetAccent = accentHex ? new THREE.Color(accentHex) : defaultAccent;

    for (const meta of materialMetas) {
      if (meta.category === 'accessory') {
        meta.material.visible = showAccessories;
      } else if (meta.category === 'skin') {
        if (skinChanged) {
          // Gentle relative tint so photographic skin pores/shading stay natural
          const ratioR = THREE.MathUtils.clamp(targetSkin.r / Math.max(0.08, defaultSkin.r), 0.58, 1.38);
          const ratioG = THREE.MathUtils.clamp(targetSkin.g / Math.max(0.06, defaultSkin.g), 0.58, 1.38);
          const ratioB = THREE.MathUtils.clamp(targetSkin.b / Math.max(0.04, defaultSkin.b), 0.58, 1.38);
          meta.material.color.setRGB(
            meta.originalColor.r * ratioR,
            meta.originalColor.g * ratioG,
            meta.originalColor.b * ratioB
          );
        } else {
          meta.material.color.copy(meta.originalColor);
        }
      } else if (meta.category === 'primary') {
        if (primaryChanged) {
          meta.material.color.copy(meta.originalColor).lerp(targetPrimary, 0.72);
        } else {
          meta.material.color.copy(meta.originalColor);
        }
      } else if (meta.category === 'accent') {
        if (accentChanged) {
          meta.material.color.copy(meta.originalColor).lerp(targetAccent, 0.78);
        } else {
          meta.material.color.copy(meta.originalColor);
        }
      }
      meta.material.needsUpdate = true;
    }
  };

  applySeatedTransform();
  applyCustomisation(custom);
  playStateClip(animState, 0);
  // Advance a tiny initial step so the initial pose evaluates immediately on frame 0
  mixer.update(0.016);

  return {
    avatarId: spec.avatarId,
    root,
    isRealAraModel: true,
    setAnimationState(next: AvatarAnimationState) {
      if (disposed) return;
      animState = next;
      playStateClip(next, 0.28);
    },
    getAnimationState() {
      return animState;
    },
    setSeated(seated: boolean) {
      if (disposed) return;
      if (isSeated === seated) return;
      isSeated = seated;
      applySeatedTransform();
      playStateClip(isSeated && animState === 'standing_idle' ? 'seated_idle' : animState, 0.22);
    },
    applyCustomisation,
    update(delta: number) {
      if (disposed) return;
      const dt = Math.min(delta, 0.05);
      mixer.update(dt);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      mixer.stopAllAction();
      mixer.uncacheRoot(modelClone);
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
    },
  };
}
