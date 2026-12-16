/**
 * Quaternius Universal Animation Library (CC0).
 * The GLB carries its own Unreal-style skeleton (pelvis, spine_01, upperarm_l).
 * Clips play on that skeleton. They are not renamed onto Mixamo bones.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { publicModelUrl } from '../assets/publicAssetUrl';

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
  | 'hailing';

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
};

export function ualClipForRole(role: UalRole): UalClipName {
  return ROLE_CLIP[role];
}

/** Street height is the full mannequin. Cabin height keeps the driving and sitting poses inside the vehicle. */
export function ualFitScale(gender: 'male' | 'female' | undefined, fit: 'street' | 'cabin'): number {
  return (gender === 'female' ? 0.96 : 1) * (fit === 'cabin' ? 0.78 : 1);
}

export interface UniversalAnimationLibrary {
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

function withoutRootSlide(clip: THREE.AnimationClip): THREE.AnimationClip {
  const next = clip.clone();
  next.tracks = next.tracks.filter((track) => !track.name.startsWith('root.position'));
  return next;
}

export function loadUniversalAnimationLibrary(): Promise<UniversalAnimationLibrary | null> {
  if (!libraryPromise) {
    libraryPromise = new Promise((resolve) => {
      const loader = new GLTFLoader();
      loader.load(
        UNIVERSAL_ANIMATION_GLB,
        (gltf) => {
          const clips = new Map<string, THREE.AnimationClip>();
          for (const clip of gltf.animations) {
            if (clip.duration <= 0.05 || clip.name === 'A_TPose') continue;
            clips.set(clip.name, withoutRootSlide(clip));
          }
          resolve({ source: gltf.scene, clips });
        },
        undefined,
        () => resolve(null),
      );
    });
  }
  return libraryPromise;
}

function tintMannequin(root: THREE.Object3D, shirt: string, skin: string): THREE.Material[] {
  const created: THREE.Material[] = [];
  const shirtColor = new THREE.Color(shirt);
  const skinColor = new THREE.Color(skin);
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material;
    const list = Array.isArray(source) ? source : [source];
    const tinted = list.map((material) => {
      const next = material.clone();
      const name = material.name || '';
      if ('color' in next) {
        (next as THREE.MeshStandardMaterial).color.copy(/joint/i.test(name) ? skinColor : shirtColor);
      }
      created.push(next);
      return next;
    });
    mesh.material = Array.isArray(source) ? tinted : tinted[0];
  });
  return created;
}

export function createUalCharacter(
  library: UniversalAnimationLibrary,
  style: { shirt: string; skin: string; gender?: 'male' | 'female'; fit?: 'street' | 'cabin' },
): UalCharacter {
  const root = cloneSkinned(library.source);
  const materials = tintMannequin(root, style.shirt, style.skin);
  root.scale.setScalar(ualFitScale(style.gender, style.fit === 'cabin' ? 'cabin' : 'street'));
  const mixer = new THREE.AnimationMixer(root);
  const wanted = new Set<string>(Object.values(ROLE_CLIP));
  const actions = new Map<UalClipName, THREE.AnimationAction>();
  for (const [name, clip] of library.clips) {
    if (!wanted.has(name)) continue;
    actions.set(name as UalClipName, mixer.clipAction(clip));
  }
  let role: UalRole | null = null;

  const character: UalCharacter = {
    root,
    mixer,
    get role() {
      return role;
    },
    play(nextRole) {
      const clipName = ualClipForRole(nextRole);
      const next = actions.get(clipName);
      if (!next) return;
      if (role === nextRole) return;
      const previous = role ? actions.get(ualClipForRole(role)) : null;
      next.reset().fadeIn(0.12).play();
      previous?.fadeOut(0.12);
      role = nextRole;
    },
    update(dt) {
      mixer.update(dt);
    },
    dispose() {
      mixer.stopAllAction();
      materials.forEach((material) => material.dispose());
    },
  };
  character.play('idle');
  return character;
}
