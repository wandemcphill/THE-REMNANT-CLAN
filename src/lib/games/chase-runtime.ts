import {
  CHASE_QUESTION_SEED_PACK,
  type ChaseDifficulty,
  type ChaseQuestionItem,
} from "@/lib/games/chase-question-seed";
import {
  DEFAULT_CHASE_RULES,
  type ChaseRulesConfig,
} from "@/lib/games/chase";
import { isValidQuizPackId } from "@/lib/quiz-packs/catalog";
import { drawPackQuestions, toChaseQuestionItems } from "@/lib/quiz-packs/service";
import type { QuizPackDifficulty, QuizPackId } from "@/lib/quiz-packs/types";

export interface ChaseRuntimeConfigResult {
  enabled: boolean;
  rules: Partial<ChaseRulesConfig>;
  bank: ChaseQuestionItem[];
}

export interface LoadChaseRuntimeOptions {
  packId?: QuizPackId | "all_mixed" | string;
  difficulty?: QuizPackDifficulty | "mixed";
  targetPoolSize?: number;
  seed?: string;
}

type DbLike = {
  from: (table: string) => any;
};

function normalizeDifficulty(raw: unknown): ChaseDifficulty {
  if (raw === "easy" || raw === "medium" || raw === "hard") return raw;
  return "medium";
}

function mapQuestionRow(row: Record<string, unknown>): ChaseQuestionItem | null {
  const id = typeof row.id === "string" ? row.id.trim() : "";
  const prompt = typeof row.prompt === "string" ? row.prompt.trim() : "";
  const correctOptionId =
    typeof row.correct_option_id === "string" ? row.correct_option_id.trim() : "";
  const rawCanonical = Array.isArray(row.options_canonical)
    ? (row.options_canonical as Array<{ id?: unknown; label?: unknown }>)
    : null;

  if (!id || !prompt || !correctOptionId || !rawCanonical || rawCanonical.length < 2) {
    return null;
  }

  const options = rawCanonical
    .map((o) => ({
      id: typeof o?.id === "string" ? o.id.trim() : "",
      label: typeof o?.label === "string" ? o.label.trim() : "",
    }))
    .filter((o) => o.id.length > 0 && o.label.length > 0);

  if (options.length < 2 || !options.some((o) => o.id === correctOptionId)) {
    return null;
  }

  const rawFamily =
    typeof row.question_family_id === "string" && row.question_family_id.trim()
      ? row.question_family_id.trim()
      : typeof row.family_id === "string" && row.family_id.trim()
        ? row.family_id.trim()
        : `db-${id}`;

  return {
    id,
    familyId: rawFamily,
    category:
      typeof row.category === "string" && row.category.trim() ? row.category.trim() : "General",
    difficulty: normalizeDifficulty(row.difficulty),
    prompt,
    options,
    correctOptionId,
    explanation: typeof row.explanation === "string" ? row.explanation : "",
    language:
      typeof row.language === "string" && row.language.trim() ? row.language.trim() : "en",
    source:
      typeof row.source === "string" && row.source.trim() ? row.source.trim() : "trc_curated",
    provenance:
      typeof row.provenance === "string" && row.provenance.trim()
        ? row.provenance.trim()
        : "admin_curated",
  };
}

/**
 * Loads authoritative CHASE config and approved question bank from PostgreSQL when available,
 * enriching the pool with TRC's 559,500+ multi-field verified question engine so 4-player
 * matches and sudden-death tiebreakers never exhaust non-repeating questions.
 */
