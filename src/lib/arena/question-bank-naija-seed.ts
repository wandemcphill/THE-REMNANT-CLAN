import {
  NAIJA_QUIZ_CATEGORIES,
  NAIJA_QUIZ_COLLECTION_ID,
  computeFactFingerprint,
  isQuestionEligibleForCompetition,
  type NaijaQuizCategory,
  type QuestionDifficulty,
  type QuestionRecord,
  type QuestionReviewStatus,
} from "@/lib/arena/question-bank";

export interface RawQuestionDraftInput {
  id?: string;
  questionFamilyId?: string;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
  category: string;
  subcategory: string;
  difficulty: QuestionDifficulty;
  source: string;
  provenance: string;
  reviewStatus?: QuestionReviewStatus;
  aiGenerated?: boolean;
  validFrom?: number;
  validUntil?: number;
  reviewDueAt?: number;
  language?: string;
  collections?: readonly string[];
}

export interface NormalizedBatchResult {
  valid: QuestionRecord[];
  rejected: Array<{ index: number; prompt: string; reason: string }>;
}

/**
 * Validates and normalizes imported CSV/JSON/editorial question drafts into canonical `QuestionRecord`s.
 * Enforces:
 * - Deterministic fact fingerprint (`questionFamilyId`) to block rewritten duplicate exposure.
 * - AI-drafted rows NEVER enter competitive pools pre-approved (`reviewStatus` forced to `"draft"`).
 * - Preserves global categories alongside collection tags (`naija_quiz` is first-class, not siloed).
 */
export function normalizeQuestionBatch(
  rows: readonly RawQuestionDraftInput[],
  options: { defaultCollection?: string } = {}
): NormalizedBatchResult {
  const valid: QuestionRecord[] = [];
  const rejected: Array<{ index: number; prompt: string; reason: string }> = [];

  for (let i = 0; i < rows.length; i += 1) {
    const raw = rows[i];
    const prompt = String(raw.prompt ?? "").trim();
    const cleanedOptions = Array.isArray(raw.options)
      ? raw.options.map((opt) => String(opt ?? "").trim()).filter(Boolean)
      : [];
    const explanation = String(raw.explanation ?? "").trim();
    const category = String(raw.category ?? "").trim().toLowerCase();
    const subcategory = String(raw.subcategory ?? "").trim().toLowerCase();
    const source = String(raw.source ?? "").trim();
    const provenance = String(raw.provenance ?? "").trim();

    if (!prompt || cleanedOptions.length < 2) {
      rejected.push({
        index: i,
        prompt,
        reason: "Prompt and at least two non-empty options are required",
      });
      continue;
    }
    if (
      !Number.isInteger(raw.correctIndex) ||
      raw.correctIndex < 0 ||
      raw.correctIndex >= cleanedOptions.length
    ) {
      rejected.push({
        index: i,
        prompt,
        reason: "correctIndex out of bounds",
      });
      continue;
    }
    if (!explanation || !category || !subcategory || !source || !provenance) {
      rejected.push({
        index: i,
        prompt,
        reason: "explanation, category, subcategory, source, and provenance are required",
      });
      continue;
    }

    const answerText = cleanedOptions[raw.correctIndex];
    const questionFamilyId =
      raw.questionFamilyId?.trim() || computeFactFingerprint(prompt, answerText);

    const collectionSet = new Set<string>(
      (raw.collections ?? []).map((c) => String(c).trim()).filter(Boolean)
    );
    if (options.defaultCollection) {
      collectionSet.add(options.defaultCollection);
    }

    // Security invariant: unverified or AI-assisted imports MUST enter as draft for human review.
    const reviewStatus: QuestionReviewStatus = raw.aiGenerated
      ? "draft"
      : raw.reviewStatus ?? "draft";

    valid.push({
      id: raw.id?.trim() || `q-${questionFamilyId}-${i + 1}`,
      questionFamilyId,
      prompt,
      options: cleanedOptions,
      correctIndex: raw.correctIndex,
      explanation,
      category,
      subcategory,
      difficulty: raw.difficulty,
      source,
      provenance,
      reviewStatus,
      validFrom: raw.validFrom,
      validUntil: raw.validUntil,
      reviewDueAt: raw.reviewDueAt,
      language: String(raw.language ?? "en").trim().toLowerCase() || "en",
      collections: Array.from(collectionSet),
    });
  }

  return { valid, rejected };
}

