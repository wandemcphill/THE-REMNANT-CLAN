import { createHash } from "node:crypto";

export type QuestionReviewStatus =
  | "draft"
  | "in_review"
  | "approved"
  | "rejected"
  | "expired";

export type QuestionDifficulty = "easy" | "medium" | "hard";

/**
 * First-class collection identifier for Naija Quiz.
 * Tagged onto global category records (NOT stored as an isolated duplicate library).
 */
export const NAIJA_QUIZ_COLLECTION_ID = "naija_quiz" as const;

export const NAIJA_QUIZ_CATEGORIES = [
  "history",
  "governance",
  "sports",
  "music",
  "entertainment",
  "nollywood",
  "culture",
  "languages",
  "geography",
  "business",
  "literature",
  "science",
  "current_affairs",
] as const;

export type NaijaQuizCategory = (typeof NAIJA_QUIZ_CATEGORIES)[number];

export interface QuestionRecord {
  id: string;
  /** Canonical identifier grouping rewrites/variants of the same underlying fact. */
  questionFamilyId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  category: string;
  subcategory: string;
  difficulty: QuestionDifficulty;
  source: string;
  provenance: string;
  reviewStatus: QuestionReviewStatus;
  validFrom?: number;
  validUntil?: number;
  reviewDueAt?: number;
  language: string;
  collections: string[];
}

export interface QuestionExposureRecord {
  userId: string;
  questionFamilyId: string;
  questionId: string;
  matchId: string;
  exposedAtMs: number;
}

/**
 * Competitive matches may ONLY serve approved questions within their validity window.
 * Prevents unverified AI drafts or stale time-sensitive facts from leaking into live play.
 */
export function isQuestionEligibleForCompetition(
  question: QuestionRecord,
  nowMs: number
): boolean {
  if (question.reviewStatus !== "approved") {
    return false;
  }
  if (question.options.length < 2) {
    return false;
  }
  if (question.correctIndex < 0 || question.correctIndex >= question.options.length) {
    return false;
  }
  if (question.validFrom !== undefined && nowMs < question.validFrom) {
    return false;
  }
  if (question.validUntil !== undefined && nowMs > question.validUntil) {
    return false;
  }
  return true;
}

/**
 * Normalize text and compute a stable fact fingerprint to aid duplicate / rewrite detection
 * across authored and AI-assisted question drafts.
 */
export function computeFactFingerprint(prompt: string, answerText: string): string {
  const norm = (s: string) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const material = `${norm(prompt)}::${norm(answerText)}`;
  return createHash("sha256").update(material).digest("hex").slice(0, 20);
}

export interface SelectQuestionsInput {
  bank: readonly QuestionRecord[];
  /** Exposed family IDs keyed by participant userId. */
  participantExposedFamilyIds: Record<string, ReadonlySet<string> | readonly string[]>;
  count: number;
  collections?: readonly string[];
  categories?: readonly string[];
  difficulty?: QuestionDifficulty;
  language?: string;
  seed: string;
  matchId: string;
  nowMs: number;
}

export interface SelectQuestionsResult {
  selected: QuestionRecord[];
  newExposures: QuestionExposureRecord[];
  shortage: number;
}

/**
 * Select deterministic, unseen questions for a match.
 * Excludes any `questionFamilyId` already seen by ANY participant (preventing rewritten
 * versions of the same underlying fact), enforces `approved` + date validity, and emits
 * durable exposure records for all participants.
 */
export function selectUnseenQuestionsForMatch(
  input: SelectQuestionsInput
): SelectQuestionsResult {
  if (!Number.isInteger(input.count) || input.count < 0) {
    throw new Error("count must be a non-negative integer");
  }

  const exposedFamilies = new Set<string>();
  const participantIds = Object.keys(input.participantExposedFamilyIds);
  for (const uid of participantIds) {
    const raw = input.participantExposedFamilyIds[uid];
    for (const fam of raw) {
      exposedFamilies.add(fam);
    }
  }

  const collectionFilter =
    input.collections && input.collections.length > 0 ? new Set(input.collections) : null;
  const categoryFilter =
    input.categories && input.categories.length > 0 ? new Set(input.categories) : null;
  const targetLang = input.language?.toLowerCase() ?? null;

  const eligible = input.bank.filter((q) => {
    if (!isQuestionEligibleForCompetition(q, input.nowMs)) return false;
    if (exposedFamilies.has(q.questionFamilyId)) return false;
    if (targetLang && q.language.toLowerCase() !== targetLang) return false;
    if (input.difficulty && q.difficulty !== input.difficulty) return false;
    if (categoryFilter && !categoryFilter.has(q.category)) return false;
    if (collectionFilter && !q.collections.some((c) => collectionFilter.has(c))) {
      return false;
    }
    return true;
  });

  // Sort deterministically via cryptographic digest keyed by seed + matchId + question id,
  // avoiding Math.random() and keeping duplicate families out within the same match.
  const ranked = eligible
    .map((q) => ({
      q,
      sortKey: createHash("sha256")
        .update(`${input.seed}|${input.matchId}|${q.id}`)
        .digest("hex"),
    }))
    .sort((a, b) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0));

  const selected: QuestionRecord[] = [];
  const chosenFamilies = new Set<string>();

  for (const item of ranked) {
    if (selected.length >= input.count) break;
    if (chosenFamilies.has(item.q.questionFamilyId)) continue;
    chosenFamilies.add(item.q.questionFamilyId);
    selected.push(item.q);
  }

  const newExposures: QuestionExposureRecord[] = [];
  for (const q of selected) {
    for (const userId of participantIds) {
      newExposures.push({
        userId,
        questionFamilyId: q.questionFamilyId,
        questionId: q.id,
        matchId: input.matchId,
        exposedAtMs: input.nowMs,
      });
    }
  }

  return {
    selected,
    newExposures,
    shortage: Math.max(0, input.count - selected.length),
  };
}
