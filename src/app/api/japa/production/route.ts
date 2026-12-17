import { PHASE9_SPEC } from '@/lib/japa/server/phaseAuthority';
import { recordFeedbackReport } from '@/lib/japa/server/feedback';
import { createPhaseRoutes } from '@/lib/japa/server/phaseRoute';

// Accepted in-game feedback is also copied into the staff inbox (`japa_feedback_reports`).
const routes = createPhaseRoutes(PHASE9_SPEC, {
  async afterApply({ session, body, result }) {
    const request = (body ?? {}) as Record<string, unknown>;
    if (request.actionType !== 'submit_feedback' || !result.ok) return;
    await recordFeedbackReport(session.svc, {
      playerId: session.playerId,
      characterId: session.characterId,
      idempotencyKey: request.idempotencyKey,
      cityId: request.cityId ?? session.cityId,
      feedbackPayload: request.feedbackPayload,
    });
  },
});

export const GET = routes.GET;
export const POST = routes.POST;