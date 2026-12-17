/**
 * TRC Phase 2 host port: TRC-authoritative via `/api/japa/vitals`.
 * The server holds the vitals, applies decay with its own clock, and decides every action.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  createInitialVitalState,
  listFoodForCity,
  listGymForCity,
  type DailyLifeActionRequest,
  type DailyLifeActionResult,
  type FoodItemDef,
  type GymActivityDef,
  type JapaPhase2HostPort,
  type VitalState,
} from '@/lib/japa/phase2';

export class TrcPhase2HostPort implements JapaPhase2HostPort {
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<VitalState, DailyLifeActionResult>;

  constructor(characterId: string, cityId: CityId, worldTimeOfDay = 16.2) {
    this.client = new JapaAuthorityClient(
      '/api/japa/vitals',
      () => createInitialVitalState(characterId, cityId, worldTimeOfDay),
      undefined,
      { timeOfDay: String(worldTimeOfDay) },
    );
  }

  loadVitalState(): Promise<VitalState> {
    return this.client.load();
  }

  applyDailyLifeAction(req: DailyLifeActionRequest): Promise<DailyLifeActionResult> {
    return this.client.apply(req);
  }

  listFoodCatalogue(cityId: CityId): FoodItemDef[] {
    return listFoodForCity(cityId);
  }

  listGymCatalogue(cityId: CityId): GymActivityDef[] {
    return listGymForCity(cityId);
  }
}
