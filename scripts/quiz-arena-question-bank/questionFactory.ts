import fs from 'node:fs';
import path from 'node:path';
import type {
  PublishedQuizQuestion,
  QuestionSourceRef,
} from '../../src/trc-quiz-arena/data/countrySubtopics';
import { SOURCE_REGISTRY_MAP } from '../../src/trc-quiz-arena/data/sourcesRegistry';
import type { Difficulty, SpecificCategoryId } from '../../src/trc-quiz-arena/types';
import { COUNTRIES_195 } from './data/countries195';

export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function normalizePrompt(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickDistractors(
  correct: string,
  pool: readonly string[],
  seedKey: string
): { options: [string, string, string, string]; correctIndex: 0 | 1 | 2 | 3 } {
  const normCorrect = correct.trim().toLowerCase();
  const uniquePool: string[] = [];
  const seen = new Set<string>([normCorrect]);

  for (const item of pool) {
    const trimmed = item.trim();
    const norm = trimmed.toLowerCase();
    if (!trimmed || seen.has(norm)) continue;
    seen.add(norm);
    uniquePool.push(trimmed);
  }

  if (uniquePool.length < 3) {
    throw new Error(
      `Insufficient distinct distractors for "${correct}" (seedKey=${seedKey}, pool=${uniquePool.length})`
    );
  }

  const h = hashString(seedKey);
  const chosen: string[] = [];
  const step = ((h >>> 7) % Math.max(1, uniquePool.length - 1)) || 1;
  let idx = h % uniquePool.length;
  let guard = 0;
  while (chosen.length < 3 && guard < uniquePool.length * 3) {
    const candidate = uniquePool[idx % uniquePool.length];
    if (!chosen.includes(candidate)) {
      chosen.push(candidate);
    }
    idx += step;
    guard += 1;
  }
  // Fallback scan if step gcd skipped items
  for (const candidate of uniquePool) {
    if (chosen.length >= 3) break;
    if (!chosen.includes(candidate)) chosen.push(candidate);
  }

  const correctIndex = (h % 4) as 0 | 1 | 2 | 3;
  const options: string[] = [];
  let d = 0;
  for (let slot = 0; slot < 4; slot++) {
    if (slot === correctIndex) {
      options.push(correct.trim());
    } else {
      options.push(chosen[d++]);
    }
  }

  return {
    options: options as [string, string, string, string],
    correctIndex,
  };
}

export function createVerifiedQuestion(params: {
  id: string;
  canonicalFactId: string;
  category: SpecificCategoryId;
  subcategory: string;
  topic: string;
  countryCode?: string;
  difficulty: Difficulty;
  prompt: string;
  correctAnswer: string;
  distractorPool: readonly string[];
  explanation: string;
  flagAssetPath?: string;
  sourceRef: QuestionSourceRef;
}): PublishedQuizQuestion {
  const source = SOURCE_REGISTRY_MAP[params.sourceRef.sourceId];
  if (!source) {
    throw new Error(`Unknown sourceId: ${params.sourceRef.sourceId}`);
  }
  const { options, correctIndex } = pickDistractors(
    params.correctAnswer,
    params.distractorPool,
    `${params.id}:${params.canonicalFactId}`
  );

  return {
    id: params.id,
    canonicalFactId: params.canonicalFactId,
    category: params.category,
    subcategory: params.subcategory,
    topic: params.topic,
    countryCode: params.countryCode,
    difficulty: params.difficulty,
    prompt: params.prompt.trim(),
    options,
    correctIndex,
    explanation: params.explanation.trim(),
    flagAssetPath: params.flagAssetPath,
    sourceRef: params.sourceRef,
    licence: source.licence,
    attribution: source.attribution,
    verificationStatus: 'verified',
    published: true,
  };
}

export interface ValidationReport {
  valid: boolean;
  totalSubmitted: number;
  totalPublished: number;
  invalidCount: number;
  duplicateCount: number;
  errors: string[];
  countsByCategory: Record<string, number>;
  countriesSubtopicCounts: Record<string, number>;
  countryQuestionCounts: Record<string, number>;
  missingCountries: string[];
  missingFlagFiles: string[];
  publishedQuestions: PublishedQuizQuestion[];
}

export function validatePublishedBank(
  candidates: readonly PublishedQuizQuestion[],
  publicDir?: string
): ValidationReport {
  const errors: string[] = [];
  const seenIds = new Set<string>();
  const seenCanonicalFacts = new Set<string>();
  const seenPrompts = new Set<string>();
  const publishedQuestions: PublishedQuizQuestion[] = [];

  let invalidCount = 0;
  let duplicateCount = 0;

  const countsByCategory: Record<string, number> = {};
  const countriesSubtopicCounts: Record<string, number> = {};
  const countryQuestionCounts: Record<string, number> = {};

  for (const q of candidates) {
    // 1. Structural & provenance checks
    if (!q.id || !q.canonicalFactId || !q.category || !q.subcategory || !q.topic) {
      invalidCount += 1;
      errors.push(`Missing required metadata fields on ${q.id || '<no-id>'}`);
      continue;
    }
    if (!q.prompt || q.prompt.trim().length < 12) {
      invalidCount += 1;
      errors.push(`Prompt too short or missing on ${q.id}`);
      continue;
    }
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      invalidCount += 1;
      errors.push(`Invalid option count on ${q.id}`);
      continue;
    }
    const normOpts = q.options.map((o) => o.trim().toLowerCase());
    if (normOpts.some((o) => o.length === 0) || new Set(normOpts).size !== 4) {
      invalidCount += 1;
      errors.push(`Duplicate or empty option on ${q.id}: ${q.options.join(' | ')}`);
      continue;
    }
    if (q.correctIndex < 0 || q.correctIndex > 3) {
      invalidCount += 1;
      errors.push(`Invalid correctIndex on ${q.id}`);
      continue;
    }
    if (!q.explanation || q.explanation.trim().length < 10) {
      invalidCount += 1;
      errors.push(`Missing explanation on ${q.id}`);
      continue;
    }
    if (!q.sourceRef || !SOURCE_REGISTRY_MAP[q.sourceRef.sourceId]) {
      invalidCount += 1;
      errors.push(`Invalid sourceRef on ${q.id}: ${q.sourceRef?.sourceId}`);
      continue;
    }
    if (
      (q.subcategory === 'country-populations' ||
        q.subcategory === 'cities-populations') &&
      !q.sourceRef.referenceYear
    ) {
      invalidCount += 1;
      errors.push(`Population question missing referenceYear on ${q.id}`);
      continue;
    }

    // 2. Exact & canonical fact deduplication
    const normPrompt = normalizePrompt(q.prompt);
    if (
      seenIds.has(q.id) ||
      seenCanonicalFacts.has(q.canonicalFactId) ||
      seenPrompts.has(normPrompt)
    ) {
      duplicateCount += 1;
      continue;
    }

    seenIds.add(q.id);
    seenCanonicalFacts.add(q.canonicalFactId);
    seenPrompts.add(normPrompt);
    publishedQuestions.push(q);

    countsByCategory[q.category] = (countsByCategory[q.category] ?? 0) + 1;
    if (q.category === 'countries') {
      countriesSubtopicCounts[q.subcategory] =
        (countriesSubtopicCounts[q.subcategory] ?? 0) + 1;
      if (q.countryCode) {
        countryQuestionCounts[q.countryCode] =
          (countryQuestionCounts[q.countryCode] ?? 0) + 1;
      }
    }
  }

  const missingCountries: string[] = [];
  const missingFlagFiles: string[] = [];
  for (const c of COUNTRIES_195) {
    if ((countryQuestionCounts[c.iso2] ?? 0) < 8) {
      missingCountries.push(`${c.iso2}:${c.commonName}(${countryQuestionCounts[c.iso2] ?? 0})`);
    }
    if (publicDir) {
      const fullFlagPath = path.join(publicDir, c.flagAssetPath.replace(/^\//, ''));
      if (!fs.existsSync(fullFlagPath)) {
        missingFlagFiles.push(c.flagAssetPath);
      }
    }
  }

  const valid =
    errors.length === 0 &&
    invalidCount === 0 &&
    missingCountries.length === 0 &&
    missingFlagFiles.length === 0 &&
    publishedQuestions.length >= 20_000 &&
    (countsByCategory.countries ?? 0) >= 2_000;

  return {
    valid,
    totalSubmitted: candidates.length,
    totalPublished: publishedQuestions.length,
    invalidCount,
    duplicateCount,
    errors: errors.slice(0, 50),
    countsByCategory,
    countriesSubtopicCounts,
    countryQuestionCounts,
    missingCountries,
    missingFlagFiles,
    publishedQuestions,
  };
}
