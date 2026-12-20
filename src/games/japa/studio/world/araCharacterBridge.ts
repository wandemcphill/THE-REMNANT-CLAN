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
import {
  createLocalCharacterInstance,
  selectLocalCharacterSpec,
  type TrcCharacterAction,
  type TrcLocalCharacterInstance,
} from '@/lib/assets/trcLocalCharacterLibrary';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';

export interface JapaCharacterController {
  readonly scene: THREE.Group;
  readonly displayName: string;
  readonly isLocalRigged: boolean;
  setBaseExpression(expression: AraExpressionId): void;
  update(
    pose: CharacterPose,
    speed: number,
    dt: number,
    lookTarget?: THREE.Vector3 | null,
    driveClip?: AraDriveClipId,
  ): void;
  dispose(): void;
}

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
  /** Prefer local git-tracked rigged PBR Nigerian/Ara3D GLBs directly (zero CDN wait; used for street pedestrians). */
  preferLocal?: boolean;
  /** Optional seed for deterministic character variation when using local rigged GLBs. */
  seed?: string | number;
  /** Optional gender hint when selecting a local rigged character. */
  genderHint?: 'male' | 'female';
}

function inferGenderFromPreset(preset: string, hint?: 'male' | 'female'): 'male' | 'female' {
  if (hint) return hint;
  const lower = preset.toLowerCase();
  if (
    /female|woman|lady|sister|queen|mama|aunty|amina|ngozi|funmilayo|girl|diva|executive|nurse|bride|mother/.test(
      lower,
    )
  ) {
    return 'female';
  }
  return 'male';
}

function mapJapaPoseToLocalAction(pose: CharacterPose, speed: number): TrcCharacterAction {
  switch (pose) {
    case 'drive':
      return 'drive';
    case 'sit':
    case 'sleep':
      return 'sit';
    case 'wave':
      return 'hail';
    case 'talk_gestures':
    case 'phone_call':
    case 'texting':
      return 'talk';
    case 'dance_groove':
    case 'cheer':
      return 'celebrate';
    case 'run':
      return 'run';
    case 'walk':
      return speed > 2.6 ? 'run' : 'walk';
    case 'idle':
    default:
      return speed > 2.6 ? 'run' : speed > 0.2 ? 'walk' : 'idle';
  }
}

export class LocalRiggedCharacterController implements JapaCharacterController {
  public readonly scene: THREE.Group;
  public readonly displayName: string;
  public readonly isLocalRigged = true;
  private readonly instance: TrcLocalCharacterInstance;
  private disposed = false;

  constructor(instance: TrcLocalCharacterInstance, displayName: string) {
    this.instance = instance;
    this.scene = instance.root;
    this.displayName = displayName;
  }

  public setBaseExpression(_expression: AraExpressionId): void {
    // Embedded-clip PBR character GLBs keep authentic facial textures
  }

  public update(
    pose: CharacterPose,
    speed: number,
    dt: number,
    _lookTarget?: THREE.Vector3 | null,
    _driveClip?: AraDriveClipId,
  ): void {
    if (this.disposed) return;
    const action = mapJapaPoseToLocalAction(pose, speed);
    this.instance.setAction(action);
    this.instance.update(dt);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.scene.parent) {
      this.scene.parent.remove(this.scene);
    }
    this.instance.dispose();
  }
}

export async function loadLocalJapaCharacter(
  presetOrSeed: string,
  options: Pick<LoadAraOptions, 'isSoftwareGl' | 'seed' | 'genderHint' | 'role'>,
): Promise<LocalRiggedCharacterController> {
  const gender = inferGenderFromPreset(presetOrSeed, options.genderHint);
  const roleKey =
    options.role === 'player'
      ? gender === 'female'
        ? 'commuter_female'
        : 'commuter_male'
      : gender === 'female'
        ? 'pedestrian_female'
        : 'pedestrian_male';
  const spec = selectLocalCharacterSpec(roleKey, options.seed ?? presetOrSeed);
  const inst = await createLocalCharacterInstance(spec, {
    targetHeightM: gender === 'female' ? 1.69 : 1.76,
    initialAction: 'idle',
    castShadow: !options.isSoftwareGl,
    game: 'japa',
    scene: options.role === 'player' ? 'player_character' : 'pedestrians',
  });
  return new LocalRiggedCharacterController(inst, spec.label);
}

const ARA_REMOTE_TIMEOUT_MS = 12_000;

export async function loadAraCharacter(
  presetOrUrl: string,
  options: LoadAraOptions,
): Promise<JapaCharacterController> {
  if (options.preferLocal) {
    return loadLocalJapaCharacter(presetOrUrl, options);
  }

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

  try {
    const araChar = await Promise.race([
      createCharacter(resolved.input, genOptions),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Ara3D remote generation timed out after ${ARA_REMOTE_TIMEOUT_MS}ms`)), ARA_REMOTE_TIMEOUT_MS),
      ),
    ]);

    const metrics = inspectObject3DAssetMetrics(araChar.scene, []);
    if (metrics.isDegenerate || metrics.skinnedMeshCount === 0) {
      araChar.dispose();
      throw new Error(`Ara3D character "${resolved.displayName}" returned invalid rig (meshes=${metrics.meshCount}, skinned=${metrics.skinnedMeshCount})`);
    }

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

    reportAssetHealth({
      game: 'japa',
      scene: options.role === 'player' ? 'player_character' : 'district_npcs',
      assetId: `ara3d:${label}`,
      expectedUrl: `ara3d://${resolved.displayName}`,
      actualUrl: `ara3d://${label}`,
      status: 'loaded',
      loaderType: 'Ara3DRuntime',
      meshCount: metrics.meshCount,
      vertexCount: metrics.vertexCount,
      skinnedMeshCount: metrics.skinnedMeshCount,
      boneCount: metrics.boneCount,
      animationClips: animations,
      materialCount: metrics.materialCount,
      textureCount: metrics.textureCount,
      boundingBox: metrics.boundingBox,
      fallbackUsed: null,
      errorReason: null,
      httpStatus: 200,
      required: true,
    });

    const controller = new AraCharacterController(
      araChar,
      label,
      carryProp,
      options.expression ?? 'neutral',
    );
    return Object.assign(controller, { isLocalRigged: false as const });
  } catch (err) {
    // Explicit telemetry + approved local rigged Nigerian GLB fallback — NEVER silently leave primitive boxes
    const fallback = await loadLocalJapaCharacter(presetOrUrl, options);
    reportAssetHealth({
      game: 'japa',
      scene: options.role === 'player' ? 'player_character' : 'district_npcs',
      assetId: `ara3d:${resolved.displayName}`,
      expectedUrl: `ara3d://${resolved.displayName}`,
      actualUrl: fallback.scene.userData.__trcAssetUrl ?? null,
      status: 'fallback',
      loaderType: 'Ara3DRuntime',
      meshCount: 1,
      vertexCount: 0,
      skinnedMeshCount: 1,
      boneCount: 29,
      animationClips: ['Idle', 'Walk', 'Sit idle (chair)'],
      materialCount: 1,
      textureCount: 1,
      boundingBox: null,
      fallbackUsed: `local_rigged_glb:${fallback.displayName}`,
      errorReason: err instanceof Error ? err.message : String(err),
      httpStatus: extractHttpStatusFromError(err),
      required: true,
    });
    return fallback;
  }
}
