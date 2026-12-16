import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase6ActionLocal } from './applyAction';
import {
  createStarterSharedEvents,
  listSoftGiftsForCity,
} from './catalogues';
import {
  PHASE6_INITIAL_FAVOR,
  PHASE6_SHARED_SCHEMA,
  Phase6ActionRequest,
  Phase6ActionResult,
  Phase6HudSharedSlice,
  SharedSocialState,
  SoftGiftDef,
} from './types';

export interface JapaPhase6HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadSharedState(): Promise<SharedSocialState>;
  applyPhase6Action(req: Phase6ActionRequest): Promise<Phase6ActionResult>;
  listSoftGifts(cityId: CityId): SoftGiftDef[];
}

export const PHASE6_INTERACTION_IDS = {
  sharedEventBoard: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:shared_events:board`,
} as const;

const PHASE6_STORAGE_KEY = 'japa_trc_dev_phase6_shared_v1';

export function createInitialSharedSocialState(
  characterId: string,
  cityId: CityId,
  nowIso = new Date().toISOString(),
): SharedSocialState {
  return {
    schema: PHASE6_SHARED_SCHEMA,
    revision: 1,
    characterId,
    cityId,
    favorBalance: PHASE6_INITIAL_FAVOR,
    favorEarnedTotal: PHASE6_INITIAL_FAVOR,
    favorSharedTotal: 0,
    events: createStarterSharedEvents(nowIso),
    giftHistory: [],
    ledger: [
      {
        entryId: 'p6_led_1_opening',
        atIso: nowIso,
        cityId,
        kind: 'opening_goodwill',
        deltaFavor: PHASE6_INITIAL_FAVOR,
        resultingFavor: PHASE6_INITIAL_FAVOR,
        counterpartyName: 'District Welcome Circle',
        note: `Opening neighbor goodwill (+${PHASE6_INITIAL_FAVOR} Favor)`,
        idempotencyKey: 'p6_opening_seed',
      },
    ],
    lastGiftAtIso: null,
    lastUpdatedAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase6HudSlice(
  state: SharedSocialState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase6HudSharedSlice {
  const eventsAttendedCount = state.events.filter((e) =>
    e.attendeeIds.includes(state.characterId),
  ).length;
  const eventsHostedCount = state.events.filter(
    (e) => e.hostId === state.characterId,
  ).length;
  const cityEventCount = state.events.filter(
    (e) => e.cityId === state.cityId,
  ).length;

  return {
    favorBalance: state.favorBalance,
    favorLabel: 'Favor',
    eventsAttendedCount,
    eventsHostedCount,
    giftsSharedCount: state.giftHistory.length,
    cityEventCount,
    sharedRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 6 host port backed by `applyPhase6ActionLocal` and localStorage.
 * Drop-in replaceable with TRC's `/api/japa/shared` HTTP port.
 */
export class LocalPredictivePhase6HostPort implements JapaPhase6HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: SharedSocialState;

  constructor(characterId: string, initialCityId: CityId) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialSharedSocialState(characterId, initialCityId);
  }

  async loadSharedState(): Promise<SharedSocialState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase6Action(req: Phase6ActionRequest): Promise<Phase6ActionResult> {
    const result = applyPhase6ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  listSoftGifts(cityId: CityId): SoftGiftDef[] {
    return listSoftGiftsForCity(cityId);
  }

  private readFromStorage(expectedCharacterId: string): SharedSocialState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE6_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SharedSocialState>;
      if (
        parsed &&
        parsed.schema === PHASE6_SHARED_SCHEMA &&
        typeof parsed.revision === 'number' &&
        typeof parsed.favorBalance === 'number' &&
        Array.isArray(parsed.events) &&
        Array.isArray(parsed.ledger)
      ) {
        const base = createInitialSharedSocialState(
          parsed.characterId ?? expectedCharacterId,
          parsed.cityId ?? 'lagos',
        );
        return {
          ...base,
          ...parsed,
          giftHistory: Array.isArray(parsed.giftHistory) ? parsed.giftHistory : [],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: SharedSocialState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE6_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