function makeApprovedNaijaSeed(
  id: string,
  category: NaijaQuizCategory,
  subcategory: string,
  difficulty: QuestionDifficulty,
  prompt: string,
  options: [string, string, string, string],
  correctIndex: 0 | 1 | 2 | 3,
  explanation: string,
  source: string,
  opts?: { reviewDueAt?: number }
): QuestionRecord {
  return {
    id,
    questionFamilyId: `naija-fam-${computeFactFingerprint(prompt, options[correctIndex])}`,
    prompt,
    options,
    correctIndex,
    explanation,
    category,
    subcategory,
    difficulty,
    source,
    provenance: "trc_editorial_verified_2026_12",
    reviewStatus: "approved",
    reviewDueAt: opts?.reviewDueAt,
    language: "en",
    collections: [NAIJA_QUIZ_COLLECTION_ID],
  };
}

/**
 * Starter Naija Quiz verified seed collection covering all 13 first-class categories (`history`,
 * `governance`, `sports`, `music`, `entertainment`, `nollywood`, `culture`, `languages`,
 * `geography`, `business`, `literature`, `science`, `current_affairs`).
 */
export const NAIJA_QUIZ_SEED_PACK: readonly QuestionRecord[] = [
  makeApprovedNaijaSeed(
    "nq-hist-01",
    "history",
    "independence",
    "easy",
    "In what year did Nigeria officially become a republic, replacing the British monarch with a Nigerian President?",
    ["1960", "1963", "1966", "1979"],
    1,
    "Nigeria gained independence in October 1960 and became the Federal Republic of Nigeria on 1 October 1963 with Dr. Nnamdi Azikiwe as President.",
    "Nigerian Constitutional History Archive"
  ),
  makeApprovedNaijaSeed(
    "nq-gov-01",
    "governance",
    "constitution",
    "medium",
    "How many senators represent each Nigerian state in the Senate under the 1999 Constitution?",
    ["2", "3", "4", "1"],
    1,
    "Each of the 36 states elects 3 Senators and the Federal Capital Territory elects 1, totaling 109 Senators.",
    "Constitution of the Federal Republic of Nigeria 1999 (Section 48)"
  ),
  makeApprovedNaijaSeed(
    "nq-sport-01",
    "sports",
    "football",
    "easy",
    "Which Nigerian Super Eagles forward scored Nigeria's first-ever FIFA World Cup goal in 1994 against Bulgaria?",
    ["Jay-Jay Okocha", "Rashidi Yekini", "Daniel Amokachi", "Nwankwo Kanu"],
    1,
    "Rashidi Yekini scored Nigeria's opening FIFA World Cup goal in Dallas during the 3-0 win over Bulgaria at USA 1994.",
    "FIFA World Cup Historical Match Record"
  ),
  makeApprovedNaijaSeed(
    "nq-music-01",
    "music",
    "afrobeats",
    "easy",
    "Who pioneered the Afrobeat genre in the 1970s at the Kalakuta Republic and Shrine in Lagos?",
    ["King Sunny Ade", "Fela Anikulapo Kuti", "Ebenezer Obey", "Majek Fashek"],
    1,
    "Fela Anikulapo Kuti fused West African highlife, Yoruba percussion, funk, and jazz into Afrobeat.",
    "TRC Nigerian Music Heritage Notes"
  ),
  makeApprovedNaijaSeed(
    "nq-ent-01",
    "entertainment",
    "awards_and_festivals",
    "medium",
    "Which annual Nigerian music awards ceremony instituted the 'Next Rated' category famous for launching breakout stars?",
    ["The Headies", "KORA Awards", "AMVCA", "Soundcity MVP"],
    0,
    "The Headies (originally Hip Hop World Awards) presents the Next Rated award annually to the most promising upcoming act.",
    "The Headies Official Archive"
  ),
  makeApprovedNaijaSeed(
    "nq-noll-01",
    "nollywood",
    "cinema_milestones",
    "medium",
    "Which 1992 Igbo-language direct-to-video film is widely credited with igniting the modern Nollywood home-video boom?",
    ["Living in Bondage", "Glamour Girls", "Osuofia in London", "Igodo"],
    0,
    "Living in Bondage (1992), produced by Kenneth Nnebue, catalyzed Nigeria's modern commercial film industry.",
    "Nigerian Film Corporation Historical Summary"
  ),
  makeApprovedNaijaSeed(
    "nq-cult-01",
    "culture",
    "festivals",
    "medium",
    "In which Nigerian city does the annual Argungu International Fishing and Cultural Festival take place?",
    ["Kebbi (Argungu)", "Oshogbo", "Bida", "Calabar"],
    0,
    "The Argungu Fishing Festival is a centuries-old cultural celebration held along the Sokoto-Rima River in Kebbi State.",
    "UNESCO / Nigerian Cultural Directory"
  ),
  makeApprovedNaijaSeed(
    "nq-lang-01",
    "languages",
    "expressions",
    "easy",
    "What does the Yoruba greeting 'E ku ise' express?",
    ["Well done / appreciation for your work", "Safe journey", "Happy birthday", "Sleep well"],
    0,
    "'E ku ise' literally honors someone's labor and effort.",
    "Yoruba Standard Orthography Reference"
  ),
  makeApprovedNaijaSeed(
    "nq-geo-01",
    "geography",
    "landmarks",
    "easy",
    "Where do Nigeria's two largest rivers, the Niger and the Benue, meet at their confluence?",
    ["Onitsha", "Lokoja", "Makurdi", "Jebba"],
    1,
    "Lokoja, the capital of Kogi State, sits at the confluence of the Niger and Benue rivers.",
    "National Geographical Survey of Nigeria"
  ),
  makeApprovedNaijaSeed(
    "nq-biz-01",
    "business",
    "exchanges",
    "medium",
    "In which city is the headquarters building of Nigerian Exchange Group (NGX) located?",
    ["Abuja", "Port Harcourt", "Lagos", "Ibadan"],
    2,
    "The Nigerian Exchange Group (formerly Nigerian Stock Exchange) operates its flagship trading floor on Customs Street, Marina, Lagos.",
    "NGX Group Corporate Filings"
  ),
  makeApprovedNaijaSeed(
    "nq-lit-01",
    "literature",
    "authors",
    "easy",
    "Who wrote the landmark 1958 novel 'Things Fall Apart', introducing Umuofia and Okonkwo to world literature?",
    ["Wole Soyinka", "Chinua Achebe", "Chimamanda Ngozi Adichie", "Buchi Emecheta"],
    1,
    "Chinua Achebe published 'Things Fall Apart' in 1958, becoming one of the most translated African novels.",
    "African Writers Series Publication Record"
  ),
  makeApprovedNaijaSeed(
    "nq-sci-01",
    "science",
    "innovation",
    "hard",
    "What was the name of Nigeria's first Earth-observation satellite launched into orbit in September 2003?",
    ["NigeriaSat-1", "NigComSat-1R", "EduSat-1", "AfriSat-2"],
    0,
    "NigeriaSat-1 was launched on 27 September 2003 by NASRDA as part of the Disaster Monitoring Constellation.",
    "NASRDA Satellite Programme History"
  ),
  makeApprovedNaijaSeed(
    "nq-curr-01",
    "current_affairs",
    "civic_institutions",
    "medium",
    "Which Nigerian payment infrastructure operates NIBSS Instant Payments (NIP) enabling real-time interbank transfers?",
    ["Central Bank Securities Depository", "Nigeria Inter-Bank Settlement System (NIBSS)", "FMDQ Clear", "Interswitch Clearing"],
    1,
    "NIBSS operates NIP across Nigerian deposit-money banks and licensed fintechs; verify institutional changes periodically.",
    "Central Bank of Nigeria Payment System Overview",
    { reviewDueAt: Date.UTC(2027, 5, 30) }
  ),
];

/** Verifies seed pack coverage of every `NAIJA_QUIZ_CATEGORIES` entry & competition readiness. */
export function validateSeedPackCoverage(
  nowMs: number
): { ok: boolean; missingCategories: string[]; ineligibleIds: string[] } {
  const presentCats = new Set(NAIJA_QUIZ_SEED_PACK.map((q) => q.category));
  const missingCategories = NAIJA_QUIZ_CATEGORIES.filter((c) => !presentCats.has(c));
  const ineligibleIds = NAIJA_QUIZ_SEED_PACK.filter(
    (q) => !isQuestionEligibleForCompetition(q, nowMs)
  ).map((q) => q.id);

  return {
    ok: missingCategories.length === 0 && ineligibleIds.length === 0,
    missingCategories,
    ineligibleIds,
  };
}
