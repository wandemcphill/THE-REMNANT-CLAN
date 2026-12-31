/**
 * Canonical TRC Game Asset & Character Registry.
 *
 * Single source of truth for:
 *  - Every implemented / actively developed TRC game route and its rendering classification
 *  - Every meaningful 2D, 3D, rigged-character, animation, audio, font, and Godot bundle asset
 *  - Shared asset cross-game dependency mapping
 *  - Per-game character role manifests and fallback policies
 *
 * Consumed by:
 *  - `scripts/assets/audit-game-assets.mjs` (CI & weekly static/binary/manifest validator)
 *  - `src/app/api/admin/asset-health/route.ts` (Admin diagnostic desk)
 *  - `src/lib/assets/gameAssetRegistry.test.ts` (Unit verification)
 */

export type AssetAuditStatus =
  | 'PLANNED'
  | 'PENDING_DOWNLOAD'
  | 'TRACKED'
  | 'LICENSE_VERIFIED'
  | 'VALIDATED'
  | 'RUNTIME_LOADED'
  | 'RENDERED_VERIFIED'
  | 'FAILED'
  | 'DEPRECATED';

export type AssetLicenseStatus =
  | 'LICENSE_VERIFIED'
  | 'INTERNAL_ORIGINAL'
  | 'PENDING_DOWNLOAD';

export type GameRenderClassification =
  | '3d_asset_backed'
  | '2d_image_backed'
  | 'rigged_character_animation'
  | 'audio_backed'
  | 'intentionally_procedural'
  | 'mixed_rendering'
  | 'godot_bundled'
  | 'placeholder';

export type AssetCategory =
  | 'vehicle_3d'
  | 'character_rigged_3d'
  | 'character_static_3d'
  | 'animation_fbx'
  | 'animation_glb'
  | 'world_building_3d'
  | 'world_road_3d'
  | 'world_prop_3d'
  | 'stadium_3d'
  | 'image_2d'
  | 'audio'
  | 'font'
  | 'godot_export'
  | 'godot_3d_model';

export interface TrcGameInventoryEntry {
  readonly id: string;
  readonly name: string;
  readonly routes: readonly string[];
  readonly sourceRoots: readonly string[];
  readonly classification: GameRenderClassification;
  readonly requiresExternal3DModels: boolean;
  readonly publicPreviewSupported: boolean;
  readonly requiresAuthToPlay: boolean;
  readonly requiresAdult18Plus: boolean;
  readonly notes: string;
}

export interface TrcAssetEntry {
  readonly id: string;
  readonly displayName: string;
  readonly category: AssetCategory;
  readonly games: readonly string[];
  readonly format: 'glb' | 'fbx' | 'webp' | 'jpg' | 'png' | 'mp3' | 'wav' | 'ogg' | 'ttf' | 'pck' | 'wasm' | 'json';
  readonly repoPath: string;
  readonly runtimeUrl: string | null;
  readonly expectedConsumer: string;
  readonly licenseSource: string;
  readonly licenseStatus: AssetLicenseStatus;
  readonly expectedBoundsM?: { width?: number; height?: number; length?: number; minDim?: number; maxDim?: number };
  readonly rigSpec?: {
    rigType: string;
    minBones: number;
    skeletonPrefix?: string;
    skinnedMeshRequired: boolean;
  };
  readonly expectedAnimationClips?: readonly string[];
  readonly textureMaterialSpec: string;
  readonly required: boolean;
  readonly fallbackPolicy: string;
  readonly auditStatus: AssetAuditStatus;
  readonly lastVerifiedAt: string | null;
}

export interface TrcCharacterRoleSpec {
  readonly game: string;
  readonly role: string;
  readonly approvedModelIds: readonly string[];
  readonly rigType: string;
  readonly skeletonId: string;
  readonly animationSet: readonly string[];
  readonly appearanceRules: string;
  readonly runtimeConsumer: string;
  readonly fallbackPolicy: string;
  readonly auditStatus: AssetAuditStatus;
}

