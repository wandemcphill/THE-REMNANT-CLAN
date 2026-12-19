import type {
  AiLevel,
  CompetitiveMode,
  Contestant,
  Difficulty,
  QuizCategoryId,
  QuizQuestion,
} from '../types';
import {
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  normalizeCompetitiveMode,
} from '../config/scoringConfig';
import { createPrng, deriveSeed } from '../engine/prng';
import { selectSessionQuestions } from '../engine/questionSelector';
import {
  createTournamentMatchContestants,
  recalculateRankings,
} from '../engine/opponentSimulation';
import {
  createSpeedChallengeQuestionState,
  tickSpeedChallenge,
} from '../modes/speed-challenge/SpeedChallengeEngine';
import {
  createRiskRewardQuestionState,
  tickRiskReward,
} from '../modes/risk-reward/RiskRewardEngine';
import {
  getMinimumRecommendedPoolSize,
  validateEladaContestantCount,
} from '../modes/elada-ladder/EladaLadderEngine';
import { simulateEladaMatchToCompletion } from '../modes/elada-ladder/MockEladaMultiplayerAdapter';
import { SPECIFIC_CATEGORY_IDS } from '../data/categories';
import { QUESTION_BANK } from '../data/questions';
import { calculateEntryPaymentPreview } from './prizePool';
import type {
  MatchParticipant,
  ProgressionRoundEstimate,
  Tournament,
  TournamentAdvancingPerMatch,
  TournamentBracket,
  TournamentContestant,
  TournamentMatch,
  TournamentMatchFormat,
  TournamentProgressionPlan,
  TournamentResult,
  TournamentRound,
  TournamentSettings,
  TournamentStandingRow,
} from './types';

export const MIN_TOURNAMENT_CAPACITY = 2;
export const MAX_TOURNAMENT_CAPACITY = 60;

export function getEffectiveAdvancingPerMatch(
  matchFormat: TournamentMatchFormat,
  requested: TournamentAdvancingPerMatch,
  competitiveMode?: CompetitiveMode
): TournamentAdvancingPerMatch {
  if (matchFormat === 2 || competitiveMode === 'ELADA_LADDER') return 1;
  return requested === 2 ? 2 : 1;
}

/**
 * Computes the round-by-round elimination structure for any entrant count (2..60)
 * and match format (1v1, 3-player, 4-player, 6-player).
 * Clearly shows byes, heat sizes, and smaller finals when applicable.
 */
export function estimateTournamentProgression(
  entrantCount: number,
  matchFormat: TournamentMatchFormat,
  requestedAdvancing: TournamentAdvancingPerMatch,
  competitiveMode?: CompetitiveMode
): TournamentProgressionPlan {
  const count = Math.floor(entrantCount);
  if (count < MIN_TOURNAMENT_CAPACITY || count > MAX_TOURNAMENT_CAPACITY) {
    return {
      valid: false,
      validationError: `Tournament capacity must be between ${MIN_TOURNAMENT_CAPACITY} and ${MAX_TOURNAMENT_CAPACITY} competitors.`,
      totalRounds: 0,
      rounds: [],
    };
  }

  const advancing = getEffectiveAdvancingPerMatch(
    matchFormat,
    requestedAdvancing,
    competitiveMode
  );
  const rounds: ProgressionRoundEstimate[] = [];
  let remaining = count;
  let roundNum = 1;

  while (remaining > 1 && roundNum <= 12) {
    // If remaining fits in a single match, this is the Championship Final!
    if (remaining <= matchFormat) {
      rounds.push({
        roundNumber: roundNum,
        name: 'Championship Final',
        entrantsIn: remaining,
        matchCount: 1,
        byeCount: 0,
        entrantsOut: 1,
      });
      remaining = 1;
      break;
    }

    const { matchSizes, byeCount } = partitionEntrantsForRound(
      remaining,
      matchFormat,
      advancing
    );
    const matchCount = matchSizes.length;
    const nextRemaining =
      byeCount +
      matchSizes.reduce(
        (sum, size) => sum + Math.min(advancing, Math.max(1, size - 1)),
        0
      );

    rounds.push({
      roundNumber: roundNum,
      name: `Round ${roundNum}`,
      entrantsIn: remaining,
      matchCount,
      byeCount,
      entrantsOut: nextRemaining,
    });

    if (nextRemaining >= remaining) {
      return {
        valid: false,
        validationError:
          'Selected advancement configuration does not reduce the field.',
        totalRounds: 0,
        rounds: [],
      };
    }

    remaining = nextRemaining;
    roundNum += 1;
  }

  // Assign friendly broadcast stage names for final rounds
  const totalRounds = rounds.length;
  const namedRounds = rounds.map((r, idx) => {
    if (idx === totalRounds - 1) {
      return { ...r, name: 'Championship Final' };
    }
    if (idx === totalRounds - 2 && totalRounds >= 2) {
      return { ...r, name: 'Semifinals' };
    }
    if (idx === totalRounds - 3 && totalRounds >= 3 && r.matchCount <= 4) {
      return { ...r, name: 'Quarterfinals' };
    }
    return r;
  });

  return {
    valid: true,
    validationError: null,
    totalRounds,
    rounds: namedRounds,
  };
}

