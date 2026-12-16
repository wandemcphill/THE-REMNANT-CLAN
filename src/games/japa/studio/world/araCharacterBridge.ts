import * as THREE from 'three';
import {
  createCharacter,
  type AraCharacter,
  type CharacterInput,
  type CharacterOptions,
  type Locomotion,
} from 'ara3d';
import {
  AraCarryPropId,
  AraDriveClipId,
  AraExpressionId,
  CharacterPose,
} from '../contracts/types';

export type AraPoseMode =
  | 'locomotion'
  | 'head_load_locomotion'
  | 'sit'
  | 'sleep'
  | 'drive'
  | 'open_door'
  | 'use_press'
  | 'wave'
  | 'handshake'
  | 'phone_call'
  | 'texting'
  | 'take_picture'
  | 'talk_gestures'
  | 'thumbs_up'
  | 'dance_groove'
  | 'cheer';

export interface ResolvedAraInput {
  kind: 'preset' | 'share_url' | 'random';
  input: CharacterInput;
  displayName: string;
}

export const PLAYER_ARA_CLIPS = [
  'idle',
  'walk',
  'run',
  'sit_idle',
  'sleep',
  'open_door',
  'use_press',
  'wave',
  'handshake',
  'phone_call',
  'texting',
  'take_picture',
  'talk_gestures',
  'thumbs_up',
  'dance_groove',
  'cheer',
  'head_load_idle',
  'head_load_walk',
  'drive_car',
  'drive_suv',
  'drive_sports_car',
  'ride_motorcycle',
];

export const NPC_ARA_CLIPS = [
  'idle',
  'walk',
  'run',
  'wave',
  'handshake',
  'look_around',
  'phone_call',
  'texting',
  'talk_gestures',
  'head_load_idle',
  'head_load_walk',
];

const POSE_EXPRESSION_OVERRIDES: Partial<Record<AraPoseMode, { expr: AraExpressionId; weight: number }>> = {
  wave: { expr: 'happy', weight: 0.78 },
  handshake: { expr: 'happy', weight: 0.8 },
  thumbs_up: { expr: 'happy', weight: 0.85 },
  cheer: { expr: 'laughing', weight: 0.88 },
  dance_groove: { expr: 'happy', weight: 0.85 },
  talk_gestures: { expr: 'happy', weight: 0.45 },
};

const ONE_SHOT_MODES = new Set<AraPoseMode>(['open_door', 'use_press', 'handshake', 'take_picture']);

/**
 * Pure helper that resolves a preset name, Ara 3D Gen share URL, or seeded random string
 * into an ara3d CharacterInput and a clean display label.
 */
export function resolveAraCharacterInput(presetOrUrl: string): ResolvedAraInput {
  const trimmed = presetOrUrl.trim();
  if (!trimmed) {
    return {
      kind: 'preset',
      input: 'The Corporate High-Flier',
      displayName: 'The Corporate High-Flier',
    };
  }

  // Random seeded character: "random:42"
  const randomMatch = /^random:(\d+)$/i.exec(trimmed);
  if (randomMatch) {
    const seed = Number.parseInt(randomMatch[1], 10) || 1;
    return {
      kind: 'random',
      input: { random: seed, name: `Citizen #${seed}` },
      displayName: `Random Citizen #${seed}`,
    };
  }

  // Ara 3D Gen builder share link: "https://ara3dgen.com/app/#c=..." or "#c=..."
  if (trimmed.includes('#c=') || /^https?:\/\/.*ara3dgen\.com/i.test(trimmed)) {
    const normalized = trimmed.startsWith('#c=')
      ? `https://ara3dgen.com/app/${trimmed}`
      : trimmed;
    return {
      kind: 'share_url',
      input: normalized,
      displayName: 'Custom Ara Character',
    };
  }

  return {
    kind: 'preset',
    input: trimmed,
    displayName: trimmed,
  };
}

/**
 * Maps JAPA character poses (+ optional head_load carry prop) into Ara animation modes.
 */
export function selectAraPoseMode(
  pose: CharacterPose,
  carryProp: AraCarryPropId = 'default',
): AraPoseMode {
  if (pose === 'drive') return 'drive';
  if (pose === 'sit') return 'sit';
  if (pose === 'sleep') return 'sleep';
  if (pose === 'open_door') return 'open_door';
  if (pose === 'use_press') return 'use_press';
  if (
    pose === 'wave' ||
    pose === 'handshake' ||
    pose === 'phone_call' ||
    pose === 'texting' ||
    pose === 'take_picture' ||
    pose === 'talk_gestures' ||
    pose === 'thumbs_up' ||
    pose === 'dance_groove' ||
    pose === 'cheer'
  ) {
    return pose;
  }
  if (carryProp === 'head_load') {
    return 'head_load_locomotion';
  }
  return 'locomotion';
}

export class AraCharacterController {
  public readonly araChar: AraCharacter;
  public readonly scene: THREE.Group;
  public readonly displayName: string;
  public readonly carryProp: AraCarryPropId;

  private readonly mixer: THREE.AnimationMixer;
  private locomotion: Locomotion | null = null;
  private activePoseAction: THREE.AnimationAction | null = null;
  private currentMode: AraPoseMode = 'locomotion';
  private activeClipKey = '';
  private baseExpression: AraExpressionId = 'neutral';
  private disposed = false;

