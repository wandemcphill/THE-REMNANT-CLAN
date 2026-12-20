import type { AvatarId, CompetitiveMode, LegacyCompetitiveMode } from '../types';

/**
 * Universal scoring and response timing constants shared identically across ALL THREE
 * competitive modes:
 *   1. SPEED CHALLENGE
 *   2. RISK & REWARD
 *   3. ELADA MATCH — LADDER MATCH
 *
 * Buzzer mechanics have been completely removed. All answering contestants receive
 * the same question simultaneously and earn points strictly by accuracy and speed.
 */
export const TRC_QUIZ_ARENA_SCORING = {
  correctAnswerBasePoints: 200,
  fullPointsWindowSeconds: 5,
  pointsDecayPerSecond: 10,
  minimumCorrectPoints: 0,
  wrongAnswerPenalty: 150,
  responseDeadlineSeconds: 30,
} as const;

export const SUPPORTED_RESPONSE_DEADLINES = [15, 20, 30, 45] as const;

export interface QuizArenaScoringConfig {
  correctAnswerBasePoints: number;
  fullPointsWindowSeconds: number;
  pointsDecayPerSecond: number;
  minimumCorrectPoints: number;
  wrongAnswerPenalty: number;
  responseDeadlineSeconds: number;
  // Ladder Match structural constants (scoring still uses the universal fields above)
  eladaLadderMaxRungs: number;
  eladaStage1TurnsPerPlayer: number;
  eladaStage2TurnsPerPlayer: number;
  eladaTiePrecisionMs: number;
}

export const QUIZ_ARENA_SCORING: QuizArenaScoringConfig = {
  ...TRC_QUIZ_ARENA_SCORING,
  eladaLadderMaxRungs: 12,
  eladaStage1TurnsPerPlayer: 7,
  eladaStage2TurnsPerPlayer: 5,
  eladaTiePrecisionMs: 1,
};

/**
 * Migration / compatibility normalizer for saved preferences, legacy links, or
 * persisted tournaments that previously stored `FASTEST_FINGER`.
 */
export function normalizeCompetitiveMode(
  mode?: string | LegacyCompetitiveMode | null
): CompetitiveMode {
  if (mode === 'RISK_REWARD') return 'RISK_REWARD';
  if (mode === 'ELADA_LADDER') return 'ELADA_LADDER';
  // Legacy 'FASTEST_FINGER' migrates cleanly to 'SPEED_CHALLENGE'
  return 'SPEED_CHALLENGE';
}

export function getCompetitiveModeDisplayName(
  mode?: string | LegacyCompetitiveMode | null
): string {
  const normalized = normalizeCompetitiveMode(mode);
  if (normalized === 'SPEED_CHALLENGE') return 'SPEED CHALLENGE';
  if (normalized === 'RISK_REWARD') return 'RISK & REWARD';
  return 'ELADA MATCH — LADDER MATCH';
}

export function getCompetitiveModeShortName(
  mode?: string | LegacyCompetitiveMode | null
): string {
  const normalized = normalizeCompetitiveMode(mode);
  if (normalized === 'SPEED_CHALLENGE') return 'Speed Challenge';
  if (normalized === 'RISK_REWARD') return 'Risk & Reward';
  return 'Elada Ladder';
}

export function clampResponseDeadlineSeconds(seconds?: number): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) {
    return TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds;
  }
  return Math.max(10, Math.min(60, Math.round(seconds)));
}

/**
 * Generated Ara 3D stylized broadcast character avatar paths.
 * Components render these with automatic fallback to inline SVG art on error.
 */
export const ARA_AVATAR_ASSETS: Record<'host' | AvatarId, string> = {
  host: '/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg',
  player: '/games/trc-quiz-arena/images/ara_avatar_player_1797640181576.jpg',
  adaeze: '/games/trc-quiz-arena/images/ara_avatar_adaeze_1797640182213.jpg',
  tunde: '/games/trc-quiz-arena/images/ara_avatar_tunde_1797640182590.jpg',
  zuri: '/games/trc-quiz-arena/images/ara_avatar_zuri_1797640184855.jpg',
  kemi: '/games/trc-quiz-arena/images/ara_avatar_kemi_1797641739550.jpg',
  emeka: '/games/trc-quiz-arena/images/ara_avatar_emeka_1797641740227.jpg',
};

export interface AraAvatarOption {
  id: AvatarId;
  name: string;
  roleTitle: string;
  accentHex: string;
  src: string;
}

export const SELECTABLE_ARA_AVATARS: readonly AraAvatarOption[] = [
  {
    id: 'player',
    name: 'Tari',
    roleTitle: 'Studio Challenger',
    accentHex: '#38BDF8',
    src: ARA_AVATAR_ASSETS.player,
  },
  {
    id: 'adaeze',
    name: 'Adaeze',
    roleTitle: 'Steady Strategist',
    accentHex: '#F5B731',
    src: ARA_AVATAR_ASSETS.adaeze,
  },
  {
    id: 'tunde',
    name: 'Tunde',
    roleTitle: 'Speed Ace',
    accentHex: '#A855F7',
    src: ARA_AVATAR_ASSETS.tunde,
  },
  {
    id: 'zuri',
    name: 'Zuri',
    roleTitle: 'Bold Wildcard',
    accentHex: '#F97360',
    src: ARA_AVATAR_ASSETS.zuri,
  },
  {
    id: 'kemi',
    name: 'Kemi',
    roleTitle: 'Quiz Scholar',
    accentHex: '#14B8A6',
    src: ARA_AVATAR_ASSETS.kemi,
  },
  {
    id: 'emeka',
    name: 'Emeka',
    roleTitle: 'Tactical Ace',
    accentHex: '#EC4899',
    src: ARA_AVATAR_ASSETS.emeka,
  },
];

export const ARA_AVATAR_MAP: Record<AvatarId, AraAvatarOption> = Object.fromEntries(
  SELECTABLE_ARA_AVATARS.map((a) => [a.id, a])
) as Record<AvatarId, AraAvatarOption>;
