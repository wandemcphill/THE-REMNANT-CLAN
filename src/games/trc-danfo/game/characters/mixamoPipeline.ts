/**
 * TRC Danfo — Mixamo FBX / GLB Character Loader, Bundled Library, Bone Retargeter & Animation State Machine
 *
 * Uses official Three.js `FBXLoader`, `GLTFLoader`, and `SkeletonUtils.clone` to:
 * 1. Load the verified bundled Mixamo skinned character (`/assets/mixamo/raw/Idle Transition (1).fbx`)
 *    and 16 verified animation clips once and cache them across all Lagos characters.
 * 2. Normalize Mixamo bone prefixes (`mixamorig`, `mixamorig9`, `mixamorig1:`, etc.) so every
 *    animation-only FBX file retargets cleanly onto the 65-bone skinned skeleton.
 * 3. Apply non-destructive modular clothing/skin colors & bone-parented accessories (caps, headwraps,
 *    sunglasses) per character instance without touching skeleton hierarchy or skin weights.
 * 4. Drive smooth `THREE.AnimationMixer` state transitions + procedural vehicle steering/gear/mirror IK.
 */

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {
  extractHttpStatusFromError,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';
import {
  BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
  INITIAL_MIXAMO_ANIMATION_MANIFEST,
  MIXAMO_CORE_BONES,
  type AnimationActionKey,
} from './mixamoManifest';

export interface MixamoInspectionReport {
  fileName: string;
  format: 'fbx' | 'glb';
  hasSkinnedMesh: boolean;
  isAnimationOnly: boolean;
  boneCount: number;
  detectedPrefix: string;
  matchedCoreBones: number;
  missingCoreBones: string[];
  isCompatibleMixamoRig: boolean;
  clipNames: string[];
  clipCount: number;
}

export interface MixamoAppearanceStyle {
  primaryColor: string; // Shirt / uniform / outfit color
  accentColor: string; // Skin / joints / trim color
  gender?: 'male' | 'female';
  build?: 'slim' | 'average' | 'broad';
  hasCap?: boolean;
  hasHeadwrap?: boolean;
  hasSunglasses?: boolean;
  hasHighVisVest?: boolean;
}

export interface LoadedMixamoCharacter {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<AnimationActionKey, THREE.AnimationAction>>;
  currentAction: AnimationActionKey | null;
  bonesByCanonicalName: Map<string, THREE.Bone>;
  report: MixamoInspectionReport;
  accessoryGroup?: THREE.Group;
  dispose: () => void;
}

export interface BundledMixamoLibrary {
  sourceObject: THREE.Object3D;
  sourceReport: MixamoInspectionReport;
  clips: Partial<Record<AnimationActionKey, THREE.AnimationClip>>;
  loadedActionKeys: AnimationActionKey[];
  failedPaths: string[];
}

const fbxLoader = new FBXLoader();
const gltfLoader = new GLTFLoader();

let cachedLibraryPromise: Promise<BundledMixamoLibrary | null> | null = null;

/** Strips Mixamo numeric/colon prefixes (e.g. `mixamorig9LeftArm` or `mixamorig1:LeftArm` -> `LeftArm`) */
export function normalizeMixamoBoneName(rawName: string): { prefix: string; canonical: string } {
  const match = rawName.match(/^(mixamorig\d*[:_]?)(.+)$/i);
  if (match) {
    return { prefix: match[1], canonical: match[2] };
  }
  return { prefix: '', canonical: rawName };
}

/** Selects the primary non-empty animation clip from an FBX/GLB file (skips 0-second `Take 001` stubs) */
export function pickPrimaryAnimationClip(
  animations: THREE.AnimationClip[],
): THREE.AnimationClip | null {
  if (!animations || animations.length === 0) return null;
  const nonEmpty = animations.find((c) => c.duration > 0.05 && c.tracks.length > 0);
  return nonEmpty || animations[0] || null;
}

/** Retargets animation track bone names to match the target character's skeleton prefix */
export function retargetClipToPrefix(
  clip: THREE.AnimationClip,
  targetPrefix: string,
  stripRootPosition = true,
): THREE.AnimationClip {
  const cloned = clip.clone();
  cloned.tracks = cloned.tracks
    .filter((track) => {
      if (!stripRootPosition) return true;
      const isHipsPos = /Hips\.position$/i.test(track.name);
      return !isHipsPos;
    })
    .map((track) => {
      const dotIdx = track.name.lastIndexOf('.');
      if (dotIdx <= 0) return track;
      const nodePart = track.name.slice(0, dotIdx);
      const propPart = track.name.slice(dotIdx);
      const { canonical } = normalizeMixamoBoneName(nodePart);
      const nextTrack = track.clone();
      nextTrack.name = `${targetPrefix}${canonical}${propPart}`;
      return nextTrack;
    });
  return cloned;
}

export function inspectLoadedObject(
  object: THREE.Object3D,
  animations: THREE.AnimationClip[],
  fileName: string,
  format: 'fbx' | 'glb',
): {
  report: MixamoInspectionReport;
  bonesByCanonicalName: Map<string, THREE.Bone>;
} {
  let hasSkinnedMesh = false;
  const bonesByCanonicalName = new Map<string, THREE.Bone>();
  let detectedPrefix = '';

  object.traverse((child) => {
    if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
      hasSkinnedMesh = true;
    }
    if ((child as THREE.Bone).isBone) {
      const bone = child as THREE.Bone;
      const { prefix, canonical } = normalizeMixamoBoneName(bone.name);
      if (prefix && !detectedPrefix) detectedPrefix = prefix;
      bonesByCanonicalName.set(canonical, bone);
    }
  });

  const missingCoreBones: string[] = [];
  for (const req of MIXAMO_CORE_BONES) {
    if (!bonesByCanonicalName.has(req)) {
      missingCoreBones.push(req);
    }
  }
  const matchedCoreBones = MIXAMO_CORE_BONES.length - missingCoreBones.length;
  const isCompatibleMixamoRig = matchedCoreBones >= 14;
  const isAnimationOnly = !hasSkinnedMesh && animations.length > 0;

  return {
    bonesByCanonicalName,
    report: {
      fileName,
      format,
      hasSkinnedMesh,
      isAnimationOnly,
      boneCount: bonesByCanonicalName.size,
      detectedPrefix,
      matchedCoreBones,
      missingCoreBones,
      isCompatibleMixamoRig,
      clipNames: animations.map((c) => c.name || 'mixamo.com'),
      clipCount: animations.length,
    },
  };
}