/**
 * Splits `entrantCount` active players into heats of up to `matchFormat`
 * and assigns fair byes whenever entrants don't cleanly divide.
 * Guarantees strict reduction every round and never produces a 1-player match.
 */
export function partitionEntrantsForRound(
  entrantCount: number,
  matchFormat: TournamentMatchFormat,
  advancingPerMatch: TournamentAdvancingPerMatch
): { matchSizes: number[]; byeCount: number } {
  if (entrantCount <= matchFormat) {
    return { matchSizes: [entrantCount], byeCount: 0 };
  }

  // Classic 1v1 elimination: assign byes to reach the nearest lower power of two
  if (matchFormat === 2) {
    let highestPow2 = 2;
    while (highestPow2 * 2 <= entrantCount) {
      highestPow2 *= 2;
    }
    if (highestPow2 === entrantCount) {
      return {
        matchSizes: Array(entrantCount / 2).fill(2),
        byeCount: 0,
      };
    }
    const matchesNeeded = entrantCount - highestPow2;
    const byeCount = entrantCount - matchesNeeded * 2;
    return {
      matchSizes: Array(matchesNeeded).fill(2),
      byeCount,
    };
  }

  // Multi-player heats (3, 4, or 6 players per match)
  const fullHeats = Math.floor(entrantCount / matchFormat);
  const remainder = entrantCount % matchFormat;

  if (remainder === 0) {
    return { matchSizes: Array(fullHeats).fill(matchFormat), byeCount: 0 };
  }

  // If remainder is smaller than advancingPerMatch + 1 (e.g., 1 leftover or 2 leftover with top-2 advancing),
  // assign those top-seeded entrants fair byes so no match is degenerate or non-eliminating!
  const minValidHeatSize = Math.max(2, advancingPerMatch + 1);
  if (remainder < minValidHeatSize) {
    return {
      matchSizes: Array(fullHeats).fill(matchFormat),
      byeCount: remainder,
    };
  }

  // Remainder can form a legitimate smaller heat (e.g. a 3-player or 4-player heat in a 6-man round)
  return {
    matchSizes: [...Array(fullHeats).fill(matchFormat), remainder],
    byeCount: 0,
  };
}

function getRoundDisplayName(
  roundNumber: number,
  isFinal: boolean,
  totalEstimatedRounds: number,
  matchCount: number
): string {
  if (isFinal) return 'Championship Final';
  if (roundNumber === totalEstimatedRounds - 1 && totalEstimatedRounds >= 2) {
    return 'Semifinals';
  }
  if (
    roundNumber === totalEstimatedRounds - 2 &&
    totalEstimatedRounds >= 3 &&
    matchCount <= 4
  ) {
    return 'Quarterfinals';
  }
  return `Round ${roundNumber}`;
}

function buildParticipantFromContestant(
  c: TournamentContestant
): MatchParticipant {
  return {
    contestantId: c.id,
    displayName: c.displayName,
    avatarId: c.avatarId,
    studioOutfitId: c.studioOutfitId,
    studioNameplateId: c.studioNameplateId,
    isHuman: c.isHuman,
    isSimulated: c.isSimulated,
    seed: c.seed,
    score: 0,
    correctCount: 0,
    incorrectCount: 0,
    skippedCount: 0,
    perfectSpeedCount: 0,
    placement: null,
    advanced: false,
    eliminated: false,
  };
}

