/**
 * TRC ARENA — PENALTY CLASH
 * Local Asset Manifest — EXCLUSIVELY TRC-DANFO Mixamo FBX + TRC-DANFO Stadium GLB + Procedural Three.js Systems.
 * Zero external runtime URLs; zero unverified third-party textures or non-Mixamo humanoid rigs.
 */

export type AssetCategory =
  | 'supplied_fbx_character'
  | 'supplied_fbx_animation'
  | 'supplied_glb_stadium'
  | 'procedural_geometry'
  | 'procedural_animation'
  | 'procedural_texture'
  | 'procedural_audio';

export interface PenaltyAssetRecord {
  id: string;
  label: string;
  category: AssetCategory;
  localPath: string | null;
  sourceRepo: string;
  sourcePath: string;
  format: 'fbx' | 'glb' | 'procedural';
  notes: string;
}

/** Penalty-Clash-specific assets (audio, textures) live here. See public/assets/trc-penalty-clash/ASSET_SOURCES.md. */
export const ASSET_BASE_URL = '/assets/trc-penalty-clash';
/** Verified, byte-identical Mixamo files already shipped with TRC (not duplicated). */
export const MIXAMO_BASE_URL = '/assets/mixamo';
/** Verified stadium GLBs already shipped with TRC (not duplicated). */
export const STADIUM_BASE_URL = '/assets/world/sports';

export const PENALTY_ASSET_PATHS = {
  mixamo: {
    baseCharacter: `${MIXAMO_BASE_URL}/raw/Idle Transition (1).fbx`,
    idle: `${MIXAMO_BASE_URL}/packs/locomotion/idle.fbx`,
    walking: `${MIXAMO_BASE_URL}/packs/locomotion/walking.fbx`,
    running: `${MIXAMO_BASE_URL}/packs/locomotion/running.fbx`,
    jump: `${MIXAMO_BASE_URL}/packs/locomotion/jump.fbx`,
    leftStrafe: `${MIXAMO_BASE_URL}/packs/locomotion/left strafe.fbx`,
    rightStrafe: `${MIXAMO_BASE_URL}/packs/locomotion/right strafe.fbx`,
    waving: `${MIXAMO_BASE_URL}/raw/Waving.fbx`,
    beckoning: `${MIXAMO_BASE_URL}/raw/Beckoning.fbx`,
    lookAround: `${MIXAMO_BASE_URL}/raw/Look Around.fbx`,
    standingIdle: `${MIXAMO_BASE_URL}/raw/Standing W_Briefcase Idle.fbx`,
    talking: `${MIXAMO_BASE_URL}/raw/Talking.fbx`,
    happyWalk: `${MIXAMO_BASE_URL}/raw/Brutal To Happy Walking.fbx`,
    offensiveIdle: `${MIXAMO_BASE_URL}/raw/Offensive Idle.fbx`,
    pickUpItem: `${MIXAMO_BASE_URL}/raw/Pick Up Item.fbx`,
    happyHandGesture: `${MIXAMO_BASE_URL}/packs/gestures/happy hand gesture.fbx`,
    weightShift: `${MIXAMO_BASE_URL}/packs/gestures/weight shift.fbx`,
    beingCocky: `${MIXAMO_BASE_URL}/packs/gestures/being cocky.fbx`,
    shakingHeadNo: `${MIXAMO_BASE_URL}/packs/gestures/shaking head no.fbx`,
    relievedSigh: `${MIXAMO_BASE_URL}/packs/gestures/relieved sigh.fbx`,
    penaltyKick: `${ASSET_BASE_URL}/motions/soccer-penalty-kick.fbx`,
    keeperIdle: `${ASSET_BASE_URL}/motions/keeper-idle.fbx`,
    keeperDiveRight: `${ASSET_BASE_URL}/motions/keeper-dive-right.fbx`,
    keeperDiveLeft: `${ASSET_BASE_URL}/motions/keeper-dive-left.fbx`,
    keeperBlock: `${ASSET_BASE_URL}/motions/keeper-body-block.fbx`,
    keeperLeap: `${ASSET_BASE_URL}/motions/keeper-leap.fbx`,
    jogForward: `${ASSET_BASE_URL}/motions/jog-forward.fbx`,
  },
  stadium: {
    soccerStadium: `${STADIUM_BASE_URL}/soccer-stadium.glb`,
    smallFootballStadium: `${STADIUM_BASE_URL}/small-football-stadium.glb`,
  },
} as const;

