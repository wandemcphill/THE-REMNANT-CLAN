import type {
  AiLevel,
  AvatarId,
  Contestant,
  ContestantArchetype,
  ContestantCount,
  Difficulty,
  QuizQuestion,
  RivalQuestionPlan,
} from '../types';
import { AI_LEVEL_META } from '../data/categories';
import {
  ARA_AVATAR_MAP,
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
} from '../config/scoringConfig';
import { createPrng, deriveSeed } from './prng';
import { calculateCompetitiveScore } from './scoring';

const RIVAL_ROSTER_POOL: Array<{
  id: string;
  baseName: string;
  roleLabel: string;
  archetype: Exclude<ContestantArchetype, 'human'>;
  avatarId: AvatarId;
  accentHex: string;
}> = [
  {
    id: 'rival-adaeze',
    baseName: 'Adaeze',
    roleLabel: 'Steady Strategist',
    archetype: 'steady',
    avatarId: 'adaeze',
    accentHex: '#F5B731',
  },
  {
    id: 'rival-tunde',
    baseName: 'Tunde',
    roleLabel: 'Speed Ace',
    archetype: 'speedster',
    avatarId: 'tunde',
    accentHex: '#A855F7',
  },
  {
    id: 'rival-zuri',
    baseName: 'Zuri',
    roleLabel: 'Wildcard',
    archetype: 'wildcard',
    avatarId: 'zuri',
    accentHex: '#F97360',
  },
  {
    id: 'rival-kemi',
    baseName: 'Kemi',
    roleLabel: 'Quiz Scholar',
    archetype: 'steady',
    avatarId: 'kemi',
    accentHex: '#14B8A6',
  },
  {
    id: 'rival-emeka',
    baseName: 'Emeka',
    roleLabel: 'Tactical Ace',
    archetype: 'speedster',
    avatarId: 'emeka',
    accentHex: '#EC4899',
  },
  {
    id: 'rival-tari',
    baseName: 'Tari',
    roleLabel: 'Studio Challenger',
    archetype: 'wildcard',
    avatarId: 'player',
    accentHex: '#38BDF8',
  },
];

function createBaseContestantFields() {
  return {
    score: 0,
    lastPointsDelta: 0,
    streak: 0,
    bestStreak: 0,
    correctCount: 0,
    incorrectCount: 0,
    timeoutCount: 0,
    skippedCount: 0,
    perfectSpeedCount: 0,
    fastestCorrectMs: null as number | null,
    totalResponseMs: 0,
    answeredCount: 0,
    status: 'ready' as const,
  };
}

export function createInitialContestants(
  playerName = 'You',
  aiLevel: AiLevel = 'contender',
  contestantCount: ContestantCount = 4,
  playerAvatarId: AvatarId = 'player',
  playerCosmetics?: {
    studioOutfitId?: import('../types').StudioOutfitId;
    studioNameplateId?: import('../types').StudioNameplateId;
  }
): Contestant[] {
  const safeName = playerName.trim() || 'You';
  const tierLabel = AI_LEVEL_META[aiLevel].shortLabel;
  const playerAvatar = ARA_AVATAR_MAP[playerAvatarId] ?? ARA_AVATAR_MAP.player;
  const clampedCount = Math.max(2, Math.min(6, contestantCount));

  // Ensure simulated rivals never duplicate the human player's chosen Ara 3D avatar
  const availableRivals = RIVAL_ROSTER_POOL.filter(
    (rival) => rival.avatarId !== playerAvatar.id
  );

  const roster: Contestant[] = [
    {
      ...createBaseContestantFields(),
      id: 'player',
      name: safeName,
      subtitle: `TRC Contestant · ${playerAvatar.name}`,
      isHuman: true,
      archetype: 'human',
      avatarId: playerAvatar.id,
      accentHex: playerAvatar.accentHex,
      studioOutfitId: playerCosmetics?.studioOutfitId ?? 'classic-navy',
      studioNameplateId: playerCosmetics?.studioNameplateId ?? 'studio-standard',
      rank: 1,
      previousRank: 1,
    },
    ...availableRivals.slice(0, clampedCount - 1).map((rival, idx) => ({
      ...createBaseContestantFields(),
      id: rival.id,
      name: `${rival.baseName} (AI)`,
      subtitle: `${tierLabel} AI · ${rival.roleLabel}`,
      isHuman: false,
      archetype: rival.archetype,
      avatarId: rival.avatarId,
      accentHex: rival.accentHex,
      rank: idx + 2,
      previousRank: idx + 2,
    })),
  ];

  return roster;
}

export interface TournamentMatchSeatInput {
  id: string;
  name: string;
  isHuman: boolean;
  avatarId: AvatarId;
  subtitle?: string;
  archetype?: Exclude<ContestantArchetype, 'human'>;
  studioOutfitId?: import('../types').StudioOutfitId;
  studioNameplateId?: import('../types').StudioNameplateId;
}