function buildRoundFromActiveContestants(params: {
  tournamentId: string;
  roundNumber: number;
  totalEstimatedRounds: number;
  activeContestants: TournamentContestant[];
  settings: TournamentSettings;
  previousByeCounts: Map<string, number>;
  baseSeed: number;
}): TournamentRound {
  const {
    tournamentId,
    roundNumber,
    totalEstimatedRounds,
    activeContestants,
    settings,
    previousByeCounts,
    baseSeed,
  } = params;

  const advancing = getEffectiveAdvancingPerMatch(
    settings.matchFormat,
    settings.advancingPerMatch,
    settings.competitiveMode
  );
  // For Elada Ladder, ensure no 5-player final heat occurs (5 is not in 2/3/4/6) — give 1 bye so 4 play and final is 2P
  const isFinal =
    activeContestants.length <= settings.matchFormat &&
    !(settings.competitiveMode === 'ELADA_LADDER' && activeContestants.length === 5);

  // Deduplicate active contestants defensively so nobody can ever appear in two simultaneous matches
  const uniqueMap = new Map<string, TournamentContestant>();
  activeContestants.forEach((c) => {
    if (!uniqueMap.has(c.id)) uniqueMap.set(c.id, c);
  });
  const pool = [...uniqueMap.values()].sort((a, b) => a.seed - b.seed);

  if (isFinal) {
    const matchId = `${tournamentId}-r${roundNumber}-m1`;
    const finalMatch: TournamentMatch = {
      id: matchId,
      tournamentId,
      roundNumber,
      matchNumberInRound: 1,
      label: 'Championship Final',
      status: 'READY',
      isFinal: true,
      isByeMatch: false,
      advancingSlots: 1,
      participants: pool.map(buildParticipantFromContestant),
      winnerIds: [],
      eliminatedIds: [],
      suddenDeathPlayed: false,
      matchSeed: deriveSeed(baseSeed, roundNumber * 997 + 1),
    };
    return {
      roundNumber,
      name: 'Championship Final',
      isFinal: true,
      matches: [finalMatch],
      byeContestantIds: [],
      completed: false,
    };
  }

  let { matchSizes, byeCount } = partitionEntrantsForRound(
    pool.length,
    settings.matchFormat,
    advancing
  );
  // Guarantee every Elada Ladder heat has strictly 2, 3, 4, or 6 players (never 5)
  if (settings.competitiveMode === 'ELADA_LADDER') {
    const adjustedSizes: number[] = [];
    for (const sz of matchSizes) {
      if (sz === 5) {
        adjustedSizes.push(4);
        byeCount += 1;
      } else {
        adjustedSizes.push(sz);
      }
    }
    matchSizes = adjustedSizes;
  }

  // Fair bye allocation: prefer players who have received FEWEST prior byes, then best seed
  const byeCandidates = [...pool].sort((a, b) => {
    const aByes = previousByeCounts.get(a.id) ?? 0;
    const bByes = previousByeCounts.get(b.id) ?? 0;
    if (aByes !== bByes) return aByes - bByes;
    return a.seed - b.seed;
  });

  const byeContestants = byeCandidates.slice(0, byeCount);
  const byeIdSet = new Set(byeContestants.map((c) => c.id));
  const playingPool = pool.filter((c) => !byeIdSet.has(c.id));

  // Snake-seed players across heats so top seeds don't collide in Round 1
  const heatBuckets: TournamentContestant[][] = matchSizes.map(() => []);
  let cursor = 0;
  let direction = 1;
  for (const contestant of playingPool) {
    let placed = false;
    for (let tries = 0; tries < heatBuckets.length * 2; tries += 1) {
      if (heatBuckets[cursor].length < matchSizes[cursor]) {
        heatBuckets[cursor].push(contestant);
        placed = true;
        break;
      }
      cursor += direction;
      if (cursor >= heatBuckets.length) {
        cursor = heatBuckets.length - 1;
        direction = -1;
      } else if (cursor < 0) {
        cursor = 0;
        direction = 1;
      }
    }
    if (!placed) {
      const openIdx = heatBuckets.findIndex(
        (bucket, i) => bucket.length < matchSizes[i]
      );
      if (openIdx >= 0) heatBuckets[openIdx].push(contestant);
    }

    cursor += direction;
    if (cursor >= heatBuckets.length) {
      cursor = heatBuckets.length - 1;
      direction = -1;
    } else if (cursor < 0) {
      cursor = 0;
      direction = 1;
    }
  }

  const roundName = getRoundDisplayName(
    roundNumber,
    false,
    totalEstimatedRounds,
    heatBuckets.length
  );

  const matches: TournamentMatch[] = heatBuckets.map((bucket, idx) => {
    const slots = Math.min(advancing, Math.max(1, bucket.length - 1));
    return {
      id: `${tournamentId}-r${roundNumber}-m${idx + 1}`,
      tournamentId,
      roundNumber,
      matchNumberInRound: idx + 1,
      label:
        settings.matchFormat === 2
          ? `${roundName} · Match ${idx + 1}`
          : `${roundName} · Heat ${idx + 1}`,
      status: 'READY',
      isFinal: false,
      isByeMatch: false,
      advancingSlots: slots,
      participants: bucket.map(buildParticipantFromContestant),
      winnerIds: [],
      eliminatedIds: [],
      suddenDeathPlayed: false,
      matchSeed: deriveSeed(baseSeed, roundNumber * 997 + (idx + 1) * 37),
    };
  });

  return {
    roundNumber,
    name: roundName,
    isFinal: false,
    matches,
    byeContestantIds: byeContestants.map((c) => c.id),
    completed: false,
  };
}

