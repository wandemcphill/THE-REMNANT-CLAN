import type {
  Difficulty,
  ProgressionTier,
  QuizCategoryId,
  QuizQuestion,
  RoundLength,
  SpecificCategoryId,
} from '../types';
import { SPECIFIC_CATEGORY_IDS } from '../data/categories';
import { QUESTION_BANK } from '../data/questions';
import { createPrng, shuffleWithRng } from './prng';

const DIFFICULTY_RANK: Record<Difficulty, number> = {
  easy: 0,
  standard: 1,
  challenge: 2,
};

export const PROGRESSION_TIERS: ProgressionTier[] = [
  {
    level: 1,
    label: 'Warm-Up',
    tagline: 'Fresh studio contestant · Mostly approachable questions.',
    minGames: 0,
    nextGamesTarget: 2,
    difficultyWeights: { easy: 0.65, standard: 0.3, challenge: 0.05 },
  },
  {
    level: 2,
    label: 'Rising Star',
    tagline: 'You are heating up · Balanced ramp into tougher trivia.',
    minGames: 2,
    nextGamesTarget: 4,
    difficultyWeights: { easy: 0.35, standard: 0.45, challenge: 0.2 },
  },
  {
    level: 3,
    label: 'Studio Pro',
    tagline: 'Seasoned challenger · Mostly Standard & Challenge questions.',
    minGames: 4,
    nextGamesTarget: 7,
    difficultyWeights: { easy: 0.15, standard: 0.45, challenge: 0.4 },
  },
  {
    level: 4,
    label: 'Arena Legend',
    tagline: 'Peak broadcast pressure · Dominated by Challenge questions.',
    minGames: 7,
    nextGamesTarget: null,
    difficultyWeights: { easy: 0.05, standard: 0.3, challenge: 0.65 },
  },
];

export function getProgressionTier(gamesPlayed: number): ProgressionTier {
  const safeGames = Math.max(0, Math.floor(gamesPlayed));
  for (let i = PROGRESSION_TIERS.length - 1; i >= 0; i -= 1) {
    if (safeGames >= PROGRESSION_TIERS[i].minGames) {
      return PROGRESSION_TIERS[i];
    }
  }
  return PROGRESSION_TIERS[0];
}

function getDifficultyFallbackOrder(difficulty: Difficulty): Difficulty[] {
  if (difficulty === 'easy') return ['easy', 'standard', 'challenge'];
  if (difficulty === 'challenge') return ['challenge', 'standard', 'easy'];
  return ['standard', 'easy', 'challenge'];
}

/**
 * Computes how many easy/standard/challenge questions to draw based on the
 * player's progression tier (the more you play, the harder the deck becomes).
 */
export function computeAdaptiveCounts(
  roundLength: RoundLength,
  gamesPlayed: number
): Record<Difficulty, number> {
  const tier = getProgressionTier(gamesPlayed);
  const w = tier.difficultyWeights;
  const easy = Math.round(roundLength * w.easy);
  const challenge = Math.round(roundLength * w.challenge);
  const standard = Math.max(0, roundLength - easy - challenge);

  // Normalize exact sum in case rounding overshot
  const total = easy + standard + challenge;
  if (total === roundLength) {
    return { easy, standard, challenge };
  }
  const adjustedEasy = Math.max(0, easy - (total - roundLength));
  return {
    easy: adjustedEasy,
    standard,
    challenge: roundLength - adjustedEasy - standard,
  };
}

/**
 * Orders a round so questions escalate smoothly from easiest to hardest,
 * keeping variety across categories on mixed rounds.
 */
function orderWithEscalatingCurve(
  questions: QuizQuestion[],
  rng: () => number
): QuizQuestion[] {
  const buckets: Record<Difficulty, QuizQuestion[]> = {
    easy: shuffleWithRng(
      questions.filter((q) => q.difficulty === 'easy'),
      rng
    ),
    standard: shuffleWithRng(
      questions.filter((q) => q.difficulty === 'standard'),
      rng
    ),
    challenge: shuffleWithRng(
      questions.filter((q) => q.difficulty === 'challenge'),
      rng
    ),
  };
  return [...buckets.easy, ...buckets.standard, ...buckets.challenge];
}

/**
 * Selects a non-repeating session deck matching the requested category,
 * difficulty, and round length (5, 10, or 15).
 *
 * When `gamesPlayed` is supplied (with `adaptiveProgression` enabled),
 * difficulty escalates automatically based on how many shows the player has
 * completed ("the more you play, the harder the question") and orders each
 * round along an escalating Easy -> Standard -> Challenge curve.
 */
