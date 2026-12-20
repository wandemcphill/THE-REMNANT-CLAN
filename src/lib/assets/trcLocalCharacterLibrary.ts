/**
 * TRC Shared Local Rigged Nigerian Character Library.
 *
 * Loads and clones the 12 git-tracked, PBR-textured, rigged Ara3D character GLBs:
 *  - 10 culturally diverse Nigerian avatars (`/assets/avatars/glb/*.glb`, 29 joints, 10 embedded clips)
 *  - 2 full-rig Ara3D adults (`/japa/runtime/global/characters/ara_adult_*.glb`, 69–70 joints, Idle/Walk/Run)
 *
 * Used by TRC Danfo (primary characters for driver, conductor, passengers, traders,
 * mechanics, traffic officials, and roadside NPCs) and JAPA (immediate zero-CDN local
 * crowd & automatic fallback when live `ara3d` CDN generation fails).
 *
 * Safeguards:
 *  - Singleton GLTF cache that evicts failed promises immediately (never permanently caches null).
 *  - Official Three.js `SkeletonUtils.clone` with independent `THREE.AnimationMixer` per instance.
 *  - Grounding normalization (`min.y === 0`), `__trcCharacterRoot = true` tagging, and
 *    seated upper-body clip composition so seated riders never stand through roofs or float.
 *  - Full runtime telemetry reporting via `reportAssetHealth`.
 */

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from './runtimeAssetHealth';

export type TrcCharacterGender = 'male' | 'female';

export type TrcCharacterRole =
  | 'player_driver'
  | 'conductor'
  | 'commuter_male'
  | 'commuter_female'
  | 'trader'
  | 'mechanic'
  | 'traffic_official'
  | 'pedestrian_male'
  | 'pedestrian_female'
  | 'pedestrian';

export type TrcCharacterAction =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sit'
  | 'sit_talk'
  | 'drive'
  | 'hail'
  | 'call_passengers'
  | 'talk'
  | 'argue'
  | 'point'
  | 'look_around'
  | 'celebrate';

export interface TrcLocalCharacterSpec {
  readonly id: string;
  readonly label: string;
  readonly gender: TrcCharacterGender;
  readonly culture: 'yoruba' | 'igbo' | 'hausa' | 'modern';
  readonly url: string;
  readonly expectedClips: readonly string[];
  readonly rigType: 'ara_game_lite_29' | 'ara_mixamo_69';
}

export const TRC_LOCAL_CHARACTER_POOL: readonly TrcLocalCharacterSpec[] = [
  {
    id: 'yoruba_male_adewale',
    label: 'Adewale (Yoruba Male)',
    gender: 'male',
    culture: 'yoruba',
    url: '/assets/avatars/glb/yoruba_male_adewale.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'yoruba_female_funmilayo',
    label: 'Funmilayo (Yoruba Female)',
    gender: 'female',
    culture: 'yoruba',
    url: '/assets/avatars/glb/yoruba_female_funmilayo.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'igbo_male_emeka',
    label: 'Emeka (Igbo Male)',
    gender: 'male',
    culture: 'igbo',
    url: '/assets/avatars/glb/igbo_male_emeka.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'igbo_female_ngozi',
    label: 'Ngozi (Igbo Female)',
    gender: 'female',
    culture: 'igbo',
    url: '/assets/avatars/glb/igbo_female_ngozi.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'hausa_male_ibrahim',
    label: 'Ibrahim (Hausa Male)',
    gender: 'male',
    culture: 'hausa',
    url: '/assets/avatars/glb/hausa_male_ibrahim.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'hausa_female_amina',
    label: 'Amina (Hausa Female)',
    gender: 'female',
    culture: 'hausa',
    url: '/assets/avatars/glb/hausa_female_amina.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'modern_male_young',
    label: 'Lagos Young Male',
    gender: 'male',
    culture: 'modern',
    url: '/assets/avatars/glb/modern_male_young.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'modern_male_mature',
    label: 'Lagos Mature Male',
    gender: 'male',
    culture: 'modern',
    url: '/assets/avatars/glb/modern_male_mature.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'modern_female_young',
    label: 'Lagos Young Female',
    gender: 'female',
    culture: 'modern',
    url: '/assets/avatars/glb/modern_female_young.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'modern_female_mature',
    label: 'Lagos Mature Female',
    gender: 'female',
    culture: 'modern',
    url: '/assets/avatars/glb/modern_female_mature.glb',
    expectedClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    rigType: 'ara_game_lite_29',
  },
  {
    id: 'ara_adult_male_01',
    label: 'Lagos Executive Male',
    gender: 'male',
    culture: 'modern',
    url: '/japa/runtime/global/characters/ara_adult_male_01.glb',
    expectedClips: ['Idle', 'Walk', 'Run'],
    rigType: 'ara_mixamo_69',
  },
  {
    id: 'ara_adult_female_01',
    label: 'Lagos Executive Female',
    gender: 'female',
    culture: 'modern',
    url: '/japa/runtime/global/characters/ara_adult_female_01.glb',
    expectedClips: ['Idle', 'Walk', 'Run'],
    rigType: 'ara_mixamo_69',
  },
] as const;