export const PENALTY_ASSET_MANIFEST: readonly PenaltyAssetRecord[] = [
  {
    id: 'mixamo-skinned-character',
    label: 'Primary Skinned Mixamo Humanoid Rig (65 bones, mixamorig)',
    category: 'supplied_fbx_character',
    localPath: PENALTY_ASSET_PATHS.mixamo.baseCharacter,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Idle Transition (1).fbx',
    format: 'fbx',
    notes: 'Cloned via SkeletonUtils.clone into up to 5 customised shooters + 1 goalkeeper with per-vertex anatomical skin tone, hair, jersey, shorts, socks, boots, and keeper gloves.',
  },
  {
    id: 'mixamo-locomotion-idle',
    label: 'Mixamo Standing Idle Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.idle,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/locomotion/idle.fbx',
    format: 'fbx',
    notes: 'Direct mixamorig match; relaxed standing idle.',
  },
  {
    id: 'mixamo-locomotion-walking',
    label: 'Mixamo Walking Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.walking,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/locomotion/walking.fbx',
    format: 'fbx',
    notes: 'Hips XZ locked to the first frame so the group owns the travel. Hips Y is kept, which is the step bounce.',
  },
  {
    id: 'mixamo-locomotion-running',
    label: 'Mixamo Running Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.running,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/locomotion/running.fbx',
    format: 'fbx',
    notes: 'In-place sprint (forward travel removed, vertical bounce kept). Stride rate is matched to the run-up speed.',
  },
  {
    id: 'mixamo-locomotion-jump',
    label: 'Mixamo Jump Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.jump,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/locomotion/jump.fbx',
    format: 'fbx',
    notes: 'Played through the landing (about 1.1 s), then the locomotion walk. The standing recovery at the end of the file is skipped.',
  },
  {
    id: 'mixamo-locomotion-left-strafe',
    label: 'Mixamo Left Strafe Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.leftStrafe,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/locomotion/left strafe.fbx',
    format: 'fbx',
    notes: 'Fast shuffle, +X, about 4.3 m/s. This is the keeper step into a dive. The walking strafe is 1.6 m/s and is not used.',
  },
  {
    id: 'mixamo-locomotion-right-strafe',
    label: 'Mixamo Right Strafe Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.rightStrafe,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/locomotion/right strafe.fbx',
    format: 'fbx',
    notes: 'Fast shuffle, -X, about 4.3 m/s. The other side of the keeper step.',
  },
  {
    id: 'mixamo-raw-offensive-idle',
    label: 'Mixamo Athletic Ready Stance (Offensive Idle)',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.offensiveIdle,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Offensive Idle.fbx',
    format: 'fbx',
    notes: 'The ready stance for the keeper and for a shooter who has locked a zone. Not the relaxed locomotion idle.',
  },
  {
    id: 'mixamo-raw-pickup',
    label: 'Mixamo Pick Up Item Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.pickUpItem,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Pick Up Item.fbx',
    format: 'fbx',
    notes: 'Not played. The hips walk 5.1 m, so using it in place skates the champion away from the cup. The lift is a held pose.',
  },
  {
    id: 'mixamo-gesture-happy',
    label: 'Mixamo Happy Hand Gesture Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.happyHandGesture,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/gestures/happy hand gesture.fbx',
    format: 'fbx',
    notes: 'Used in Stage 3 Victory Dance & goal celebrations.',
  },
  {
    id: 'mixamo-gesture-waving',
    label: 'Mixamo Waving Gesture Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.waving,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Waving.fbx',
    format: 'fbx',
    notes: 'Retargeted mixamorig9 -> mixamorig; crowd salute.',
  },
  {
    id: 'mixamo-gesture-look-around',
    label: 'Mixamo Look Around Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.lookAround,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Look Around.fbx',
    format: 'fbx',
    notes: 'Pre-kick focus scan.',
  },
  {
    id: 'mixamo-gesture-standing-idle',
    label: 'Mixamo Composed Standing Idle Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.standingIdle,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Standing W_Briefcase Idle.fbx',
    format: 'fbx',
    notes: 'Not played on the footballers. The figure is holding a briefcase. The ready stance is Offensive Idle.',
  },
  {
    id: 'mixamo-gesture-happy-walk',
    label: 'Mixamo Happy Walking Clip',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.happyWalk,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/raw/Brutal To Happy Walking.fbx',
    format: 'fbx',
    notes: 'Not played. It is a mood-change walk, not a celebration. A goal uses the jump, then the locomotion walk.',
  },
  {
    id: 'mixamo-gesture-weight-shift',
    label: 'Mixamo Weight Shift',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.weightShift,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/gestures/weight shift.fbx',
    format: 'fbx',
    notes: 'Smooth 9.4 s idle variation for the shooter while he waits. Max joint step is 4 degrees.',
  },
  {
    id: 'mixamo-gesture-being-cocky',
    label: 'Mixamo Being Cocky',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.beingCocky,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/gestures/being cocky.fbx',
    format: 'fbx',
    notes: 'Keeper celebration after a save. Loops cleanly and stays on the line.',
  },
  {
    id: 'mixamo-gesture-shaking-head',
    label: 'Mixamo Shaking Head No',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.shakingHeadNo,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/gestures/shaking head no.fbx',
    format: 'fbx',
    notes: 'Shooter reaction to a miss. Smoother than bending the spine on top of the idle.',
  },
  {
    id: 'mixamo-gesture-relieved-sigh',
    label: 'Mixamo Relieved Sigh',
    category: 'supplied_fbx_animation',
    localPath: PENALTY_ASSET_PATHS.mixamo.relievedSigh,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/mixamo/packs/gestures/relieved sigh.fbx',
    format: 'fbx',
    notes: 'Keeper reaction when the shot is a goal. Max joint step is 3 degrees.',
  },
  {
    id: 'stadium-soccer-glb',
    label: 'Supplied TRC-DANFO Soccer Stadium GLB',
    category: 'supplied_glb_stadium',
    localPath: PENALTY_ASSET_PATHS.stadium.soccerStadium,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/world/sports/soccer-stadium.glb',
    format: 'glb',
    notes: 'Outer stadium bowl architecture from TRC-DANFO.',
  },
  {
    id: 'stadium-small-football-glb',
    label: 'Supplied TRC-DANFO Small Football Stadium GLB',
    category: 'supplied_glb_stadium',
    localPath: PENALTY_ASSET_PATHS.stadium.smallFootballStadium,
    sourceRepo: 'https://github.com/wandemcphill/TRC-DANFO.git',
    sourcePath: 'public/assets/world/sports/small-football-stadium.glb',
    format: 'glb',
    notes: 'Secondary stadium structural asset from TRC-DANFO.',
  },
  {
    id: 'procedural-football-skins',
    label: 'Procedural 3D Match Football & 8 Selectable Cosmetic Panel Textures',
    category: 'procedural_texture',
    localPath: null,
    sourceRepo: 'local',
    sourcePath: 'src/games/trc-penalty-clash/engine/BallController.ts',
    format: 'procedural',
    notes: 'Spherical 3D football with CanvasTexture hexagonal/pentagonal panels and seam bump map.',
  },
  {
    id: 'procedural-goal-and-net',
    label: 'FIFA 7.32m x 2.44m 3D Goal & Spring-Deformable Net',
    category: 'procedural_geometry',
    localPath: null,
    sourceRepo: 'local',
    sourcePath: 'src/games/trc-penalty-clash/stadium/GoalBuilder.ts',
    format: 'procedural',
    notes: 'Brushed aluminum posts, stanchions, braided cord texture, and real-time spring vertex physics.',
  },
  {
    id: 'procedural-championship-trophy',
    label: 'Original TRC Arena 3D Metallic Championship Cup',
    category: 'procedural_geometry',
    localPath: null,
    sourceRepo: 'local',
    sourcePath: 'src/games/trc-penalty-clash/tournaments/TrophyCeremony.ts',
    format: 'procedural',
    notes: 'Lathed gold chalice, twin handles, obsidian plinth, TRC plaque, attached cleanly to Mixamo hands during trophy lift.',
  },
  {
    id: 'procedural-football-animations',
    label: 'Procedural Mixamo Skeletal Left/Right Kick, Dive & Trophy Lift Overlays',
    category: 'procedural_animation',
    localPath: null,
    sourceRepo: 'local',
    sourcePath: 'src/games/trc-penalty-clash/characters/ProceduralFootballAnimations.ts',
    format: 'procedural',
    notes: 'Kick, dive and trophy lift only. They are applied on a held pose, never on top of a running or idle cycle.',
  },
  {
    id: 'procedural-stadium-audio',
    label: 'Procedural Web Audio Stadium & Ceremony SFX',
    category: 'procedural_audio',
    localPath: null,
    sourceRepo: 'local',
    sourcePath: 'src/games/trc-penalty-clash/audio/PenaltyAudioEngine.ts',
    format: 'procedural',
    notes: 'Synthesized whistle, boot impact, net swish, glove parry, crowd roar, and championship fanfare.',
  },
] as const;