export function generateInitialBracket(
  tournament: Tournament,
  seed = 20261219
): TournamentBracket {
  const checkedInOrRegistered = [...tournament.contestants].sort(
    (a, b) => a.seed - b.seed
  );
  const plan = estimateTournamentProgression(
    checkedInOrRegistered.length,
    tournament.settings.matchFormat,
    tournament.settings.advancingPerMatch,
    tournament.settings.competitiveMode
  );

  const round1 = buildRoundFromActiveContestants({
    tournamentId: tournament.id,
    roundNumber: 1,
    totalEstimatedRounds: Math.max(1, plan.totalRounds),
    activeContestants: checkedInOrRegistered,
    settings: tournament.settings,
    previousByeCounts: new Map(),
    baseSeed: seed,
  });

  return {
    tournamentId: tournament.id,
    currentRoundNumber: 1,
    totalEstimatedRounds: Math.max(1, plan.totalRounds),
    rounds: [round1],
    championId: null,
    generatedAtIso: new Date().toISOString(),
  };
}

/**
 * Checks whether a finished set of match contestants has a tie on the advancement cutoff
 * (requiring a Sudden-Death tie-breaker quiz question!).
 */
export function detectAdvancementCutoffTie(
  contestants: readonly Contestant[],
  advancingSlots: number
): Contestant[] {
  if (contestants.length <= advancingSlots) return [];
  const sorted = [...contestants].sort((a, b) => b.score - a.score);
  const cutoffScore = sorted[advancingSlots - 1].score;
  const nextScore = sorted[advancingSlots].score;
  if (cutoffScore !== nextScore) return [];
  return sorted.filter((c) => c.score === cutoffScore);
}

/**
 * Ranks match participants by ACTUAL accumulated score (negative scores fully respected),
 * honoring sudden-death tie-breaker victories on cutoff ties.
 */
export function rankMatchParticipants(
  participants: readonly MatchParticipant[],
  advancingSlots: number,
  suddenDeathWinnerIds: readonly string[] = [],
  prioritizeExplicitWinners = false
): {
  ranked: MatchParticipant[];
  winnerIds: string[];
  eliminatedIds: string[];
} {
  const sdSet = new Set(suddenDeathWinnerIds);
  const sorted = [...participants].sort((a, b) => {
    const aSd = sdSet.has(a.contestantId) ? 1 : 0;
    const bSd = sdSet.has(b.contestantId) ? 1 : 0;
    if (prioritizeExplicitWinners && bSd !== aSd) return bSd - aSd;
    if (b.score !== a.score) return b.score - a.score;
    if (bSd !== aSd) return bSd - aSd;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.seed - b.seed;
  });

  const effectiveAdvancing = Math.min(advancingSlots, Math.max(1, sorted.length));
  const winnerIds: string[] = [];
  const eliminatedIds: string[] = [];

  const ranked = sorted.map((p, idx) => {
    const placement = idx + 1;
    const advanced = placement <= effectiveAdvancing;
    if (advanced) winnerIds.push(p.contestantId);
    else eliminatedIds.push(p.contestantId);
    return {
      ...p,
      placement,
      advanced,
      eliminated: !advanced,
      tieBreakerWon: sdSet.has(p.contestantId) || p.tieBreakerWon,
    };
  });

  return { ranked, winnerIds, eliminatedIds };
}

/**
 * Executes a tournament match using the REAL SpeedChallengeEngine, RiskRewardEngine, or EladaLadderEngine
 * (one unified universal speed-scoring engine across all modes) for simulated AI-only heats.
 * Preserves −150 wrong penalties, negative scores, Skip=0 where allowed, and Sudden-Death ties.
 */
