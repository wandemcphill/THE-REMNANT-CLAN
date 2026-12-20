/**
 * TRC ARENA — PENALTY CLASH
 * Mixamo Character Loader & Anatomical Human Footballer Skinning System
 * Exclusively uses TRC-DANFO's verified 65-bone Mixamo rig (Idle Transition (1).fbx)
 * cloned via SkeletonUtils.clone.
 *
 * Paints anatomical vertex colors directly onto Alpha_Surface and Alpha_Joints using
 * each vertex's real Mixamo bone weights + bind-pose height so every shooter & goalkeeper
 * renders as a cohesive, realistic human football player (hair, skin tone, jersey, shorts,
 * bare athletic knees, socks, boots, and keeper gloves) with zero helmets or biker artifacts.
 */

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';
import {
  MIXAMO_BASE_CHARACTER_URL,
  MIXAMO_CLIP_MANIFEST,
  detectSkeletonPrefix,
  getCanonicalBoneName,
  indexMixamoBones,
  retargetClipToSkeleton,
  type MixamoClipKey,
} from './MixamoAssetManifest';
import {
  BODY_BUILD_META,
  clampHeightCm,
  type CharacterAppearance,
  type JerseyPattern,
  type PlayerIdentity,
} from '../types';

export interface LoadedCharacterRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  bones: Map<string, THREE.Bone>;
  prefix: string;
  baseScaleFactor: number;
  baseMinY: number;
  skinnedMeshes: THREE.SkinnedMesh[];
  clips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>;
  disposables: { dispose: () => void }[];
}

export type AnatomicalZone =
  | 'hair'
  | 'skin'
  | 'shirt'
  | 'shorts'
  | 'socks'
  | 'boots'
  | 'gloves';

interface CachedBaseAssets {
  baseGroup: THREE.Group;
  scaleFactor: number;
  baseMinY: number;
  prefix: string;
  essentialClips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>;
  secondaryClips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>;
  secondaryLoaded: boolean;
}

let cachedAssetsPromise: Promise<CachedBaseAssets> | null = null;
const secondaryListeners = new Set<(clips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>) => void>();
const fbxLoader = new FBXLoader();

async function loadFbx(url: string): Promise<THREE.Group> {
  // Clip paths contain spaces ("left strafe.fbx", "Offensive Idle.fbx"). An unencoded URL 404s.
  const encoded = encodeURI(url);
  try {
    return await fbxLoader.loadAsync(encoded);
  } catch (firstErr) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    try {
      return await fbxLoader.loadAsync(encoded);
    } catch {
      throw firstErr;
    }
  }
}

async function loadClipSafe(
  url: string,
  targetPrefix: string,
  inPlaceRoot: boolean,
  key: MixamoClipKey,
  required: boolean,
): Promise<THREE.AnimationClip | null> {
  try {
    const fbx = await loadFbx(url);
    const clip = fbx.animations?.find((candidate) => candidate.duration > 0.05 && candidate.tracks.length > 0) ?? fbx.animations?.[0];
    if (!clip) {
      reportAssetHealth({
        game: 'trc-penalty-clash',
        scene: 'characters',
        assetId: `clip:${key}`,
        expectedUrl: url,
        actualUrl: url,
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
        fallbackUsed: null,
        errorReason: `No valid animation clip found in ${url}`,
        httpStatus: 200,
        required,
      });
      return null;
    }
    const retargeted = retargetClipToSkeleton(clip, targetPrefix, inPlaceRoot, key);
    reportAssetHealth({
      game: 'trc-penalty-clash',
      scene: 'characters',
      assetId: `clip:${key}`,
      expectedUrl: url,
      actualUrl: url,
      status: 'loaded',
      loaderType: 'FBXLoader',
      meshCount: 0,
      vertexCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      animationClips: [retargeted.name],
      materialCount: 0,
      textureCount: 0,
      boundingBox: null,
      fallbackUsed: null,
      errorReason: null,
      httpStatus: 200,
      required,
    });
    return retargeted;
  } catch (err) {
    reportAssetHealth({
      game: 'trc-penalty-clash',
      scene: 'characters',
      assetId: `clip:${key}`,
      expectedUrl: url,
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
      fallbackUsed: null,
      errorReason: err instanceof Error ? err.message : String(err),
      httpStatus: extractHttpStatusFromError(err),
      required,
    });
    return null;
  }
}

