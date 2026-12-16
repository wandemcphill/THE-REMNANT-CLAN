import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyDailyLifeActionLocal } from './applyAction';
import { listFoodForCity, listGymForCity } from './catalogues';
import { advanceVitalState } from './decay';
import {
  DailyLifeActionRequest,
  DailyLifeActionResult,
  DEFAULT_VITALS,
  FoodItemDef,
  GymActivityDef,
  PHASE2_VITALS_SCHEMA,
  VitalState,
} from './types';

export interface JapaPhase2HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadVitalState(): Promise<VitalState>;
  applyDailyLifeAction(req: DailyLifeActionRequest): Promise<DailyLifeActionResult>;
  listFoodCatalogue(cityId: CityId): FoodItemDef[];
  listGymCatalogue(cityId: CityId): GymActivityDef[];
}

/**
 * Canonical Phase 2 interaction ID builders matching Grok's contract.
 */
export const PHASE2_INTERACTION_IDS = {
  kitchenStove: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:kitchen_stove:use`,
  shopCounter: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:shop_counter:order`,
  fridgeTake: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:fridge:take`,
  bedSleep: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:bed_01:sleep`,
  sofaSit: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:sofa_01:sit`,
  bathroomShower: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:bathroom_shower:use`,
  homeMat: (cityId: CityId, buildingId: string) => `japa:${cityId}:${buildingId}:home_mat:use`,
  gymStation: (cityId: CityId, districtId: string) => `japa:${cityId}:${districtId}:gym_station:use`,
  parkCircuit: (cityId: CityId, districtId: string) => `japa:${cityId}:${districtId}:park_circuit:use`,
} as const;

const PHASE2_STORAGE_KEY = 'japa_trc_dev_phase2_vitals_v1';

export function createInitialVitalState(
  characterId: string,
  cityId: CityId,
  worldTimeOfDay = 16.2,
  nowIso = new Date().toISOString(),
): VitalState {
  return {
    schema: PHASE2_VITALS_SCHEMA,
    revision: 1,
    characterId,
    cityId,
    vitals: { ...DEFAULT_VITALS },
    lastTickAtIso: nowIso,
    worldTimeOfDay,
    fitnessProgress: 20,
    activeEffects: [],
    lastActionAtByKey: {},
    recentIdempotencyKeys: [],
  };
}

/**
 * Local predictive Phase 2 host port backed by `applyDailyLifeActionLocal`
 * and localStorage (`saveBlob.phase2Vitals` dev mirror). Drop-in replaceable
 * with TRC's `/api/japa/vitals` HTTP port without changing any UI/engine types.
 */
export class LocalPredictivePhase2HostPort implements JapaPhase2HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: VitalState;

  constructor(characterId: string, initialCityId: CityId, initialTimeOfDay = 16.2) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialVitalState(characterId, initialCityId, initialTimeOfDay);
  }

  async loadVitalState(): Promise<VitalState> {
    const nowIso = new Date().toISOString();
    this.state = advanceVitalState(this.state, nowIso);
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyDailyLifeAction(req: DailyLifeActionRequest): Promise<DailyLifeActionResult> {
    const result = applyDailyLifeActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  listFoodCatalogue(cityId: CityId): FoodItemDef[] {
    return listFoodForCity(cityId);
  }

  listGymCatalogue(cityId: CityId): GymActivityDef[] {
    return listGymForCity(cityId);
  }

  private readFromStorage(expectedCharacterId: string): VitalState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE2_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<VitalState>;
      if (
        parsed &&
        parsed.schema === PHASE2_VITALS_SCHEMA &&
        typeof parsed.revision === 'number' &&
        parsed.vitals &&
        typeof parsed.vitals.hunger === 'number'
      ) {
        return {
          ...createInitialVitalState(
            parsed.characterId ?? expectedCharacterId,
            parsed.cityId ?? 'lagos',
            parsed.worldTimeOfDay ?? 16.2,
          ),
          ...parsed,
          vitals: {
            ...DEFAULT_VITALS,
            ...parsed.vitals,
          },
          activeEffects: Array.isArray(parsed.activeEffects) ? parsed.activeEffects : [],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: VitalState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE2_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
