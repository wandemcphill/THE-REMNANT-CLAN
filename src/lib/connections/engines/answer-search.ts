/**
 * Hard filters on questionnaire answers. Someone who has not answered is never a match.
 * The stored answer is used only to decide inclusion. It is not copied onto the search result.
 */
import { fail } from "../settings";
import type { QuestionRow } from "../types";

export interface AnswerSearch {
  questionId: string;
  /** Choice and yes/no answers. A candidate matches when they share at least one. */
  values?: string[];
  /** Free text. A candidate matches when their answer contains any term of 2+ characters. */
  contains?: string;
  min?: number;
  max?: number;
}

const CHOICE = new Set(["single_choice", "multiple_choice", "a_or_b"]);
const TEXT = new Set(["short_text", "long_text"]);
const NUMBER = new Set(["numeric", "rating_scale"]);

function strings(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === "string").map((s) => s.trim()).filter(Boolean))];
}

function finite(v: unknown, label: string): number | undefined {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return fail(400, "invalid_filters", `Invalid ${label}`);
  return n;
}

/** Drops empty rows. Rejects unknown questions, options that are not on the question, and more than 8 filters. */
export function parseAnswerSearches(raw: unknown, questions: readonly QuestionRow[]): AnswerSearch[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return fail(400, "invalid_filters", "Answer filters must be a list");
  if (raw.length > 8) return fail(400, "invalid_filters", "You can filter on up to 8 answers");
  const bank = new Map(questions.map((q) => [q.id, q]));
  const seen = new Set<string>();
  const out: AnswerSearch[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return fail(400, "invalid_filters", "Invalid answer filter");
    const r = item as Record<string, unknown>;
    const id = typeof r.questionId === "string" ? r.questionId : "";
    const q = bank.get(id);
    if (!q) return fail(400, "invalid_filters", "Unknown question");
    if (seen.has(id)) return fail(400, "invalid_filters", "Each question can be used once");
    seen.add(id);
    const search = one(q, r);
    if (search) out.push(search);
  }
  return out;
}

function one(q: QuestionRow, r: Record<string, unknown>): AnswerSearch | null {
  if (TEXT.has(q.type)) {
    const contains = typeof r.contains === "string" ? r.contains.trim() : "";
    if (!contains) return null;
    if (contains.length < 2 || contains.length > 80) return fail(400, "invalid_filters", `Type between 2 and 80 characters for "${q.prompt}"`);
    return { questionId: q.id, contains };
  }
  if (NUMBER.has(q.type)) {
    const min = finite(r.min, "minimum");
    const max = finite(r.max, "maximum");
    if (min == null && max == null) return null;
    const lo = q.minValue ?? Number.NEGATIVE_INFINITY;
    const hi = q.maxValue ?? Number.POSITIVE_INFINITY;
    if ((min != null && (min < lo || min > hi)) || (max != null && (max < lo || max > hi)) || (min != null && max != null && min > max)) {
      return fail(400, "invalid_filters", `That range does not fit "${q.prompt}"`);
    }
    return { questionId: q.id, min, max };
  }
  const values = strings(r.values);
  if (values.length === 0) return null;
  if (q.type === "yes_no") {
    if (values.length !== 1 || (values[0] !== "yes" && values[0] !== "no")) return fail(400, "invalid_filters", `Choose yes or no for "${q.prompt}"`);
    return { questionId: q.id, values };
  }
  if (!CHOICE.has(q.type)) return fail(400, "invalid_filters", `That question cannot be searched`);
  if (values.some((v) => !q.options.includes(v))) return fail(400, "invalid_filters", `Choose one of the listed answers for "${q.prompt}"`);
  return { questionId: q.id, values };
}

const fold = (v: unknown) => String(v).trim().toLowerCase();

/** True only when the member disclosed an answer and it satisfies the filter. */
export function answerSatisfies(q: QuestionRow, stored: unknown, search: AnswerSearch): boolean {
  if (stored == null || stored === "" || (Array.isArray(stored) && stored.length === 0)) return false;
  if (TEXT.has(q.type)) {
    const hay = fold(stored);
    const terms = (search.contains ?? "").split(",").map((t) => t.trim().toLowerCase()).filter((t) => t.length >= 2);
    return terms.some((t) => hay.includes(t));
  }
  if (NUMBER.has(q.type)) {
    const n = Number(stored);
    if (!Number.isFinite(n)) return false;
    if (search.min != null && n < search.min) return false;
    if (search.max != null && n > search.max) return false;
    return true;
  }
  if (q.type === "yes_no") {
    const yes = stored === true || fold(stored) === "yes";
    return search.values?.[0] === "yes" ? yes : stored === false || fold(stored) === "no";
  }
  const wanted = new Set((search.values ?? []).map(fold));
  const have = Array.isArray(stored) ? stored.map(fold) : [fold(stored)];
  return have.some((v) => wanted.has(v));
}
