/**
 * TRC ARENA — PENALTY CLASH
 * Canonical TypeScript Data Contracts for the Complete Independent 3D Football Penalty Game
 * Covers: Character Customisation, 1-5 Shooter Teams, Footedness, Run-Ups, Shot Techniques,
 * Time-of-Day/Seasonal Environments, Ball Skins, Authoritative Reveals, Career Mode,
 * Paid TRC Coin Rooms & Tournaments, 3D Trophy Cabinet, and TRC Platform Bridge.
 */

export type PenaltyZone = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type ParticipantRole = 'shooter' | 'goalkeeper' | 'spectator';

export type OfficialOutcome = 'GOAL' | 'SAVE';

export type TimeOfDay = 'morning' | 'day' | 'night';

export type SeasonType = 'summer' | 'winter';

export interface StadiumEnvironmentConfig {
  timeOfDay: TimeOfDay;
  season: SeasonType;
}

export type BallSkinId =
  | 'classic_white'
  | 'black_white'
  | 'royal_gold'
  | 'royal_blue'
  | 'crimson_red'
  | 'emerald_green'
  | 'solar_yellow'
  | 'neon_pulse';

export interface BallSkinSpec {
  id: BallSkinId;
  label: string;
  baseHex: string;
  panelHex: string;
  accentHex: string;
  seamHex: string;
}

export type CustomBallPattern = 'pentagon' | 'star_burst' | 'rings';

export interface CustomBallConfig {
  enabled: boolean;
  baseHex: string;
  panelHex: string;
  accentHex: string;
  seamHex: string;
  pattern: CustomBallPattern;
}

export type JerseyPattern =
  | 'solid'
  | 'vertical_stripes'
  | 'horizontal_hoops'
  | 'diagonal_sash'
  | 'chevron'
  | 'half_split';

export type PlayerBodyBuild = 'lean' | 'athletic' | 'powerful';

export type DominantFoot = 'left' | 'right';

export type RunUpStyle =
  | 'classic'
  | 'short_quick'
  | 'angled'
  | 'stutter_step'
  | 'stop_and_go'
  | 'long_accelerating'
  | 'slow_deliberate';

export type ShotTechnique =
  | 'panenka'
  | 'power'
  | 'placed'
  | 'low_driven'
  | 'finesse'
  | 'delayed_chip';

export type ShooterOrderMode = 'designated' | 'fixed_rotation' | 'manual';

export type AIDifficulty = 'easy' | 'normal' | 'hard' | 'elite';

export type GameModeType =
  | 'quick_friendly'
  | 'computer'
  | 'friend_room'
  | 'career'
  | 'tournament'
  | 'practice';

export type CareerFormat = 'shooter' | 'goalkeeper' | 'complete';

export type TournamentFormat = 'single_elimination' | 'round_robin';

export type CameraPresetId =
  | 'wide_establishing'
  | 'main_broadcast'
  | 'behind_shooter'
  | 'goalkeeper_view'
  | 'goalkeeper_closeup'
  | 'shooter_closeup'
  | 'ball_tracking'
  | 'impact_closeup'
  | 'save_impact'
  | 'slow_motion_replay'
  | 'result_presentation'
  | 'trophy_ceremony';

export type MatchPhase =
  | 'title'
  | 'team_intro'
  | 'selection'
  | 'locked_waiting'
  | 'reveal_approach'
  | 'reveal_flight'
  | 'reveal_impact'
  | 'result'
  | 'trophy_ceremony';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface CharacterAppearance {
  id: string;
  displayName: string;
  shortTag: string;
  squadNumber: number;
  skinToneHex: string;
  hairHex: string;
  heightCm: number; // 150..205 cm
  shirtHex: string;
  shirtSecondaryHex?: string;
  jerseyPattern?: JerseyPattern;
  bodyBuild?: PlayerBodyBuild;
  shortsHex: string;
  socksHex: string;
  bootsHex: string;
  gloveHex?: string;
  dominantFoot: DominantFoot;
  runUpStyle: RunUpStyle;
  shotTechnique: ShotTechnique;
}

export interface CustomLoadoutPreset {
  presetId: string;
  name: string;
  createdAtIso: string;
  roster: TeamRoster;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  customBall: CustomBallConfig | null;
}

export interface TeamRoster {
  teamId: string;
  teamName: string;
  shooters: CharacterAppearance[]; // 1..5 shooters
  goalkeeper: CharacterAppearance;
  orderMode: ShooterOrderMode;
  designatedShooterId: string;
}

