import {
  CHASE_QUESTION_SEED_PACK,
  type ChaseDifficulty,
  type ChaseQuestionItem,
} from "@/lib/games/chase-question-seed";
import {
  DEFAULT_CHASE_RULES,
  type ChaseRulesConfig,
} from "@/lib/games/chase";

export interface ChaseRuntimeConfigResult {
  enabled: boolean;
  rules: Partial<ChaseRulesConfig>;
  bank: ChaseQuestionItem[];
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

  return {
    id,
    familyId:
      typeof row.family_id === "string" && row.family_id.trim()
        ? row.family_id.trim()
        : `db-${id}`,
    category:
      typeof row.category === "string" && row.category.trim() ? row.category.trim() : "General",
    difficulty: normalizeDifficulty(row.difficulty),
    prompt,
    options,
    correctOptionId,
    explanation: typeof row.explanation === "string" ? row.explanation : "",
    language: typeof row.language === "string" && row.language.trim() ? row.language.trim() : "English",
    source: typeof row.source === "string" && row.source.trim() ? row.source.trim() : "trc_curated",
    provenance:
      typeof row.provenance === "string" && row.provenance.trim()
        ? row.provenance.trim()
        : "admin_curated",
  };
}

/**
 * Loads authoritative CHASE config and approved question bank from PostgreSQL when available,
 * falling back seamlessly to `DEFAULT_CHASE_RULES` and `CHASE_QUESTION_SEED_PACK` if the
 * runtime environment has no DB client or fewer approved DB questions than required.
 */
export async function loadChaseRuntimeConfigAndBank(
  db: DbLike | null | undefined,
): Promise<ChaseRuntimeConfigResult> {
  if (!db) {
    return {
      enabled: true,
      rules: DEFAULT_CHASE_RULES,
      bank: [...CHASE_QUESTION_SEED_PACK],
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
          "id, prompt, category, difficulty, options_canonical, correct_option_id, explanation, language, source, review_status",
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
        .filter((item): item is ChaseQuestionItem => item !== null);
    }
  } catch {
    // Graceful fallback when running in partial/unit-test DB stubs
  }

  const perStage = rules.questionsPerPlayerPerStage ?? DEFAULT_CHASE_RULES.questionsPerPlayerPerStage;
  const minNeeded4P = 9 * perStage;
  let bank: ChaseQuestionItem[] = dbQuestions;
  if (bank.length < minNeeded4P) {
    const seenIds = new Set(bank.map((q) => q.id));
    bank = [...bank, ...CHASE_QUESTION_SEED_PACK.filter((q) => !seenIds.has(q.id))];
  }

  return { enabled, rules, bank };
}