export const TRC_GAME_INVENTORY: readonly TrcGameInventoryEntry[] = [
  {
    id: 'trc-danfo',
    name: 'TRC Danfo',
    routes: ['/danfo'],
    sourceRoots: ['src/games/trc-danfo', 'src/components/danfo', 'src/app/danfo'],
    classification: 'mixed_rendering',
    requiresExternal3DModels: true,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: 'Three.js 3D Lagos driving simulation with GLB vehicles (Korope, Danfo, Keke, Transit), rigged PBR Nigerian Ara3D characters, Mixamo FBX clips, and Surulere runtime GLB buildings/props.',
  },
  {
    id: 'japa',
    name: 'JAPA',
    routes: ['/japa'],
    sourceRoots: ['src/games/japa', 'src/components/japa', 'src/app/japa'],
    classification: 'mixed_rendering',
    requiresExternal3DModels: true,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: true,
    notes: '18+ Three.js Lagos/London/Atlanta life simulator with local rigged Nigerian/Ara3D characters + optional live ara3d customization, GLB vehicles (Korope, Danfo, Keke), Quaternius/Mint buildings & furniture, and Surulere runtime GLB houses/roads.',
  },
  {
    id: 'trc-penalty-clash',
    name: 'Penalty Clash',
    routes: ['/penalty-clash', '/penalty-clash/matches/[matchId]', '/penalty-clash/rooms/[roomId]', '/penalty-clash/tournaments/[tournamentId]'],
    sourceRoots: ['src/games/trc-penalty-clash', 'src/components/games/PenaltyClashStage.tsx', 'src/app/penalty-clash'],
    classification: 'rigged_character_animation',
    requiresExternal3DModels: true,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: '3D Three.js penalty shootout driven by 65-bone Mixamo skinned base character + 7 soccer motion FBXs + 13 Mixamo locomotion/gesture FBXs + soccer-stadium GLB. Low-data mode stays 3D WebGL (legacy 2D SVG PenaltyClashStage only serves legacy Arena rounds).',
  },
  {
    id: 'lagos-property-tycoon',
    name: 'Lagos Property Tycoon',
    routes: ['/property-tycoon', '/property-tycoon/room/[roomId]', '/property-tycoon/[matchId]'],
    sourceRoots: ['clients/lagos-property-tycoon', 'public/games/lagos-property-tycoon', 'src/components/property-tycoon'],
    classification: 'godot_bundled',
    requiresExternal3DModels: true,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: 'Godot 4.3 WebGL export with 22 synthesized low-poly GLBs, 10 WAV audio clips, and procedural board/pawns. 13 Ara3DGen rigged character packs remain PENDING_DOWNLOAD (absent from repository).',
  },
  {
    id: 'trc-ludo-3d',
    name: 'TRC Ludo 3D',
    routes: ['/ludo', '/ludo/computer', '/ludo/room/[roomId]', '/ludo/[matchId]', '/ludo/tournament/[tournamentId]'],
    sourceRoots: ['clients/trc-ludo-3d', 'public/games/trc-ludo-3d', 'src/components/ludo'],
    classification: 'intentionally_procedural',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: false,
    requiresAdult18Plus: false,
    notes: 'Godot 4.3 WebGL export. Board, tokens, and recessed-pip dice are intentionally procedural GDScript geometry (zero GLBs by design), paired with 9 bundled audio files, 2 avatar PNGs, and OFL fonts.',
  },
  {
    id: 'trc-arena-chase',
    name: 'TRC Chase',
    routes: ['/chase', '/arena/[matchId]'],
    sourceRoots: ['src/games/trc-arena-chase', 'src/components/games/ChaseHubClient.tsx', 'src/components/games/ChaseStudioHost.tsx'],
    classification: '2d_image_backed',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: '2D broadcast stage backed by 5 raster JPEGs in public/chase/ (backdrop, host Darius, chaser Vex, contestants Kemi & Tobi) plus procedural Web Audio SFX.',
  },
  {
    id: 'trc-arena-quiz-show',
    name: 'TRC Quiz Show & Quiz Arena',
    routes: ['/quizzes', '/quiz', '/arena/[matchId]'],
    sourceRoots: ['src/games/trc-arena-quiz-show', 'src/components/games/QuizShowStudioHost.tsx', 'src/components/games/QuizGameShowStage.tsx'],
    classification: 'mixed_rendering',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: false,
    requiresAdult18Plus: false,
    notes: 'Eko Prime Arena broadcast quiz combines 2D WebP portraits/backdrop, intentionally procedural Three.js StudioBackdrop3D (zero GLBs), studio_theme.mp3 + Web Audio, and OFL fonts. /quizzes offers guest-playable 18-field solo practice.',
  },
  {
    id: 'drop-zone',
    name: 'Drop Zone / Coin Pusher',
    routes: ['/arena/drop-zone', '/arena/[matchId]'],
    sourceRoots: ['src/components/games/coin-pusher', 'src/components/games/DropZoneScene.tsx', 'src/components/games/DropZoneVisual.tsx', 'src/components/games/DropZoneBroadcastStudio.tsx', 'src/components/games/PlayerPodiums.tsx'],
    classification: 'intentionally_procedural',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: 'Intentionally procedural Three.js 3D arcade cabinet, coin pusher, playfield, CanvasTexture PBR maps, podiums, and procedural Web Audio (zero external GLB/image/audio files by design).',
  },
  {
    id: 'trc-whot-arena',
    name: 'WHOT Arena',
    routes: ['/games/whot-arena', '/games/whot-arena/[[...segments]]'],
    sourceRoots: ['src/games/trc-whot-arena', 'src/lib/games/whot/avatars/registry.ts'],
    classification: 'mixed_rendering',
    requiresExternal3DModels: true,
    publicPreviewSupported: true,
    requiresAuthToPlay: false,
    requiresAdult18Plus: false,
    notes: '3D Nigerian lounge (intentionally procedural environment & CanvasTexture cards + Web Audio) paired with 10 rigged PBR-textured Nigerian Ara3D character GLBs in public/assets/avatars/glb/. Guest playable offline vs 20 AI tiers.',
  },
  {
    id: 'scrabble',
    name: 'TRC Scrabble',
    routes: ['/games/scrabble', '/games/scrabble/[[...segments]]'],
    sourceRoots: ['src/components/board-games/ScrabbleBoard.tsx', 'src/components/board-games/ScrabbleSoloView.tsx'],
    classification: 'intentionally_procedural',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: false,
    requiresAdult18Plus: false,
    notes: 'Intentionally procedural 2D DOM/CSS board & tiles plus procedural Web Audio SFX. Guest solo playable.',
  },
  {
    id: 'checkers',
    name: 'TRC Checkers / Draughts',
    routes: ['/games/checkers', '/games/checkers/[[...segments]]'],
    sourceRoots: ['src/components/board-games/CheckersBoard2D.tsx', 'src/components/board-games/CheckersBoard3D.tsx'],
    classification: 'intentionally_procedural',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: false,
    requiresAdult18Plus: false,
    notes: 'Intentionally procedural 2D DOM + optional procedural Three.js 3D tabletop (LatheGeometry pieces + CanvasTexture wood grain) + Web Audio. Guest solo playable.',
  },
  {
    id: 'trc-raffle-studio',
    name: 'TRC Raffle Studio & Broadcast Wheel',
    routes: ['/raffle', '/live/stage'],
    sourceRoots: ['src/components/finance/RaffleClient.tsx', 'src/components/broadcast-wheel', 'clients/trc-raffle-platform'],
    classification: 'mixed_rendering',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: true,
    notes: 'Web /raffle uses 2D Canvas BroadcastWheel (public/broadcast-wheel/ WebP, MP3, OFL fonts). Standalone Godot 4 3D studio client in clients/trc-raffle-platform/ (4 GLBs, 15 audio/VO clips, 2 textures) is audited statically; no web PCK export exists yet.',
  },
  {
    id: 'gift-stage',
    name: 'TRC Live Gift Stage Overlay',
    routes: ['/arena/[matchId]', '/live/stage'],
    sourceRoots: ['src/lib/gift-engine', 'public/gift-stage', 'public/gift-engine'],
    classification: '2d_image_backed',
    requiresExternal3DModels: false,
    publicPreviewSupported: true,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: 'Tier 1–4 WebP gift artwork (16 WebPs) + 16 Pidgin voice MP3 clips overlaid across Arena & Live Stage rooms.',
  },
  {
    id: 'trc-boxing',
    name: 'TRC Boxing Championship',
    routes: ['/games/boxing', '/boxing/rooms', '/boxing/rooms/[roomId]', '/boxing/tournaments', '/boxing/fighters/[fighterId]'],
    sourceRoots: ['src/games/trc-boxing', 'src/components/boxing', 'src/app/games/boxing', 'public/assets/boxing'],
    classification: 'rigged_character_animation',
    requiresExternal3DModels: true,
    publicPreviewSupported: false,
    requiresAuthToPlay: true,
    requiresAdult18Plus: false,
    notes: 'Three.js boxing simulation with rigged fighter GLBs, synchronized combat animation packs, the Tevy CC0 ring, the 3DAssets.dev Fight Night stage and six instanced static CC0 spectator poses.',
  },
] as const;

const NIGERIAN_AVATAR_IDS = [
  ['yoruba_male_adewale', 'Adewale (Yoruba Male Rigged Avatar)'],
  ['yoruba_female_funmilayo', 'Funmilayo (Yoruba Female Rigged Avatar)'],
  ['igbo_male_emeka', 'Emeka (Igbo Male Rigged Avatar)'],
  ['igbo_female_ngozi', 'Ngozi (Igbo Female Rigged Avatar)'],
  ['hausa_male_ibrahim', 'Ibrahim (Hausa Male Rigged Avatar)'],
  ['hausa_female_amina', 'Amina (Hausa Female Rigged Avatar)'],
  ['modern_male_young', 'Modern Young Male Rigged Avatar'],
  ['modern_male_mature', 'Modern Mature Male Rigged Avatar'],
  ['modern_female_young', 'Modern Young Female Rigged Avatar'],
  ['modern_female_mature', 'Modern Mature Female Rigged Avatar'],
] as const;

const SURULERE_RUNTIME_SLUGS: readonly [string, string, 'world_building_3d' | 'world_road_3d' | 'world_prop_3d', readonly string[]][] = [
  ['ng-face-me-i-face-you-unfurnished', 'Surulere Face-Me-I-Face-You Compound (Unfurnished)', 'world_building_3d', ['japa']],
  ['ng-bungalow-3bed-unfurnished', 'Surulere 3-Bed Bungalow Compound (Unfurnished)', 'world_building_3d', ['japa']],
  ['ng-duplex-house-only', 'Surulere Nigerian Duplex', 'world_building_3d', ['japa']],
  ['ng-block-of-flats-3storey-unfurnished', 'Surulere 3-Storey Block of Flats (Unfurnished)', 'world_building_3d', ['japa']],
  ['ng-bungalow-3bed-lived-in', 'Surulere 3-Bed Bungalow Compound (Lived-In)', 'world_building_3d', ['trc-danfo']],
  ['ng-face-me-i-face-you-lived-in', 'Surulere Face-Me-I-Face-You Compound (Lived-In)', 'world_building_3d', ['trc-danfo']],
  ['ng-duplex-lived-in', 'Surulere Duplex Compound (Lived-In)', 'world_building_3d', ['trc-danfo']],
  ['ng-block-of-flats-3storey-lived-in', 'Surulere 3-Storey Block of Flats (Lived-In)', 'world_building_3d', ['trc-danfo']],
  ['ng-prop-generator', 'Lagos Compound Generator Prop', 'world_prop_3d', ['trc-danfo']],
  ['ng-prop-water-tank', 'Lagos Overhead Water Tank Prop', 'world_prop_3d', ['trc-danfo']],
  ['ng-road-rk-2lane', 'Surulere 2-Lane Asphalt Road Piece', 'world_road_3d', ['japa']],
  ['ng-road-rk-2lane-residential', 'Surulere Residential 2-Lane Road', 'world_road_3d', ['japa']],
  ['ng-road-rk-two-way-faded', 'Surulere Faded Two-Way Road', 'world_road_3d', ['japa']],
  ['ng-road-rk-junction-pad-8m', 'Surulere 8m Junction Pad', 'world_road_3d', ['japa']],
  ['ng-road-rk-corner90-r8', 'Surulere 90-Degree Road Corner', 'world_road_3d', ['japa']],
  ['ng-road-rk-zebra-worn-7m', 'Surulere Worn 7m Zebra Crossing', 'world_road_3d', ['japa', 'trc-danfo']],
  ['ng-road-rk-bus-bay-10m', 'Surulere 10m Bus Bay', 'world_road_3d', ['japa']],
  ['ng-road-rk-bus-stop-pulloff', 'Surulere Bus Stop Pull-Off', 'world_road_3d', ['japa']],
  ['ng-road-rk-edge-curb-bw', 'Surulere Black & White Road Curb', 'world_road_3d', ['japa']],
  ['ng-road-rk-edge-open-drain', 'Surulere Open Road Drain Edge', 'world_road_3d', ['japa']],
  ['ng-road-rk-road-kerb-bw', 'Surulere Road Kerb B/W', 'world_road_3d', ['japa']],
  ['ng-road-rk-road-gutter-covered', 'Surulere Covered Road Gutter', 'world_road_3d', ['japa']],
  ['ng-road-rk-bollard-bw', 'Surulere Black & White Bollard', 'world_prop_3d', ['japa']],
  ['ng-road-rk-div-painted', 'Surulere Painted Road Divider', 'world_road_3d', ['japa']],
  ['ng-road-rk-div-tyre', 'Surulere Tyre Road Divider', 'world_prop_3d', ['trc-danfo']],
  ['ng-road-rk-parking-bay', 'Surulere Parking Bay', 'world_road_3d', ['japa']],
  ['ng-road-rk-street-sign', 'Surulere Street Sign', 'world_prop_3d', ['japa', 'trc-danfo']],
  ['ng-road-rk-pothole-decal', 'Surulere Road Pothole Decal', 'world_road_3d', ['japa']],
  ['ng-road-rk-sand-patch-a', 'Surulere Roadside Sand Patch', 'world_road_3d', ['japa']],
  ['ng-road-rk-shoulder-lane', 'Surulere Shoulder Lane', 'world_road_3d', ['japa']],
  ['ng-road-rk-shrub', 'Surulere Roadside Shrub', 'world_prop_3d', ['japa', 'trc-danfo']],
  ['ng-road-rk-tree-palm', 'Surulere Lagos Palm Tree', 'world_prop_3d', ['trc-danfo']],
  ['ng-road-rk-road-open-drain', 'Surulere Open Drain Segment', 'world_road_3d', ['trc-danfo']],
];

