import { getQuestDefinition } from '@/games/japa/studio/sim/questDispatch';
import type { ConsequencesState } from '@/lib/japa/phase8/types';
import type { IdentityState } from '@/lib/japa/phase3/types';
import type { SharedSocialState } from '@/lib/japa/phase6/types';
import {
  QUEST_CLAIMS_SCHEMA,
  type QuestClaimRecord,
  type QuestClaimRejectCode,
  type QuestClaimRequest,
  type QuestClaimsState,
  type QuestRewardAmounts,
} from '@/lib/japa/quests';

export function createInitialQuestClaimsState(characterId: string, nowIso = new Date().toISOString()): QuestClaimsState {
  return {
    schema: QUEST_CLAIMS_SCHEMA,
    revision: 1,
    characterId,
    claims: {},
    totals: { favor: 0, standing: 0, civic: 0 },
    lastUpdatedAtIso: nowIso,
  };
}

const ZERO: QuestRewardAmounts = { favor: 0, standing: 0, civic: 0 };

function positive(n: number | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

export type QuestRewardOutcome =
  | { ok: true; amounts: QuestRewardAmounts }
  | { ok: false; rejectCode: QuestClaimRejectCode; message: string };

/** The reward a claim is worth, taken from the quest catalogue and never from the request. */
export function computeQuestReward(req: QuestClaimRequest): QuestRewardOutcome {
  const def = typeof req.questId === 'string' ? getQuestDefinition(req.questId) : undefined;
  if (!def) return { ok: false, rejectCode: 'unknown_quest', message: 'That quest is not part of JAPA.' };

  const lastIndex = def.steps.length - 1;
  const lastIsDecision = def.steps[lastIndex]?.kind === 'decision';

  if (req.kind === 'complete') {
    if (lastIsDecision) {
      return { ok: false, rejectCode: 'wrong_kind', message: 'This quest finishes on a decision.' };
    }
    return {
      ok: true,
      amounts: { favor: positive(def.baseFavorReward), standing: positive(def.baseStandingReward), civic: 0 },
    };
  }

  if (req.kind === 'decision') {
    const stepIndex = def.steps.findIndex((s) => s.decisionOptions?.some((o) => o.choiceId === req.choiceId));
    const choice = stepIndex >= 0 ? def.steps[stepIndex].decisionOptions?.find((o) => o.choiceId === req.choiceId) : undefined;
    if (!choice) return { ok: false, rejectCode: 'unknown_choice', message: 'That choice is not part of this quest.' };
    const finishes = stepIndex === lastIndex;
    return {
      ok: true,
      amounts: {
        favor: (finishes ? positive(def.baseFavorReward) : 0) + positive(choice.favorDelta),
        standing: (finishes ? positive(def.baseStandingReward) : 0) + positive(choice.standingDelta),
        civic: positive(choice.civicDelta),
      },
    };
  }

  return { ok: false, rejectCode: 'invalid_request', message: 'Unknown claim type.' };
}

export interface QuestClaimReduction {
  ok: boolean;
  state: QuestClaimsState;
  alreadyClaimed: boolean;
  rejectCode?: QuestClaimRejectCode;
  message: string;
  applied: QuestRewardAmounts;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

/** Records a claim once. Repeats and invalid claims return ok:false and never change the state. */
export function applyQuestClaim(state: QuestClaimsState, req: QuestClaimRequest): QuestClaimReduction {
  const base = { authorityMode: 'trc_authoritative' as const, applied: ZERO };
  const reward = computeQuestReward(req);
  if (!reward.ok) {
    return { ...base, ok: false, state, alreadyClaimed: false, rejectCode: reward.rejectCode, message: reward.message };
  }

  const claimId = req.kind === 'decision' ? `${req.questId}:decision` : `${req.questId}:complete`;
  if (state.claims[claimId]) {
    return { ...base, ok: false, state, alreadyClaimed: true, message: 'Reward already claimed.' };
  }

  const nowIso = new Date().toISOString();
  const record: QuestClaimRecord = {
    claimId,
    questId: req.questId,
    kind: req.kind,
    ...(req.kind === 'decision' ? { choiceId: req.choiceId } : {}),
    ...reward.amounts,
    atIso: nowIso,
  };
  return {
    ...base,
    ok: true,
    alreadyClaimed: false,
    applied: reward.amounts,
    message: 'Reward granted.',
    state: {
      ...state,
      revision: state.revision + 1,
      claims: { ...state.claims, [claimId]: record },
      totals: {
        favor: state.totals.favor + reward.amounts.favor,
        standing: state.totals.standing + reward.amounts.standing,
        civic: state.totals.civic + reward.amounts.civic,
      },
      lastUpdatedAtIso: nowIso,
    },
  };
}

// ---- Soft reward patches for the phases a claim can touch ---------------------------------

export function addFavor(state: SharedSocialState, favor: number): SharedSocialState {
  if (favor <= 0) return state;
  return {
    ...state,
    revision: state.revision + 1,
    favorBalance: state.favorBalance + favor,
    favorEarnedTotal: state.favorEarnedTotal + favor,
  };
}

export function addCareerStanding(state: IdentityState, standing: number): IdentityState {
  if (standing <= 0) return state;
  return {
    ...state,
    revision: state.revision + 1,
    employment: {
      ...state.employment,
      careerStanding: Math.min(100, state.employment.careerStanding + standing),
    },
  };
}

export function addCivicStanding(state: ConsequencesState, civic: number): ConsequencesState {
  if (civic <= 0) return state;
  return {
    ...state,
    revision: state.revision + 1,
    civicStanding: Math.min(100, state.civicStanding + civic),
  };
}