/**
 * Loads a supplied Mixamo `.fbx` or `.glb` file from a browser `File` URL or `/assets/mixamo/...` path.
 * Normalizes scale (Mixamo FBX exports in cm -> meters) and preserves skinning/materials.
 */
export async function loadMixamoAssetFromUrl(
  url: string,
  fileName: string,
): Promise<{
  object: THREE.Object3D;
  animations: THREE.AnimationClip[];
  report: MixamoInspectionReport;
  bonesByCanonicalName: Map<string, THREE.Bone>;
}> {
  const isFbx = /\.fbx(\?|$)/i.test(fileName);
  const safeUrl = url.startsWith('blob:') || url.startsWith('data:') ? url : encodeURI(url);
  let object: THREE.Object3D;
  let animations: THREE.AnimationClip[];

  if (isFbx) {
    const fbx = await fbxLoader.loadAsync(safeUrl);
    // Mixamo FBX files are authored in centimeters (~180 units tall); normalize to ~1.72m
    const box = new THREE.Box3().setFromObject(fbx);
    const height = box.max.y - box.min.y;
    if (Number.isFinite(height) && height > 5) {
      fbx.scale.setScalar(1.72 / height);
    }
    object = fbx;
    animations = fbx.animations || [];
  } else {
    const gltf = await gltfLoader.loadAsync(safeUrl);
    object = gltf.scene;
    animations = gltf.animations || [];
  }

  object.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false; // Prevent skinned mesh frustum pop during seated/walking animations
    }
  });

  const { report, bonesByCanonicalName } = inspectLoadedObject(
    object,
    animations,
    fileName,
    isFbx ? 'fbx' : 'glb',
  );
  return { object, animations, report, bonesByCanonicalName };
}

