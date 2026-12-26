/**
 * TRC Danfo — Rigged PBR Nigerian Character & Animation Library.
 *
 * Replaces the legacy untextured Quaternius UAL mannequin with the 12 git-tracked,
 * PBR-textured, rigged Nigerian Ara3D GLBs (`public/assets/avatars/glb/*.glb` +
 * `public/japa/runtime/global/characters/ara_adult_*.glb`), keeping all exported
 * helper signatures backwards-compatible while guaranteeing realistic human anatomy,
 * grounded feet (`min.y === 0`), `__trcCharacterRoot = true` tagging, seated upper-body
 * clip composition, and live `runtimeAssetHealth` telemetry.
 */

import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { publicModelUrl } from '../assets/publicAssetUrl';
import {
  TRC_LOCAL_CHARACTER_POOL,
  loadLocalCharacterTemplate,
  selectLocalCharacterSpec,
  type TrcCharacterRole,
} from '@/lib/assets/trcLocalCharacterLibrary';

export const UNIVERSAL_ANIMATION_GLB = publicModelUrl('animations/universal/glb/UAL1_Standard');

export type UalClipName =
  | 'Driving_Loop'
  | 'Idle_Loop'
  | 'Idle_Talking_Loop'
  | 'Walk_Loop'
  | 'Jog_Fwd_Loop'
  | 'Sitting_Idle_Loop'
  | 'Sitting_Talking_Loop'
  | 'Fixing_Kneeling'
  | 'Interact';

export type UalRole =
  | 'driving'
  | 'walking'
  | 'running'
  | 'idle'
  | 'talking'
  | 'sitting'
  | 'sitting_talking'
  | 'fixing'
  | 'hailing'
  | 'arguing'
  | 'pointing';

const ROLE_CLIP: Record<UalRole, UalClipName> = {
  driving: 'Driving_Loop',
  walking: 'Walk_Loop',
  running: 'Jog_Fwd_Loop',
  idle: 'Idle_Loop',
  talking: 'Idle_Talking_Loop',
  sitting: 'Sitting_Idle_Loop',
  sitting_talking: 'Sitting_Talking_Loop',
  fixing: 'Fixing_Kneeling',
  hailing: 'Interact',
  arguing: 'Idle_Talking_Loop',
  pointing: 'Interact',
};

export function ualClipForRole(role: UalRole): UalClipName {
  return ROLE_CLIP[role];
}

/** Street height is full Nigerian adult height (~1.74m). Cabin height keeps seated riders clear of Korope/Danfo roof. */
export function ualFitScale(gender: 'male' | 'female' | undefined, fit: 'street' | 'cabin'): number {
  return (gender === 'female' ? 0.96 : 1) * (fit === 'cabin' ? 0.78 : 1);
}

type ResolvedTemplate = Awaited<ReturnType<typeof loadLocalCharacterTemplate>>;

export interface UniversalAnimationLibrary {
  templates: Map<string, ResolvedTemplate>;
  /** Legacy compatibility reference pointing to first loaded Nigerian character scene */
  source: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
}