export function selectSessionQuestions(params: {
  category: QuizCategoryId;
  difficulty: Difficulty;
  roundLength: RoundLength;
  seed: number;
  bank?: QuizQuestion[];
  excludeIds?: ReadonlySet<string>;
  gamesPlayed?: number;
  adaptiveProgression?: boolean;
}): QuizQuestion[] {
  const {
    category,
    difficulty,
    roundLength,
    seed,
    bank = QUESTION_BANK,
    excludeIds,
    gamesPlayed,
    adaptiveProgression = gamesPlayed !== undefined,
  } = params;

  const rng = createPrng(seed);
  const selected: QuizQuestion[] = [];
  const usedIds = new Set<string>();

  const pickFromList = (pool: QuizQuestion[], needed: number) => {
    if (needed <= 0) return;
    const fresh = pool.filter(
      (q) => !usedIds.has(q.id) && (!excludeIds || !excludeIds.has(q.id))
    );
    const repeats = pool.filter(
      (q) => !usedIds.has(q.id) && excludeIds && excludeIds.has(q.id)
    );
    const ordered = [...shuffleWithRng(fresh, rng), ...shuffleWithRng(repeats, rng)];
    let added = 0;
    for (const q of ordered) {
      if (added >= needed || selected.length >= roundLength) break;
      usedIds.add(q.id);
      selected.push(q);
      added += 1;
    }
  };

  // Progressive escalation mode: difficulty rises with gamesPlayed
  if (adaptiveProgression && gamesPlayed !== undefined) {
    const counts = computeAdaptiveCounts(roundLength, gamesPlayed);
    const scopedPool =
      category === 'mixed' ? bank : bank.filter((q) => q.category === category);

    if (category === 'mixed') {
      // Spread across categories while matching target difficulty counts
      const categoryOrder: SpecificCategoryId[] = shuffleWithRng(
        SPECIFIC_CATEGORY_IDS,
        rng
      );
      let catCursor = 0;
      const pickAdaptiveTier = (tier: Difficulty, needed: number) => {
        if (needed <= 0) return;
        const pickedStart = selected.length;
        let attempts = 0;
        while (
          selected.length - pickedStart < needed &&
          selected.length < roundLength &&
          attempts < categoryOrder.length * 3
        ) {
          const catId = categoryOrder[catCursor % categoryOrder.length];
          catCursor += 1;
          attempts += 1;
          const matches = shuffleWithRng(
            scopedPool.filter(
              (q) =>
                q.category === catId &&
                q.difficulty === tier &&
                !usedIds.has(q.id)
            ),
            rng
          );
          const candidate =
            matches.find((q) => !excludeIds || !excludeIds.has(q.id)) ?? matches[0];
          if (candidate) {
            usedIds.add(candidate.id);
            selected.push(candidate);
          }
        }
        // Fallback fill from any remaining question of that tier
        if (selected.length - pickedStart < needed) {
          pickFromList(
            scopedPool.filter((q) => q.difficulty === tier),
            needed - (selected.length - pickedStart)
          );
        }
      };

      pickAdaptiveTier('easy', counts.easy);
      pickAdaptiveTier('standard', counts.standard);
      pickAdaptiveTier('challenge', counts.challenge);
    } else {
      pickFromList(
        scopedPool.filter((q) => q.difficulty === 'easy'),
        counts.easy
      );
      pickFromList(
        scopedPool.filter((q) => q.difficulty === 'standard'),
        counts.standard
      );
      pickFromList(
        scopedPool.filter((q) => q.difficulty === 'challenge'),
        counts.challenge
      );
    }

    // Backfill from adjacent difficulties if any single tier ran short
    if (selected.length < roundLength) {
      for (const tier of ['challenge', 'standard', 'easy'] as Difficulty[]) {
        if (selected.length >= roundLength) break;
        pickFromList(
          scopedPool.filter((q) => q.difficulty === tier),
          roundLength - selected.length
        );
      }
    }

    return orderWithEscalatingCurve(selected, rng);
  }

  // Fixed-difficulty selection mode (preserved for deterministic selection & tests)
  const tierOrder = getDifficultyFallbackOrder(difficulty);
  if (category !== 'mixed') {
    const catPool = bank.filter((q) => q.category === category);
    for (const tier of tierOrder) {
      if (selected.length >= roundLength) break;
      pickFromList(
        catPool.filter((q) => q.difficulty === tier),
        roundLength - selected.length
      );
    }
    return selected.sort(
      (a, b) => DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty]
    );
  }

  // Mixed mode: balanced round-robin across all specific categories
  const categoryOrder: SpecificCategoryId[] = shuffleWithRng(
    SPECIFIC_CATEGORY_IDS,
    rng
  );
  const queues = new Map<SpecificCategoryId, QuizQuestion[]>();
  for (const catId of categoryOrder) {
    const catQueue: QuizQuestion[] = [];
    for (const tier of tierOrder) {
      const matching = bank.filter(
        (q) => q.category === catId && q.difficulty === tier
      );
      const fresh = matching.filter((q) => !excludeIds || !excludeIds.has(q.id));
      const repeats = matching.filter((q) => excludeIds && excludeIds.has(q.id));
      catQueue.push(...shuffleWithRng(fresh, rng), ...shuffleWithRng(repeats, rng));
    }
    queues.set(catId, catQueue);
  }

  let progressed = true;
  while (selected.length < roundLength && progressed) {
    progressed = false;
    for (const catId of categoryOrder) {
      if (selected.length >= roundLength) break;
      const queue = queues.get(catId);
      while (queue && queue.length > 0) {
        const next = queue.shift()!;
        if (!usedIds.has(next.id)) {
          usedIds.add(next.id);
          selected.push(next);
          progressed = true;
          break;
        }
      }
    }
  }

  return orderWithEscalatingCurve(selected, rng);
}