/**
 * Loads & caches the bundled verified Mixamo skinned character and all mapped animation clips
 * from `/public/assets/mixamo/` once per session.
 */
export function loadBundledMixamoLibrary(): Promise<BundledMixamoLibrary | null> {
  if (cachedLibraryPromise) return cachedLibraryPromise;

  cachedLibraryPromise = (async () => {
    try {
      const base = await loadMixamoAssetFromUrl(
        BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
        'Idle Transition (1).fbx',
      );
      if (!base.report.hasSkinnedMesh || !base.report.isCompatibleMixamoRig) {
        return null;
      }

      const clips: Partial<Record<AnimationActionKey, THREE.AnimationClip>> = {};
      const loadedActionKeys: AnimationActionKey[] = [];
      const failedPaths: string[] = [];

      // Seed idle fallback from the character file's embedded clip in case individual loads fail
      const baseClip = pickPrimaryAnimationClip(base.animations);
      if (baseClip) {
        clips.idle = retargetClipToPrefix(baseClip, base.report.detectedPrefix, true);
      }

      const clipItems = INITIAL_MIXAMO_ANIMATION_MANIFEST.filter(
        (item) => item.mode === 'mixamo_clip' && item.expectedFilePath,
      );

      await Promise.all(
        clipItems.map(async (item) => {
          const fp = item.expectedFilePath!;
          try {
            const loaded = await loadMixamoAssetFromUrl(fp, fp.split('/').pop() || fp);
            const clip = pickPrimaryAnimationClip(loaded.animations);
            if (clip) {
              clips[item.action] = retargetClipToPrefix(clip, base.report.detectedPrefix, true);
              loadedActionKeys.push(item.action);
            } else {
              failedPaths.push(fp);
            }
          } catch {
            failedPaths.push(fp);
          }
        }),
      );

      reportAssetHealth({
        game: 'trc-danfo',
        scene: 'mixamo',
        assetId: 'mixamo:base_character',
        expectedUrl: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
        actualUrl: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
        status: failedPaths.length === 0 ? 'loaded' : 'fallback',
        loaderType: 'FBXLoader',
        meshCount: 1,
        vertexCount: 0,
        skinnedMeshCount: base.report.hasSkinnedMesh ? 1 : 0,
        boneCount: base.report.boneCount,
        animationClips: loadedActionKeys,
        materialCount: 1,
        textureCount: 0,
        boundingBox: null,
        fallbackUsed: failedPaths.length > 0 ? `partial_clips_failed:${failedPaths.length}` : null,
        errorReason: failedPaths.length > 0 ? `Failed clips: ${failedPaths.join(', ')}` : null,
        httpStatus: 200,
        required: false,
      });

      return {
        sourceObject: base.object,
        sourceReport: base.report,
        clips,
        loadedActionKeys,
        failedPaths,
      };
    } catch (err) {
      // Evict failed cache so subsequent retry can recover
      cachedLibraryPromise = null;
      reportAssetHealth({
        game: 'trc-danfo',
        scene: 'mixamo',
        assetId: 'mixamo:base_character',
        expectedUrl: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
        actualUrl: null,
        status: 'failed',
        loaderType: 'FBXLoader',
        meshCount: 0,
        vertexCount: 0,
        skinnedMeshCount: 0,
        boneCount: 0,
        animationClips: [],
        materialCount: 0,
        textureCount: 0,
        boundingBox: null,
        fallbackUsed: 'trc_local_nigerian_characters',
        errorReason: err instanceof Error ? err.message : String(err),
        httpStatus: extractHttpStatusFromError(err),
        required: false,
      });
      return null;
    }
  })();

  return cachedLibraryPromise;
}