async function getOrLoadBaseAssets(): Promise<CachedBaseAssets> {
  if (cachedAssetsPromise) return cachedAssetsPromise;

  cachedAssetsPromise = (async () => {
    try {
      const baseGroup = await loadFbx(MIXAMO_BASE_CHARACTER_URL);
      baseGroup.updateMatrixWorld(true);

      const metrics = inspectObject3DAssetMetrics(baseGroup, baseGroup.animations);
      if (metrics.isDegenerate || metrics.skinnedMeshCount === 0 || metrics.boneCount < 20) {
        throw new Error(
          `Penalty Clash base Mixamo rig failed validation (meshes=${metrics.meshCount}, skinned=${metrics.skinnedMeshCount}, bones=${metrics.boneCount})`,
        );
      }

      const bbox = new THREE.Box3().setFromObject(baseGroup);
      const size = new THREE.Vector3();
      bbox.getSize(size);
      const rawHeight = size.y > 0.1 ? size.y : 180.5;
      const scaleFactor = 1.80 / rawHeight;
      const prefix = detectSkeletonPrefix(baseGroup);

      const essentialEntries = MIXAMO_CLIP_MANIFEST.filter((e) => e.tier === 'essential');
      const essentialResults = await Promise.all(
        essentialEntries.map((entry) =>
          loadClipSafe(entry.url, prefix, entry.inPlaceRoot, entry.key, true).then((clip) => [entry.key, clip] as const),
        ),
      );

      const essentialClips: Partial<Record<MixamoClipKey, THREE.AnimationClip>> = {};
      for (const [k, clip] of essentialResults) {
        if (clip) essentialClips[k] = clip;
      }
      const missingEssential = essentialEntries
        .filter((entry) => !essentialClips[entry.key])
        .map((entry) => entry.key);
      if (missingEssential.length > 0) {
        throw new Error(`Required Mixamo football motions failed to load: ${missingEssential.join(', ')}`);
      }

      reportAssetHealth({
        game: 'trc-penalty-clash',
        scene: 'characters',
        assetId: 'character:mixamo_base_65bone',
        expectedUrl: MIXAMO_BASE_CHARACTER_URL,
        actualUrl: MIXAMO_BASE_CHARACTER_URL,
        status: 'loaded',
        loaderType: 'FBXLoader',
        meshCount: metrics.meshCount,
        vertexCount: metrics.vertexCount,
        skinnedMeshCount: metrics.skinnedMeshCount,
        boneCount: metrics.boneCount,
        animationClips: Object.keys(essentialClips),
        materialCount: metrics.materialCount,
        textureCount: metrics.textureCount,
        boundingBox: metrics.boundingBox,
        fallbackUsed: null,
        errorReason: null,
        httpStatus: 200,
        required: true,
      });

      const cache: CachedBaseAssets = {
        baseGroup,
        scaleFactor,
        baseMinY: bbox.min.y,
        prefix,
        essentialClips,
        secondaryClips: {},
        secondaryLoaded: false,
      };

      const secondaryEntries = MIXAMO_CLIP_MANIFEST.filter((e) => e.tier === 'secondary');
      void Promise.all(
        secondaryEntries.map((entry) =>
          loadClipSafe(entry.url, prefix, entry.inPlaceRoot, entry.key, false).then((clip) => [entry.key, clip] as const),
        ),
      ).then((results) => {
        for (const [k, clip] of results) {
          if (clip) cache.secondaryClips[k] = clip;
        }
        cache.secondaryLoaded = true;
        for (const listener of secondaryListeners) {
          listener(cache.secondaryClips);
        }
      });

      return cache;
    } catch (err) {
      // Evict rejected promise so subsequent retries can recover
      cachedAssetsPromise = null;
      reportAssetHealth({
        game: 'trc-penalty-clash',
        scene: 'characters',
        assetId: 'character:mixamo_base_65bone',
        expectedUrl: MIXAMO_BASE_CHARACTER_URL,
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
        fallbackUsed: null,
        errorReason: err instanceof Error ? err.message : String(err),
        httpStatus: extractHttpStatusFromError(err),
        required: true,
      });
      throw err;
    }
  })();

  return cachedAssetsPromise;
}