  constructor(
    araChar: AraCharacter,
    displayName: string,
    carryProp: AraCarryPropId = 'default',
    initialExpression: AraExpressionId = 'neutral',
  ) {
    this.araChar = araChar;
    this.scene = araChar.scene;
    this.displayName = displayName;
    this.carryProp = carryProp;
    this.baseExpression = initialExpression;
    this.mixer = new THREE.AnimationMixer(this.scene);
    this.araChar.blinking = true;
    this.araChar.setExpression(initialExpression, initialExpression === 'neutral' ? 1 : 0.85);
    this.startLocomotion();
  }

  public setBaseExpression(expr: AraExpressionId): void {
    this.baseExpression = expr;
    if (!POSE_EXPRESSION_OVERRIDES[this.currentMode]) {
      this.araChar.setExpression(expr, expr === 'neutral' ? 1 : 0.85);
    }
  }

  private applyRestExpression(): void {
    this.araChar.setExpression(
      this.baseExpression,
      this.baseExpression === 'neutral' ? 1 : 0.85,
    );
  }

  private startLocomotion(): void {
    if (this.activePoseAction) {
      this.activePoseAction.fadeOut(0.2);
      this.activePoseAction = null;
      this.activeClipKey = '';
    }
    if (!this.locomotion) {
      this.locomotion = this.araChar.locomotion(this.mixer, { smoothing: 0.22 });
    }
    this.applyRestExpression();
  }

  private enterClipPose(clipId: string, loop: boolean, mode: AraPoseMode): void {
    if (this.locomotion) {
      this.locomotion.stop();
      this.locomotion = null;
    }
    if (this.activeClipKey === clipId && this.activePoseAction) {
      return;
    }
    if (this.activePoseAction) {
      this.activePoseAction.fadeOut(0.18);
      this.activePoseAction = null;
    }

    const clip = this.araChar.clip(clipId) ?? this.araChar.clip('idle');
    if (clip) {
      const action = this.mixer.clipAction(clip);
      action.reset();
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.fadeIn(0.2).play();
      this.activePoseAction = action;
      this.activeClipKey = clipId;
    }

    const override = POSE_EXPRESSION_OVERRIDES[mode];
    if (override) {
      this.araChar.setExpression(override.expr, override.weight);
    } else {
      this.applyRestExpression();
    }
  }

  public update(
    pose: CharacterPose,
    speed: number,
    dt: number,
    lookTarget?: THREE.Vector3 | null,
    driveClip: AraDriveClipId = 'drive_car',
  ): void {
    if (this.disposed) return;

    const nextMode = selectAraPoseMode(pose, this.carryProp);

    if (nextMode === 'head_load_locomotion') {
      const desiredClip = speed > 0.2 ? 'head_load_walk' : 'head_load_idle';
      this.currentMode = nextMode;
      this.enterClipPose(desiredClip, true, nextMode);
    } else if (nextMode === 'drive') {
      this.currentMode = nextMode;
      this.enterClipPose(driveClip, true, nextMode);
    } else if (nextMode !== this.currentMode) {
      this.currentMode = nextMode;
      if (nextMode === 'locomotion') {
        this.startLocomotion();
      } else if (nextMode === 'sit') {
        this.enterClipPose('sit_idle', true, nextMode);
      } else if (nextMode === 'sleep') {
        this.enterClipPose('sleep', true, nextMode);
      } else {
        this.enterClipPose(nextMode, !ONE_SHOT_MODES.has(nextMode), nextMode);
      }
    }

    if (nextMode === 'locomotion' && this.locomotion) {
      this.locomotion.speed = Math.max(0, speed);
    }

    this.araChar.lookAt(nextMode === 'drive' ? null : (lookTarget ?? null), {
      amount: 0.72,
      smoothing: 0.25,
    });

    // Ara requires mixer.update(dt) BEFORE araChar.update(dt)
    this.mixer.update(dt);
    this.araChar.update(dt);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.locomotion) {
      this.locomotion.stop();
      this.locomotion = null;
    }
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.scene);
    if (this.scene.parent) {
      this.scene.parent.remove(this.scene);
    }
    this.araChar.dispose();
  }
}

export interface LoadAraOptions {
  role: 'player' | 'npc';
  isSoftwareGl: boolean;
  carryProp?: AraCarryPropId;
  expression?: AraExpressionId;
  onProgress?: (label: string, fraction: number) => void;
}

export async function loadAraCharacter(
  presetOrUrl: string,
  options: LoadAraOptions,
): Promise<AraCharacterController> {
  const resolved = resolveAraCharacterInput(presetOrUrl);
  const animations = options.role === 'player' ? PLAYER_ARA_CLIPS : NPC_ARA_CLIPS;
  const carryProp = options.carryProp ?? 'default';

  const genOptions: CharacterOptions = {
    detail: 'low',
    animations,
    onProgress: options.onProgress,
  };

  if (carryProp !== 'default') {
    genOptions.carry = carryProp as CharacterOptions['carry'];
  }

  const araChar = await createCharacter(resolved.input, genOptions);

  // Configure realistic shadows and prevent SkinnedMesh frustum-culling artifacts
  araChar.scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !options.isSoftwareGl;
      mesh.receiveShadow = true;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        mesh.frustumCulled = false;
      }
    }
  });

  const label =
    resolved.kind === 'share_url' && araChar.params?.name
      ? araChar.params.name
      : resolved.displayName;

  return new AraCharacterController(
    araChar,
    label,
    carryProp,
    options.expression ?? 'neutral',
  );
}