/**
 * Applies modular Lagos character appearance (clothing color, skin/trim accent, build scale,
 * and bone-parented cap / headwrap / sunglasses) WITHOUT altering the Mixamo skeleton or skinning.
 */
export function applyModularAppearanceToMixamoRig(
  character: LoadedMixamoCharacter,
  style: MixamoAppearanceStyle,
) {
  const bodyColor = new THREE.Color(style.hasHighVisVest ? '#84cc16' : style.primaryColor);
  const accentColor = new THREE.Color(style.accentColor);

  character.root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const isJoints = /joint/i.test(mesh.name);
    const mat = new THREE.MeshStandardMaterial({
      color: isJoints ? accentColor : bodyColor,
      roughness: isJoints ? 0.58 : 0.72,
      metalness: isJoints ? 0.08 : 0.04,
      emissive: style.hasHighVisVest && !isJoints ? new THREE.Color('#3f6212') : new THREE.Color(0x000000),
      emissiveIntensity: style.hasHighVisVest && !isJoints ? 0.22 : 0,
    });
    // Dispose previously cloned modular material if present
    if (mesh.userData.__trcModularMat && typeof mesh.userData.__trcModularMat.dispose === 'function') {
      mesh.userData.__trcModularMat.dispose();
    }
    mesh.material = mat;
    mesh.userData.__trcModularMat = mat;
  });

  // Subtle non-destructive proportion scaling for gender / build variety
  const baseScale = character.root.userData.__trcBaseScale || character.root.scale.y || 0.00953;
  character.root.userData.__trcBaseScale = baseScale;
  const widthFactor =
    (style.gender === 'female' ? 0.92 : 1.0) *
    (style.build === 'broad' ? 1.09 : style.build === 'slim' ? 0.92 : 1.0);
  const heightFactor = style.gender === 'female' ? 0.96 : 1.0;
  character.root.scale.set(baseScale * widthFactor, baseScale * heightFactor, baseScale * widthFactor);

  // Attach non-destructive modular headwear/sunglasses onto mixamorigHead bone (authored in cm)
  const headBone = character.bonesByCanonicalName.get('Head');
  if (headBone) {
    if (character.accessoryGroup) {
      headBone.remove(character.accessoryGroup);
      character.accessoryGroup.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
      character.accessoryGroup = undefined;
    }

    if (style.hasCap || style.hasHeadwrap || style.hasSunglasses) {
      const acc = new THREE.Group();
      if (style.hasCap) {
        const capMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.78 });
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(11.8, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
          capMat,
        );
        dome.position.set(0, 12.2, 1.0);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(17, 1.8, 12), capMat);
        brim.position.set(0, 12.5, 11.5);
        acc.add(dome, brim);
      } else if (style.hasHeadwrap) {
        const wrapMat = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.78 });
        const wrap = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 11.4, 11, 10), wrapMat);
        wrap.position.set(0, 14.5, 0.5);
        acc.add(wrap);
      }

      if (style.hasSunglasses) {
        const shadeMat = new THREE.MeshStandardMaterial({
          color: '#09090b',
          roughness: 0.12,
          metalness: 0.85,
        });
        const shades = new THREE.Mesh(new THREE.BoxGeometry(15.5, 3.8, 3.5), shadeMat);
        shades.position.set(0, 9.2, 10.6);
        acc.add(shades);
      }

      headBone.add(acc);
      character.accessoryGroup = acc;
    }
  }
}

/**
 * Instantiates a playable cloned Mixamo character rig with an AnimationMixer state machine.
 */