/**
 * Builds 2–6 live Contestant instances for a tournament heat (1v1, 3-, 4-, or 6-player)
 * preserving real participant IDs, display names, Ara 3D avatars, and studio cosmetics.
 */
export function createTournamentMatchContestants(
  seats: readonly TournamentMatchSeatInput[],
  aiLevel: AiLevel = 'contender'
): Contestant[] {
  const tierLabel = AI_LEVEL_META[aiLevel].shortLabel;
  const archetypes: Array<Exclude<ContestantArchetype, 'human'>> = [
    'steady',
    'speedster',
    'wildcard',
  ];

  return seats.map((seat, idx) => {
    const avatar = ARA_AVATAR_MAP[seat.avatarId] ?? ARA_AVATAR_MAP.player;
    return {
      ...createBaseContestantFields(),
      id: seat.id,
      name: seat.name,
      subtitle:
        seat.subtitle ??
        (seat.isHuman ? 'Tournament Competitor' : `${tierLabel} Simulated Competitor`),
      isHuman: seat.isHuman,
      archetype: seat.isHuman
        ? 'human'
        : seat.archetype ?? archetypes[idx % archetypes.length],
      avatarId: avatar.id,
      accentHex: avatar.accentHex,
      studioOutfitId: seat.studioOutfitId,
      studioNameplateId: seat.studioNameplateId,
      rank: idx + 1,
      previousRank: idx + 1,
    };
  });
}

interface ArchetypeProfile {
  accuracyByDifficulty: Record<Difficulty, number>;
  minDelayMs: number;
  maxDelayMs: number;
  streakBoost: number;
  /** Tendency to skip uncertain Risk & Reward questions (0..1) */
  skipCaution: number;
}

const ARCHETYPE_PROFILES: Record<
  Exclude<Contestant['archetype'], 'human'>,
  ArchetypeProfile
> = {
  steady: {
    accuracyByDifficulty: { easy: 0.82, standard: 0.74, challenge: 0.64 },
    minDelayMs: 3600,
    maxDelayMs: 11200,
    streakBoost: 0.03,
    skipCaution: 0.42,
  },
  speedster: {
    accuracyByDifficulty: { easy: 0.74, standard: 0.62, challenge: 0.52 },
    minDelayMs: 2100,
    maxDelayMs: 7400,
    streakBoost: 0.02,
    skipCaution: 0.16,
  },
  wildcard: {
    accuracyByDifficulty: { easy: 0.76, standard: 0.66, challenge: 0.56 },
    minDelayMs: 2500,
    maxDelayMs: 14200,
    streakBoost: 0.07,
    skipCaution: 0.28,
  },
};

export interface SpeedChallengeRivalPlan {
  contestantId: string;
  /** Whether the simulated rival submits an answer before the deadline */
  willSubmit: boolean;
  /** Elapsed time from question reveal until submission */
  delayMs: number;
  willBeCorrect: boolean;
  selectedOptionIndex: number;
}

/**
 * Generates deterministic Speed Challenge simultaneous-answer plans for simulated rivals.
 * Every contestant answers independently with varied realistic response times so correct
 * answers earn distinct speed-based points. No buzzer exists anywhere.
 */