export function simulateTournamentMatchWithRealEngine(params: {
  match: TournamentMatch;
  competitiveMode: CompetitiveMode;
  category: QuizCategoryId;
  difficulty: Difficulty;
  questionsPerMatch: number;
  responseDeadlineSeconds?: number;
  aiLevel: AiLevel;
}): {
  participants: MatchParticipant[];
  winnerIds: string[];
  eliminatedIds: string[];
  suddenDeathPlayed: boolean;
  suddenDeathNote?: string;
} {
  const {
    match,
    competitiveMode,
    category,
    difficulty,
    questionsPerMatch,
    responseDeadlineSeconds,
    aiLevel,
  } = params;

  const normalizedMode = normalizeCompetitiveMode(competitiveMode);
  const deadlineSec = clampResponseDeadlineSeconds(responseDeadlineSeconds);

  if (normalizedMode === 'ELADA_LADDER') {
    const validCount = validateEladaContestantCount(match.participants.length)
      ? match.participants.length
      : 4;
    const poolNeeded = getMinimumRecommendedPoolSize(validCount);
    const categories =
      category === 'mixed' ? [...SPECIFIC_CATEGORY_IDS] : [category];
    const catSet = new Set(categories);
    const rawPool = QUESTION_BANK.filter((q) => catSet.has(q.category));
    const prng = createPrng(match.matchSeed);
    const shuffled = [...rawPool].sort(() => prng() - 0.5);
    const pool =
      shuffled.length >= poolNeeded
        ? shuffled.slice(0, poolNeeded + 24)
        : [
            ...shuffled,
            ...QUESTION_BANK
              .filter((q) => !shuffled.some((s) => s.id === q.id))
              .slice(0, poolNeeded + 24 - shuffled.length),
          ];

    const { result } = simulateEladaMatchToCompletion({
      matchId: match.id,
      contestants: match.participants.map((p, idx) => ({
        id: p.contestantId,
        displayName: p.displayName,
        avatarId: p.avatarId,
        accentHex: ['#38BDF8', '#F5B731', '#A855F7', '#10B981', '#F97360', '#EC4899'][idx % 6],
        studioOutfitId: p.studioOutfitId ?? 'classic-navy',
        studioNameplateId: p.studioNameplateId ?? 'studio-standard',
        isPrimaryHuman: p.isHuman,
        isSimulatedParticipant: !p.isHuman,
      })),
      questionPool: pool,
      selectedCategories: categories,
      categoryDisplayLabel: category === 'mixed' ? 'Mixed Categories' : category,
      difficulty,
      officialHostId: 'chidi',
      responseDeadlineSeconds: deadlineSec,
      isDevelopmentSimulation: true,
      isTournamentMatch: true,
      seed: match.matchSeed,
    });

    const standingMap = new Map(result.standings.map((s) => [s.contestantId, s]));
    const rawParticipants: MatchParticipant[] = match.participants.map((orig) => {
      const s = standingMap.get(orig.contestantId);
      return {
        ...orig,
        score: s?.score ?? 0,
        correctCount: s?.totalClimbs ?? 0,
        incorrectCount: s?.totalFalls ?? 0,
        skippedCount: 0,
        perfectSpeedCount: s?.perfectSpeedCount ?? 0,
      };
    });

    const { ranked, winnerIds, eliminatedIds } = rankMatchParticipants(
      rawParticipants,
      1, // Mandatory winner-only per Elada Ladder heat (Briefcase Winner at Rung 12)
      [result.winnerId],
      true
    );

    return {
      participants: ranked,
      winnerIds,
      eliminatedIds,
      suddenDeathPlayed: result.winningStage === 3,
      suddenDeathNote:
        result.winningStage === 3
          ? `${result.winnerName} claimed the TRC Briefcase in Stage 3 Simultaneous Sudden Death!`
          : `${result.winnerName} claimed the TRC Briefcase in Stage 2!`,
    };
  }

  const targetLength: 5 | 10 | 15 =
    questionsPerMatch <= 5 ? 5 : questionsPerMatch <= 10 ? 10 : 15;
  const questions: QuizQuestion[] = selectSessionQuestions({
    category,
    difficulty,
    roundLength: targetLength,
    seed: match.matchSeed,
    adaptiveProgression: false,
  }).slice(0, Math.max(1, questionsPerMatch));

  // For full simulation, every seat runs as an AI agent in the real mode engine
  let contestants = createTournamentMatchContestants(
    match.participants.map((p) => ({
      id: p.contestantId,
      name: p.displayName,
      isHuman: false,
      avatarId: p.avatarId,
    })),
    aiLevel
  );

  const runSingleQuestion = (q: QuizQuestion, qIdx: number, seed: number) => {
    if (normalizedMode === 'SPEED_CHALLENGE') {
      let { scState, contestants: next } = createSpeedChallengeQuestionState({
        question: q,
        questionIndex: qIdx,
        contestants,
        sessionSeed: seed,
        aiLevel,
        responseDeadlineSeconds: deadlineSec,
      });
      let guard = 0;
      while (scState.subPhase !== 'REVEALED' && guard < 120) {
        const step = tickSpeedChallenge({
          scState,
          contestants: next,
          question: q,
          deltaMs: 500,
          scoringConfig: QUIZ_ARENA_SCORING,
        });
        scState = step.scState;
        next = step.contestants;
        guard += 1;
      }
      contestants = recalculateRankings(next);
    } else {
      let { rrState, contestants: next } = createRiskRewardQuestionState({
        question: q,
        questionIndex: qIdx,
        contestants,
        sessionSeed: seed,
        aiLevel,
        responseDeadlineSeconds: deadlineSec,
      });
      let guard = 0;
      while (rrState.subPhase !== 'REVEALED' && guard < 120) {
        const step = tickRiskReward({
          rrState,
          contestants: next,
          question: q,
          deltaMs: 500,
          scoringConfig: QUIZ_ARENA_SCORING,
        });
        rrState = step.rrState;
        next = step.contestants;
        guard += 1;
      }
      contestants = recalculateRankings(next);
    }
  };

  questions.forEach((q, idx) => runSingleQuestion(q, idx, match.matchSeed));

  // Detect tie at advancement cutoff -> run Sudden-Death Quiz Question!
  let suddenDeathPlayed = false;
  let suddenDeathNote: string | undefined;
  const suddenDeathWinnerIds: string[] = [];

  const tiedAtCutoff = detectAdvancementCutoffTie(
    contestants,
    match.advancingSlots
  );
  if (tiedAtCutoff.length >= 2) {
    suddenDeathPlayed = true;
    const rng = createPrng(deriveSeed(match.matchSeed, 9001));
    const tiedSorted = [...tiedAtCutoff].sort(
      (a, b) =>
        b.correctCount - a.correctCount ||
        (a.fastestCorrectMs ?? 99999) - (b.fastestCorrectMs ?? 99999) ||
        rng() - 0.5
    );
    const neededFromTie =
      match.advancingSlots -
      contestants.filter((c) => c.score > tiedAtCutoff[0].score).length;
    const winners = tiedSorted.slice(0, Math.max(1, neededFromTie));
    winners.forEach((w) => suddenDeathWinnerIds.push(w.id));
    suddenDeathNote = `Sudden-death tie-breaker resolved between ${tiedAtCutoff
      .map((c) => c.name)
      .join(', ')} (${winners.map((w) => w.name).join(', ')} advanced).`;
  }

  const byId = new Map(contestants.map((c) => [c.id, c]));
  const rawParticipants: MatchParticipant[] = match.participants.map((orig) => {
    const c = byId.get(orig.contestantId);
    return {
      ...orig,
      score: c?.score ?? 0,
      correctCount: c?.correctCount ?? 0,
      incorrectCount: c?.incorrectCount ?? 0,
      skippedCount: c?.skippedCount ?? 0,
      perfectSpeedCount: c?.perfectSpeedCount ?? 0,
    };
  });

  const { ranked, winnerIds, eliminatedIds } = rankMatchParticipants(
    rawParticipants,
    match.advancingSlots,
    suddenDeathWinnerIds
  );

  return {
    participants: ranked,
    winnerIds,
    eliminatedIds,
    suddenDeathPlayed,
    suddenDeathNote,
  };
}

