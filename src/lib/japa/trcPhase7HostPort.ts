/**
 * TRC Phase 7 host port — local predictive until `/api/japa/ventures`.
 * Soft Venture Equity / Support Units only — never TRC Coin / wallet.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';
import {
  LocalPredictivePhase7HostPort,
  type JapaPhase7HostPort,
  type JurisdictionRuleDef,
  type Phase7ActionRequest,
  type Phase7ActionResult,
  type PropertyListingDef,
  type RemittanceChannelDef,
  type VentureBlueprintDef,
  type VenturesState,
} from '@/lib/japa/phase7';

export class TrcPhase7HostPort implements JapaPhase7HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private readonly inner: LocalPredictivePhase7HostPort;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
    characterId: string,
    cityId: CityId,
  ) {
    this.inner = new LocalPredictivePhase7HostPort(characterId, cityId);
  }

  async loadVenturesState(): Promise<VenturesState> {
    const state = await this.inner.loadVenturesState();
    void this.mirrorToServer(state);
    return state;
  }

  async applyPhase7Action(req: Phase7ActionRequest): Promise<Phase7ActionResult> {
    const result = await this.inner.applyPhase7Action(req);
    if (result.ok) void this.mirrorToServer(result.state);
    return result;
  }

  listProperties(cityId: CityId): PropertyListingDef[] {
    return this.inner.listProperties(cityId);
  }

  listVentures(cityId: CityId): VentureBlueprintDef[] {
    return this.inner.listVentures(cityId);
  }

  getJurisdiction(cityId: CityId): JurisdictionRuleDef {
    return this.inner.getJurisdiction(cityId);
  }

  listRemittanceChannels(): readonly RemittanceChannelDef[] {
    return this.inner.listRemittanceChannels();
  }

  private async mirrorToServer(state: VenturesState) {
    try {
      const loaded = await this.bridge.loadCharacter();
      const existing = loaded.status === 'success' && loaded.data ? loaded.data : null;
      const prevBlob = (existing?.saveBlob as Record<string, unknown> | undefined) ?? {};
      await this.bridge.saveCharacter({
        characterId: existing?.characterId,
        displayName: this.identity.displayName || this.identity.username,
        cityId: existing?.cityId ?? state.currentCityId ?? ('lagos' as CityId),
        characterAssetId: existing?.characterAssetId ?? null,
        appearance: existing?.appearance ?? {},
        position: existing?.position ?? { x: 0, y: 0, z: 0, yaw: 0 },
        saveBlob: {
          ...prevBlob,
          phase7Ventures: state,
          schemaPhase7: state.schema,
        },
      });
    } catch {
      /* local predictive until ventures API */
    }
  }
}
