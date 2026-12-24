import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { QuestionRecord } from "@/lib/arena/question-bank";
import type { ChaseQuestionItem } from "@/lib/games/chase-question-seed";
import {
  ALL_QUIZ_PACK_IDS,
  isValidQuizPackId,
  QUIZ_PACK_COUNTS,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import {
  generateBibleQuestion,
  generateClanTriviaQuestion,
  generateEnglishLitQuestion,
  generateLawCivicsQuestion,
  generateMusicArtsQuestion,
  generateSportsQuestion,
} from "@/lib/quiz-packs/generators/bible-culture-humanities";
import {
  generateGeneralKnowledgeQuestion,
  generateGeographyQuestion,
  generateHistoryQuestion,
  generateNaijaCultureQuestion,
} from "@/lib/quiz-packs/generators/geo-history";
import {
  generateFinanceQuestion,
  generateLogicQuestion,
  generateMathQuestion,
} from "@/lib/quiz-packs/generators/math-logic";
import {
  generateAstronomyQuestion,
  generateBiologyQuestion,
  generateChemistryQuestion,
  generateComputingQuestion,
  generatePhysicsQuestion,
} from "@/lib/quiz-packs/generators/science-tech";
import { createSeededRng } from "@/lib/quiz-packs/prng";
import { getSharedWorldKnowledgeQuestionCount } from "@/lib/quiz-packs/generators/shared-world-knowledge";
import type {
  CanonicalPackQuestion,
  DrawPackQuestionsInput,
  QuizPackId,
} from "@/lib/quiz-packs/types";

const PACK_GENERATORS: Record<QuizPackId, (index: number) => CanonicalPackQuestion> = {
  bible_quiz: generateBibleQuestion,
  naija_culture: generateNaijaCultureQuestion,
  clan_trivia: generateClanTriviaQuestion,
  general_knowledge: generateGeneralKnowledgeQuestion,
  mathematics: generateMathQuestion,
  science_physics: generatePhysicsQuestion,
  science_chemistry: generateChemistryQuestion,
  science_biology: generateBiologyQuestion,
  astronomy_space: generateAstronomyQuestion,
  world_geography: generateGeographyQuestion,
  world_history: generateHistoryQuestion,
  computing_tech: generateComputingQuestion,
  english_literature: generateEnglishLitQuestion,
  business_finance: generateFinanceQuestion,
  sports_athletics: generateSportsQuestion,
  music_film_arts: generateMusicArtsQuestion,
  law_civics: generateLawCivicsQuestion,
  logic_puzzles: generateLogicQuestion,
};

/**
 * O(1) deterministic retrieval of any addressable question variation in the 559,642+ multi-field catalog.
 * Server-only module: never import from a client component.
 */
export function getPackQuestionAt(
  packId: QuizPackId,
  index: number,
): CanonicalPackQuestion {
  const max = QUIZ_PACK_COUNTS[packId];
  const safeIndex = ((Math.trunc(index) % max) + max) % max;
  return PACK_GENERATORS[packId](safeIndex);
}

/**
 * Parses a canonical question ID (`qpk:<packId>:<index>`) and reconstructs
 * the exact verified question + answer key in O(1) time.
 */
export function getPackQuestionById(id: string): CanonicalPackQuestion | null {
  if (typeof id !== "string" || !id.startsWith("qpk:")) return null;
  const parts = id.split(":");
  if (parts.length !== 3) return null;
  const [, packRaw, indexRaw] = parts;
  if (!isValidQuizPackId(packRaw)) return null;
  const idx = Number.parseInt(indexRaw, 10);
  if (!Number.isInteger(idx) || idx < 0 || idx >= QUIZ_PACK_COUNTS[packRaw]) {
    return null;
  }
  return getPackQuestionAt(packRaw, idx);
}

/**
 * Draws `count` unique, non-repeating, family-deduplicated questions across one or
 * more fields, optionally filtered by difficulty (`easy | medium | hard | mixed`).
 */

/**
 * Canonical prompt+answer identity prevents distractor rotations from making
 * one underlying learning fact look like a new question. Omitting the pack ID
 * also lets related subjects share the same exposure history.
 */
export function getCanonicalPackQuestionFamilyId(
  question: CanonicalPackQuestion,
): string {
  const normalize = (value: string) =>
    value
      .normalize("NFKC")
      .toLocaleLowerCase("en")
      .replace(/[’'`]/g, "'")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const answer = question.options[question.correctIndex] ?? "";
  const fingerprint = `${normalize(question.prompt)}::${normalize(answer)}`;
  return `qfam-semantic-${createHash("sha256").update(fingerprint).digest("hex").slice(0, 24)}`;
}

export function drawPackQuestions(
  input: DrawPackQuestionsInput,
): CanonicalPackQuestion[] {
  const count = Math.max(0, Math.min(250, Math.trunc(input.count)));
  if (count === 0) return [];

  const packIds: QuizPackId[] =
    input.packIds && input.packIds.length > 0
      ? input.packIds.filter((id) => isValidQuizPackId(id))
      : [...ALL_QUIZ_PACK_IDS];

  if (packIds.length === 0) return [];

  const difficulty = input.difficulty ?? "mixed";
  const rng = createSeededRng(`draw:${input.seed}:${packIds.join(",")}:${difficulty}`);
  const seenFamilies = new Set<string>(input.excludeFamilyIds ?? []);
  const seenQuestions = new Set<string>();
  const out: CanonicalPackQuestion[] = [];

  // Round-robin across requested packs with random index sampling so multi-field draws stay balanced
  const maxAttempts = Math.max(count * 35, 300);
  for (let attempt = 0; attempt < maxAttempts && out.length < count; attempt += 1) {
    const packId = packIds[(attempt + Math.floor(rng() * packIds.length)) % packIds.length];
    const packSize = QUIZ_PACK_COUNTS[packId];
    const sharedCount = getSharedWorldKnowledgeQuestionCount(packId);
    const basePackSize = Math.max(1, packSize - sharedCount);
    // Curated learning facts are intentionally weighted into rounds instead of
    // disappearing inside a tiny tail of hundreds of thousands of generated slots.
    const chooseSharedFact = sharedCount > 0 && rng() < 0.18;
    const idx = chooseSharedFact
      ? basePackSize + Math.floor(rng() * sharedCount)
      : Math.floor(rng() * basePackSize);
    const generated = getPackQuestionAt(packId, idx);
    const familyId = getCanonicalPackQuestionFamilyId(generated);
    const q = { ...generated, questionFamilyId: familyId };

    if (difficulty !== "mixed" && q.difficulty !== difficulty) {
      continue;
    }
    if (seenFamilies.has(familyId)) continue;
    const answer = q.options[q.correctIndex];
    const questionKey = `${q.prompt.normalize("NFKC").toLowerCase()}::${answer.normalize("NFKC").toLowerCase()}`;
    if (seenQuestions.has(questionKey)) continue;

    seenFamilies.add(familyId);
    seenQuestions.add(questionKey);
    out.push(q);
  }

  // Fallback pass if strict difficulty filter couldn't fill every slot for a narrow pack
  if (out.length < count && difficulty !== "mixed") {
    for (let attempt = 0; attempt < count * 20 && out.length < count; attempt += 1) {
      const packId = packIds[attempt % packIds.length];
      const idx = Math.floor(rng() * QUIZ_PACK_COUNTS[packId]);
      const generated = getPackQuestionAt(packId, idx);
      const familyId = getCanonicalPackQuestionFamilyId(generated);
      const q = { ...generated, questionFamilyId: familyId };
      const answer = q.options[q.correctIndex];
      const questionKey = `${q.prompt.normalize("NFKC").toLowerCase()}::${answer.normalize("NFKC").toLowerCase()}`;
      if (seenFamilies.has(familyId) || seenQuestions.has(questionKey)) continue;
      seenFamilies.add(familyId);
      seenQuestions.add(questionKey);
      out.push(q);
    }
  }

  return out;
}

export function toArenaQuestionRecords(
  questions: readonly CanonicalPackQuestion[],
): QuestionRecord[] {
  return questions.map((q) => ({
    id: q.id,
    questionFamilyId: q.questionFamilyId,
    prompt: q.prompt,
    options: [...q.options],
    correctIndex: q.correctIndex,
    explanation: q.explanation,
    category: q.category,
    subcategory: q.subcategory,
    difficulty: q.difficulty,
    source: q.source,
    provenance: "trc_verified_pack_engine",
    reviewStatus: "approved",
    language: "en",
    collections: [q.packId, "global"],
  }));
}

const CHASE_OPT_IDS = ["opt_a", "opt_b", "opt_c", "opt_d"] as const;

export function toChaseQuestionItems(
  questions: readonly CanonicalPackQuestion[],
): ChaseQuestionItem[] {
  return questions.map((q) => ({
    id: q.id,
    familyId: q.questionFamilyId,
    prompt: q.prompt,
    category: q.category,
    difficulty: q.difficulty,
    options: q.options.map((label, idx) => ({
      id: CHASE_OPT_IDS[idx],
      label,
    })),
    correctOptionId: CHASE_OPT_IDS[q.correctIndex],
    explanation: q.explanation,
    source: q.source,
    provenance: "trc_verified_pack_engine",
    language: "en",
  }));
}

function getPracticeSigningSecret(): string {
  return (
    process.env.TRC_QUIZ_PRACTICE_SECRET?.trim() ||
    process.env.TRC_ARENA_RNG_SALT?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "trc-quiz-practice-dev-signing-key"
  );
}

export interface PracticeTokenPayload {
  ids: string[];
  issuedAt: number;
  packId: string;
  difficulty: string;
}

/**
 * Signs a stateless practice round token so clients receive only prompts + options
 * while server grading verifies every question ID belongs to this active round.
 */
export function signPracticeToken(payload: PracticeTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getPracticeSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyPracticeToken(token: string): PracticeTokenPayload | null {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expected = createHmac("sha256", getPracticeSigningSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as PracticeTokenPayload;
    if (!Array.isArray(parsed.ids) || typeof parsed.issuedAt !== "number") {
      return null;
    }
    // Reject tokens older than 12 hours
    if (Date.now() - parsed.issuedAt > 12 * 60 * 60 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export { TOTAL_QUIZ_PACK_QUESTIONS };