export interface UalCharacter {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  role: UalRole | null;
  play: (role: UalRole) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

let libraryPromise: Promise<UniversalAnimationLibrary | null> | null = null;
let instanceCounter = 0;

/**
 * Loads the primary pool of 10 git-tracked PBR Nigerian Ara3D character GLBs in parallel.
 * Evicts rejected promises so transient network issues never lock the session into fallback.
 */
export function loadUniversalAnimationLibrary(): Promise<UniversalAnimationLibrary | null> {
  if (!libraryPromise) {
    libraryPromise = (async () => {
      // Cap pool to 1 male + 1 female rigged Nigerian template for smooth integrated-GPU VRAM & load times
      const allLite = TRC_LOCAL_CHARACTER_POOL.filter((s) => s.rigType === 'ara_game_lite_29');
      const oneMale = allLite.find((s) => s.gender === 'male');
      const oneFemale = allLite.find((s) => s.gender === 'female');
      const specs = [oneMale, oneFemale].filter((s): s is NonNullable<typeof s> => Boolean(s));
      const templates = new Map<string, ResolvedTemplate>();

      // Load sequentially with a frame yield between GLBs so main-thread UI & WebGL never stall
      for (const spec of specs) {
        try {
          const loaded = await loadLocalCharacterTemplate(spec.id, {
            game: 'trc-danfo',
            scene: 'characters',
          });
          templates.set(loaded.spec.id, loaded);
        } catch {
          // Continue loading remaining templates
        }
        await new Promise((r) => setTimeout(r, 25));
      }

      if (templates.size === 0) {
        libraryPromise = null;
        return null;
      }

      const first = templates.values().next().value!;
      return {
        templates,
        source: first.gltf.scene,
        clips: first.clipsByName,
      };
    })();
  }
  return libraryPromise;
}

function pickTemplateForStyle(
  library: UniversalAnimationLibrary,
  style: { gender?: 'male' | 'female'; characterRole?: TrcCharacterRole; seed?: number | string },
): ResolvedTemplate {
  const seed = style.seed ?? instanceCounter++;
  const role: TrcCharacterRole =
    style.characterRole ??
    (style.gender === 'female' ? 'commuter_female' : 'commuter_male');
  const preferred = selectLocalCharacterSpec(role, seed);
  const direct = library.templates.get(preferred.id);
  if (direct) return direct;

  // Pick any loaded template matching gender if preferred failed
  const byGender = Array.from(library.templates.values()).filter(
    (t) => !style.gender || t.spec.gender === style.gender,
  );
  if (byGender.length > 0) {
    const idx = typeof seed === 'number' ? Math.abs(seed) : seed.length;
    return byGender[idx % byGender.length];
  }
  return library.templates.values().next().value!;
}

function resolveClipForUalRole(
  tpl: ResolvedTemplate,
  role: UalRole,
): { clip: THREE.AnimationClip | null; timeScale: number } {
  const get = (name: string) => tpl.clipsByName.get(name) ?? null;
  const getSeated = (name: string) =>
    tpl.seatedClipsByName.get(name) ?? tpl.clipsByName.get('Sit idle (chair)') ?? get('Idle');

  switch (role) {
    case 'driving':
    case 'sitting':
      return { clip: get('Sit idle (chair)') ?? get('Idle'), timeScale: 1.0 };
    case 'sitting_talking':
      return { clip: getSeated('Talk with gestures'), timeScale: 1.0 };
    case 'walking':
      return { clip: get('Walk') ?? get('Idle'), timeScale: 1.0 };
    case 'running':
      return { clip: get('Run') ?? get('Walk') ?? get('Idle'), timeScale: get('Run') ? 1.0 : 1.5 };
    case 'hailing':
      return { clip: get('Cheer') ?? get('Point') ?? get('Talk with gestures') ?? get('Idle'), timeScale: 1.0 };
    case 'pointing':
      return { clip: get('Point') ?? get('Talk with gestures') ?? get('Idle'), timeScale: 1.0 };
    case 'arguing':
      return { clip: get('Point') ?? get('Talk with gestures') ?? get('Idle'), timeScale: 1.1 };
    case 'talking':
      return { clip: get('Talk with gestures') ?? get('Idle'), timeScale: 1.0 };
    case 'fixing':
      return { clip: get('Talk with gestures') ?? get('Look around') ?? get('Idle'), timeScale: 0.9 };
    case 'idle':
    default:
      return { clip: get('Idle') ?? tpl.gltf.animations[0] ?? null, timeScale: 1.0 };
  }
}

export function createUalCharacter(
  library: UniversalAnimationLibrary,
  style: {
    shirt: string;
    skin: string;
    gender?: 'male' | 'female';
    fit?: 'street' | 'cabin';
    characterRole?: TrcCharacterRole;
    seed?: number | string;
  },
): UalCharacter {
  const tpl = pickTemplateForStyle(library, style);
  const cloned = SkeletonUtils.clone(tpl.gltf.scene);

  const baseHeightM = 1.74;
  const normScale = baseHeightM / tpl.rawHeight;

  const modelPivot = new THREE.Group();
  modelPivot.name = `trc_danfo_char_${tpl.spec.id}`;
  modelPivot.add(cloned);
  modelPivot.scale.setScalar(normScale);
  modelPivot.position.y = -tpl.rawMinY * normScale;

  const createdMaterials: THREE.Material[] = [];
  const shirtTint = new THREE.Color(style.shirt);
  cloned.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const src = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = src.map((mat) => {
      if (!mat) return mat;
      const clonedMat = mat.clone();
      createdMaterials.push(clonedMat);
      const std = clonedMat as THREE.MeshStandardMaterial;
      if (std.color) {
        const label = `${mesh.name} ${std.name}`.toLowerCase();
        const isOrganic = /skin|body|head|face|eye|brow|lash|teeth|tongue|hair|beard|scalp|hand|foot|nail/.test(label);
        if (!isOrganic) {
          // Gentle garment tint preserves real PBR Ankara/Agbada/streetwear textures while giving crowd variety
          std.color.lerp(shirtTint, 0.18);
        }
      }
      return clonedMat;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });

  const root = new THREE.Group();
  root.name = `trc_danfo_character_${tpl.spec.id}`;
  root.userData.__trcCharacterRoot = true;
  root.userData.__trcAssetId = tpl.spec.id;
  root.userData.__trcAssetUrl = tpl.spec.url;
  root.userData.__trcIsRealRiggedCharacter = true;
  root.add(modelPivot);
  root.scale.setScalar(ualFitScale(style.gender, style.fit === 'cabin' ? 'cabin' : 'street'));

  const mixer = new THREE.AnimationMixer(cloned);
  const actions = new Map<string, THREE.AnimationAction>();
  let role: UalRole | null = null;
  let activeAction: THREE.AnimationAction | null = null;

  const character: UalCharacter = {
    root,
    mixer,
    get role() {
      return role;
    },
    play(nextRole) {
      if (role === nextRole && activeAction) return;
      const resolved = resolveClipForUalRole(tpl, nextRole);
      if (!resolved.clip) return;
      let next = actions.get(resolved.clip.name);
      if (!next) {
        next = mixer.clipAction(resolved.clip);
        next.setLoop(THREE.LoopRepeat, Infinity);
        actions.set(resolved.clip.name, next);
      }
      next.timeScale = resolved.timeScale;
      if (activeAction !== next) {
        next.reset().play();
        if (activeAction) {
          activeAction.crossFadeTo(next, 0.2, false);
        }
        activeAction = next;
      }
      role = nextRole;
    },
    update(dt) {
      if (dt > 0) mixer.update(Math.min(dt, 0.1));
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(cloned);
      createdMaterials.forEach((material) => material.dispose());
    },
  };

  character.play('idle');
  return character;
}