export interface PlayerIdentity {
  id: string;
  displayName: string;
  shortTag: string;
  squadNumber: number;
  accentHex?: string;
  kitPrimaryHex?: string;
  kitSecondaryHex?: string;
  appearance?: CharacterAppearance;
}

export interface BallSpinConfig {
  axisX: number;
  axisY: number;
  axisZ: number;
  curveMeters: number;
}

export interface BallTrajectorySpec {
  waypoints: Vec3Tuple[];
  postImpactWaypoints: Vec3Tuple[];
  flightDurationSec: number;
  postImpactDurationSec: number;
  spin: BallSpinConfig;
}

export type GoalkeeperDiveDirection = 'left' | 'center' | 'right';
export type GoalkeeperDiveHeight = 'high' | 'mid' | 'low';

export interface GoalkeeperDiveConfig {
  direction: GoalkeeperDiveDirection;
  height: GoalkeeperDiveHeight;
  reachTarget: Vec3Tuple;
  reactionDelaySec: number;
  diveDurationSec: number;
  recoveryDurationSec: number;
  lateralDistanceMeters: number;
  peakLiftMeters: number;
}

export interface ImpactSpec {
  position: Vec3Tuple;
  direction: Vec3Tuple;
  intensity: number;
  deformsNet: boolean;
  gloveContact: boolean;
}

export interface AnimationTimingSpec {
  approachDurationSec: number;
  kickSwingDurationSec: number;
  postImpactHoldSec: number;
}

export interface ReplayConfig {
  replayTriggerId: number;
  playbackRate: number;
  requestedCamera?: CameraPresetId | null;
}

export interface AuthorisedRevealPayload {
  revealId: string;
  revealedShooterZone: PenaltyZone;
  revealedGoalkeeperZone: PenaltyZone;
  officialOutcome: OfficialOutcome;
  dominantFoot: DominantFoot;
  runUpStyle: RunUpStyle;
  shotTechnique: ShotTechnique;
  ballTrajectory: BallTrajectorySpec;
  goalkeeperDive: GoalkeeperDiveConfig;
  impact: ImpactSpec;
  timing: AnimationTimingSpec;
}

export interface TrophyCeremonyState {
  active: boolean;
  tournamentName: string;
  edition: string;
  championName: string;
  runnerUpName: string;
  finalScore: string;
  participantsCount: number;
  wonAtIso: string;
  championAppearance: CharacterAppearance;
}

export interface PenaltyClashData {
  matchId: string;
  roundLabel: string;
  shooter: PlayerIdentity;
  goalkeeper: PlayerIdentity;
  participantRole: ParticipantRole;
  /** Deterministic 0..2 broadcast-angle variation, changed on every kick. */
  cameraVariant?: number;
  localSelectedZone: PenaltyZone | null;
  shooterLocked: boolean;
  goalkeeperLocked: boolean;
  statusBannerText?: string | null;
  countdownSeconds?: number | null;
  environment?: StadiumEnvironmentConfig;
  ballSkin?: BallSkinId;
  customBall?: CustomBallConfig | null;
  scoreSummary?: {
    homeName: string;
    awayName: string;
    homeGoals: number;
    awayGoals: number;
    homeKicks: ('G' | 'S')[];
    awayKicks: ('G' | 'S')[];
  } | null;
  ceremony?: TrophyCeremonyState | null;
  revealAuthorised: boolean;
  reveal: AuthorisedRevealPayload | null;
  replay: ReplayConfig;
}

export interface PenaltyClashVisualProps {
  data: PenaltyClashData;
  lowData?: boolean;
  muted?: boolean;
  showTitleScreen?: boolean;
  onTargetSelect?: (zone: PenaltyZone) => void;
  onReplay?: () => void;
  onPlaybackRateChange?: (rate: number) => void;
  onCameraRequest?: (preset: CameraPresetId) => void;
  onReset?: () => void;
  onToggleMute?: () => void;
  onToggleLowData?: () => void;
}

export interface ZoneMetadata {
  zone: PenaltyZone;
  label: string;
  shortCode: string;
  row: 0 | 1 | 2;
  col: 0 | 1 | 2;
  worldCenter: Vec3Tuple;
  width: number;
  height: number;
}

