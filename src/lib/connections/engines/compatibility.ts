/**
 * Questionnaire compatibility: explicit, weighted, rule-based. Never a black-box percentage.
 *  - Only questions BOTH members answered (and that apply to the pillar) are compared.
 *  - Dealbreakers are enforced before ranking: a flagged question the other member answered differently excludes them.
 *  - Explanations only ever quote answers that are IDENTICAL for both members (nothing private leaks).
 */
import { COMPAT_DISCLAIMER, type AnswerRow, type CompatibilityExplanation, type Dimension, type Dimensional, type MemberFacts, type Pillar, type QuestionRow } from "../types";

const DIM_LABEL: Record<Dimension, string> = { values: "Values", lifestyle: "Lifestyle", faith: "Faith", goals: "Goals", other: "Other" };
export const RADAR_DIMENSIONS: Dimension[] = ["values", "lifestyle", "faith", "goals"];

/** Pillar-specific weighting: separate matching logic for Love, Friends and Nikah. */
const PILLAR_DIM_MULT: Record<Pillar, Record<Dimension, number>> = {
  love: { values: 1.2, lifestyle: 1, faith: 1, goals: 1.3, other: 0.5 },
  friends: { values: 1, lifestyle: 1.6, faith: 0.6, goals: 0.4, other: 0.5 },
  nikah: { values: 1.2, lifestyle: 0.8, faith: 1.7, goals: 1.5, other: 0.4 },
};

const norm = (v: unknown): unknown => (typeof v === "string" ? v.trim().toLowerCase() : v);

function toList(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(norm(x))) : v == null ? [] : [String(norm(v))];
}

/** 0..1 similarity, or null when the answers are not comparable (free text). */
export function similarity(q: QuestionRow, a: unknown, b: unknown): number | null {
  switch (q.type) {
    case "single_choice": case "a_or_b": case "yes_no":
      return norm(a) === norm(b) || String(norm(a)) === String(norm(b)) ? 1 : 0;
    case "multiple_choice": {
      const x = new Set(toList(a));
      const y = new Set(toList(b));
      if (x.size === 0 && y.size === 0) return null;
      const inter = [...x].filter((i) => y.has(i)).length;
      const union = new Set([...x, ...y]).size;
      return union === 0 ? null : inter / union;
    }
    case "rating_scale": case "numeric": {
      const lo = q.minValue ?? 1;
      const hi = q.maxValue ?? 5;
      const na = Number(a);
      const nb = Number(b);
      if (!Number.isFinite(na) || !Number.isFinite(nb) || hi <= lo) return null;
      return Math.max(0, 1 - Math.abs(na - nb) / (hi - lo));
    }
    default:
      return null;
  }
}

const answerMap = (m: MemberFacts) => m.answers;

/** Dealbreaker conflicts in either direction. Returns the prompts (never the other member's answers). */
export function dealbreakerConflicts(a: MemberFacts, b: MemberFacts, pillar: Pillar, questions: readonly QuestionRow[]): string[] {
  const out: string[] = [];
  for (const q of questions) {
    if (!q.isActive || !q.pillars.includes(pillar) || !q.isDealbreakerCapable) continue;
    const x = answerMap(a)[q.id];
    const y = answerMap(b)[q.id];
    if (!x || !y) continue; // unanswered is never a dealbreaker hit
    if (!x.isDealbreaker && !y.isDealbreaker) continue;
    const s = similarity(q, x.value, y.value);
    if (s !== null && s < 0.5) out.push(q.prompt);
  }
  return out;
}

export function explainCompatibility(a: MemberFacts, b: MemberFacts, pillar: Pillar, questions: readonly QuestionRow[]): CompatibilityExplanation {
  const mult = PILLAR_DIM_MULT[pillar];
  const perDim = new Map<Dimension, { num: number; den: number; n: number }>();
  const highlights: { w: number; text: string }[] = [];
  const watchouts: { w: number; text: string }[] = [];
  let num = 0;
  let den = 0;
  let compared = 0;
  let shared = 0;

  for (const q of questions) {
    if (!q.isActive || !q.pillars.includes(pillar)) continue;
    const x = answerMap(a)[q.id];
    const y = answerMap(b)[q.id];
    if (!x || !y) continue;
    const s = similarity(q, x.value, y.value);
    if (s === null) continue;
    const w = q.weight * (mult[q.dimension] ?? 1);
    num += s * w; den += w; compared += 1;
    const d = perDim.get(q.dimension) ?? { num: 0, den: 0, n: 0 };
    d.num += s * w; d.den += w; d.n += 1;
    perDim.set(q.dimension, d);
    if (s >= 0.999) {
      shared += 1;
      highlights.push({ w, text: `You both answered "${toList(x.value).join(", ")}" — ${q.prompt}` });
    } else if (s < 0.5 && q.weight >= 3) {
      watchouts.push({ w, text: `Different answers on: ${q.prompt}` });
    }
  }

  const dimensions: Dimensional[] = RADAR_DIMENSIONS.map((dim) => {
    const d = perDim.get(dim);
    return { dimension: dim, label: DIM_LABEL[dim], scorePercent: d && d.den > 0 ? Math.round((d.num / d.den) * 100) : null, compared: d?.n ?? 0 };
  });

  return {
    pillar,
    scorePercent: den > 0 ? Math.round((num / den) * 100) : null,
    comparedQuestions: compared,
    sharedAnswers: shared,
    confidence: compared === 0 ? "none" : compared < 5 ? "low" : compared < 12 ? "moderate" : "high",
    dimensions,
    highlights: highlights.sort((p, q) => q.w - p.w).slice(0, 4).map((h) => h.text),
    watchouts: watchouts.sort((p, q) => q.w - p.w).slice(0, 3).map((h) => h.text),
    disclaimer: COMPAT_DISCLAIMER,
  };
}

export function answersToFacts(rows: readonly AnswerRow[]): Record<string, { value: unknown; isDealbreaker: boolean }> {
  const out: Record<string, { value: unknown; isDealbreaker: boolean }> = {};
  for (const r of rows) out[r.questionId] = { value: r.value, isDealbreaker: r.isDealbreaker };
  return out;
}
