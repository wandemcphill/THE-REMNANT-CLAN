import type {
  AudiencePollResult,
  Difficulty,
  PowerUpState,
  QuizQuestion,
} from '../types';
import { createPrng, deriveSeed, shuffleWithRng } from './prng';

export const EXTRA_TIME_BONUS_MS = 10_000;

export function createInitialPowerUps(): PowerUpState {
  return {
    fiftyFifty: true,
    audiencePoll: true,
    extraTime: true,
  };
}

/**
 * Deterministically selects two incorrect option indices to eliminate via 50/50.
 * Never eliminates `question.correctIndex`.
 */
export function computeFiftyFiftyEliminations(params: {
  question: QuizQuestion;
  sessionSeed: number;
  questionIndex: number;
}): number[] {
  const { question, sessionSeed, questionIndex } = params;
  const rng = createPrng(deriveSeed(sessionSeed, questionIndex * 43 + 701));
  const wrongIndices = [0, 1, 2, 3].filter((idx) => idx !== question.correctIndex);
  return shuffleWithRng(wrongIndices, rng).slice(0, 2).sort((a, b) => a - b);
}

const AUDIENCE_CORRECT_WEIGHT_RANGE: Record<Difficulty, [number, number]> = {
  easy: [0.64, 0.84],
  standard: [0.46, 0.68],
  challenge: [0.32, 0.56],
};

/**
 * Generates believable studio audience poll percentages summing strictly to 100%.
 * Respects any options already removed by 50/50 (eliminated options get 0%).
 */
export function computeAudiencePoll(params: {
  question: QuizQuestion;
  eliminatedIndices: readonly number[];
  sessionSeed: number;
  questionIndex: number;
}): AudiencePollResult {
  const { question, eliminatedIndices, sessionSeed, questionIndex } = params;
  const rng = createPrng(deriveSeed(sessionSeed, questionIndex * 59 + 809));
  const eliminatedSet = new Set(eliminatedIndices);
  const activeIndices = [0, 1, 2, 3].filter((i) => !eliminatedSet.has(i));

  const [minCorrect, maxCorrect] =
    AUDIENCE_CORRECT_WEIGHT_RANGE[question.difficulty];
  const baseShare =
    eliminatedSet.size >= 2
      ? Math.min(0.88, minCorrect + 0.1 + rng() * (maxCorrect - minCorrect))
      : minCorrect + rng() * (maxCorrect - minCorrect);

  const weights = [0, 0, 0, 0];
  let sumWeights = 0;

  for (const idx of activeIndices) {
    if (idx === question.correctIndex) {
      weights[idx] = baseShare;
    } else {
      weights[idx] = (1 - baseShare) * (0.4 + rng() * 0.8);
    }
    sumWeights += weights[idx];
  }

  // Convert to integer percentages summing strictly to 100
  const percentages: [number, number, number, number] = [0, 0, 0, 0];
  let allocated = 0;
  activeIndices.forEach((idx, pos) => {
    if (pos === activeIndices.length - 1) {
      percentages[idx] = Math.max(0, 100 - allocated);
    } else {
      const pct = Math.round((weights[idx] / Math.max(0.0001, sumWeights)) * 100);
      percentages[idx] = Math.max(0, Math.min(100 - allocated, pct));
      allocated += percentages[idx];
    }
  });

  // Safety adjustment if rounding left a small discrepancy
  const finalSum = percentages[0] + percentages[1] + percentages[2] + percentages[3];
  if (finalSum !== 100 && activeIndices.length > 0) {
    percentages[activeIndices[0]] += 100 - finalSum;
  }

  let topOptionIndex = activeIndices[0] ?? question.correctIndex;
  for (const idx of activeIndices) {
    if (percentages[idx] > percentages[topOptionIndex]) {
      topOptionIndex = idx;
    }
  }

  return {
    questionId: question.id,
    percentages,
    topOptionIndex,
  };
}