export const TRC_LOCAL_CHARACTER_BY_ID: Readonly<Record<string, TrcLocalCharacterSpec>> =
  Object.fromEntries(TRC_LOCAL_CHARACTER_POOL.map((s) => [s.id, s]));

const ROLE_POOLS: Record<TrcCharacterRole, readonly string[]> = {
  player_driver: ['yoruba_male_adewale', 'modern_male_young', 'igbo_male_emeka'],
  conductor: ['modern_male_young', 'igbo_male_emeka', 'hausa_male_ibrahim'],
  commuter_male: [
    'yoruba_male_adewale',
    'igbo_male_emeka',
    'hausa_male_ibrahim',
    'modern_male_young',
    'modern_male_mature',
    'ara_adult_male_01',
  ],
  commuter_female: [
    'yoruba_female_funmilayo',
    'igbo_female_ngozi',
    'hausa_female_amina',
    'modern_female_young',
    'modern_female_mature',
    'ara_adult_female_01',
  ],
  trader: [
    'yoruba_female_funmilayo',
    'igbo_female_ngozi',
    'hausa_female_amina',
    'yoruba_male_adewale',
    'modern_female_mature',
  ],
  mechanic: ['modern_male_mature', 'hausa_male_ibrahim', 'igbo_male_emeka'],
  traffic_official: ['modern_male_mature', 'modern_female_mature', 'yoruba_male_adewale'],
  pedestrian_male: [
    'modern_male_young',
    'yoruba_male_adewale',
    'igbo_male_emeka',
    'hausa_male_ibrahim',
    'modern_male_mature',
    'ara_adult_male_01',
  ],
  pedestrian_female: [
    'modern_female_young',
    'yoruba_female_funmilayo',
    'igbo_female_ngozi',
    'hausa_female_amina',
    'modern_female_mature',
    'ara_adult_female_01',
  ],
  pedestrian: TRC_LOCAL_CHARACTER_POOL.map((s) => s.id),
};

export function selectLocalCharacterSpec(
  role: TrcCharacterRole,
  seed: number | string = 0,
): TrcLocalCharacterSpec {
  const pool = ROLE_POOLS[role] ?? ROLE_POOLS.pedestrian;
  let hash = 0;
  if (typeof seed === 'number') {
    hash = Math.abs(Math.floor(seed));
  } else {
    for (let i = 0; i < seed.length; i += 1) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
  }
  const id = pool[hash % pool.length];
  return TRC_LOCAL_CHARACTER_BY_ID[id] ?? TRC_LOCAL_CHARACTER_POOL[0];
}