export interface PenaltyClashPricingConfig {
  privateRoomCreationFee: number;
  tournamentCreationFee: number;
  careerAccessFee: number;
  careerAccessModel: 'session' | 'challenge' | 'season_pass';
  pricesEnabled: boolean;
}

export interface WalletTransactionRecord {
  transactionId: string;
  idempotencyKey: string;
  category: 'private_room' | 'tournament_creation' | 'career_access';
  description: string;
  amount: number;
  balanceAfter: number;
  status: 'confirmed' | 'rejected' | 'rolled_back';
  createdAtIso: string;
}

export interface PenaltyAttemptRecord {
  attemptId: string;
  sessionId: string;
  penaltyNumber: number;
  shooterName: string;
  goalkeeperName: string;
  dominantFoot: DominantFoot;
  runUpStyle: RunUpStyle;
  shotTechnique: ShotTechnique;
  shooterZone: PenaltyZone;
  goalkeeperZone: PenaltyZone;
  officialOutcome: OfficialOutcome;
  userRole: 'shooter' | 'goalkeeper';
  matchScoreAfter: string;
  timestampIso: string;
  revealPayload: AuthorisedRevealPayload;
}

export interface CareerSessionRecord {
  sessionId: string;
  format: CareerFormat;
  careerShooter: CharacterAppearance;
  careerGoalkeeper: CharacterAppearance;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  paidTransactionId: string;
  active: boolean;
  startedAtIso: string;
  completedChallenges: string[];
  attempts: PenaltyAttemptRecord[];
}

export interface MatchHistoryRecord {
  matchId: string;
  mode: GameModeType;
  dateIso: string;
  homeTeamName: string;
  awayTeamName: string;
  homeGoals: number;
  awayGoals: number;
  winnerName: string;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  tournamentId?: string;
  attempts: PenaltyAttemptRecord[];
}

export interface TrophyRecord {
  trophyId: string;
  tournamentId: string;
  tournamentName: string;
  edition: string;
  participantsCount: number;
  championName: string;
  runnerUpName: string;
  finalScore: string;
  wonAtIso: string;
  styleVariant: 'gold_chalice' | 'obsidian_crown' | 'emerald_shield';
}

export interface ModeStatsBucket {
  shootoutsPlayed: number;
  wins: number;
  losses: number;
  penaltiesTaken: number;
  goalsScored: number;
  savesSuffered: number;
  penaltiesFaced: number;
  savesMade: number;
  goalsConceded: number;
  currentWinStreak: number;
  bestWinStreak: number;
  consecutiveSavesBest: number;
}

export interface PlayerStatisticsRecord {
  overall: ModeStatsBucket;
  byMode: Record<GameModeType, ModeStatsBucket>;
  tournamentAppearances: number;
  tournamentWins: number;
  runnerUpFinishes: number;
  achievements: string[];
}

export interface PrivateRoomRecord {
  roomId: string;
  roomCode: string;
  roomName: string;
  hostName: string;
  guestName: string | null;
  invitedFriends: string[];
  status: 'waiting' | 'ready' | 'active' | 'completed' | 'cancelled';
  penaltiesPerTeam: number;
  shooterCountLimit: number;
  orderMode: ShooterOrderMode;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  paidTransactionId: string;
  createdAtIso: string;
}

export interface TournamentMatchNode {
  matchId: string;
  roundNumber: number;
  roundName: string;
  homeName: string;
  awayName: string;
  homeGoals: number | null;
  awayGoals: number | null;
  winnerName: string | null;
  isUserMatch: boolean;
  completed: boolean;
}

export interface TournamentRecord {
  tournamentId: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  format: TournamentFormat;
  edition: string;
  maxParticipants: number;
  participants: string[];
  penaltiesPerTeam: number;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  status: 'registration' | 'in_progress' | 'completed';
  matches: TournamentMatchNode[];
  championName: string | null;
  runnerUpName: string | null;
  finalScore: string | null;
  paidTransactionId: string;
  createdAtIso: string;
}

export const GOAL_DIMENSIONS = {
  width: 7.32,
  height: 2.44,
  depth: 2.2,
  postRadius: 0.062,
  goalLineZ: 0,
  penaltySpotZ: 11.0,
  ballRadius: 0.115,
} as const;