const MIXAMO_ACTIVE_FBX: readonly [string, string, string, readonly string[], boolean][] = [
  ['mixamo_base_character', 'Mixamo 65-Bone Skinned Base Character', 'public/assets/mixamo/raw/Idle Transition (1).fbx', ['trc-penalty-clash', 'trc-danfo'], true],
  ['mixamo_loco_idle', 'Mixamo Standing Idle Clip', 'public/assets/mixamo/packs/locomotion/idle.fbx', ['trc-penalty-clash', 'trc-danfo'], true],
  ['mixamo_loco_walking', 'Mixamo Walking Clip', 'public/assets/mixamo/packs/locomotion/walking.fbx', ['trc-penalty-clash', 'trc-danfo'], true],
  ['mixamo_loco_running', 'Mixamo Running Clip', 'public/assets/mixamo/packs/locomotion/running.fbx', ['trc-penalty-clash', 'trc-danfo'], true],
  ['mixamo_loco_jump', 'Mixamo Jump Clip', 'public/assets/mixamo/packs/locomotion/jump.fbx', ['trc-penalty-clash'], false],
  ['mixamo_loco_left_strafe', 'Mixamo Left Strafe Clip', 'public/assets/mixamo/packs/locomotion/left strafe.fbx', ['trc-penalty-clash'], false],
  ['mixamo_loco_right_strafe', 'Mixamo Right Strafe Clip', 'public/assets/mixamo/packs/locomotion/right strafe.fbx', ['trc-penalty-clash'], false],
  ['mixamo_raw_offensive_idle', 'Mixamo Offensive Idle Clip', 'public/assets/mixamo/raw/Offensive Idle.fbx', ['trc-penalty-clash'], true],
  ['mixamo_raw_look_around', 'Mixamo Look Around Clip', 'public/assets/mixamo/raw/Look Around.fbx', ['trc-penalty-clash', 'trc-danfo'], false],
  ['mixamo_raw_waving', 'Mixamo Waving Clip', 'public/assets/mixamo/raw/Waving.fbx', ['trc-danfo'], false],
  ['mixamo_raw_beckoning', 'Mixamo Beckoning Clip', 'public/assets/mixamo/raw/Beckoning.fbx', ['trc-danfo'], false],
  ['mixamo_raw_talking', 'Mixamo Talking Clip', 'public/assets/mixamo/raw/Talking.fbx', ['trc-danfo'], false],
  ['mixamo_raw_yelling', 'Mixamo Yelling Clip', 'public/assets/mixamo/raw/Yelling.fbx', ['trc-danfo'], false],
  ['mixamo_raw_standing_arguing', 'Mixamo Standing Arguing Clip', 'public/assets/mixamo/raw/Standing Arguing.fbx', ['trc-danfo'], false],
  ['mixamo_raw_angry_point', 'Mixamo Angry Point Clip', 'public/assets/mixamo/raw/Angry Point.fbx', ['trc-danfo'], false],
  ['mixamo_raw_seated_idle', 'Mixamo Seated Idle Clip', 'public/assets/mixamo/raw/Seated Idle.fbx', ['trc-danfo'], false],
  ['mixamo_raw_sitting_talking', 'Mixamo Sitting Talking Clip', 'public/assets/mixamo/raw/Sitting Talking.fbx', ['trc-danfo'], false],
  ['mixamo_raw_stand_to_sit', 'Mixamo Stand To Sit Clip', 'public/assets/mixamo/raw/Stand To Sit.fbx', ['trc-danfo'], false],
  ['mixamo_raw_sit_to_stand', 'Mixamo Sit To Stand Clip', 'public/assets/mixamo/raw/Sit To Stand.fbx', ['trc-danfo'], false],
  ['mixamo_raw_briefcase_idle', 'Mixamo Standing Idle Alert Clip', 'public/assets/mixamo/raw/Standing W_Briefcase Idle.fbx', ['trc-danfo'], false],
  ['mixamo_raw_happy_walk', 'Mixamo Brutal To Happy Walking Clip', 'public/assets/mixamo/raw/Brutal To Happy Walking.fbx', ['trc-penalty-clash'], false],
  ['mixamo_raw_pick_up', 'Mixamo Pick Up Item Clip', 'public/assets/mixamo/raw/Pick Up Item.fbx', ['trc-penalty-clash'], false],
  ['mixamo_gest_happy_hand', 'Mixamo Happy Hand Gesture Clip', 'public/assets/mixamo/packs/gestures/happy hand gesture.fbx', ['trc-penalty-clash', 'trc-danfo'], false],
  ['mixamo_gest_weight_shift', 'Mixamo Weight Shift Clip', 'public/assets/mixamo/packs/gestures/weight shift.fbx', ['trc-penalty-clash'], false],
  ['mixamo_gest_being_cocky', 'Mixamo Being Cocky Clip', 'public/assets/mixamo/packs/gestures/being cocky.fbx', ['trc-penalty-clash'], false],
  ['mixamo_gest_shaking_head', 'Mixamo Shaking Head No Clip', 'public/assets/mixamo/packs/gestures/shaking head no.fbx', ['trc-penalty-clash'], false],
  ['mixamo_gest_relieved_sigh', 'Mixamo Relieved Sigh Clip', 'public/assets/mixamo/packs/gestures/relieved sigh.fbx', ['trc-penalty-clash'], false],
];

const PENALTY_SOCCER_MOTIONS: readonly [string, string, string, boolean][] = [
  ['pc_motion_penalty_kick', 'Penalty Clash Soccer Penalty Kick FBX', 'public/assets/trc-penalty-clash/motions/soccer-penalty-kick.fbx', true],
  ['pc_motion_keeper_idle', 'Penalty Clash Goalkeeper Idle FBX', 'public/assets/trc-penalty-clash/motions/keeper-idle.fbx', true],
  ['pc_motion_keeper_dive_left', 'Penalty Clash Goalkeeper Dive Left FBX', 'public/assets/trc-penalty-clash/motions/keeper-dive-left.fbx', true],
  ['pc_motion_keeper_dive_right', 'Penalty Clash Goalkeeper Dive Right FBX', 'public/assets/trc-penalty-clash/motions/keeper-dive-right.fbx', true],
  ['pc_motion_keeper_body_block', 'Penalty Clash Goalkeeper Body Block FBX', 'public/assets/trc-penalty-clash/motions/keeper-body-block.fbx', true],
  ['pc_motion_keeper_leap', 'Penalty Clash Goalkeeper High Leap FBX', 'public/assets/trc-penalty-clash/motions/keeper-leap.fbx', true],
  ['pc_motion_jog_forward', 'Penalty Clash Jog Forward FBX', 'public/assets/trc-penalty-clash/motions/jog-forward.fbx', false],
];

