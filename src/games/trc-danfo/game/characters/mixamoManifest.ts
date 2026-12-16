/**
 * TRC Danfo — Editable Mixamo Character & Animation Manifest
 *
 * Inventory of real supplied Mixamo `.fbx` files pulled from `wandemcphill/TRC-DANFO`
 * and preserved untouched under `/public/assets/mixamo/raw/` and `/public/assets/mixamo/packs/`.
 * Every verified file was programmatically inspected with Three.js `FBXLoader` (65 Mixamo bones, 20/20 core match).
 */

import { publicModelUrl } from '../assets/publicAssetUrl';

export type CharacterRoleSlot =
  | 'player_driver'
  | 'conductor'
  | 'passenger_male'
  | 'passenger_female'
  | 'pedestrian_trader'
  | 'mechanic'
  | 'traffic_official';

export type AnimationActionKey =
  | 'idle'
  | 'walking'
  | 'running'
  | 'standing'
  | 'talking'
  | 'yelling'
  | 'arguing'
  | 'gesturing'
  | 'angry_point'
  | 'waving'
  | 'beckoning'
  | 'sitting'
  | 'sitting_talking'
  | 'entering_vehicle'
  | 'exiting_vehicle'
  | 'looking_around'
  | 'steering_ik'
  | 'gear_change_ik'
  | 'mirror_check_ik';

export interface MixamoCharacterManifestItem {
  slot: CharacterRoleSlot;
  label: string;
  expectedFilePath: string;
  format: 'fbx' | 'glb';
  hasSkin: boolean;
  status: 'awaiting_supplied_file' | 'loaded_validated' | 'procedural_fallback_active';
  boneCount: number;
  skeletonPrefix: string;
  variationNotes: string;
}

export interface MixamoAnimationManifestItem {
  action: AnimationActionKey;
  label: string;
  expectedFilePath: string | null; // null for pure procedural vehicle IK overlays
  mode: 'mixamo_clip' | 'procedural_ik_overlay';
  loop: boolean;
  sourcePrefix?: string;
  durationSec?: number;
  status: 'awaiting_supplied_file' | 'validated_bound' | 'procedural_active';
  notes: string;
}

export const MIXAMO_CORE_BONES = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
] as const;

/** Verified primary skinned Mixamo character file (FBX 7400+, 65 bones, 20/20 core match) */
export const BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH = publicModelUrl('mixamo/raw/Idle Transition (1)', 'fbx');

/** Preserved legacy FBX files from supplied packs that use FBX 6100 (unsupported by Three.js FBXLoader) */
export const UNSUPPORTED_LEGACY_FBX_FILES = [
  {
    path: publicModelUrl('mixamo/packs/gestures/Y Bot', 'fbx'),
    reason: 'Legacy binary FBX FileVersion 6100 (Three.js FBXLoader requires FBX 7000+); preserved untouched.',
  },
  {
    path: publicModelUrl('mixamo/packs/locomotion/Y Bot', 'fbx'),
    reason: 'Legacy binary FBX FileVersion 6100 (Three.js FBXLoader requires FBX 7000+); preserved untouched.',
  },
] as const;

export const INITIAL_MIXAMO_CHARACTER_MANIFEST: MixamoCharacterManifestItem[] = [
  {
    slot: 'player_driver',
    label: 'Player Driver (Primary Skinned Rig)',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'Modular shirt/skin tint + optional cap/headwrap/sunglasses attached to mixamorigHead',
  },
  {
    slot: 'conductor',
    label: 'Danfo Conductor',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'Streetwear colorway + conductor cap attached to mixamorigHead; runs yelling/beckoning clips',
  },
  {
    slot: 'passenger_male',
    label: 'Male Lagos Commuter',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'Per-instance Lagos outfit palette; runs waving, walking, sitting & sitting_talking clips',
  },
  {
    slot: 'passenger_female',
    label: 'Female Lagos Commuter',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'Per-instance Lagos outfit palette + optional headwrap accessory; slimmer X scale (0.94)',
  },
  {
    slot: 'pedestrian_trader',
    label: 'Roadside Trader / Pedestrian',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'Market outfit tones; runs standing, talking & gesturing clips',
  },
  {
    slot: 'mechanic',
    label: 'Workshop Mechanic',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'Navy mechanic coverall tint + cap at Lagos repair bays',
  },
  {
    slot: 'traffic_official',
    label: 'LASTMA / Police Traffic Official',
    expectedFilePath: BUNDLED_MIXAMO_SKINNED_CHARACTER_PATH,
    format: 'fbx',
    hasSkin: true,
    status: 'loaded_validated',
    boneCount: 65,
    skeletonPrefix: 'mixamorig',
    variationNotes: 'High-vis lime/maroon LASTMA uniform tint; runs angry_point & gesturing clips at Island checkpoints',
  },
];