export interface TrcLocalCharacterInstance {
  readonly spec: TrcLocalCharacterSpec;
  readonly root: THREE.Group;
  readonly mixer: THREE.AnimationMixer;
  readonly clipNames: readonly string[];
  readonly boneCount: number;
  readonly skinnedMeshCount: number;
  setAction(action: TrcCharacterAction, timeScale?: number): void;
  getAction(): TrcCharacterAction;
  update(dt: number): void;
  dispose(): void;
}

interface CachedTemplate {
  spec: TrcLocalCharacterSpec;
  gltf: GLTF;
  rawHeight: number;
  rawMinY: number;
  clipsByName: Map<string, THREE.AnimationClip>;
  seatedClipsByName: Map<string, THREE.AnimationClip>;
  boneCount: number;
  skinnedMeshCount: number;
}

const LOWER_BODY_PREFIXES = [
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
  'mixamorigHips.',
  'mixamorigLeftUpLeg.',
  'mixamorigLeftLeg.',
  'mixamorigLeftFoot.',
  'mixamorigRightUpLeg.',
  'mixamorigRightLeg.',
  'mixamorigRightFoot.',
];

function isLowerBodyTrack(trackName: string): boolean {
  return LOWER_BODY_PREFIXES.some((p) => trackName.startsWith(p));
}

function buildSeatedCompositeClip(
  sitClip: THREE.AnimationClip,
  upperClip: THREE.AnimationClip,
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const t of sitClip.tracks) {
    if (isLowerBodyTrack(t.name)) tracks.push(t.clone());
  }
  for (const t of upperClip.tracks) {
    if (!isLowerBodyTrack(t.name)) tracks.push(t.clone());
  }
  return new THREE.AnimationClip(
    `Seated_${upperClip.name}`,
    Math.max(upperClip.duration, 0.5),
    tracks,
  );
}

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, Promise<CachedTemplate>>();

async function loadWithSingleRetry(url: string): Promise<GLTF> {
  try {
    return await gltfLoader.loadAsync(url);
  } catch (firstErr) {
    await new Promise((r) => setTimeout(r, 350));
    try {
      return await gltfLoader.loadAsync(url);
    } catch {
      throw firstErr;
    }
  }
}