export async function loadChaseRuntimeConfigAndBank(
  db: DbLike | null | undefined,
  options: LoadChaseRuntimeOptions = {},
): Promise<ChaseRuntimeConfigResult> {
  const targetPool = Math.max(120, options.targetPoolSize ?? 140);
  const selectedPack =
    options.packId && isValidQuizPackId(options.packId) ? options.packId : null;
  const difficulty = options.difficulty ?? "mixed";
  const drawSeed = options.seed ?? `chase-rt:${Date.now()}:${Math.random().toString(36).slice(2)}`;

  const padWithMultiFieldPack = (baseBank: ChaseQuestionItem[]): ChaseQuestionItem[] => {
    const seenIds = new Set(baseBank.map((q) => q.id));
    const seenFamilies = new Set(baseBank.map((q) => q.familyId));
    const out = [...baseBank];

    if (out.length < targetPool) {
      const drawn = toChaseQuestionItems(
        drawPackQuestions({
          packIds: selectedPack ? [selectedPack] : undefined,
          count: Math.min(200, targetPool - out.length + 20),
          difficulty,
          seed: drawSeed,
          excludeFamilyIds: seenFamilies,
        }),
      );
      for (const item of drawn) {
        if (!seenIds.has(item.id) && !seenFamilies.has(item.familyId)) {
          seenIds.add(item.id);
          seenFamilies.add(item.familyId);
          out.push(item);
        }
        if (out.length >= targetPool) break;
      }
    }

    if (out.length < targetPool) {
      for (const seedItem of CHASE_QUESTION_SEED_PACK) {
        if (!seenIds.has(seedItem.id)) {
          seenIds.add(seedItem.id);
          out.push(seedItem);
        }
      }
    }
    return out;
  };

  if (!db) {
    if (selectedPack) {
      return {
        enabled: true,
        rules: DEFAULT_CHASE_RULES,
        bank: padWithMultiFieldPack([]),
      };
    }
    return {
      enabled: true,
      rules: DEFAULT_CHASE_RULES,
      bank: padWithMultiFieldPack([...CHASE_QUESTION_SEED_PACK]),
    };
  }

  let enabled = true;
  let rules: Partial<ChaseRulesConfig> = DEFAULT_CHASE_RULES;
  let dbQuestions: ChaseQuestionItem[] = [];

  try {
    const [{ data: cfg }, { data: rows }] = await Promise.all([
      db.from("trc_chase_config").select("*").eq("id", "default").maybeSingle(),
      db
        .from("trc_questions")
        .select(
          "id, question_family_id, prompt, category, difficulty, options_canonical, correct_option_id, explanation, language, source, provenance, review_status",
        )
        .eq("review_status", "approved")
        .not("correct_option_id", "is", null)
        .limit(250),
    ]);

    if (cfg && typeof cfg === "object") {
      const c = cfg as Record<string, unknown>;
      if (typeof c.is_game_enabled === "boolean") {
        enabled = c.is_game_enabled;
      }
      const normalCorrectPoints = Number(
        c.normal_correct_points ?? DEFAULT_CHASE_RULES.scoring.normalCorrectPoints,
      );
      const chaseMatchMultiplier = Number(
        c.chase_match_multiplier ?? DEFAULT_CHASE_RULES.scoring.chaseMatchMultiplier,
      );
      rules = {
        questionsPerPlayerPerStage: Number(
          c.questions_per_player_per_stage ?? DEFAULT_CHASE_RULES.questionsPerPlayerPerStage,
        ),
        hotSeatTimerMs: Number(c.hot_seat_timer_ms ?? DEFAULT_CHASE_RULES.hotSeatTimerMs),
        chaserTimerMs: Number(c.chaser_timer_ms ?? DEFAULT_CHASE_RULES.chaserTimerMs),
        revealHoldMs: Number(c.reveal_hold_ms ?? DEFAULT_CHASE_RULES.revealHoldMs),
        stageScoringPolicy:
          c.stage_scoring_policy === "cumulative" ? "cumulative" : "reset_per_stage",
        scoring: {
          normalCorrectPoints,
          chaseMatchMultiplier,
          chaseSuccessPoints: normalCorrectPoints * chaseMatchMultiplier,
          hotSeatCapturePenalty: Number(
            c.hot_seat_capture_penalty ?? DEFAULT_CHASE_RULES.scoring.hotSeatCapturePenalty,
          ),
          hotSeatMisdirectionBonus: Number(
            c.hot_seat_misdirection_bonus ??
              DEFAULT_CHASE_RULES.scoring.hotSeatMisdirectionBonus,
          ),
        },
      };
    }

    if (Array.isArray(rows)) {
      dbQuestions = rows
        .map((r) => mapQuestionRow(r as Record<string, unknown>))
        .filter((item): item is ChaseQuestionItem => item !== null)
        .filter((item) => {
          if (selectedPack && item.category !== selectedPack) return false;
          if (difficulty !== "mixed" && item.difficulty !== difficulty) return false;
          return true;
        });
    }
  } catch {
    // Graceful fallback when running in partial/unit-test DB stubs
  }

  return {
    enabled,
    rules,
    bank: padWithMultiFieldPack(dbQuestions),
  };
}
