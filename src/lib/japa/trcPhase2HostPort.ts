/**
 * TRC Phase 2 host port for Studio JapaWorldModule.
 * Uses contract-local apply until `/api/japa/vitals` exists; persists into character saveBlob.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase2HostPort,
  type DailyLifeActionRequest,
  type DailyLifeActionResult,
  type FoodItemDef,
  type GymActivityDef,
  type JapaPhase2HostPort,
  type VitalState,
} from '@/lib/japa/phase2';

/**
 * Predictive port keyed by TRC user, with best-effort character saveBlob mirror.
 * `authorityMode` stays `local_predictive` until HTTP vitals routes ship.
 */
export class TrcPhase2HostPort implements JapaPhase2HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase2HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    cityId: CityId,
    worldTimeOfDay = 16.2,
  ) {
    this.inner = new LocalPredictivePhase2HostPort(characterId, cityId, worldTimeOfDay);
  }

  async loadVitalState(): Promise<VitalState> {
    const state = await this.inner.loadVitalState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyDailyLifeAction(req: DailyLifeActionRequest): Promise<DailyLifeActionResult> {
    const result = await this.inner.applyDailyLifeAction(req);
    if (result.ok && result.state) void this.mirrorToServer(result.state);
    return result;
  }

  listFoodCatalogue(cityId: CityId): FoodItemDef[] {
    return this.inner.listFoodCatalogue(cityId);
  }

  listGymCatalogue(cityId: CityId): GymActivityDef[] {
    return this.inner.listGymCatalogue(cityId);
  }

  private async mirrorToServer(state: VitalState) {
    try {
      const loaded = await this.bridge.loadCharacter();
      const existing =
        loaded.status === 'success' && loaded.data
          ? loaded.data
          : null;
      const prevBlob = (existing?.saveBlob as Record<string, unknown> | undefined) ?? {};
      await this.bridge.saveCharacter({
        characterId: existing?.characterId,
        displayName: this.identity.displayName || this.identity.username,
        cityId: state.cityId,
        characterAssetId: existing?.characterAssetId ?? null,
        appearance: existing?.appearance ?? {},
        position: existing?.position ?? { x: 0, y: 0, z: 0, yaw: 0 },
        saveBlob: {
          ...prevBlob,
          phase2Vitals: state,
          schemaPhase2: state.schema,
        },
      });
    } catch {
      /* local predictive remains source of truth until vitals API */
    }
  }
}