export function onSecondaryMixamoClipsReady(
  listener: (clips: Partial<Record<MixamoClipKey, THREE.AnimationClip>>) => void,
): () => void {
  secondaryListeners.add(listener);
  if (cachedAssetsPromise) {
    void cachedAssetsPromise.then((cache) => {
      if (cache.secondaryLoaded) listener(cache.secondaryClips);
    });
  }
  return () => {
    secondaryListeners.delete(listener);
  };
}

/**
 * Pure anatomical classifier mapping a vertex's dominant Mixamo bone + bind-pose height (0..180cm)
 * into clean human football kit zones (hair, skin, shirt, shorts, socks, boots, keeper gloves).
 * Exported for automated unit tests verifying skin tone never recolours uniform or boots.
 */
export function classifyVertexAnatomicalZone(params: {
  canonicalBone: string;
  yCm: number;
  zCm: number;
  role: 'shooter' | 'goalkeeper';
}): AnatomicalZone {
  const { canonicalBone, yCm, zCm, role } = params;
  const b = canonicalBone.toLowerCase();

  // Head & Neck: natural hair cap on crown/back + human skin on face, jaw, ears & neck
  if (b.includes('head')) {
    if (yCm >= 170.5 || (zCm < -2.2 && yCm >= 162.5)) {
      return 'hair';
    }
    return 'skin';
  }
  if (b.includes('neck')) {
    return 'skin';
  }

  // Hands & Fingers: goalkeeper wears gloves; shooter has bare skin hands
  if (b.includes('hand')) {
    return role === 'goalkeeper' ? 'gloves' : 'skin';
  }

  // Forearms: goalkeeper wears long-sleeve jersey; shooter has bare muscular forearms
  if (b.includes('forearm')) {
    return role === 'goalkeeper' ? 'shirt' : 'skin';
  }

  // Upper Arms & Shoulders: short-sleeve jersey covers shoulder + upper half of bicep
  if (b.includes('shoulder')) {
    return 'shirt';
  }
  if (b.includes('arm')) {
    if (role === 'goalkeeper') return 'shirt';
    return yCm >= 127.0 ? 'shirt' : 'skin';
  }

  // Torso Spine: football jersey
  if (b.includes('spine')) {
    return 'shirt';
  }

  // Hips / Waistband: shorts
  if (b.includes('hips')) {
    return yCm >= 103.5 ? 'shirt' : 'shorts';
  }

  // Upper Legs (Thighs): shorts down to mid-thigh, bare athletic skin above knee
  if (b.includes('upleg')) {
    return yCm >= 62.0 ? 'shorts' : 'skin';
  }

  // Lower Legs (Knees & Shins): bare knee down to top of football socks, then socks down to ankle
  if (b.includes('leg')) {
    if (yCm >= 45.0) return 'skin';
    if (yCm >= 11.5) return 'socks';
    return 'boots';
  }

  // Feet & Toes: football boots
  if (b.includes('foot') || b.includes('toe')) {
    return 'boots';
  }

  // Fallback by height
  if (yCm >= 156) return 'skin';
  if (yCm >= 100) return 'shirt';
  if (yCm >= 62) return 'shorts';
  if (yCm >= 45) return 'skin';
  if (yCm >= 11.5) return 'socks';
  return 'boots';
}

/**
 * Pure geometric jersey pattern evaluator for Mixamo bind-pose shirt vertices (cm units).
 * Strictly operates ONLY on vertices already classified as 'shirt' so skin/shorts/boots stay isolated.
 */