export function planSpeedChallengeRivals(params: {
  contestants: readonly Contestant[];
  question: QuizQuestion;
  questionIndex: number;
  sessionSeed: number;
  aiLevel?: AiLevel;
  responseDeadlineSeconds?: number;
}): SpeedChallengeRivalPlan[] {
  const {
    contestants,
    question,
    questionIndex,
    sessionSeed,
    aiLevel = 'contender',
    responseDeadlineSeconds = QUIZ_ARENA_SCORING.responseDeadlineSeconds,
  } = params;
  const aiMeta = AI_LEVEL_META[aiLevel];
  const deadlineMs = clampResponseDeadlineSeconds(responseDeadlineSeconds) * 1000;
  const plans: SpeedChallengeRivalPlan[] = [];

  contestants.forEach((contestant, idx) => {
    if (contestant.isHuman || contestant.archetype === 'human') return;

    const rng = createPrng(
      deriveSeed(sessionSeed, questionIndex * 43 + idx * 97 + 29)
    );
    const profile = ARCHETYPE_PROFILES[contestant.archetype];

    const streakModifier = Math.min(
      0.1,
      contestant.streak * profile.streakBoost * aiMeta.streakBoostScale
    );
    const rawAccuracy =
      profile.accuracyByDifficulty[question.difficulty] * aiMeta.accuracyMultiplier +
      aiMeta.accuracyOffset +
      streakModifier +
      (contestant.archetype === 'wildcard' ? (rng() - 0.5) * 0.2 : 0);
    const accuracy = Math.max(0.24, Math.min(0.93, rawAccuracy));

    // Rare timeout for rookie AI on tough questions; otherwise submits cleanly
    const timeoutChance = aiLevel === 'rookie' && question.difficulty === 'challenge' ? 0.06 : 0.015;
    const willSubmit = rng() >= timeoutChance;

    const minMs = Math.round(Math.max(1650, profile.minDelayMs * aiMeta.speedScale));
    const maxMs = Math.round(
      Math.min(
        deadlineMs - 1200,
        Math.max(minMs + 2200, profile.maxDelayMs * aiMeta.speedScale)
      )
    );
    const delayMs = willSubmit
      ? Math.round(minMs + rng() * Math.max(400, maxMs - minMs))
      : deadlineMs + 500;

    const willBeCorrect = willSubmit && rng() < accuracy;
    let selectedOptionIndex: number = question.correctIndex;
    if (!willBeCorrect) {
      const wrongIndices = [0, 1, 2, 3].filter((i) => i !== question.correctIndex);
      selectedOptionIndex = wrongIndices[Math.floor(rng() * wrongIndices.length)];
    }

    plans.push({
      contestantId: contestant.id,
      willSubmit,
      delayMs,
      willBeCorrect,
      selectedOptionIndex,
    });
  });

  return plans;
}

export interface RiskRewardRivalPlan {
  contestantId: string;
  decision: 'answer' | 'skip';
  delayMs: number;
  willBeCorrect: boolean;
  selectedOptionIndex: number;
}

/**
 * Generates deterministic Risk & Reward rival decisions (answer quickly, risk −150, or skip for 0).
 * Completely independent of the human player's timing or selection.
 */
export function planRiskRewardRivals(params: {
  contestants: readonly Contestant[];
  question: QuizQuestion;
  questionIndex: number;
  sessionSeed: number;
  aiLevel?: AiLevel;
  responseDeadlineSeconds?: number;
}): RiskRewardRivalPlan[] {
  const {
    contestants,
    question,
    questionIndex,
    sessionSeed,
    aiLevel = 'contender',
    responseDeadlineSeconds = QUIZ_ARENA_SCORING.responseDeadlineSeconds,
  } = params;
  const aiMeta = AI_LEVEL_META[aiLevel];
  const deadlineMs = clampResponseDeadlineSeconds(responseDeadlineSeconds) * 1000;
  const plans: RiskRewardRivalPlan[] = [];

  contestants.forEach((contestant, idx) => {
    if (contestant.isHuman || contestant.archetype === 'human') return;

    const rng = createPrng(deriveSeed(sessionSeed, questionIndex * 53 + idx * 89 + 17));
    const profile = ARCHETYPE_PROFILES[contestant.archetype];

    const rawAccuracy =
      profile.accuracyByDifficulty[question.difficulty] * aiMeta.accuracyMultiplier +
      aiMeta.accuracyOffset +
      (contestant.archetype === 'wildcard' ? (rng() - 0.5) * 0.2 : 0);
    const accuracy = Math.max(0.24, Math.min(0.93, rawAccuracy));

    // When confidence is lower, cautious rivals strategically Skip to avoid −150
    const uncertainty = 1 - accuracy;
    const skipChance = Math.min(
      0.52,
      Math.max(0.06, uncertainty * profile.skipCaution * 1.45)
    );
    const decision: 'answer' | 'skip' = rng() < skipChance ? 'skip' : 'answer';

    const minMs = Math.round(Math.max(1650, profile.minDelayMs * aiMeta.speedScale));
    const maxMs = Math.round(
      Math.min(
        deadlineMs - 1200,
        Math.max(minMs + 2200, profile.maxDelayMs * aiMeta.speedScale)
      )
    );
    const delayMs = Math.round(minMs + rng() * Math.max(400, maxMs - minMs));

    const willBeCorrect = decision === 'answer' && rng() < accuracy;
    let selectedOptionIndex: number = question.correctIndex;
    if (!willBeCorrect) {
      const wrongIndices = [0, 1, 2, 3].filter((i) => i !== question.correctIndex);
      selectedOptionIndex = wrongIndices[Math.floor(rng() * wrongIndices.length)];
    }

    plans.push({
      contestantId: contestant.id,
      decision,
      delayMs,
      willBeCorrect,
      selectedOptionIndex,
    });
  });

  return plans;
}

/**
 * Helper retained for backward compatibility with unit tests & daily mode simulations.
 */
