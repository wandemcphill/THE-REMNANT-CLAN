import type {
  CanonicalPackQuestion,
  QuizPackDifficulty,
  QuizPackId,
} from "@/lib/quiz-packs/types";

/**
 * Fast, deterministic 32-bit FNV-1a hash suitable for both Node and edge runtimes
 * without requiring async SubtleCrypto or Node-only imports in shared utilities.
 */
export function hashString32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic PRNG (Mulberry32) returning floats in [0, 1). */
export function createSeededRng(seed: number | string): () => number {
  let a = typeof seed === "string" ? hashString32(seed) : seed >>> 0;
  if (a === 0) a = 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick `count` distinct indices in [0, max) using Fisher-Yates partial shuffle. */
export function pickDistinctIndices(
  max: number,
  count: number,
  rng: () => number,
  exclude?: ReadonlySet<number>,
): number[] {
  const result: number[] = [];
  const chosen = new Set<number>(exclude ?? []);
  const available = max - chosen.size;
  const target = Math.min(count, Math.max(0, available));
  if (target <= 0) return result;

  if (target * 4 >= max) {
    const pool: number[] = [];
    for (let i = 0; i < max; i += 1) {
      if (!chosen.has(i)) pool.push(i);
    }
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, target);
  }

  let guard = 0;
  while (result.length < target && guard < target * 40 + 100) {
    guard += 1;
    const candidate = Math.floor(rng() * max);
    if (!chosen.has(candidate)) {
      chosen.add(candidate);
      result.push(candidate);
    }
  }
  return result;
}

/**
 * Guarantees 4 unique, non-empty options and shuffles them deterministically
 * so the correct answer is evenly distributed across indices 0..3.
 */
export function buildShuffledOptions(
  correctAnswer: string,
  distractors: readonly string[],
  seed: string | number,
  fallbackPool: readonly string[] = [
    "None of the above",
    "Not determinable",
    "Zero",
    "Other",
  ],
): { options: [string, string, string, string]; correctIndex: 0 | 1 | 2 | 3 } {
  const cleanCorrect = correctAnswer.trim();
  const seen = new Set<string>([cleanCorrect.toLowerCase()]);
  const uniqueDistractors: string[] = [];

  for (const raw of distractors) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueDistractors.push(clean);
    if (uniqueDistractors.length === 3) break;
  }

  for (const fb of fallbackPool) {
    if (uniqueDistractors.length === 3) break;
    const clean = fb.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    uniqueDistractors.push(clean);
  }

  let pad = 1;
  while (uniqueDistractors.length < 3) {
    const candidate = `Option ${pad}`;
    pad += 1;
    if (!seen.has(candidate.toLowerCase())) {
      seen.add(candidate.toLowerCase());
      uniqueDistractors.push(candidate);
    }
  }

  const tagged = [
    { text: cleanCorrect, correct: true },
    { text: uniqueDistractors[0], correct: false },
    { text: uniqueDistractors[1], correct: false },
    { text: uniqueDistractors[2], correct: false },
  ];

  const rng = createSeededRng(seed);
  for (let i = tagged.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = tagged[i];
    tagged[i] = tagged[j];
    tagged[j] = tmp;
  }

  const correctIndex = tagged.findIndex((item) => item.correct) as 0 | 1 | 2 | 3;
  return {
    options: [
      tagged[0].text,
      tagged[1].text,
      tagged[2].text,
      tagged[3].text,
    ],
    correctIndex,
  };
}

/**
 * Creates plausible numeric distractors around an exact integer/decimal answer
 * (never negative when `nonNegative` is true, and never duplicating the answer).
 */
export function buildNumericDistractors(
  exactValue: number,
  seed: string | number,
  opts: {
    nonNegative?: boolean;
    decimals?: number;
    suffix?: string;
    prefix?: string;
    step?: number;
  } = {},
): string[] {
  const rng = createSeededRng(seed);
  const decimals = opts.decimals ?? 0;
  const prefix = opts.prefix ?? "";
  const suffix = opts.suffix ?? "";
  const format = (n: number) => {
    const rounded =
      decimals > 0 ? Number(n.toFixed(decimals)).toFixed(decimals) : String(Math.round(n));
    return `${prefix}${rounded}${suffix}`;
  };

  const baseStep =
    opts.step ??
    (decimals > 0
      ? Number((1 / 10 ** decimals).toFixed(decimals))
      : Math.max(1, Math.round(Math.abs(exactValue) * 0.08)));

  const offsets = [
    baseStep,
    -baseStep,
    baseStep * 2,
    -baseStep * 2,
    baseStep * 3,
    -baseStep * 3,
    Math.max(baseStep, 1) * 5,
    Math.max(baseStep, 1) * 10,
    1,
    -1,
    2,
    -2,
    5,
    10,
  ];

  // Deterministic shuffle of offsets
  for (let i = offsets.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = offsets[i];
    offsets[i] = offsets[j];
    offsets[j] = tmp;
  }

  const exactStr = format(exactValue);
  const seen = new Set<string>([exactStr]);
  const out: string[] = [];

  for (const delta of offsets) {
    const candidate = exactValue + delta;
    if (opts.nonNegative && candidate < 0) continue;
    const str = format(candidate);
    if (!seen.has(str)) {
      seen.add(str);
      out.push(str);
      if (out.length === 3) break;
    }
  }

  let bump = 1;
  while (out.length < 3) {
    const candidate = exactValue + bump * Math.max(baseStep, 1);
    bump += 1;
    const str = format(candidate);
    if (!seen.has(str)) {
      seen.add(str);
      out.push(str);
    }
  }
  return out;
}

export function makePackQuestion(input: {
  packId: QuizPackId;
  index: number;
  familyKey: string;
  subcategory: string;
  difficulty: QuizPackDifficulty;
  prompt: string;
  correctAnswer: string;
  distractors: readonly string[];
  explanation: string;
  source?: string;
}): CanonicalPackQuestion {
  const id = `qpk:${input.packId}:${input.index}`;
  const famHash = hashString32(`${input.packId}:${input.familyKey}`).toString(16).padStart(8, "0");
  const { options, correctIndex } = buildShuffledOptions(
    input.correctAnswer,
    input.distractors,
    `${id}:opts`,
  );
  return {
    id,
    questionFamilyId: `qfam-${input.packId}-${famHash}`,
    packId: input.packId,
    category: input.packId,
    subcategory: input.subcategory,
    difficulty: input.difficulty,
    prompt: input.prompt,
    options,
    correctIndex,
    explanation: input.explanation,
    source: input.source ?? "TRC Verified Knowledge Bank",
  };
}
