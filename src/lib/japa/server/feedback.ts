import type { SupabaseClient } from '@supabase/supabase-js';

export const FEEDBACK_CATEGORIES = ['bug', 'world_feel', 'accessibility', 'city_suggestion'] as const;
export type FeedbackReportCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = ['new', 'triaged', 'resolved', 'dismissed'] as const;
export type FeedbackReportStatus = (typeof FEEDBACK_STATUSES)[number];

export interface SanitizedFeedback {
  category: FeedbackReportCategory;
  summary: string;
}

/** Same limits as the Phase 9 reducer: four to 240 characters, whitespace collapsed. */
export function sanitizeFeedback(payload: unknown): SanitizedFeedback | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const { category, summary } = payload as { category?: unknown; summary?: unknown };
  if (typeof category !== 'string' || !(FEEDBACK_CATEGORIES as readonly string[]).includes(category)) return null;
  if (typeof summary !== 'string') return null;
  const clean = summary.replace(/\s+/g, ' ').trim().slice(0, 240);
  if (clean.length < 4) return null;
  return { category: category as FeedbackReportCategory, summary: clean };
}

/** Copies an accepted in-game feedback note into the staff inbox. A repeat of the same request is ignored. */
export async function recordFeedbackReport(
  svc: SupabaseClient,
  input: {
    playerId: string;
    characterId: string;
    idempotencyKey: unknown;
    cityId: unknown;
    feedbackPayload: unknown;
  },
): Promise<void> {
  const feedback = sanitizeFeedback(input.feedbackPayload);
  const key = typeof input.idempotencyKey === 'string' ? input.idempotencyKey.slice(0, 120) : '';
  if (!feedback || !key) return;

  const { error } = await svc.from('japa_feedback_reports').upsert(
    {
      player_id: input.playerId,
      character_id: input.characterId,
      idempotency_key: key,
      category: feedback.category,
      summary: feedback.summary,
      city_id: typeof input.cityId === 'string' ? input.cityId.slice(0, 40) : null,
    },
    { onConflict: 'player_id,idempotency_key', ignoreDuplicates: true },
  );
  if (error) console.error('[JAPA] could not record feedback report', error.message);
}
