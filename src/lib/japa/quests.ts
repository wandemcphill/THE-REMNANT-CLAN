/**
 * JAPA quest reward claims.
 * Quest progress is observed by the world in the browser, but the soft rewards (Favor, career
 * standing, civic standing) are granted by the TRC server, once per claim, from the quest
 * catalogue. Soft ledgers only: never TRC Coin or wallets.
 */

import type { ConsequencesState } from '@/lib/japa/phase8/types';
import type { IdentityState } from '@/lib/japa/phase3/types';
import type { SharedSocialState } from '@/lib/japa/phase6/types';

export const QUEST_CLAIMS_SCHEMA = 'japa.quests.claims.v1' as const;

export type QuestClaimKind = 'complete' | 'decision';

export interface QuestClaimRequest {
  questId: string;
  /** `complete`: the quest finished on a normal step. `decision`: the member resolved a decision step. */
  kind: QuestClaimKind;
  choiceId?: string;
}

export interface QuestRewardAmounts {
  favor: number;
  standing: number;
  civic: number;
}

export interface QuestClaimRecord extends QuestRewardAmounts {
  claimId: string;
  questId: string;
  kind: QuestClaimKind;
  choiceId?: string;
  atIso: string;
}

export interface QuestClaimsState {
  schema: typeof QUEST_CLAIMS_SCHEMA;
  revision: number;
  characterId: string;
  claims: Record<string, QuestClaimRecord>;
  totals: QuestRewardAmounts;
  lastUpdatedAtIso: string;
}

export type QuestClaimRejectCode = 'invalid_request' | 'unknown_quest' | 'wrong_kind' | 'unknown_choice';

export interface QuestClaimResult {
  ok: boolean;
  alreadyClaimed: boolean;
  rejectCode?: QuestClaimRejectCode;
  message: string;
  /** What this call added. All zero when the claim was a repeat or was rejected. */
  applied: QuestRewardAmounts;
  /** Fresh server state for the three phases a reward can touch. */
  states?: {
    identity: IdentityState;
    shared: SharedSocialState;
    consequences: ConsequencesState;
  };
}

export interface JapaQuestHostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  claimQuestReward(req: QuestClaimRequest): Promise<QuestClaimResult>;
}