export function buildTournamentStandings(
  tournament: Tournament
): TournamentStandingRow[] {
  const prizePreview = calculateEntryPaymentPreview({
    entryType: tournament.settings.entryType,
    entryFeeCoins: tournament.settings.entryFeeCoins,
    registeredCount: tournament.contestants.length,
    maxCapacity: tournament.settings.maxCapacity,
    prizeDistribution: tournament.settings.prizeDistribution,
  });

  const championId = tournament.bracket?.championId ?? null;

  const sorted = [...tournament.contestants].sort((a, b) => {
    if (a.id === championId) return -1;
    if (b.id === championId) return 1;
    const aElim = a.eliminatedInRound ?? Number.POSITIVE_INFINITY;
    const bElim = b.eliminatedInRound ?? Number.POSITIVE_INFINITY;
    if (bElim !== aElim) return bElim - aElim;
    if (b.cumulativeScore !== a.cumulativeScore) {
      return b.cumulativeScore - a.cumulativeScore;
    }
    if (b.matchesWon !== a.matchesWon) return b.matchesWon - a.matchesWon;
    return a.seed - b.seed;
  });

  const payoutByRank = new Map(
    prizePreview.payoutsByRank.map((p) => [p.rank, p.estimatedCoins])
  );

  return sorted.map((c, idx) => {
    const rank = idx + 1;
    let statusLabel: TournamentStandingRow['statusLabel'] = 'Registered';
    if (c.id === championId) statusLabel = 'Champion';
    else if (c.eliminatedInRound !== null) statusLabel = 'Eliminated';
    else if (tournament.status === 'LIVE') statusLabel = 'Active';

    return {
      rank,
      contestantId: c.id,
      displayName: c.displayName,
      avatarId: c.avatarId,
      isHuman: c.isHuman,
      isSimulated: c.isSimulated,
      eliminatedInRound: c.eliminatedInRound,
      cumulativeScore: c.cumulativeScore,
      matchesPlayed: c.matchesPlayed,
      matchesWon: c.matchesWon,
      estimatedPrizeCoins: payoutByRank.get(rank) ?? 0,
      statusLabel,
    };
  });
}

