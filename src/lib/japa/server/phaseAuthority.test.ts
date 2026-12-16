import { describe, expect, it } from 'vitest';
import type { CityId } from '@/games/japa/studio/contracts/types';
import { PHASE7_VENTURES_SCHEMA } from '@/lib/japa/phase7/types';
import { PHASE9_PRODUCTION_SCHEMA } from '@/lib/japa/phase9/types';
import {
  PHASE7_SPEC,
  PHASE9_SPEC,
  PhaseAuthorityError,
  applyPhaseAction,
  deriveVenturesContext,
  loadPhaseState,
  type PhaseAuthorityStore,
  type PhaseKey,
} from './phaseAuthority';

function memoryStore(initialBlob: Record<string, unknown> = {}) {
  const blob: Record<string, unknown> = { ...initialBlob };
  let failNextSwaps = 0;
  const store: PhaseAuthorityStore & { blob: Record<string, unknown>; failSwaps(n: number): void } = {
    characterId: 'char_db_1',
    cityId: 'lagos' as CityId,
    blob,
    failSwaps(n) {
      failNextSwaps = n;
    },
    async readBlob() {
      return structuredClone(blob);
    },
    async compareAndSwap(key: PhaseKey, prevRevision, next) {
      if (failNextSwaps > 0) {
        failNextSwaps -= 1;
        return false;
      }
      const current = (blob[key] as { revision?: number } | undefined)?.revision ?? null;
      if (current !== prevRevision) return false;
      blob[key] = structuredClone(next);
      return true;
    },
  };
  return store;
}

function ventureRequest(overrides: Record<string, unknown>) {
  return {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: `k_${Math.random().toString(36).slice(2)}`,
    expectedRevision: 1,
    actionType: 'lease_property',
    clientAtIso: '2026-12-16T10:00:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'whatever_the_client_says',
    propertyId: 'prop_lagos_vi_studio',
    context: { careerStanding: 100, credentialIds: ['cred_forged'], favorBalance: 9999 },
    ...overrides,
  };
}

describe('JAPA phase authority', () => {
  it('creates the first state on the server and persists it', async () => {
    const store = memoryStore();
    const state = await loadPhaseState(PHASE7_SPEC, store);
    expect(state.characterId).toBe('char_db_1');
    expect(state.revision).toBe(1);
    expect((store.blob.phase7Ventures as { revision: number }).revision).toBe(1);
  });

  it('applies an action, bumps the revision and marks the result authoritative', async () => {
    const store = memoryStore();
    const result = await applyPhaseAction(PHASE7_SPEC, store, ventureRequest({}));
    expect(result.ok).toBe(true);
    expect(result.authorityMode).toBe('trc_authoritative');
    expect(result.state.properties).toHaveLength(1);
    expect((store.blob.phase7Ventures as { revision: number }).revision).toBe(result.state.revision);
    expect(result.state.revision).toBeGreaterThan(1);
  });

  it('ignores client-claimed identity and cross-phase context', async () => {
    const store = memoryStore();
    // Client claims career standing 100, but the saved Phase 3 state says 0.
    const denied = await applyPhaseAction(
      PHASE7_SPEC,
      store,
      ventureRequest({ propertyId: 'prop_lagos_lekki_atelier' }),
    );
    expect(denied.ok).toBe(false);
    expect(denied.rejectCode).toBe('insufficient_career_standing');
    expect((store.blob.phase7Ventures as { properties: unknown[] }).properties).toHaveLength(0);

    const qualified = memoryStore({
      phase3Identity: { employment: { careerStanding: 40 }, education: { earnedCredentialIds: [] } },
      phase6Shared: { favorBalance: 30 },
    });
    const allowed = await applyPhaseAction(
      PHASE7_SPEC,
      qualified,
      ventureRequest({ propertyId: 'prop_lagos_lekki_atelier', context: { careerStanding: 0, credentialIds: [], favorBalance: 0 } }),
    );
    expect(allowed.rejectCode).not.toBe('insufficient_career_standing');
    expect(allowed.rejectCode).not.toBe('insufficient_favor');
  });

  it('rejects a stale expected revision without writing', async () => {
    const store = memoryStore();
    const first = await applyPhaseAction(PHASE7_SPEC, store, ventureRequest({}));
    expect(first.ok).toBe(true);
    const stale = await applyPhaseAction(
      PHASE7_SPEC,
      store,
      ventureRequest({ expectedRevision: 1, propertyId: 'prop_london_southbank_loft', cityId: 'london' }),
    );
    expect(stale.ok).toBe(false);
    expect(stale.rejectCode).toBe('revision_conflict');
    expect((store.blob.phase7Ventures as { revision: number }).revision).toBe(first.state.revision);
  });

  it('retries once after a lost compare-and-swap race', async () => {
    const store = memoryStore();
    await loadPhaseState(PHASE7_SPEC, store);
    store.failSwaps(1);
    const result = await applyPhaseAction(PHASE7_SPEC, store, ventureRequest({}));
    expect(result.ok).toBe(true);
  });

  it('gives up with a contention error instead of overwriting', async () => {
    const store = memoryStore();
    await loadPhaseState(PHASE7_SPEC, store);
    store.failSwaps(99);
    await expect(applyPhaseAction(PHASE7_SPEC, store, ventureRequest({}))).rejects.toBeInstanceOf(PhaseAuthorityError);
  });

  it('rejects a request with no action type', async () => {
    const store = memoryStore();
    await expect(applyPhaseAction(PHASE7_SPEC, store, { nope: true })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    await expect(applyPhaseAction(PHASE7_SPEC, store, null)).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
  });

  it('replaces a stored state with the wrong schema', async () => {
    const store = memoryStore({ phase9Production: { schema: 'old.v0', revision: 7 } });
    const state = await loadPhaseState(PHASE9_SPEC, store);
    expect(state.schema).toBe(PHASE9_PRODUCTION_SCHEMA);
    expect((store.blob.phase9Production as { schema: string }).schema).toBe(PHASE9_PRODUCTION_SCHEMA);
  });

  it('records Phase 9 telemetry consent on the server', async () => {
    const store = memoryStore();
    const state = await loadPhaseState(PHASE9_SPEC, store);
    const result = await applyPhaseAction(PHASE9_SPEC, store, {
      schema: PHASE9_PRODUCTION_SCHEMA,
      idempotencyKey: 'tele_1',
      expectedRevision: state.revision,
      actionType: 'set_telemetry_consent',
      clientAtIso: '2026-12-16T10:00:00.000Z',
      cityId: 'lagos',
      districtId: 'victoria_island',
      characterId: 'x',
      telemetryConsented: true,
    });
    expect(result.ok).toBe(true);
    expect(result.authorityMode).toBe('trc_authoritative');
  });
});

describe('deriveVenturesContext', () => {
  it('falls back to opening defaults and clamps hostile values', () => {
    expect(deriveVenturesContext({})).toEqual({ careerStanding: 0, credentialIds: [], favorBalance: 12 });
    expect(
      deriveVenturesContext({
        phase3Identity: { employment: { careerStanding: 5000 }, education: { earnedCredentialIds: ['a', 7, 'b'] } },
        phase6Shared: { favorBalance: -4 },
      }),
    ).toEqual({ careerStanding: 100, credentialIds: ['a', 'b'], favorBalance: 0 });
  });
});
