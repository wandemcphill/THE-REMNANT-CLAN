/** Compatibility questionnaire: public question list, validated answer saving, and first-run seeding of the bank. */
import { QUESTION_PROMPT_UPDATES, QUESTION_SEED } from "../data/questions";
import { fail } from "../settings";
import type { Pillar, QuestionRow } from "../types";
import type { ConnectionsStore } from "../store";
import type { Deps } from "./deps";
import { activeQuestions, requireViewer } from "./facts";
import { enqueueProfileEvent } from "./jobs";
import { refreshDerived } from "./profile";
import { oneOf } from "./util";

/**
 * Inserts seed questions that are missing.
 * On a question that already exists, appends seed options and pillars that are not there yet,
 * and applies a prompt change only when the stored wording is still the previous seed text.
 * Prompts an admin has rewritten, inactive flags, and options an admin removed are left as they are.
 */
export async function seedQuestionBank(store: ConnectionsStore, now: number): Promise<number> {
  const have = new Map((await store.select("questions", {})).map((q) => [q.id, q]));
  let n = 0;
  for (const [i, q] of QUESTION_SEED.entries()) {
    const existing = have.get(q.id);
    if (!existing) {
      await store.upsert("questions", {
        id: q.id, category: q.category, pillars: q.pillars, type: q.type, prompt: q.prompt, options: q.options ?? [],
        minValue: q.min ?? null, maxValue: q.max ?? null, weight: q.weight, dimension: q.dimension,
        isDealbreakerCapable: Boolean(q.dealbreaker), isOptional: true, isActive: true, sortOrder: (i + 1) * 10, updatedAt: now,
      }, ["id"]);
      n += 1;
      continue;
    }
    const options = [...existing.options];
    let changed = false;
    for (const opt of q.options ?? []) {
      if (!options.includes(opt)) { options.push(opt); changed = true; }
    }
    const pillars = [...existing.pillars];
    for (const pillar of q.pillars) {
      if (!pillars.includes(pillar)) { pillars.push(pillar); changed = true; }
    }
    const rename = QUESTION_PROMPT_UPDATES[q.id];
    const prompt = rename && existing.prompt === rename.from ? rename.to : existing.prompt;
    if (prompt !== existing.prompt) changed = true;
    if (!changed) continue;
    await store.update("questions", { id: q.id }, { options, pillars, prompt, updatedAt: now });
    n += 1;
  }
  return n;
}

export async function listQuestions(deps: Deps, pillar?: string) {
  const p = pillar ? oneOf<Pillar>(pillar, ["love", "friends", "nikah"], "pillar") : undefined;
  return (await activeQuestions(deps, p)).map((q) => ({
    id: q.id, category: q.category, pillars: q.pillars, type: q.type, prompt: q.prompt, options: q.options,
    min: q.minValue, max: q.maxValue, dimension: q.dimension, canBeDealbreaker: q.isDealbreakerCapable,
  }));
}

/** Throws a 400 (with the question id) for any value that does not fit the question. Returns the normalised value. */
export function normaliseAnswer(q: QuestionRow, v: unknown): unknown {
  const bad = () => fail(400, "invalid_answer", `Invalid answer for "${q.id}"`);
  switch (q.type) {
    case "single_choice": case "a_or_b":
      return typeof v === "string" && q.options.includes(v) ? v : bad();
    case "multiple_choice":
      return Array.isArray(v) && v.length > 0 && v.length <= q.options.length && v.every((x) => typeof x === "string" && q.options.includes(x)) ? [...new Set(v as string[])] : bad();
    case "yes_no":
      return typeof v === "boolean" ? v : v === "yes" ? true : v === "no" ? false : bad();
    case "rating_scale": case "numeric": {
      const n = Number(v);
      const lo = q.minValue ?? Number.NEGATIVE_INFINITY;
      const hi = q.maxValue ?? Number.POSITIVE_INFINITY;
      return Number.isFinite(n) && n >= lo && n <= hi ? n : bad();
    }
    case "short_text": return typeof v === "string" && v.trim().length > 0 && v.length <= 160 ? v.trim() : bad();
    case "long_text": return typeof v === "string" && v.trim().length > 0 && v.length <= 800 ? v.trim() : bad();
    default: return bad();
  }
}

export async function saveAnswers(deps: Deps, userId: string, input: unknown) {
  await requireViewer(deps, userId);
  if (!Array.isArray(input) || input.length === 0 || input.length > 80) return fail(400, "invalid_input", "Send between 1 and 80 answers");
  const bank = new Map((await activeQuestions(deps)).map((q) => [q.id, q]));
  const now = deps.now();
  const rows = input.map((raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const q = typeof r.questionId === "string" ? bank.get(r.questionId) : undefined;
    if (!q) return fail(400, "unknown_question", "Unknown question");
    if (r.value === null || r.value === undefined) return { q, remove: true as const };
    const dealbreaker = r.isDealbreaker === true;
    if (dealbreaker && !q.isDealbreakerCapable) return fail(400, "not_dealbreaker_capable", `"${q.id}" cannot be marked as a dealbreaker`);
    return { q, remove: false as const, value: normaliseAnswer(q, r.value), dealbreaker };
  });
  for (const r of rows) {
    if (r.remove) await deps.store.remove("answers", { userId, questionId: r.q.id });
    else await deps.store.upsert("answers", { userId, questionId: r.q.id, value: r.value, isDealbreaker: r.dealbreaker, updatedAt: now }, ["userId", "questionId"]);
  }
  const changed = await refreshDerived(deps, userId);
  if (changed) await enqueueProfileEvent(deps, userId, "profile_updated");
  return { saved: rows.length };
}

export async function myAnswers(deps: Deps, userId: string) {
  await requireViewer(deps, userId);
  return (await deps.store.select("answers", { userId })).map((a) => ({ questionId: a.questionId, value: a.value, isDealbreaker: a.isDealbreaker }));
}