export function isJerseyPatternAccentVertex(
  pattern: JerseyPattern | undefined,
  xCm: number,
  yCm: number,
): boolean {
  if (!pattern || pattern === 'solid') return false;
  switch (pattern) {
    case 'vertical_stripes': {
      const band = Math.floor((xCm + 100) / 5.5);
      return band % 2 === 0;
    }
    case 'horizontal_hoops': {
      const band = Math.floor(yCm / 6.5);
      return band % 2 === 0;
    }
    case 'diagonal_sash': {
      const diag = xCm * 0.95 + (yCm - 122) * 0.72;
      return Math.abs(diag) <= 5.5;
    }
    case 'chevron': {
      const vCenter = 131 - Math.abs(xCm) * 0.55;
      return Math.abs(yCm - vCenter) <= 3.8;
    }
    case 'half_split': {
      return xCm >= 0;
    }
    default:
      return false;
  }
}

/**
 * Resolves a complete CharacterAppearance from either rich CharacterAppearance or legacy PlayerIdentity.
 */
export function resolveCharacterAppearance(
  identity: PlayerIdentity,
  role: 'shooter' | 'goalkeeper',
): CharacterAppearance {
  if (identity.appearance) return identity.appearance;
  return {
    id: identity.id,
    displayName: identity.displayName,
    shortTag: identity.shortTag,
    squadNumber: identity.squadNumber,
    skinToneHex: role === 'shooter' ? '#54311D' : '#73462A',
    hairHex: '#17120F',
    heightCm: role === 'shooter' ? 181 : 191,
    shirtHex: role === 'shooter' ? '#1C2845' : '#0E7C5B',
    shortsHex: role === 'shooter' ? '#121622' : '#0F1A18',
    socksHex: role === 'shooter' ? '#F5C542' : '#0E7C5B',
    bootsHex: role === 'shooter' ? '#181B24' : '#181B24',
    gloveHex: role === 'goalkeeper' ? '#F4F7FA' : undefined,
    dominantFoot: 'right',
    runUpStyle: 'classic',
    shotTechnique: 'placed',
  };
}

/**
 * Applies anatomical vertex colors (hair, true skin tone, jersey, shorts, knees, socks, boots, gloves)
 * and proportional height scaling (`heightCm / 180`) onto a live cloned Mixamo rig.
 */