export function planRivalAnswersForQuestion(params: {
  contestants: readonly Contestant[];
  question: QuizQuestion;
  questionIndex: number;
  totalTimeMs: number;
  sessionSeed: number;
  aiLevel?: AiLevel;
}): RivalQuestionPlan[] {
  const {
    contestants,
    question,
    questionIndex,
    totalTimeMs,
    sessionSeed,
    aiLevel = 'contender',
  } = params;
  const aiMeta = AI_LEVEL_META[aiLevel];
  const plans: RivalQuestionPlan[] = [];

  contestants.forEach((contestant, idx) => {
    if (contestant.isHuman || contestant.archetype === 'human') return;

    const rng = createPrng(deriveSeed(sessionSeed, questionIndex * 31 + idx * 97 + 13));
    const profile = ARCHETYPE_PROFILES[contestant.archetype];

    const streakModifier = Math.min(
      0.12,
      contestant.streak * profile.streakBoost * aiMeta.streakBoostScale
    );
    const wildcardSwing =
      contestant.archetype === 'wildcard' ? (rng() - 0.5) * 0.2 : 0;
    const rawAccuracy =
      profile.accuracyByDifficulty[question.difficulty] * aiMeta.accuracyMultiplier +
      aiMeta.accuracyOffset +
      streakModifier +
      wildcardSwing;
    const accuracy = Math.max(0.22, Math.min(0.95, rawAccuracy));

    const willBeCorrect = rng() < accuracy;
    const minMs = Math.max(1200, Math.min(totalTimeMs - 1500, profile.minDelayMs * aiMeta.speedScale));
    const maxMs = Math.max(minMs + 1000, Math.min(totalTimeMs - 850, profile.maxDelayMs * aiMeta.speedScale));
    const delayMs = Math.round(minMs + rng() * Math.max(200, maxMs - minMs));

    let selectedOptionIndex: number = question.correctIndex;
    if (!willBeCorrect) {
      const wrongIndices = [0, 1, 2, 3].filter((i) => i !== question.correctIndex);
      selectedOptionIndex = wrongIndices[Math.floor(rng() * wrongIndices.length)];
    }

    plans.push({
      contestantId: contestant.id,
      delayMs,
      willBeCorrect,
      selectedOptionIndex,
      resolved: false,
    });
  });

  return plans;
}

export function applyRivalQuestionResult(params: {
  contestant: Contestant;
  plan: RivalQuestionPlan;
  totalTimeMs: number;
}): Contestant {
  const { contestant, plan } = params;
  const outcome = plan.willBeCorrect ? 'correct' : 'incorrect';

  const { newScore, breakdown } = calculateCompetitiveScore({
    outcome,
    elapsedMs: plan.delayMs,
    previousScore: contestant.score,
    previousStreak: contestant.streak,
  });

  return {
    ...contestant,
    score: newScore,
    lastPointsDelta: breakdown.totalEarned,
    streak: breakdown.newStreak,
    bestStreak: Math.max(contestant.bestStreak, breakdown.newStreak),
    correctCount: contestant.correctCount + (plan.willBeCorrect ? 1 : 0),
    incorrectCount: contestant.incorrectCount + (plan.willBeCorrect ? 0 : 1),
    perfectSpeedCount:
      contestant.perfectSpeedCount + (breakdown.isPerfectSpeed ? 1 : 0),
    fastestCorrectMs: plan.willBeCorrect
      ? contestant.fastestCorrectMs === null
        ? plan.delayMs
        : Math.min(contestant.fastestCorrectMs, plan.delayMs)
      : contestant.fastestCorrectMs,
    totalResponseMs: contestant.totalResponseMs + plan.delayMs,
    answeredCount: contestant.answeredCount + 1,
    status: plan.willBeCorrect ? 'correct' : 'incorrect',
  };
}

/**
 * Computes deterministic 1..N rankings sorted by actual accumulated score
 * (including negative scores):
 * 1. Total score descending (e.g. +200 > +170 > 0 > −150 > −250)
 * 2. Correct answers descending
 * 3. Fastest correct response ascending (faster breaks ties)
 * 4. Best streak descending
 * 5. Human player favoured on exact tie for crisp studio display
 */
export function recalculateRankings(contestants: readonly Contestant[]): Contestant[] {
  const sorted = [...contestants].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.fastestCorrectMs !== b.fastestCorrectMs) {
      if (a.fastestCorrectMs === null) return 1;
      if (b.fastestCorrectMs === null) return -1;
      return a.fastestCorrectMs - b.fastestCorrectMs;
    }
    if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
    if (a.isHuman !== b.isHuman) return a.isHuman ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  const rankById = new Map<string, number>();
  sorted.forEach((c, index) => {
    rankById.set(c.id, index + 1);
  });

  return contestants.map((c) => ({
    ...c,
    previousRank: c.rank,
    rank: rankById.get(c.id) ?? c.rank,
  }));
}