export function loadLocalCharacterTemplate(
  specId: string,
  telemetryContext?: { game: string; scene: string },
): Promise<CachedTemplate> {
  const spec = TRC_LOCAL_CHARACTER_BY_ID[specId];
  if (!spec) {
    return Promise.reject(new Error(`Unknown TRC local character ID: ${specId}`));
  }

  const existing = templateCache.get(spec.id);
  if (existing) return existing;

  const game = telemetryContext?.game ?? 'shared';
  const scene = telemetryContext?.scene ?? 'characters';

  reportAssetHealth({
    game,
    scene,
    assetId: `character:${spec.id}`,
    expectedUrl: spec.url,
    actualUrl: null,
    status: 'loading',
    loaderType: 'GLTFLoader',
    meshCount: 0,
    vertexCount: 0,
    skinnedMeshCount: 0,
    boneCount: 0,
    animationClips: [],
    materialCount: 0,
    textureCount: 0,
    boundingBox: null,
    fallbackUsed: null,
    errorReason: null,
    httpStatus: null,
    required: true,
  });

  const promise = loadWithSingleRetry(spec.url)
    .then((gltf) => {
      const metrics = inspectObject3DAssetMetrics(gltf.scene, gltf.animations);
      if (metrics.isDegenerate || metrics.skinnedMeshCount === 0) {
        throw new Error(
          `Character GLB "${spec.id}" failed rig validation (meshes=${metrics.meshCount}, skinned=${metrics.skinnedMeshCount}, bones=${metrics.boneCount})`,
        );
      }

      const box = new THREE.Box3().setFromObject(gltf.scene);
      const rawHeight = Math.max(box.max.y - box.min.y, 0.5);

      const clipsByName = new Map<string, THREE.AnimationClip>();
      for (const clip of gltf.animations) {
        clipsByName.set(clip.name, clip);
      }

      const seatedClipsByName = new Map<string, THREE.AnimationClip>();
      const sitClip =
        clipsByName.get('Sit idle (chair)') ??
        gltf.animations.find((c) => /sit/i.test(c.name)) ??
        null;
      if (sitClip) {
        seatedClipsByName.set('Sit idle (chair)', sitClip);
        for (const [name, clip] of clipsByName.entries()) {
          if (name === sitClip.name) continue;
          seatedClipsByName.set(name, buildSeatedCompositeClip(sitClip, clip));
        }
      }

      reportAssetHealth({
        game,
        scene,
        assetId: `character:${spec.id}`,
        expectedUrl: spec.url,
        actualUrl: spec.url,
        status: 'loaded',
        loaderType: 'GLTFLoader',
        meshCount: metrics.meshCount,
        vertexCount: metrics.vertexCount,
        skinnedMeshCount: metrics.skinnedMeshCount,
        boneCount: metrics.boneCount,
        animationClips: metrics.animationClips,
        materialCount: metrics.materialCount,
        textureCount: metrics.textureCount,
        boundingBox: metrics.boundingBox,
        fallbackUsed: null,
        errorReason: null,
        httpStatus: 200,
        required: true,
      });

      return {
        spec,
        gltf,
        rawHeight,
        rawMinY: box.min.y,
        clipsByName,
        seatedClipsByName,
        boneCount: metrics.boneCount,
        skinnedMeshCount: metrics.skinnedMeshCount,
      };
    })
    .catch((err) => {
      // Evict from cache so future retries can recover from transient errors
      templateCache.delete(spec.id);
      reportAssetHealth({
        game,
        scene,
        assetId: `character:${spec.id}`,
        expectedUrl: spec.url,
        actualUrl: null,
        status: 'failed',
        loaderType: 'GLTFLoader',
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
    });

  templateCache.set(spec.id, promise);
  return promise;
}

function resolveClipForAction(
  tpl: CachedTemplate,
  action: TrcCharacterAction,
): { clip: THREE.AnimationClip | null; defaultTimeScale: number } {
  const get = (name: string) => tpl.clipsByName.get(name) ?? null;
  const getSeated = (name: string) =>
    tpl.seatedClipsByName.get(name) ?? tpl.clipsByName.get('Sit idle (chair)') ?? get('Idle');

  switch (action) {
    case 'walk':
      return { clip: get('Walk') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'run': {
      const runClip = get('Run');
      if (runClip) return { clip: runClip, defaultTimeScale: 1.0 };
      return { clip: get('Walk') ?? get('Idle'), defaultTimeScale: 1.55 };
    }
    case 'sit':
    case 'drive':
      return { clip: get('Sit idle (chair)') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'sit_talk':
      return { clip: getSeated('Talk with gestures'), defaultTimeScale: 1.0 };
    case 'hail':
      return { clip: get('Cheer') ?? get('Point') ?? get('Talk with gestures') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'call_passengers':
      return { clip: get('Cheer') ?? get('Talk with gestures') ?? get('Idle'), defaultTimeScale: 1.05 };
    case 'talk':
      return { clip: get('Talk with gestures') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'argue':
      return { clip: get('Point') ?? get('Talk with gestures') ?? get('Idle'), defaultTimeScale: 1.1 };
    case 'point':
      return { clip: get('Point') ?? get('Talk with gestures') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'look_around':
      return { clip: get('Look around') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'celebrate':
      return { clip: get('Cheer') ?? get('Clap') ?? get('Laugh') ?? get('Idle'), defaultTimeScale: 1.0 };
    case 'idle':
    default:
      return { clip: get('Idle') ?? tpl.gltf.animations[0] ?? null, defaultTimeScale: 1.0 };
  }
}

export interface CreateLocalCharacterOptions {
  targetHeightM?: number;
  initialAction?: TrcCharacterAction;
  castShadow?: boolean;
  /** Optional subtle accent tint blended slightly onto garment meshes only (never skin/eyes/hair). */
  garmentTintHex?: number;
  game?: string;
  scene?: string;
}

export async function createLocalCharacterInstance(
  specOrId: string | TrcLocalCharacterSpec,
  options: CreateLocalCharacterOptions = {},
): Promise<TrcLocalCharacterInstance> {
  const specId = typeof specOrId === 'string' ? specOrId : specOrId.id;
  const tpl = await loadLocalCharacterTemplate(specId, {
    game: options.game ?? 'shared',
    scene: options.scene ?? 'characters',
  });

  const clonedModel = SkeletonUtils.clone(tpl.gltf.scene);
  const targetHeightM = options.targetHeightM ?? 1.74;
  const scale = targetHeightM / tpl.rawHeight;

  const modelPivot = new THREE.Group();
  modelPivot.name = `trc_char_pivot_${tpl.spec.id}`;
  modelPivot.add(clonedModel);
  modelPivot.scale.setScalar(scale);
  modelPivot.position.y = -tpl.rawMinY * scale;

  const clonedMaterials: THREE.Material[] = [];
  const tintColor = options.garmentTintHex !== undefined ? new THREE.Color(options.garmentTintHex) : null;

  clonedModel.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = options.castShadow ?? true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const nextMats = srcMats.map((m) => {
      if (!m) return m;
      const cloned = m.clone();
      clonedMaterials.push(cloned);
      const std = cloned as THREE.MeshStandardMaterial;
      if (tintColor && std.color) {
        const label = `${mesh.name} ${std.name}`.toLowerCase();
        const isOrganic = /skin|body|head|face|eye|brow|lash|teeth|tongue|hair|beard|scalp|hand|foot|nail/.test(label);
        if (!isOrganic) {
          std.color.lerp(tintColor, 0.22);
        }
      }
      return cloned;
    });
    mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
  });

  const root = new THREE.Group();
  root.name = `trc_character_${tpl.spec.id}`;
  root.userData.__trcCharacterRoot = true;
  root.userData.__trcAssetId = tpl.spec.id;
  root.userData.__trcAssetUrl = tpl.spec.url;
  root.userData.__trcIsRealRiggedCharacter = true;
  root.add(modelPivot);

  const mixer = new THREE.AnimationMixer(clonedModel);
  const actionMap = new Map<string, THREE.AnimationAction>();
  let currentActionKey: TrcCharacterAction = options.initialAction ?? 'idle';
  let activeClipAction: THREE.AnimationAction | null = null;

  const setAction = (action: TrcCharacterAction, timeScale?: number) => {
    const resolved = resolveClipForAction(tpl, action);
    currentActionKey = action;
    if (!resolved.clip) return;

    let animAction = actionMap.get(resolved.clip.name);
    if (!animAction) {
      animAction = mixer.clipAction(resolved.clip);
      animAction.setLoop(THREE.LoopRepeat, Infinity);
      actionMap.set(resolved.clip.name, animAction);
    }

    const rate = timeScale ?? resolved.defaultTimeScale;
    animAction.timeScale = rate;

    if (activeClipAction === animAction) return;

    animAction.reset().play();
    if (activeClipAction) {
      activeClipAction.crossFadeTo(animAction, 0.22, false);
    }
    activeClipAction = animAction;
  };

  setAction(currentActionKey);

  return {
    spec: tpl.spec,
    root,
    mixer,
    clipNames: Array.from(tpl.clipsByName.keys()),
    boneCount: tpl.boneCount,
    skinnedMeshCount: tpl.skinnedMeshCount,
    setAction,
    getAction: () => currentActionKey,
    update(dt: number) {
      if (dt > 0) mixer.update(Math.min(dt, 0.1));
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(clonedModel);
      for (const m of clonedMaterials) m.dispose();
    },
  };
}

/** Preloads a role subset of local character GLBs in parallel (non-throwing). */
export function preloadLocalCharacters(
  ids: readonly string[],
  telemetryContext?: { game: string; scene: string },
): Promise<PromiseSettledResult<CachedTemplate>[]> {
  return Promise.allSettled(ids.map((id) => loadLocalCharacterTemplate(id, telemetryContext)));
}