const PROPERTY_TYCOON_PENDING_PACKS: readonly [string, string][] = [
  ['ara3d_tycoon_tunde', 'clients/lagos-property-tycoon/assets/characters/players/ara3d_tycoon_tunde.glb'],
  ['ara3d_exec_amaka', 'clients/lagos-property-tycoon/assets/characters/players/ara3d_exec_amaka.glb'],
  ['ara3d_tech_chidi', 'clients/lagos-property-tycoon/assets/characters/players/ara3d_tech_chidi.glb'],
  ['ara3d_socialite_folake', 'clients/lagos-property-tycoon/assets/characters/players/ara3d_socialite_folake.glb'],
  ['ara3d_merchant_musa', 'clients/lagos-property-tycoon/assets/characters/players/ara3d_merchant_musa.glb'],
  ['ara3d_architect_zainab', 'clients/lagos-property-tycoon/assets/characters/players/ara3d_architect_zainab.glb'],
  ['ara3d_npc_omo_onile', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_omo_onile.glb'],
  ['ara3d_npc_agbero', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_agbero.glb'],
  ['ara3d_npc_danfo_conductor', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_danfo_conductor.glb'],
  ['ara3d_npc_police_officer', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_police_officer.glb'],
  ['ara3d_npc_prison_warden', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_prison_warden.glb'],
  ['ara3d_npc_construction_worker', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_construction_worker.glb'],
  ['ara3d_npc_family_owambe_crowd', 'clients/lagos-property-tycoon/assets/characters/npcs/ara3d_npc_family_owambe_crowd.glb'],
];

export const TRC_GAME_ASSET_REGISTER: readonly TrcAssetEntry[] = [
  // === PRIORITY LAGOS COMMERCIAL VEHICLES (DANFO + JAPA) ===
  {
    id: 'veh_korope_bus',
    displayName: 'Lagos White Korope Minibus',
    category: 'vehicle_3d',
    games: ['trc-danfo', 'japa'],
    format: 'glb',
    repoPath: 'public/assets/vehicles/korope-bus.glb',
    runtimeUrl: '/assets/vehicles/korope-bus.glb',
    expectedConsumer: 'vehicleModelLibrary.ts (PLAYER_CLASS_TO_GLB_ID.white_korope) & JAPA heritageMeshes.ts (veh:lagos_korope_v1)',
    licenseSource: 'TRC Owner-Verified Vehicle Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { width: 1.56, height: 1.9, length: 3.55 },
    textureMaterialSpec: 'Embedded PBR JPEG textures, 1 opaque mesh (~19,990 tris)',
    required: true,
    fallbackPolicy: 'Retry once; never silently accept box chassis as final render; explicit error telemetry if load fails',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },
  {
    id: 'veh_lagos_danfo_bus',
    displayName: 'Yellow Lagos Danfo Bus',
    category: 'vehicle_3d',
    games: ['trc-danfo', 'japa'],
    format: 'glb',
    repoPath: 'public/assets/vehicles/lagos-danfo-bus.glb',
    runtimeUrl: '/assets/vehicles/lagos-danfo-bus.glb',
    expectedConsumer: 'vehicleModelLibrary.ts (yellow_danfo) & JAPA heritageMeshes.ts (veh:lagos_danfo_v1)',
    licenseSource: 'TRC Owner-Verified Vehicle Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { width: 2.1, height: 2.5, length: 4.85 },
    textureMaterialSpec: 'Embedded PBR yellow Danfo livery textures (~19,510 tris)',
    required: true,
    fallbackPolicy: 'Retry once; explicit degraded telemetry if load fails',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },
  {
    id: 'veh_keke_napep',
    displayName: 'Lagos Keke Napep Tricycle',
    category: 'vehicle_3d',
    games: ['trc-danfo', 'japa'],
    format: 'glb',
    repoPath: 'public/assets/vehicles/keke-napep.glb',
    runtimeUrl: '/assets/vehicles/keke-napep.glb',
    expectedConsumer: 'vehicleModelLibrary.ts (keke_napep) & JAPA heritageMeshes.ts (veh:lagos_keke_v1)',
    licenseSource: 'TRC Owner-Verified Vehicle Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { width: 1.45, height: 1.85, length: 2.65 },
    textureMaterialSpec: 'Embedded PBR yellow/black Keke textures (~19,312 tris)',
    required: true,
    fallbackPolicy: 'Retry once; explicit degraded telemetry if load fails',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },
  {
    id: 'veh_city_transit_bus',
    displayName: 'Lagos City Transit / BRT Bus',
    category: 'vehicle_3d',
    games: ['trc-danfo'],
    format: 'glb',
    repoPath: 'public/assets/vehicles/city-transit-bus.glb',
    runtimeUrl: '/assets/vehicles/city-transit-bus.glb',
    expectedConsumer: 'vehicleModelLibrary.ts (lagos_transit)',
    licenseSource: 'TRC Owner-Verified Vehicle Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { length: 8.4 },
    textureMaterialSpec: 'Embedded PBR city bus livery textures',
    required: true,
    fallbackPolicy: 'Retry once; explicit degraded telemetry if load fails',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },
  // Additional Danfo traffic fleet GLBs
  ...([
    ['veh_indian_tourist_bus', 'Intercity Charter Bus', 'indian-tourist-bus.glb'],
    ['veh_yellow_school_bus', 'Lagos School Bus', 'yellow-school-bus.glb'],
    ['veh_green_garbage_truck', 'LAWMA Green Garbage Truck', 'green-garbage-truck.glb'],
    ['veh_blue_motocross_bike', 'Okada / Motocross Bike', 'blue-motocross-bike.glb'],
    ['veh_classic_roadster_bicycle', 'Street Roadster Bicycle', 'classic-roadster-bicycle.glb'],
    ['veh_champagne_gold_suv', 'Champagne Gold SUV', 'champagne-gold-suv.glb'],
    ['veh_champagne_luxury_sedan', 'Champagne Luxury Sedan', 'champagne-luxury-sedan.glb'],
    ['veh_green_sedan_car', 'Green Lagos Sedan', 'green-sedan-car.glb'],
    ['veh_burgundy_coupe_car', 'Burgundy Coupe', 'burgundy-coupe-car.glb'],
    ['veh_beige_sedan_car', 'Beige Lagos Sedan', 'beige-sedan-car.glb'],
    ['veh_cream_hatchback_car', 'Cream Lagos Hatchback', 'cream-hatchback-car.glb'],
    ['veh_black_sports_car', 'Black Victoria Island Sports Car', 'black-sports-car.glb'],
    ['veh_blue_sports_car', 'Blue Sports Car', 'blue-sports-car.glb'],
    ['veh_1990s_family_sedan', '1990s Family Sedan', '1990s-family-sedan.glb'],
    ['veh_black_city_taxi', 'Black City Taxi', 'black-city-taxi.glb'],
  ] as const).map(([id, displayName, file]): TrcAssetEntry => ({
    id,
    displayName,
    category: 'vehicle_3d',
    games: ['trc-danfo'],
    format: 'glb',
    repoPath: `public/assets/vehicles/${file}`,
    runtimeUrl: `/assets/vehicles/${file}`,
    expectedConsumer: 'src/games/trc-danfo/game/vehicles/vehicleModelLibrary.ts',
    licenseSource: 'TRC Owner-Verified Vehicle Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Embedded PBR vehicle textures',
    required: true,
    fallbackPolicy: 'Approved alternative traffic GLB of same traffic class with fallback telemetry',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === SHARED RIGGED PBR NIGERIAN CHARACTERS (WHOT + DANFO + JAPA) ===
  ...NIGERIAN_AVATAR_IDS.map(([id, displayName]): TrcAssetEntry => ({
    id: `char_${id}`,
    displayName,
    category: 'character_rigged_3d',
    games: ['trc-whot-arena', 'trc-danfo', 'japa'],
    format: 'glb',
    repoPath: `public/assets/avatars/glb/${id}.glb`,
    runtimeUrl: `/assets/avatars/glb/${id}.glb`,
    expectedConsumer: 'trcLocalCharacterLibrary.ts (Danfo & JAPA) + WHOT avatarRig3D.ts',
    licenseSource: 'Ara3D / MakeHuman CC0 (TRC Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { height: 1.74 },
    rigSpec: {
      rigType: 'ara_game_lite_29',
      minBones: 24,
      skinnedMeshRequired: true,
    },
    expectedAnimationClips: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Look around', 'Cheer'],
    textureMaterialSpec: 'Embedded PBR skin, eye, hair, and Nigerian attire textures (15–22 maps)',
    required: true,
    fallbackPolicy: 'Approved peer character from TRC_LOCAL_CHARACTER_POOL; never primitive boxes in production',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),
  ...([
    ['char_ara_adult_male_01', 'Ara3D Adult Male (69-Bone Rig)', 'public/japa/runtime/global/characters/ara_adult_male_01.glb', '/japa/runtime/global/characters/ara_adult_male_01.glb'],
    ['char_ara_adult_female_01', 'Ara3D Adult Female (70-Bone Rig)', 'public/japa/runtime/global/characters/ara_adult_female_01.glb', '/japa/runtime/global/characters/ara_adult_female_01.glb'],
  ] as const).map(([id, displayName, repoPath, runtimeUrl]): TrcAssetEntry => ({
    id,
    displayName,
    category: 'character_rigged_3d',
    games: ['japa', 'trc-danfo'],
    format: 'glb',
    repoPath,
    runtimeUrl,
    expectedConsumer: 'trcLocalCharacterLibrary.ts & JAPA approved.catalog.json',
    licenseSource: 'Ara3D / MakeHuman CC0 (TRC Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { height: 1.74 },
    rigSpec: {
      rigType: 'ara_mixamo_69',
      minBones: 65,
      skinnedMeshRequired: true,
    },
    expectedAnimationClips: ['Idle', 'Walk', 'Run'],
    textureMaterialSpec: 'Embedded PBR textures (13–16 maps)',
    required: true,
    fallbackPolicy: 'Approved peer character from TRC_LOCAL_CHARACTER_POOL',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === STATIC CHARACTERS (DECORATIVE CROWD FILLERS IN DANFO) ===
  ...([
    ['char_static_agbada', 'Static Nigerian Man in Agbada', 'nigerian-man-in-agbada.glb'],
    ['char_static_ankara', 'Static Nigerian Woman in Ankara Dress', 'nigerian-woman-in-ankara-dress.glb'],
    ['char_static_young_man', 'Static Realistic Young Black Man', 'realistic-young-black-man.glb'],
    ['char_static_kente', 'Static Ghanaian Man in Kente Cloth', 'ghanaian-man-in-kente-cloth.glb'],
  ] as const).map(([id, displayName, file]): TrcAssetEntry => ({
    id,
    displayName,
    category: 'character_static_3d',
    games: ['trc-danfo'],
    format: 'glb',
    repoPath: `public/assets/characters/static/${file}`,
    runtimeUrl: `/assets/characters/static/${file}`,
    expectedConsumer: 'src/games/trc-danfo/game/world/suppliedWorldProps.ts (static roadside fillers only — unrigged)',
    licenseSource: 'Mint CC0 / TRC Owner-Verified',
    licenseStatus: 'LICENSE_VERIFIED',
    expectedBoundsM: { height: 1.76 },
    textureMaterialSpec: 'Embedded PBR textures, static unrigged mesh (skins=0; never animated)',
    required: false,
    fallbackPolicy: 'Optional static street filler; omit cleanly if unavailable',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === MIXAMO ACTIVE FBX CHARACTER & CLIPS (PENALTY CLASH + DANFO) ===
  ...MIXAMO_ACTIVE_FBX.map(([id, displayName, repoPath, games, required]): TrcAssetEntry => ({
    id,
    displayName,
    category: id === 'mixamo_base_character' ? 'character_rigged_3d' : 'animation_fbx',
    games,
    format: 'fbx',
    repoPath,
    runtimeUrl: `/${repoPath.replace(/^public\//, '')}`,
    expectedConsumer: games.includes('trc-penalty-clash')
      ? 'Penalty Clash CharacterLoader.ts & MixamoAssetManifest.ts'
      : 'TRC Danfo mixamoPipeline.ts',
    licenseSource: 'Adobe Mixamo (TRC Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    rigSpec:
      id === 'mixamo_base_character'
        ? { rigType: 'mixamo_65', minBones: 65, skeletonPrefix: 'mixamorig', skinnedMeshRequired: true }
        : { rigType: 'mixamo_65', minBones: 65, skeletonPrefix: 'mixamorig', skinnedMeshRequired: false },
    textureMaterialSpec:
      id === 'mixamo_base_character'
        ? '65-bone skinned mesh with anatomical vertex-color kit painting in Penalty Clash'
        : 'FBX 7700 binary animation clip targeting mixamorig skeleton',
    required,
    fallbackPolicy:
      id === 'mixamo_base_character'
        ? 'Mandatory for Penalty Clash 3D; surface branded load error state rather than empty invisible pitch'
        : 'Secondary gesture clips may degrade to primary locomotion clip with telemetry warning',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === PENALTY CLASH 7 SOCCER MOTION FBXS & STADIUM GLB ===
  ...PENALTY_SOCCER_MOTIONS.map(([id, displayName, repoPath, required]): TrcAssetEntry => ({
    id,
    displayName,
    category: 'animation_fbx',
    games: ['trc-penalty-clash'],
    format: 'fbx',
    repoPath,
    runtimeUrl: `/${repoPath.replace(/^public\//, '')}`,
    expectedConsumer: 'src/games/trc-penalty-clash/characters/MixamoAssetManifest.ts',
    licenseSource: 'TRC Penalty Clash Supplied Soccer Pack (Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    rigSpec: { rigType: 'mixamo_65', minBones: 65, skeletonPrefix: 'mixamorig', skinnedMeshRequired: false },
    textureMaterialSpec: 'FBX 7700 animation-only soccer clip',
    required,
    fallbackPolicy: 'Mandatory for Penalty Clash shooter/goalkeeper choreography',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),
  {
    id: 'stadium_soccer_glb',
    displayName: 'TRC Soccer Stadium Shell GLB',
    category: 'stadium_3d',
    games: ['trc-penalty-clash', 'trc-danfo'],
    format: 'glb',
    repoPath: 'public/assets/world/sports/soccer-stadium.glb',
    runtimeUrl: '/assets/world/sports/soccer-stadium.glb',
    expectedConsumer: 'Penalty Clash StadiumBuilder.ts & Danfo suppliedWorldProps.ts',
    licenseSource: 'TRC Owner-Verified World Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Embedded PBR textures, outer stadium bowl',
    required: true,
    fallbackPolicy: 'Procedural grandstand bowl persists; log stadium GLB failure explicitly',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },
  {
    id: 'stadium_small_football_glb',
    displayName: 'Small Football Stadium GLB',
    category: 'stadium_3d',
    games: ['trc-danfo'],
    format: 'glb',
    repoPath: 'public/assets/world/sports/small-football-stadium.glb',
    runtimeUrl: '/assets/world/sports/small-football-stadium.glb',
    expectedConsumer: 'Danfo suppliedWorldProps.ts (also listed in Penalty Clash assetManifest.ts)',
    licenseSource: 'TRC Owner-Verified World Pack',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Embedded PBR textures',
    required: false,
    fallbackPolicy: 'Optional roadside landmark',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },

  // === SURULERE RUNTIME GLBS (CONVERTED FROM FBX, TRACKED IN GIT FOR JAPA + DANFO) ===
  ...SURULERE_RUNTIME_SLUGS.map(([slug, displayName, category, games]): TrcAssetEntry => ({
    id: `surulere_${slug.replace(/-/g, '_')}`,
    displayName,
    category,
    games,
    format: 'glb',
    repoPath: `public/assets/world/surulere-runtime/${slug}.glb`,
    runtimeUrl: `/assets/world/surulere-runtime/${slug}.glb`,
    expectedConsumer: games.includes('japa')
      ? 'JAPA heritageMeshes.ts & assetModelLoader.ts'
      : 'Danfo suppliedWorldProps.ts',
    licenseSource: 'Melange Studio Games Surulere Pack (TRC Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Converted self-contained PBR GLB with embedded textures',
    required: true,
    fallbackPolicy: 'Retry once; report failure via runtimeAssetHealth (never silently treat missing building as loaded)',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === UNIVERSAL ANIMATION LIBRARY GLB (DANFO LEGACY/AUXILIARY) ===
  {
    id: 'anim_ual1_standard_glb',
    displayName: 'Quaternius Universal Animation Library GLB',
    category: 'animation_glb',
    games: ['trc-danfo'],
    format: 'glb',
    repoPath: 'public/assets/animations/universal/glb/UAL1_Standard.glb',
    runtimeUrl: '/assets/animations/universal/glb/UAL1_Standard.glb',
    expectedConsumer: 'Danfo universalAnimationLibrary.ts (superseded for visible humans by PBR Nigerian Ara3D GLBs)',
    licenseSource: 'CC0 1.0 (@Quaternius)',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Untextured mannequin clip library — NOT approved as final visible human mesh',
    required: false,
    fallbackPolicy: 'Optional animation reference only; visible Danfo humans use TRC_LOCAL_CHARACTER_POOL',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },

  // === TRC CHASE 2D ASSETS ===
  ...([
    ['chase_backdrop', 'TRC Chase Arena Stage Backdrop', 'public/chase/arena_stage_backdrop_1797295944264.jpg', '/chase/arena_stage_backdrop_1797295944264.jpg'],
    ['chase_host_darius', 'TRC Chase Host Portrait (Darius)', 'public/chase/host_avatar_darius_1797295945317.jpg', '/chase/host_avatar_darius_1797295945317.jpg'],
    ['chase_chaser_vex', 'TRC Chase Chaser Portrait (Vex)', 'public/chase/chaser_avatar_vex_1797295944259.jpg', '/chase/chaser_avatar_vex_1797295944259.jpg'],
    ['chase_contestant_kemi', 'TRC Chase Contestant Portrait (Kemi)', 'public/chase/player_avatar_kemi_1797295943639.jpg', '/chase/player_avatar_kemi_1797295943639.jpg'],
    ['chase_contestant_tobi', 'TRC Chase Contestant Portrait (Tobi)', 'public/chase/contestant_avatar_tobi_1797295945156.jpg', '/chase/contestant_avatar_tobi_1797295945156.jpg'],
  ] as const).map(([id, displayName, repoPath, runtimeUrl]): TrcAssetEntry => ({
    id,
    displayName,
    category: 'image_2d',
    games: ['trc-arena-chase'],
    format: 'jpg',
    repoPath,
    runtimeUrl,
    expectedConsumer: 'src/games/trc-arena-chase/components/assetMap.ts',
    licenseSource: 'TRC Studio Artwork (Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: '2D JPEG broadcast portrait / backdrop',
    required: true,
    fallbackPolicy: 'Branded SVG initials plate if image fails',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === TRC QUIZ SHOW ASSETS ===
  ...([
    ['quiz_backdrop', 'Quiz Show Studio Backdrop', 'public/quiz-show/studio_backdrop.webp', '/quiz-show/studio_backdrop.webp', 'webp', 'image_2d'],
    ['quiz_host', 'Quiz Show Host Portrait', 'public/quiz-show/avatars/host.webp', '/quiz-show/avatars/host.webp', 'webp', 'image_2d'],
    ['quiz_contestant_1', 'Quiz Show Contestant 1 Portrait', 'public/quiz-show/avatars/contestant_1.webp', '/quiz-show/avatars/contestant_1.webp', 'webp', 'image_2d'],
    ['quiz_contestant_2', 'Quiz Show Contestant 2 Portrait', 'public/quiz-show/avatars/contestant_2.webp', '/quiz-show/avatars/contestant_2.webp', 'webp', 'image_2d'],
    ['quiz_contestant_3', 'Quiz Show Contestant 3 Portrait', 'public/quiz-show/avatars/contestant_3.webp', '/quiz-show/avatars/contestant_3.webp', 'webp', 'image_2d'],
    ['quiz_contestant_4', 'Quiz Show Contestant 4 Portrait', 'public/quiz-show/avatars/contestant_4.webp', '/quiz-show/avatars/contestant_4.webp', 'webp', 'image_2d'],
    ['quiz_contestant_5', 'Quiz Show Contestant 5 Portrait', 'public/quiz-show/avatars/contestant_5.webp', '/quiz-show/avatars/contestant_5.webp', 'webp', 'image_2d'],
    ['quiz_theme_mp3', 'Quiz Show Studio Theme Audio', 'public/quiz-show/studio_theme.mp3', '/quiz-show/studio_theme.mp3', 'mp3', 'audio'],
    ['quiz_font_chakra_bold', 'Chakra Petch Bold Font', 'public/quiz-show/fonts/ChakraPetch-Bold.ttf', '/quiz-show/fonts/ChakraPetch-Bold.ttf', 'ttf', 'font'],
  ] as const).map(([id, displayName, repoPath, runtimeUrl, format, category]): TrcAssetEntry => ({
    id,
    displayName,
    category,
    games: ['trc-arena-quiz-show'],
    format,
    repoPath,
    runtimeUrl,
    expectedConsumer: 'QuizShowStudioHost.tsx / quiz-show-studio-adapter.ts / SoundEngine.ts',
    licenseSource: format === 'ttf' ? 'SIL OFL 1.1' : 'TRC Studio Artwork (Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: category === 'image_2d' ? '2D WebP studio asset' : category === 'audio' ? 'MP3 broadcast bed' : 'TrueType font',
    required: true,
    fallbackPolicy: 'Procedural 2D QuizGameShowStage fallback for non-4-option rounds',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === BROADCAST WHEEL (WEB /RAFFLE) & RAFFLE STUDIO GODOT 3D ASSETS ===
  ...([
    ['raffle_wheel_stage', 'Broadcast Wheel Studio Stage WebP', 'public/broadcast-wheel/studio_stage.webp', '/broadcast-wheel/studio_stage.webp', 'webp', 'image_2d'],
    ['raffle_wheel_crest', 'Broadcast Wheel TRC Crest WebP', 'public/broadcast-wheel/trc_crest.webp', '/broadcast-wheel/trc_crest.webp', 'webp', 'image_2d'],
    ['raffle_wheel_theme', 'Broadcast Wheel Studio Theme MP3', 'public/broadcast-wheel/studio_theme.mp3', '/broadcast-wheel/studio_theme.mp3', 'mp3', 'audio'],
  ] as const).map(([id, displayName, repoPath, runtimeUrl, format, category]): TrcAssetEntry => ({
    id,
    displayName,
    category,
    games: ['trc-raffle-studio'],
    format,
    repoPath,
    runtimeUrl,
    expectedConsumer: 'src/components/broadcast-wheel/BroadcastWheel.tsx',
    licenseSource: 'TRC Studio Artwork (Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: category === 'image_2d' ? '2D WebP ceremony graphic' : 'MP3 broadcast theme',
    required: true,
    fallbackPolicy: 'HTML5 Canvas wheel remains operational if backdrop fails',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),
  ...([
    ['raffle_godot_host', 'Raffle Studio 3D Host GLB (Godot Client)', 'clients/trc-raffle-platform/assets/3d/hosts/trc_host.glb'],
    ['raffle_godot_stage', 'Raffle Studio 3D Broadcast Stage GLB (Godot Client)', 'clients/trc-raffle-platform/assets/3d/studio/broadcast_stage.glb'],
    ['raffle_godot_vip', 'Raffle Studio 3D VIP Lounge GLB (Godot Client)', 'clients/trc-raffle-platform/assets/3d/studio/vip_lounge.glb'],
    ['raffle_godot_wheel', 'Raffle Studio 3D Wheel GLB (Godot Client)', 'clients/trc-raffle-platform/assets/3d/wheel/trc_raffle_wheel.glb'],
  ] as const).map(([id, displayName, repoPath]): TrcAssetEntry => ({
    id,
    displayName,
    category: 'godot_3d_model',
    games: ['trc-raffle-studio'],
    format: 'glb',
    repoPath,
    runtimeUrl: null,
    expectedConsumer: 'clients/trc-raffle-platform/scenes/broadcast_studio/broadcast_studio.tscn (standalone Godot 4 client — not web-exported)',
    licenseSource: 'TRC Raffle Studio Pack (Owner-Verified)',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Godot 3D GLB (trc_host uses node-rotated HostTorso/HostHead/HostArm_L/R)',
    required: true,
    fallbackPolicy: 'Web /raffle uses verified 2D Canvas BroadcastWheel until Godot web export is built',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  })),

  // === LUDO 3D GODOT EXPORT (INTENTIONALLY PROCEDURAL 3D GEOMETRY + AUDIO/AVATARS) ===
  {
    id: 'ludo_godot_pck',
    displayName: 'TRC Ludo 3D Godot Web PCK Bundle',
    category: 'godot_export',
    games: ['trc-ludo-3d'],
    format: 'pck',
    repoPath: 'public/games/trc-ludo-3d/index.pck',
    runtimeUrl: '/games/trc-ludo-3d/index.pck',
    expectedConsumer: 'src/components/ludo/LudoGameStage.tsx (iframe /games/trc-ludo-3d/index.html)',
    licenseSource: 'TRC Internal Original + Verified Audio/Avatar Pack + SIL OFL Fonts',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Godot 4.3 gl_compatibility bundle (procedural board/tokens/dice + 9 audio + 2 avatar PNGs)',
    required: true,
    fallbackPolicy: 'Verified against public/games/trc-ludo-3d/export-manifest.json SHA-256',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },

  // === LAGOS PROPERTY TYCOON GODOT EXPORT + 13 PENDING_DOWNLOAD CHARACTER PACKS ===
  {
    id: 'tycoon_godot_pck',
    displayName: 'Lagos Property Tycoon Godot Web PCK Bundle',
    category: 'godot_export',
    games: ['lagos-property-tycoon'],
    format: 'pck',
    repoPath: 'public/games/lagos-property-tycoon/index.pck',
    runtimeUrl: '/games/lagos-property-tycoon/index.pck',
    expectedConsumer: 'src/components/property-tycoon/GodotGameFrame.tsx (/games/lagos-property-tycoon/index.html)',
    licenseSource: 'TRC Internal Original (build_binary_assets.py CC0-compatible)',
    licenseStatus: 'INTERNAL_ORIGINAL',
    textureMaterialSpec: 'Godot 4.3 bundle containing 22 procedural GLBs + 10 synthesized WAVs',
    required: true,
    fallbackPolicy: 'Verified against public/games/lagos-property-tycoon/export-manifest.json SHA-256',
    auditStatus: 'VALIDATED',
    lastVerifiedAt: '2026-12-19',
  },
  ...PROPERTY_TYCOON_PENDING_PACKS.map(([packId, repoPath]): TrcAssetEntry => ({
    id: `tycoon_${packId}`,
    displayName: `Property Tycoon Character Pack (${packId})`,
    category: 'character_rigged_3d',
    games: ['lagos-property-tycoon'],
    format: 'glb',
    repoPath,
    runtimeUrl: null,
    expectedConsumer: 'clients/lagos-property-tycoon/docs/assets/ARA3DGEN_CHARACTER_MANIFEST.json',
    licenseSource: 'Pending Ara3DGen pack acquisition',
    licenseStatus: 'PENDING_DOWNLOAD',
    textureMaterialSpec: 'Rigged GLB character pack not yet imported into Godot project',
    required: false,
    fallbackPolicy: 'Documented CylinderMesh board pawn fallback until packs are downloaded & Godot re-exported',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: null,
  })),

  {
    id: 'boxing_ring_tevy_cc0',
    displayName: 'Tevy Boxing Ring — LOD0',
    category: 'stadium_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/venue/boxing-ring-v1-lod0.glb',
    runtimeUrl: '/assets/boxing/venue/boxing-ring-v1-lod0.glb',
    expectedConsumer: 'src/games/trc-boxing/venue/BoxingVenueBuilder.ts',
    licenseSource: 'Tevy Boxing Ring v1 — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Meshopt-compressed GLB with KTX2/Basis PBR textures; LOD0',
    required: true,
    fallbackPolicy: 'Mandatory primary boxing ring; fail the asset audit if missing or invalid',
    auditStatus: 'TRACKED',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_fight_night_stage',
    displayName: 'TRC Boxing Fight Night Stage',
    category: 'stadium_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/venue/fight-night-stage.glb',
    runtimeUrl: '/assets/boxing/venue/fight-night-stage.glb',
    expectedConsumer: 'src/games/trc-boxing/venue/BoxingVenueBuilder.ts',
    licenseSource: '3DAssets.dev Fight Night Stage — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly fight venue with platform, entrance ramp, arena props and lighting structures',
    required: true,
    fallbackPolicy: 'Mandatory stage asset; explicit scene load error if unavailable',
    auditStatus: 'TRACKED',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_spectator_standing_idle',
    displayName: 'Boxing Spectator — Standing Idle',
    category: 'character_static_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/spectators/standing-idle.glb',
    runtimeUrl: '/assets/boxing/spectators/standing-idle.glb',
    expectedConsumer: 'Optional alternate-layout pose; primary crowd renderer uses crowd_spectators.glb when available and procedural InstancedMesh geometry otherwise',
    licenseSource: '3DAssets.dev Low Poly Character Figures collection — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly spectator pose used as an InstancedMesh archetype',
    required: false,
    fallbackPolicy: 'Optional alternate spectator pose; not required for production because the primary crowd renderer has an in-repo/procedural fallback',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_spectator_arms_crossed',
    displayName: 'Boxing Spectator — Arms Crossed',
    category: 'character_static_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/spectators/standing-arms-crossed.glb',
    runtimeUrl: '/assets/boxing/spectators/standing-arms-crossed.glb',
    expectedConsumer: 'Optional alternate-layout pose; primary crowd renderer uses crowd_spectators.glb when available and procedural InstancedMesh geometry otherwise',
    licenseSource: '3DAssets.dev Low Poly Character Figures collection — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly spectator pose used as an InstancedMesh archetype',
    required: false,
    fallbackPolicy: 'Optional alternate spectator pose; not required for production because the primary crowd renderer has an in-repo/procedural fallback',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_spectator_hands_pockets',
    displayName: 'Boxing Spectator — Hands in Pockets',
    category: 'character_static_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/spectators/standing-hands-in-pockets.glb',
    runtimeUrl: '/assets/boxing/spectators/standing-hands-in-pockets.glb',
    expectedConsumer: 'Optional alternate-layout pose; primary crowd renderer uses crowd_spectators.glb when available and procedural InstancedMesh geometry otherwise',
    licenseSource: '3DAssets.dev Low Poly Character Figures collection — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly spectator pose used as an InstancedMesh archetype',
    required: false,
    fallbackPolicy: 'Optional alternate spectator pose; not required for production because the primary crowd renderer has an in-repo/procedural fallback',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_spectator_seated',
    displayName: 'Boxing Spectator — Seated',
    category: 'character_static_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/spectators/seated.glb',
    runtimeUrl: '/assets/boxing/spectators/seated.glb',
    expectedConsumer: 'Optional alternate-layout pose; primary crowd renderer uses crowd_spectators.glb when available and procedural InstancedMesh geometry otherwise',
    licenseSource: '3DAssets.dev Low Poly Character Figures collection — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly spectator pose used as an InstancedMesh archetype',
    required: false,
    fallbackPolicy: 'Optional alternate spectator pose; not required for production because the primary crowd renderer has an in-repo/procedural fallback',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_spectator_seated_lean',
    displayName: 'Boxing Spectator — Seated Leaning Back',
    category: 'character_static_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/spectators/seated-leaning-back.glb',
    runtimeUrl: '/assets/boxing/spectators/seated-leaning-back.glb',
    expectedConsumer: 'Optional alternate-layout pose; primary crowd renderer uses crowd_spectators.glb when available and procedural InstancedMesh geometry otherwise',
    licenseSource: '3DAssets.dev Low Poly Character Figures collection — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly spectator pose used as an InstancedMesh archetype',
    required: false,
    fallbackPolicy: 'Optional alternate spectator pose; not required for production because the primary crowd renderer has an in-repo/procedural fallback',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: '2026-12-21',
  },
  {
    id: 'boxing_spectator_waving',
    displayName: 'Boxing Spectator — Waving',
    category: 'character_static_3d',
    games: ['trc-boxing'],
    format: 'glb',
    repoPath: 'public/assets/boxing/spectators/waving.glb',
    runtimeUrl: '/assets/boxing/spectators/waving.glb',
    expectedConsumer: 'Optional alternate-layout pose; primary crowd renderer uses crowd_spectators.glb when available and procedural InstancedMesh geometry otherwise',
    licenseSource: '3DAssets.dev Low Poly Character Figures collection — CC0 1.0',
    licenseStatus: 'LICENSE_VERIFIED',
    textureMaterialSpec: 'Static low-poly spectator pose used as an InstancedMesh archetype',
    required: false,
    fallbackPolicy: 'Optional alternate spectator pose; not required for production because the primary crowd renderer has an in-repo/procedural fallback',
    auditStatus: 'PENDING_DOWNLOAD',
    lastVerifiedAt: '2026-12-21',
  },
]; 

export const TRC_CHARACTER_ROLE_MANIFESTS: readonly TrcCharacterRoleSpec[] = [
  {
    game: 'trc-danfo',
    role: 'player_driver',
    approvedModelIds: ['char_yoruba_male_adewale', 'char_modern_male_young', 'char_igbo_male_emeka'],
    rigType: 'ara_game_lite_29',
    skeletonId: 'Armature_29',
    animationSet: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Look around'],
    appearanceRules: 'PBR Nigerian attire & realistic skin/face; seated upper-body clip composition inside vehicle cabin',
    runtimeConsumer: 'src/games/trc-danfo/game/engine/LagosEngineController.ts via trcLocalCharacterLibrary.ts',
    fallbackPolicy: 'Approved peer character from TRC_LOCAL_CHARACTER_POOL; explicit error telemetry on failure',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'trc-danfo',
    role: 'conductor',
    approvedModelIds: ['char_modern_male_young', 'char_igbo_male_emeka', 'char_hausa_male_ibrahim'],
    rigType: 'ara_game_lite_29',
    skeletonId: 'Armature_29',
    animationSet: ['Idle', 'Walk', 'Cheer', 'Talk with gestures', 'Point'],
    appearanceRules: 'Distinct commuter-calling conductor silhouette; never double-rendered over primitive rig',
    runtimeConsumer: 'src/games/trc-danfo/game/engine/LagosEngineController.ts',
    fallbackPolicy: 'Approved peer character from TRC_LOCAL_CHARACTER_POOL',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'trc-danfo',
    role: 'commuters_and_roadside_npcs',
    approvedModelIds: [
      'char_yoruba_male_adewale',
      'char_yoruba_female_funmilayo',
      'char_igbo_male_emeka',
      'char_igbo_female_ngozi',
      'char_hausa_male_ibrahim',
      'char_hausa_female_amina',
      'char_modern_male_young',
      'char_modern_male_mature',
      'char_modern_female_young',
      'char_modern_female_mature',
      'char_ara_adult_male_01',
      'char_ara_adult_female_01',
    ],
    rigType: 'ara_game_lite_29 / ara_mixamo_69',
    skeletonId: 'Armature_29 / Mixamo_69',
    animationSet: ['Idle', 'Walk', 'Sit idle (chair)', 'Talk with gestures', 'Point', 'Cheer', 'Look around'],
    appearanceRules: 'Culturally diverse Lagos commuters, seated passengers, market traders, mechanics, and Agbero/LASTMA officials with garment tint variation',
    runtimeConsumer: 'src/games/trc-danfo/game/traffic/trafficAndPedestrians.ts',
    fallbackPolicy: 'Approved peer character from TRC_LOCAL_CHARACTER_POOL; primitive rig kept as brief loading state only',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'japa',
    role: 'player_and_named_npcs',
    approvedModelIds: ['char_ara_adult_male_01', 'char_ara_adult_female_01', ...NIGERIAN_AVATAR_IDS.map(([id]) => `char_${id}`)],
    rigType: 'ara3d_runtime + local_ara_glb',
    skeletonId: 'Mixamo_69 / Armature_29',
    animationSet: ['Idle', 'Walk', 'Run', 'Sit idle (chair)', 'Talk with gestures', 'Look around'],
    appearanceRules: 'Live ara3d customized player/NPC when CDN available, with automatic instant fallback to local rigged PBR Ara3D GLBs',
    runtimeConsumer: 'src/games/japa/studio/world/araCharacterBridge.ts & JapaEngine.ts',
    fallbackPolicy: 'Automatic local rigged GLB fallback (explicitly flagged in telemetry); never permanently primitive',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'japa',
    role: 'street_pedestrians',
    approvedModelIds: [...NIGERIAN_AVATAR_IDS.map(([id]) => `char_${id}`), 'char_ara_adult_male_01', 'char_ara_adult_female_01'],
    rigType: 'ara_game_lite_29 / ara_mixamo_69',
    skeletonId: 'Armature_29 / Mixamo_69',
    animationSet: ['Idle', 'Walk', 'Run', 'Look around', 'Talk with gestures'],
    appearanceRules: 'Instant zero-CDN SkeletonUtils-cloned local rigged Nigerian/Ara3D characters across all visible crowd slots (no 4/12 software-WebGL primitive downgrade)',
    runtimeConsumer: 'src/games/japa/studio/world/pedestrianManager.ts',
    fallbackPolicy: 'Approved peer character from TRC_LOCAL_CHARACTER_POOL; reduced crowd count on low-end devices instead of primitive boxes',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'trc-penalty-clash',
    role: 'shooter_and_goalkeeper',
    approvedModelIds: ['mixamo_base_character'],
    rigType: 'mixamo_65',
    skeletonId: 'mixamorig',
    animationSet: [
      'idle',
      'offensive_idle',
      'walking',
      'running',
      'penalty_kick',
      'keeper_idle',
      'keeper_dive_left',
      'keeper_dive_right',
      'keeper_block',
      'keeper_leap',
      'jog_forward',
    ],
    appearanceRules: '65-bone Mixamo skinned character with anatomical vertex-colored hair, skin, football jersey, shorts, socks, boots, and keeper gloves',
    runtimeConsumer: 'src/games/trc-penalty-clash/characters/{CharacterLoader,ShooterCharacter,GoalkeeperCharacter}.ts',
    fallbackPolicy: 'Mandatory asset; show explicit branded load-failure notice if unavailable instead of invisible players',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'trc-whot-arena',
    role: 'table_players',
    approvedModelIds: NIGERIAN_AVATAR_IDS.map(([id]) => `char_${id}`),
    rigType: 'ara_game_lite_29',
    skeletonId: 'Armature_29',
    animationSet: ['Idle', 'Sit idle (chair)', 'Look around', 'Talk with gestures', 'Laugh', 'Cheer', 'Clap', 'Point', 'Cry', 'Walk'],
    appearanceRules: 'User-selectable Nigerian Ara3D avatars with live garment/skin/trim customisation and seated upper-body clip composition',
    runtimeConsumer: 'src/games/trc-whot-arena/game/avatars/avatarRig3D.ts',
    fallbackPolicy: 'Retry once; fallback to peer Nigerian avatar GLB',
    auditStatus: 'VALIDATED',
  },
  {
    game: 'lagos-property-tycoon',
    role: 'board_investors_and_lagos_npcs',
    approvedModelIds: PROPERTY_TYCOON_PENDING_PACKS.map(([packId]) => `tycoon_${packId}`),
    rigType: 'ara3d_pending_godot_import',
    skeletonId: 'pending',
    animationSet: ['idle', 'walk', 'celebrate'],
    appearanceRules: '13 Ara3DGen packs pending download & Godot re-export; currently documented as procedural CylinderMesh pawns',
    runtimeConsumer: 'clients/lagos-property-tycoon/scripts/board/lagos_board_controller.gd',
    fallbackPolicy: 'Explicitly documented procedural pawn placeholder until packs are imported',
    auditStatus: 'PENDING_DOWNLOAD',
  },
];

/** Cross-game shared asset dependency map. */
export function buildSharedAssetDependencyMap(): Record<string, readonly string[]> {
  const map: Record<string, readonly string[]> = {};
  for (const entry of TRC_GAME_ASSET_REGISTER) {
    if (entry.games.length > 1) {
      map[entry.id] = entry.games;
    }
  }
  return map;
}