/**
 * Records a completed match result into the tournament bracket, updates eliminated / active
 * statuses (strictly preventing eliminated players from re-entering), and automatically
 * generates the next round OR completes the tournament with final Champion & Results!
 */
export function recordMatchResultAndAdvance(params: {
  tournament: Tournament;
  matchId: string;
  participants: MatchParticipant[];
  suddenDeathPlayed?: boolean;
  suddenDeathNote?: string;
  suddenDeathWinnerIds?: string[];
}): Tournament {
  const {
    tournament,
    matchId,
    participants,
    suddenDeathPlayed = false,
    suddenDeathNote,
    suddenDeathWinnerIds = [],
  } = params;

  if (!tournament.bracket) return tournament;
  const nowIso = new Date().toISOString();

  let targetRoundIdx = -1;
  let targetMatchIdx = -1;

  tournament.bracket.rounds.forEach((r, rIdx) => {
    r.matches.forEach((m, mIdx) => {
      if (m.id === matchId) {
        targetRoundIdx = rIdx;
        targetMatchIdx = mIdx;
      }
    });
  });

  if (targetRoundIdx < 0 || targetMatchIdx < 0) return tournament;

  const targetRound = tournament.bracket.rounds[targetRoundIdx];
  const targetMatch = targetRound.matches[targetMatchIdx];
  if (targetMatch.status === 'COMPLETED') return tournament;

  const { ranked, winnerIds, eliminatedIds } = rankMatchParticipants(
    participants,
    targetMatch.advancingSlots,
    suddenDeathWinnerIds,
    tournament.settings.competitiveMode === 'ELADA_LADDER' &&
      suddenDeathWinnerIds.length > 0
  );

  const completedMatch: TournamentMatch = {
    ...targetMatch,
    status: 'COMPLETED',
    participants: ranked,
    winnerIds,
    eliminatedIds,
    suddenDeathPlayed,
    suddenDeathNote,
    completedAtIso: nowIso,
  };

  // Update contestants with actual cumulative match score & elimination status
  const partMap = new Map(ranked.map((p) => [p.contestantId, p]));
  const elimSet = new Set(eliminatedIds);
  const winSet = new Set(winnerIds);

  const updatedContestants = tournament.contestants.map((c) => {
    const p = partMap.get(c.id);
    if (!p) return c;
    return {
      ...c,
      cumulativeScore: c.cumulativeScore + p.score,
      matchesPlayed: c.matchesPlayed + 1,
      matchesWon: c.matchesWon + (winSet.has(c.id) ? 1 : 0),
      eliminatedInRound: elimSet.has(c.id)
        ? targetRound.roundNumber
        : c.eliminatedInRound,
    };
  });

  const updatedMatches = targetRound.matches.map((m, idx) =>
    idx === targetMatchIdx ? completedMatch : m
  );
  const allMatchesInRoundDone = updatedMatches.every(
    (m) => m.status === 'COMPLETED' || m.status === 'BYE'
  );

  const updatedRound: TournamentRound = {
    ...targetRound,
    matches: updatedMatches,
    completed: allMatchesInRoundDone,
  };

  let nextRounds = tournament.bracket.rounds.map((r, idx) =>
    idx === targetRoundIdx ? updatedRound : r
  );
  let nextCurrentRound = tournament.bracket.currentRoundNumber;
  let championId = tournament.bracket.championId;
  let nextStatus = tournament.status;
  let completedAtIso = tournament.completedAtIso;
  let result: TournamentResult | null = tournament.result;

  if (allMatchesInRoundDone) {
    // Gather advancing winners + bye recipients (deduplicated)
    const advancingIds = new Set<string>(updatedRound.byeContestantIds);
    updatedRound.matches.forEach((m) => {
      m.winnerIds.forEach((id) => advancingIds.add(id));
    });

    const advancingContestants = updatedContestants.filter(
      (c) => advancingIds.has(c.id) && c.eliminatedInRound === null
    );

    if (updatedRound.isFinal || advancingContestants.length <= 1) {
      championId =
        updatedRound.matches[0]?.winnerIds[0] ??
        advancingContestants[0]?.id ??
        null;
      nextStatus = 'COMPLETED';
      completedAtIso = nowIso;
    } else {
      // Track prior byes so byes rotate fairly across rounds
      const priorByes = new Map<string, number>();
      nextRounds.forEach((r) => {
        r.byeContestantIds.forEach((id) => {
          priorByes.set(id, (priorByes.get(id) ?? 0) + 1);
        });
      });

      const nextRoundNumber = updatedRound.roundNumber + 1;
      const nextRound = buildRoundFromActiveContestants({
        tournamentId: tournament.id,
        roundNumber: nextRoundNumber,
        totalEstimatedRounds: Math.max(
          tournament.bracket.totalEstimatedRounds,
          nextRoundNumber
        ),
        activeContestants: advancingContestants,
        settings: tournament.settings,
        previousByeCounts: priorByes,
        baseSeed:
          targetMatch.matchSeed ^ (nextRoundNumber * 2654435761 >>> 0),
      });

      nextRounds = [...nextRounds, nextRound];
      nextCurrentRound = nextRoundNumber;
    }
  }

  const nextBracket: TournamentBracket = {
    ...tournament.bracket,
    currentRoundNumber: nextCurrentRound,
    rounds: nextRounds,
    championId,
  };

  let nextTournament: Tournament = {
    ...tournament,
    status: nextStatus,
    completedAtIso,
    contestants: updatedContestants,
    bracket: nextBracket,
  };

  if (nextStatus === 'COMPLETED') {
    const standings = buildTournamentStandings(nextTournament);
    const placementMap = new Map(standings.map((s) => [s.contestantId, s.rank]));
    const finalizedContestants = updatedContestants.map((c) => ({
      ...c,
      finalPlacement: placementMap.get(c.id) ?? null,
    }));
    const prizePreview = calculateEntryPaymentPreview({
      entryType: nextTournament.settings.entryType,
      entryFeeCoins: nextTournament.settings.entryFeeCoins,
      registeredCount: finalizedContestants.length,
      maxCapacity: nextTournament.settings.maxCapacity,
      prizeDistribution: nextTournament.settings.prizeDistribution,
    });
    const totalMatchesPlayed = nextRounds.reduce(
      (sum, r) => sum + r.matches.filter((m) => m.status === 'COMPLETED').length,
      0
    );
    result = {
      tournamentId: nextTournament.id,
      completedAtIso: nowIso,
      champion:
        finalizedContestants.find((c) => c.id === championId) ?? null,
      podium: standings.slice(0, 3),
      standings,
      prizePreview,
      totalMatchesPlayed,
      totalRoundsPlayed: nextRounds.length,
      isSimulatedDemo: true,
    };
    nextTournament = {
      ...nextTournament,
      contestants: finalizedContestants,
      result,
    };
  }

  return nextTournament;
}

