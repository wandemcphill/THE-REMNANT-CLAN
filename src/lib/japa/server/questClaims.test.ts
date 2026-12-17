import { describe, expect, it } from 'vitest';
import type { QuestClaimRequest } from '@/lib/japa/quests';
import { applyQuestClaim, computeQuestReward, createInitialQuestClaimsState } from './questClaims';

const AUDIT: QuestClaimRequest = { questId: 'trc_lagos_ekobrief', kind: 'decision', choiceId: 'transparent_audit' };

describe('JAPA quest claims', () => {
  it('takes the reward from the catalogue: base reward plus the chosen option', () => {
    const reward = computeQuestReward(AUDIT);
    expect(reward).toEqual({ ok: true, amounts: { favor: 14, standing: 8, civic: 5 } });
  });

  it('ignores any amounts the client tries to send', () => {
    const cheating = { ...AUDIT, favor: 99999, standing: 99999, civic: 99999 } as QuestClaimRequest;
    expect(computeQuestReward(cheating)).toEqual({ ok: true, amounts: { favor: 14, standing: 8, civic: 5 } });
  });

  it('pays each claim once', () => {
    const first = applyQuestClaim(createInitialQuestClaimsState('char_1'), AUDIT);
    expect(first.ok).toBe(true);
    expect(first.state.totals).toEqual({ favor: 14, standing: 8, civic: 5 });
    expect(first.state.revision).toBe(2);

    const again = applyQuestClaim(first.state, AUDIT);
    expect(again.ok).toBe(false);
    expect(again.alreadyClaimed).toBe(true);
    expect(again.applied).toEqual({ favor: 0, standing: 0, civic: 0 });
    expect(again.state).toBe(first.state);
  });

  it('does not let a different choice on the same quest pay a second time', () => {
    const first = applyQuestClaim(createInitialQuestClaimsState('char_1'), AUDIT);
    const other = applyQuestClaim(first.state, { ...AUDIT, choiceId: 'quiet_mediator' });
    expect(other.alreadyClaimed).toBe(true);
    expect(other.state.totals.favor).toBe(14);
  });

  it('rejects unknown quests, unknown choices and the wrong claim kind', () => {
    expect(computeQuestReward({ questId: 'nope', kind: 'complete' })).toMatchObject({ ok: false, rejectCode: 'unknown_quest' });
    expect(computeQuestReward({ ...AUDIT, choiceId: 'invented' })).toMatchObject({ ok: false, rejectCode: 'unknown_choice' });
    expect(computeQuestReward({ questId: 'trc_lagos_ekobrief', kind: 'complete' })).toMatchObject({
      ok: false,
      rejectCode: 'wrong_kind',
    });
    const state = createInitialQuestClaimsState('char_1');
    const rejected = applyQuestClaim(state, { questId: 'nope', kind: 'complete' });
    expect(rejected.ok).toBe(false);
    expect(rejected.state).toBe(state);
  });
});