/**
 * TRC Phase 7 host port — TRC-authoritative via `/api/japa/ventures`.
 * The server holds the state and re-derives cross-phase context itself.
 * Soft Venture Equity / Support Units only — never TRC Coin / wallet.
 */

import type { CityId } from '@/games/japa/studio/contracts/types';
import { JapaAuthorityClient } from '@/lib/japa/authorityClient';
import {
  JURISDICTION_PROFILES,
  REMITTANCE_CHANNELS,
  createInitialVenturesState,
  listPropertiesForCity,
  listVenturesForCity,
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
  readonly authorityMode = 'trc_authoritative' as const;
  private readonly client: JapaAuthorityClient<VenturesState, Phase7ActionResult>;

  constructor(characterId: string, cityId: CityId) {
    this.client = new JapaAuthorityClient(
      '/api/japa/ventures',
      () => createInitialVenturesState(characterId, cityId),
    );
  }

  loadVenturesState(): Promise<VenturesState> {
    return this.client.load();
  }

  applyPhase7Action(req: Phase7ActionRequest): Promise<Phase7ActionResult> {
    return this.client.apply(req);
  }

  listProperties(cityId: CityId): PropertyListingDef[] {
    return listPropertiesForCity(cityId);
  }

  listVentures(cityId: CityId): VentureBlueprintDef[] {
    return listVenturesForCity(cityId);
  }

  getJurisdiction(cityId: CityId): JurisdictionRuleDef {
    return JURISDICTION_PROFILES[cityId];
  }

  listRemittanceChannels(): readonly RemittanceChannelDef[] {
    return REMITTANCE_CHANNELS;
  }
}