export function instantiateMixamoCharacter(
  sourceObject: THREE.Object3D,
  report: MixamoInspectionReport,
  boundClips: Partial<Record<AnimationActionKey, THREE.AnimationClip>>,
  style?: MixamoAppearanceStyle,
): LoadedMixamoCharacter {
  const cloned = cloneSkinned(sourceObject);
  cloned.userData.__trcCharacterRoot = true;
  const mixer = new THREE.AnimationMixer(cloned);
  const actions: Partial<Record<AnimationActionKey, THREE.AnimationAction>> = {};
  const bonesByCanonicalName = new Map<string, THREE.Bone>();

  cloned.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.frustumCulled = false;
    }
    if ((child as THREE.Bone).isBone) {
      const { canonical } = normalizeMixamoBoneName(child.name);
      if (!bonesByCanonicalName.has(canonical)) {
        bonesByCanonicalName.set(canonical, child as THREE.Bone);
      }
    }
  });

  const manifestMap = new Map(INITIAL_MIXAMO_ANIMATION_MANIFEST.map((m) => [m.action, m]));
  for (const [key, clip] of Object.entries(boundClips) as [AnimationActionKey, THREE.AnimationClip][]) {
    if (!clip) continue;
    const retargeted = retargetClipToPrefix(clip, report.detectedPrefix, true);
    const act = mixer.clipAction(retargeted);
    const meta = manifestMap.get(key);
    if (meta && !meta.loop) {
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = true;
    }
    actions[key] = act;
  }

  const loadedChar: LoadedMixamoCharacter = {
    root: cloned,
    mixer,
    actions,
    currentAction: null,
    bonesByCanonicalName,
    report,
    dispose: () => {
      mixer.stopAllAction();
      cloned.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.userData?.__trcModularMat && typeof m.userData.__trcModularMat.dispose === 'function') {
          m.userData.__trcModularMat.dispose();
        }
      });
    },
  };

  if (style) {
    applyModularAppearanceToMixamoRig(loadedChar, style);
  }

  return loadedChar;
}

/** Vertical offset so Mixamo hips (~0.95m above root) align cleanly with vehicle seat cushions & roof clearance */
export const MIXAMO_SEATED_Y_OFFSET = -0.78;

/** Smoothly crossfades Mixamo AnimationMixer state & applies procedural vehicle steering/gear/mirror IK */
export function stepMixamoCharacter(
  character: LoadedMixamoCharacter,
  desiredState: AnimationActionKey,
  dt: number,
  options?: { steerInput?: number; inVehicle?: boolean; gearShiftPulse?: number },
) {
  const nextAction =
    character.actions[desiredState] ||
    character.actions.idle ||
    character.actions.standing;

  if (nextAction && character.currentAction !== desiredState) {
    const prevAction = character.currentAction ? character.actions[character.currentAction] : null;
    if (prevAction && prevAction !== nextAction) {
      nextAction.reset().setEffectiveWeight(1).fadeIn(0.22).play();
      prevAction.fadeOut(0.22);
    } else {
      // Snap immediately into the first pose so characters never appear mid-blend from T-pose
      nextAction.reset().setEffectiveWeight(1).play();
    }
    character.currentAction = desiredState;
  }

  character.mixer.update(dt);

  // Apply procedural vehicle steering, gear-shift reach & mirror-check IK overlay on top of Mixamo skeleton
  if (options?.inVehicle) {
    const steer = Math.max(-1, Math.min(1, options.steerInput || 0));
    const head = character.bonesByCanonicalName.get('Head');
    const leftArm = character.bonesByCanonicalName.get('LeftArm');
    const rightArm = character.bonesByCanonicalName.get('RightArm');
    const leftForeArm = character.bonesByCanonicalName.get('LeftForeArm');
    const rightForeArm = character.bonesByCanonicalName.get('RightForeArm');

    if (head) head.rotation.y += steer * 0.28;
    if (leftArm) {
      leftArm.rotation.x -= 0.36 + steer * 0.14;
    }
    if (rightArm) {
      rightArm.rotation.x -= 0.36 - steer * 0.14 - (options.gearShiftPulse || 0) * 0.2;
    }
    if (leftForeArm) leftForeArm.rotation.y -= 0.18;
    if (rightForeArm) rightForeArm.rotation.y += 0.18;
  }
}
