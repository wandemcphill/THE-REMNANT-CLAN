import type { QuestClaimRequest, QuestClaimResult } from '@/lib/japa/quests';
import {
  PHASE3_SPEC,
  PHASE6_SPEC,
  PHASE8_SPEC,
  QUEST_SPEC,
  PhaseAuthorityError,
  applyPhaseAction,
  loadPhaseState,
  patchPhaseState,
  type PhaseAuthorityStore,
} from './phaseAuthority';
import { addCareerStanding, addCivicStanding, addFavor } from './questClaims';

/**
 * Grants a quest reward once. The claim is recorded first, then the soft ledgers are updated,
 * so a retry can never pay out twice. Rewards come from the catalogue, never from the request.
 */
export async function claimQuestReward(store: PhaseAuthorityStore, rawRequest: unknown): Promise<QuestClaimResult> {
  if (typeof rawRequest !== 'object' || rawRequest === null) {
    throw new PhaseAuthorityError('INVALID_REQUEST', 'Missing claim');
  }
  const body = rawRequest as Partial<QuestClaimRequest>;
  const request: QuestClaimRequest = {
    questId: typeof body.questId === 'string' ? body.questId.slice(0, 80) : '',
    kind: body.kind === 'decision' ? 'decision' : 'complete',
    ...(typeof body.choiceId === 'string' ? { choiceId: body.choiceId.slice(0, 80) } : {}),
  };

  const claim = await applyPhaseAction(QUEST_SPEC, store, { ...request, actionType: 'claim_quest_reward' });

  if (claim.ok) {
    const { favor, standing, civic } = claim.applied;
    await patchPhaseState(PHASE6_SPEC, store, (s) => addFavor(s, favor));
    await patchPhaseState(PHASE3_SPEC, store, (s) => addCareerStanding(s, standing));
    await patchPhaseState(PHASE8_SPEC, store, (s) => addCivicStanding(s, civic));
  }

  const [identity, shared, consequences] = await Promise.all([
    loadPhaseState(PHASE3_SPEC, store),
    loadPhaseState(PHASE6_SPEC, store),
    loadPhaseState(PHASE8_SPEC, store),
  ]);

  return {
    ok: claim.ok || claim.alreadyClaimed,
    alreadyClaimed: claim.alreadyClaimed,
    ...(claim.rejectCode ? { rejectCode: claim.rejectCode } : {}),
    message: claim.message,
    applied: claim.applied,
    states: { identity, shared, consequences },
  };
}