/**
 * Simulates all remaining unplayed AI-only (or all remaining) matches in the current round,
 * advancing the tournament cleanly using the genuine Speed Challenge, Risk & Reward, or Elada Ladder engine.
 */
export function simulatePendingMatchesInCurrentRound(
  tournament: Tournament,
  includeHumanMatches = false
): Tournament {
  if (!tournament.bracket || tournament.status !== 'LIVE') return tournament;
  const currentRound = tournament.bracket.rounds.find(
    (r) => r.roundNumber === tournament.bracket!.currentRoundNumber
  );
  if (!currentRound) return tournament;

  let working = tournament;
  for (const match of currentRound.matches) {
    if (match.status === 'COMPLETED') continue;
    const hasHuman = match.participants.some((p) => p.isHuman);
    if (hasHuman && !includeHumanMatches) continue;

    const sim = simulateTournamentMatchWithRealEngine({
      match,
      competitiveMode: working.settings.competitiveMode,
      category: working.settings.category,
      difficulty: working.settings.difficulty,
      questionsPerMatch: working.settings.questionsPerMatch,
      responseDeadlineSeconds: working.settings.responseDeadlineSeconds,
      aiLevel: working.settings.aiLevel,
    });

    working = recordMatchResultAndAdvance({
      tournament: working,
      matchId: match.id,
      participants: sim.participants,
      suddenDeathPlayed: sim.suddenDeathPlayed,
      suddenDeathNote: sim.suddenDeathNote,
      suddenDeathWinnerIds: sim.winnerIds,
    });
  }

  return working;
}

/**
 * Runs a full tournament from current state through Championship Final (used for automated
 * 60-player verification tests and demo spectator fast-forward).
 */
export function simulateFullTournamentToChampion(
  tournament: Tournament
): Tournament {
  let working = tournament;
  if (!working.bracket) {
    working = {
      ...working,
      status: 'LIVE',
      rulesLocked: true,
      startedAtIso: working.startedAtIso ?? new Date().toISOString(),
      bracket: generateInitialBracket(working),
    };
  }

  let guard = 0;
  while (working.status === 'LIVE' && guard < 15) {
    working = simulatePendingMatchesInCurrentRound(working, true);
    guard += 1;
  }

  return working;
}