export const PENALTY_ZONE_METADATA: readonly ZoneMetadata[] = [
  { zone: 0, label: 'Top Left',      shortCode: 'TL', row: 0, col: 0, worldCenter: { x: -2.35, y: 1.94, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 1, label: 'Top Centre',    shortCode: 'TC', row: 0, col: 1, worldCenter: { x:  0.00, y: 1.94, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 2, label: 'Top Right',     shortCode: 'TR', row: 0, col: 2, worldCenter: { x:  2.35, y: 1.94, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 3, label: 'Middle Left',   shortCode: 'ML', row: 1, col: 0, worldCenter: { x: -2.35, y: 1.18, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 4, label: 'Middle Centre', shortCode: 'MC', row: 1, col: 1, worldCenter: { x:  0.00, y: 1.18, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 5, label: 'Middle Right',  shortCode: 'MR', row: 1, col: 2, worldCenter: { x:  2.35, y: 1.18, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 6, label: 'Bottom Left',   shortCode: 'BL', row: 2, col: 0, worldCenter: { x: -2.35, y: 0.42, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 7, label: 'Bottom Centre', shortCode: 'BC', row: 2, col: 1, worldCenter: { x:  0.00, y: 0.42, z: -0.08 }, width: 2.26, height: 0.74 },
  { zone: 8, label: 'Bottom Right',  shortCode: 'BR', row: 2, col: 2, worldCenter: { x:  2.35, y: 0.42, z: -0.08 }, width: 2.26, height: 0.74 },
] as const;

export const TRC_PALETTE = {
  darkObsidian: '#070709',
  obsidianPanel: '#0d0e13',
  royalGold: '#F5C542',
  coralFlame: '#FF4D2E',
  emerald: '#2CEAA3',
  chalkWhite: '#F4F6FA',
  slateMuted: '#9BA3B4',
} as const;

export const SKIN_TONE_PALETTE: readonly { label: string; hex: string }[] = [
  { label: 'Deep Ebony', hex: '#3B2214' },
  { label: 'Rich Espresso', hex: '#54311D' },
  { label: 'Warm Chestnut', hex: '#73462A' },
  { label: 'Caramel Bronze', hex: '#9A6340' },
  { label: 'Golden Tan', hex: '#C18A62' },
  { label: 'Light Olive', hex: '#DDB08D' },
  { label: 'Fair Peach', hex: '#EAC5A8' },
] as const;

export const BALL_SKINS: readonly BallSkinSpec[] = [
  { id: 'classic_white', label: 'Traditional White', baseHex: '#F5F7FA', panelHex: '#DCE2EC', accentHex: '#F5C542', seamHex: '#2A303D' },
  { id: 'black_white', label: 'Classic Hex', baseHex: '#F5F7FA', panelHex: '#151821', accentHex: '#252B3B', seamHex: '#101218' },
  { id: 'royal_gold', label: 'TRC Royal Gold', baseHex: '#F5C542', panelHex: '#141720', accentHex: '#FFE27A', seamHex: '#121318' },
  { id: 'royal_blue', label: 'Royal Blue', baseHex: '#F2F6FC', panelHex: '#1649B8', accentHex: '#3B82F6', seamHex: '#0F2557' },
  { id: 'crimson_red', label: 'Crimson Match', baseHex: '#F7F5F5', panelHex: '#C82333', accentHex: '#FF4D2E', seamHex: '#4A0E14' },
  { id: 'emerald_green', label: 'Arena Emerald', baseHex: '#F2FAF6', panelHex: '#0D7A56', accentHex: '#2CEAA3', seamHex: '#093B2A' },
  { id: 'solar_yellow', label: 'Winter Hi-Vis Yellow', baseHex: '#F7DF3B', panelHex: '#1D2230', accentHex: '#FF4D2E', seamHex: '#181A22' },
  { id: 'neon_pulse', label: 'Floodlight Neon', baseHex: '#141923', panelHex: '#2CEAA3', accentHex: '#F5C542', seamHex: '#0A0D12' },
] as const;

export const RUN_UP_STYLE_META: Record<RunUpStyle, { label: string; description: string; durationSec: number; startBackMeters: number; sideOffsetMeters: number }> = {
  classic: { label: 'Classic Composed', description: 'Balanced 4-step rhythm', durationSec: 1.05, startBackMeters: 3.7, sideOffsetMeters: 1.35 },
  short_quick: { label: 'Short Quick', description: 'Compact 2-step burst', durationSec: 0.72, startBackMeters: 2.2, sideOffsetMeters: 0.95 },
  angled: { label: 'Wide Angled', description: 'Curved whip-angle approach', durationSec: 1.12, startBackMeters: 3.9, sideOffsetMeters: 2.35 },
  stutter_step: { label: 'Stutter-Step', description: 'Mid-run rhythm check to freeze keeper', durationSec: 1.32, startBackMeters: 3.6, sideOffsetMeters: 1.45 },
  stop_and_go: { label: 'Stop-and-Go', description: 'Pause just before planting foot', durationSec: 1.42, startBackMeters: 3.4, sideOffsetMeters: 1.25 },
  long_accelerating: { label: 'Long Accelerating', description: 'Deep runway explosive drive', durationSec: 1.38, startBackMeters: 5.2, sideOffsetMeters: 1.65 },
  slow_deliberate: { label: 'Slow Deliberate', description: 'Measured ice-cold walk-in', durationSec: 1.48, startBackMeters: 3.3, sideOffsetMeters: 1.15 },
};

export const SHOT_TECHNIQUE_META: Record<ShotTechnique, { label: string; description: string; flightDurationSec: number; arcLiftMeters: number; curveFactor: number }> = {
  panenka: { label: 'Panenka Chip', description: 'Delicate high-arc chip under the ball', flightDurationSec: 0.92, arcLiftMeters: 1.15, curveFactor: 0.08 },
  power: { label: 'Power Shot', description: 'Full-lace driven rocket', flightDurationSec: 0.44, arcLiftMeters: 0.14, curveFactor: 0.18 },
  placed: { label: 'Placed Side-Foot', description: 'Composed inside-boot accuracy', flightDurationSec: 0.62, arcLiftMeters: 0.24, curveFactor: 0.35 },
  low_driven: { label: 'Low Driven', description: 'Turf-skimming daisy cutter', flightDurationSec: 0.48, arcLiftMeters: 0.04, curveFactor: 0.22 },
  finesse: { label: 'Finesse Curl', description: 'Wrapped whipping bend into the corner', flightDurationSec: 0.64, arcLiftMeters: 0.32, curveFactor: 0.85 },
  delayed_chip: { label: 'Delayed Chip', description: 'Late disguised scoop with lofted drop', flightDurationSec: 0.84, arcLiftMeters: 0.92, curveFactor: 0.18 },
};

export const JERSEY_PATTERN_META: Record<JerseyPattern, { label: string }> = {
  solid: { label: 'Solid' },
  vertical_stripes: { label: 'Stripes' },
  horizontal_hoops: { label: 'Hoops' },
  diagonal_sash: { label: 'Sash' },
  chevron: { label: 'Chevron' },
  half_split: { label: 'Half Split' },
};

export const BODY_BUILD_META: Record<PlayerBodyBuild, { label: string; widthScale: number }> = {
  lean: { label: 'Lean', widthScale: 0.94 },
  athletic: { label: 'Athletic', widthScale: 1.0 },
  powerful: { label: 'Powerful', widthScale: 1.07 },
};

export const DEFAULT_CUSTOM_BALL: CustomBallConfig = {
  enabled: false,
  baseHex: '#F5F7FA',
  panelHex: '#151B2E',
  accentHex: '#F5C542',
  seamHex: '#0C101A',
  pattern: 'star_burst',
};

export function clampHeightCm(cm: number): number {
  return Math.max(150, Math.min(205, Math.round(cm)));
}

export function sanitizeCharacterName(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9 .'-]/g, '').trim().slice(0, 18);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function isValidPenaltyZone(value: unknown): value is PenaltyZone {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 8;
}

export function getZoneMetadata(zone: PenaltyZone): ZoneMetadata {
  return PENALTY_ZONE_METADATA[zone];
}

export function getBallSkinSpec(id?: BallSkinId): BallSkinSpec {
  return BALL_SKINS.find((b) => b.id === id) ?? BALL_SKINS[1];
}

export function sanitizePublicPenaltyData(data: PenaltyClashData): PenaltyClashData {
  if (!data.revealAuthorised) {
    return {
      ...data,
      reveal: null,
    };
  }
  return data;
}

export function canParticipantSelectTarget(data: PenaltyClashData): boolean {
  if (data.revealAuthorised || data.ceremony?.active) return false;
  if (data.participantRole === 'shooter') return !data.shooterLocked;
  if (data.participantRole === 'goalkeeper') return !data.goalkeeperLocked;
  return false;
}
