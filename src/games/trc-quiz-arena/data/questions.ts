import type { Difficulty, QuizQuestion, SpecificCategoryId } from '../types';
import { SPECIFIC_CATEGORY_IDS } from './categories';
import {
  LAGOS_CULTURE_QUESTIONS,
  NIGERIA_GENERAL_QUESTIONS,
} from './questionsNigeriaLagos';
import {
  AFROBEATS_MUSIC_QUESTIONS,
  NOLLYWOOD_ENTERTAINMENT_QUESTIONS,
  SPORTS_QUESTIONS,
} from './questionsEntertainmentSports';
import {
  SCIENCE_EDUCATION_QUESTIONS,
  TECH_GAMING_QUESTIONS,
  WORLD_KNOWLEDGE_QUESTIONS,
} from './questionsTechWorldScience';
import {
  HISTORY_QUESTIONS,
  POP_CULTURE_QUESTIONS,
} from './questionsHistoryPopCulture';
import {
  BIBLE_QUIZ_QUESTIONS,
  COUNTRIES_CAPITAL_QUESTIONS,
  COUNTRIES_LANGUAGE_QUESTIONS,
  FOOTBALL_QUESTIONS,
} from './questionsNewCategories';
import { COUNTRIES_FLAGS_QUESTIONS } from './questionsCountriesFlags';
import { EXPANSION_PACK_QUESTIONS } from './questionsExpansionPack';
import { ENGLISH_QUESTION_FALLBACK } from './questionsEnglishFallback';

function rotateOptionsDeterministically(questions: QuizQuestion[]): QuizQuestion[] {
  return questions.map((q, idx) => {
    const shift = (idx * 3 + 1) % 4;
    if (shift === 0) return q;
    const nextOptions: [string, string, string, string] = [
      q.options[(4 - shift) % 4],
      q.options[(5 - shift) % 4],
      q.options[(6 - shift) % 4],
      q.options[(7 - shift) % 4],
    ];
    return {
      ...q,
      options: nextOptions,
      correctIndex: ((q.correctIndex + shift) % 4) as 0 | 1 | 2 | 3,
    };
  });
}

export const QUESTION_BANK: QuizQuestion[] = [
  ...NIGERIA_GENERAL_QUESTIONS,
  ...LAGOS_CULTURE_QUESTIONS,
  ...AFROBEATS_MUSIC_QUESTIONS,
  ...NOLLYWOOD_ENTERTAINMENT_QUESTIONS,
  ...SPORTS_QUESTIONS,
  ...TECH_GAMING_QUESTIONS,
  ...WORLD_KNOWLEDGE_QUESTIONS,
  ...SCIENCE_EDUCATION_QUESTIONS,
  ...rotateOptionsDeterministically(HISTORY_QUESTIONS),
  ...rotateOptionsDeterministically(POP_CULTURE_QUESTIONS),
  ...rotateOptionsDeterministically(COUNTRIES_CAPITAL_QUESTIONS),
  ...rotateOptionsDeterministically(COUNTRIES_LANGUAGE_QUESTIONS),
  ...rotateOptionsDeterministically(COUNTRIES_FLAGS_QUESTIONS),
  ...rotateOptionsDeterministically(FOOTBALL_QUESTIONS),
  ...rotateOptionsDeterministically(BIBLE_QUIZ_QUESTIONS),
  ...rotateOptionsDeterministically(EXPANSION_PACK_QUESTIONS),
  ...ENGLISH_QUESTION_FALLBACK,
];

export interface QuestionValidationResult {
  valid: boolean;
  totalQuestions: number;
  errors: string[];
  countsByCategory: Record<SpecificCategoryId, number>;
  countsByDifficulty: Record<Difficulty, number>;
}

const VALID_CATEGORIES = new Set<string>(SPECIFIC_CATEGORY_IDS);
const VALID_DIFFICULTIES = new Set<string>(['easy', 'standard', 'challenge']);

export function validateQuestionBank(
  questions: QuizQuestion[] = QUESTION_BANK
): QuestionValidationResult {
  const errors: string[] = [];
  const seenIds = new Set<string>();

  const countsByCategory: Record<SpecificCategoryId, number> = {
    countries: 0,
    football: 0,
    'bible-quiz': 0,
    'science-education': 0,
    'pop-culture': 0,
    history: 0,
    'tech-gaming': 0,
    'nigeria-general': 0,
    'lagos-culture': 0,
    'afrobeats-music': 0,
    'nollywood-entertainment': 0,
    sports: 0,
    'world-knowledge': 0,
    'english-language': 0,
  };

  const countsByDifficulty: Record<Difficulty, number> = {
    easy: 0,
    standard: 0,
    challenge: 0,
  };

  questions.forEach((q, idx) => {
    const label = q?.id ? `[${q.id}]` : `[index ${idx}]`;

    if (!q.id || typeof q.id !== 'string' || q.id.trim().length === 0) {
      errors.push(`${label}: Missing or empty question ID.`);
    } else if (seenIds.has(q.id)) {
      errors.push(`${label}: Duplicate question ID "${q.id}".`);
    } else {
      seenIds.add(q.id);
    }

    if (!VALID_CATEGORIES.has(q.category)) {
      errors.push(`${label}: Invalid category "${String(q.category)}".`);
    } else {
      countsByCategory[q.category] += 1;
    }

    if (!VALID_DIFFICULTIES.has(q.difficulty)) {
      errors.push(`${label}: Invalid difficulty "${String(q.difficulty)}".`);
    } else {
      countsByDifficulty[q.difficulty] += 1;
    }

    if (!q.prompt || q.prompt.trim().length < 10) {
      errors.push(`${label}: Question prompt is missing or too short.`);
    }

    if (!Array.isArray(q.options) || q.options.length !== 4) {
      errors.push(`${label}: Must have exactly 4 answer options.`);
    } else {
      const normalized = new Set<string>();
      q.options.forEach((opt, optIdx) => {
        if (typeof opt !== 'string' || opt.trim().length === 0) {
          errors.push(`${label}: Option ${optIdx} is empty.`);
        } else {
          const key = opt.trim().toLowerCase();
          if (normalized.has(key)) {
            errors.push(`${label}: Duplicate answer option "${opt}".`);
          }
          normalized.add(key);
        }
      });
    }

    if (
      typeof q.correctIndex !== 'number' ||
      !Number.isInteger(q.correctIndex) ||
      q.correctIndex < 0 ||
      q.correctIndex > 3
    ) {
      errors.push(`${label}: correctIndex must be an integer between 0 and 3.`);
    }

    if (!q.explanation || q.explanation.trim().length < 8) {
      errors.push(`${label}: Missing or empty explanation.`);
    }
  });

  return {
    valid: errors.length === 0,
    totalQuestions: questions.length,
    errors,
    countsByCategory,
    countsByDifficulty,
  };
}
