import { describe, expect, it } from 'vitest';
import type { CityId } from '@/games/japa/studio/contracts/types';
import { PHASE3_SPEC, PHASE6_SPEC, PHASE8_SPEC, loadPhaseState, type PhaseAuthorityStore, type PhaseKey } from './phaseAuthority';
import { claimQuestReward } from './questAuthority';

function memoryStore() {
  const blob: Record<string, unknown> = {};
  const store: PhaseAuthorityStore & { blob: Record<string, unknown> } = {
    init: { characterId: 'char_q_1', cityId: 'lagos' as CityId, ageYears: 30, displayName: 'Tester' },
    blob,
    async readBlob() {
      return structuredClone(blob);
    },
    async compareAndSwap(key: PhaseKey, prevRevision, next) {
      const current = (blob[key] as { revision?: number } | undefined)?.revision ?? null;
      if (current !== prevRevision) return false;
      blob[key] = structuredClone(next);
      return true;
    },
  };
  return store;
}

const CLAIM = { questId: 'trc_lagos_ekobrief', kind: 'decision', choiceId: 'transparent_audit' };

describe('claimQuestReward', () => {
  it('grants the reward into the three soft ledgers and returns fresh state', async () => {
    const store = memoryStore();
    const before = {
      shared: await loadPhaseState(PHASE6_SPEC, store),
      identity: await loadPhaseState(PHASE3_SPEC, store),
      consequences: await loadPhaseState(PHASE8_SPEC, store),
    };

    const result = await claimQuestReward(store, CLAIM);
    expect(result.ok).toBe(true);
    expect(result.applied).toEqual({ favor: 14, standing: 8, civic: 5 });
    expect(result.states!.shared.favorBalance).toBe(before.shared.favorBalance + 14);
    expect(result.states!.identity.employment.careerStanding).toBe(before.identity.employment.careerStanding + 8);
    expect(result.states!.consequences.civicStanding).toBe(before.consequences.civicStanding + 5);
  });

  it('pays only once, even when the same claim is sent again', async () => {
    const store = memoryStore();
    const first = await claimQuestReward(store, CLAIM);
    const second = await claimQuestReward(store, CLAIM);
    expect(second.alreadyClaimed).toBe(true);
    expect(second.applied).toEqual({ favor: 0, standing: 0, civic: 0 });
    expect(second.states!.shared.favorBalance).toBe(first.states!.shared.favorBalance);
  });

  it('pays nothing for a claim the catalogue does not recognise', async () => {
    const store = memoryStore();
    const result = await claimQuestReward(store, { questId: 'made_up', kind: 'complete' });
    expect(result.ok).toBe(false);
    expect(result.rejectCode).toBe('unknown_quest');
    expect(result.applied).toEqual({ favor: 0, standing: 0, civic: 0 });
  });
});