export const INITIAL_MIXAMO_ANIMATION_MANIFEST: MixamoAnimationManifestItem[] = [
  {
    action: 'idle',
    label: 'Standing Idle',
    expectedFilePath: publicModelUrl('mixamo/packs/locomotion/idle', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 8.33,
    status: 'validated_bound',
    notes: '65 bones (20/20 core) — direct prefix match',
  },
  {
    action: 'walking',
    label: 'Walking',
    expectedFilePath: publicModelUrl('mixamo/packs/locomotion/walking', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 1.03,
    status: 'validated_bound',
    notes: '65 bones (20/20 core) — root Hips.position stripped for controller locomotion',
  },
  {
    action: 'running',
    label: 'Running',
    expectedFilePath: publicModelUrl('mixamo/packs/locomotion/running', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 0.7,
    status: 'validated_bound',
    notes: '65 bones (20/20 core) — on-foot sprint clip',
  },
  {
    action: 'standing',
    label: 'Standing Alert / Waiting',
    expectedFilePath: publicModelUrl('mixamo/raw/Standing W_Briefcase Idle', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig9',
    durationSec: 14.33,
    status: 'validated_bound',
    notes: 'Retargeted mixamorig9 -> mixamorig; bus-stop waiting commuter stance',
  },
  {
    action: 'talking',
    label: 'Talking / Negotiating',
    expectedFilePath: publicModelUrl('mixamo/raw/Talking', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 5.93,
    status: 'validated_bound',
    notes: 'Used for mechanics, traders, and passenger conversations',
  },
  {
    action: 'yelling',
    label: 'Conductor Calling / Yelling',
    expectedFilePath: publicModelUrl('mixamo/raw/Yelling', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 7.83,
    status: 'validated_bound',
    notes: 'Danfo conductor calling out Lagos destinations at bus stops',
  },
  {
    action: 'arguing',
    label: 'Standing Arguing (Agbero / Traffic)',
    expectedFilePath: publicModelUrl('mixamo/raw/Standing Arguing', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 20.8,
    status: 'validated_bound',
    notes: 'Roadside Agbero levy disputes & Lagos traffic arguments',
  },
  {
    action: 'gesturing',
    label: 'Hand Gesturing',
    expectedFilePath: publicModelUrl('mixamo/packs/gestures/happy hand gesture', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 2.93,
    status: 'validated_bound',
    notes: 'Friendly commuter & conductor doorway gestures',
  },
  {
    action: 'angry_point',
    label: 'Traffic Official / Agbero Pointing',
    expectedFilePath: publicModelUrl('mixamo/raw/Angry Point', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 2.43,
    status: 'validated_bound',
    notes: 'LASTMA Island restriction enforcement & Agbero flagging',
  },
  {
    action: 'waving',
    label: 'Hailing / Waving Vehicle',
    expectedFilePath: publicModelUrl('mixamo/raw/Waving', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig9',
    durationSec: 3.17,
    status: 'validated_bound',
    notes: 'Retargeted mixamorig9 -> mixamorig; waiting commuters hail approaching vehicles',
  },
  {
    action: 'beckoning',
    label: 'Beckoning Passengers',
    expectedFilePath: publicModelUrl('mixamo/raw/Beckoning', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig9',
    durationSec: 2.6,
    status: 'validated_bound',
    notes: 'Retargeted mixamorig9 -> mixamorig; conductor beckoning commuters aboard',
  },
  {
    action: 'sitting',
    label: 'Seated Idle (Driver & Passengers)',
    expectedFilePath: publicModelUrl('mixamo/raw/Seated Idle', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig9',
    durationSec: 4.17,
    status: 'validated_bound',
    notes: 'Retargeted mixamorig9 -> mixamorig; base seated posture inside Keke/Korope/Danfo/Bus',
  },
  {
    action: 'sitting_talking',
    label: 'Seated Talking (Passengers)',
    expectedFilePath: publicModelUrl('mixamo/raw/Sitting Talking', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 44.07,
    status: 'validated_bound',
    notes: 'Lively Lagos commuters conversing while riding inside the vehicle',
  },
  {
    action: 'entering_vehicle',
    label: 'Entering Seat (Stand To Sit)',
    expectedFilePath: publicModelUrl('mixamo/raw/Stand To Sit', 'fbx'),
    mode: 'mixamo_clip',
    loop: false,
    sourcePrefix: 'mixamorig',
    durationSec: 2.23,
    status: 'validated_bound',
    notes: 'Seat entry transition clip; doorway alignment handled by vehicle controller',
  },
  {
    action: 'exiting_vehicle',
    label: 'Exiting Seat (Sit To Stand)',
    expectedFilePath: publicModelUrl('mixamo/raw/Sit To Stand', 'fbx'),
    mode: 'mixamo_clip',
    loop: false,
    sourcePrefix: 'mixamorig',
    durationSec: 2.27,
    status: 'validated_bound',
    notes: 'Seat exit transition clip; alighting walkout synced to door world position',
  },
  {
    action: 'looking_around',
    label: 'Look Around (Alertness)',
    expectedFilePath: publicModelUrl('mixamo/raw/Look Around', 'fbx'),
    mode: 'mixamo_clip',
    loop: true,
    sourcePrefix: 'mixamorig',
    durationSec: 4.47,
    status: 'validated_bound',
    notes: 'Roadside awareness for waiting passengers & traffic officials',
  },
  {
    action: 'steering_ik',
    label: 'Vehicle Steering Wheel IK',
    expectedFilePath: null,
    mode: 'procedural_ik_overlay',
    loop: true,
    status: 'procedural_active',
    notes: 'Procedural bone overlay aligning Mixamo LeftArm/RightArm/ForeArm to live steering wheel angle',
  },
  {
    action: 'gear_change_ik',
    label: 'Gear Shift Reach IK',
    expectedFilePath: null,
    mode: 'procedural_ik_overlay',
    loop: false,
    status: 'procedural_active',
    notes: 'Procedural right-hand gear shift impulse layered on top of Mixamo seated skeleton',
  },
  {
    action: 'mirror_check_ik',
    label: 'Mirror Check Head Turn',
    expectedFilePath: null,
    mode: 'procedural_ik_overlay',
    loop: true,
    status: 'procedural_active',
    notes: 'Procedural mixamorigHead yaw synced with steering & turn indicators',
  },
];