export function applyAppearanceToRig(
  rig: LoadedCharacterRig,
  appearance: CharacterAppearance,
  role: 'shooter' | 'goalkeeper',
): void {
  const palette: Record<AnatomicalZone, THREE.Color> = {
    hair: new THREE.Color(appearance.hairHex || '#17120F'),
    skin: new THREE.Color(appearance.skinToneHex || '#54311D'),
    shirt: new THREE.Color(appearance.shirtHex || (role === 'shooter' ? '#1C2845' : '#0E7C5B')),
    shorts: new THREE.Color(appearance.shortsHex || '#141822'),
    socks: new THREE.Color(appearance.socksHex || '#F5C542'),
    boots: new THREE.Color(appearance.bootsHex || '#191C24'),
    gloves: new THREE.Color(appearance.gloveHex || '#F4F7FA'),
  };

  // Custom secondary jersey color (falls back to clean lighter trim tint if unset)
  const shirtAccent = appearance.shirtSecondaryHex
    ? new THREE.Color(appearance.shirtSecondaryHex)
    : palette.shirt.clone().offsetHSL(0, 0.05, 0.14);
  const jerseyPattern = appearance.jerseyPattern ?? 'solid';

  for (const mesh of rig.skinnedMeshes) {
    const geom = mesh.geometry;
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const skinIdx = geom.attributes.skinIndex as THREE.BufferAttribute | undefined;
    const skinW = geom.attributes.skinWeight as THREE.BufferAttribute | undefined;
    const skeletonBones = mesh.skeleton?.bones ?? [];

    let colorAttr = geom.attributes.color as THREE.BufferAttribute | undefined;
    if (!colorAttr || colorAttr.count !== pos.count) {
      colorAttr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
      geom.setAttribute('color', colorAttr);
    }

    const arr = colorAttr.array as Float32Array;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const xCm = pos.getX(i);
      const yCm = pos.getY(i);
      const zCm = pos.getZ(i);

      // Determine dominant bone influencing this vertex
      let bestBone = '';
      if (skinIdx && skinW && skeletonBones.length > 0) {
        let maxWeight = -1;
        let maxBoneIndex = 0;
        for (let k = 0; k < 4; k++) {
          const w = skinW.getComponent(i, k);
          if (w > maxWeight) {
            maxWeight = w;
            maxBoneIndex = Math.round(skinIdx.getComponent(i, k));
          }
        }
        const boneObj = skeletonBones[maxBoneIndex];
        if (boneObj) {
          bestBone = getCanonicalBoneName(boneObj.name);
        }
      }

      const zone = classifyVertexAnatomicalZone({
        canonicalBone: bestBone,
        yCm,
        zCm,
        role,
      });

      let c = palette[zone];
      // Apply custom jersey collar trim and selected 3D kit pattern strictly to shirt vertices
      if (zone === 'shirt') {
        if ((yCm > 144.0 && yCm < 148.5) || isJerseyPatternAccentVertex(jerseyPattern, xCm, yCm)) {
          c = shirtAccent;
        }
      }

      arr[i * 3] = c.r;
      arr[i * 3 + 1] = c.g;
      arr[i * 3 + 2] = c.b;
    }

    colorAttr.needsUpdate = true;
  }

  // Proportional human height scaling (150 cm .. 205 cm) + subtle natural body build width
  const heightRatio = clampHeightCm(appearance.heightCm) / 180;
  const finalScale = rig.baseScaleFactor * heightRatio;
  const buildWidth = BODY_BUILD_META[appearance.bodyBuild ?? 'athletic']?.widthScale ?? 1.0;
  rig.modelRoot.scale.set(finalScale * buildWidth, finalScale, finalScale * buildWidth);
  rig.modelRoot.position.y = -rig.baseMinY * finalScale;
}

/**
 * Clones the shared TRC-DANFO Mixamo humanoid cleanly via SkeletonUtils.clone, clones its geometry
 * buffers for independent per-player customisation, and applies natural matte human + fabric shading.
 */
export async function createClonedFootballCharacter(
  role: 'shooter' | 'goalkeeper',
  identity: PlayerIdentity,
): Promise<LoadedCharacterRig> {
  const assets = await getOrLoadBaseAssets();
  const cloned = SkeletonUtils.clone(assets.baseGroup);

  const root = new THREE.Group();
  root.name = role === 'shooter' ? 'TRC_PenaltyShooterRig' : 'TRC_GoalkeeperRig';
  root.add(cloned);

  const disposables: { dispose: () => void }[] = [];
  const skinnedMeshes: THREE.SkinnedMesh[] = [];

  // Unified matte human/fabric PBR material using anatomical vertex colors (no glossy plastic/biker look!)
  const unifiedMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.76,
    metalness: 0.02,
  });
  disposables.push(unifiedMat);

  cloned.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    // Clone geometry so each cloned character holds its own anatomical vertex color buffer
    mesh.geometry = mesh.geometry.clone();
    disposables.push(mesh.geometry);

    mesh.material = unifiedMat;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    skinnedMeshes.push(mesh);
  });

  const bones = indexMixamoBones(cloned);
  const clips: Partial<Record<MixamoClipKey, THREE.AnimationClip>> = {
    ...assets.essentialClips,
    ...assets.secondaryClips,
  };

  const rig: LoadedCharacterRig = {
    root,
    modelRoot: cloned,
    bones,
    prefix: assets.prefix,
    baseScaleFactor: assets.scaleFactor,
    baseMinY: assets.baseMinY,
    skinnedMeshes,
    clips,
    disposables,
  };

  const appearance = resolveCharacterAppearance(identity, role);
  applyAppearanceToRig(rig, appearance, role);
  return rig;
}
