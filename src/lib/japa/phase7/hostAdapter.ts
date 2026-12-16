import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase7ActionLocal } from './applyAction';
import {
  JURISDICTION_PROFILES,
  REMITTANCE_CHANNELS,
  listPropertiesForCity,
  listVenturesForCity,
} from './catalogues';
import {
  JurisdictionRuleDef,
  PHASE7_INITIAL_SUPPORT_UNITS,
  PHASE7_INITIAL_VENTURE_EQUITY,
  PHASE7_VENTURES_SCHEMA,
  Phase7ActionRequest,
  Phase7ActionResult,
  Phase7HudVenturesSlice,
  PropertyListingDef,
  RemittanceChannelDef,
  VentureBlueprintDef,
  VenturesState,
} from './types';

export interface JapaPhase7HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadVenturesState(): Promise<VenturesState>;
  applyPhase7Action(req: Phase7ActionRequest): Promise<Phase7ActionResult>;
  listProperties(cityId: CityId): PropertyListingDef[];
  listVentures(cityId: CityId): VentureBlueprintDef[];
  getJurisdiction(cityId: CityId): JurisdictionRuleDef;
  listRemittanceChannels(): readonly RemittanceChannelDef[];
}

export const PHASE7_INTERACTION_IDS = {
  propertyBoard: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:ventures:property_board`,
  ventureCounter: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:ventures:venture_counter`,
  travelTerminal: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:ventures:travel_terminal`,
} as const;

const PHASE7_STORAGE_KEY = 'japa_trc_dev_phase7_ventures_v1';

export function createInitialVenturesState(
  characterId: string,
  initialCityId: CityId,
  nowIso = new Date().toISOString(),
): VenturesState {
  return {
    schema: PHASE7_VENTURES_SCHEMA,
    revision: 1,
    characterId,
    ageYears: 24,
    homeCityId: initialCityId,
    currentCityId: initialCityId,
    ventureEquity: PHASE7_INITIAL_VENTURE_EQUITY,
    supportUnits: PHASE7_INITIAL_SUPPORT_UNITS,
    properties: [],
    ventures: [],
    permits: [
      {
        permitId: `p7_permit_home_${initialCityId}`,
        targetCityId: initialCityId,
        permitTrackName: JURISDICTION_PROFILES[initialCityId].permitTrackName,
        status: 'approved',
        issuedAtIso: nowIso,
        verifiedCareerStanding: 0,
        verifiedFavorBalance: 12,
        verifiedCredentialCount: 0,
      },
    ],
    remittances: [],
    ledger: [
      {
        entryId: 'p7_led_1_opening',
        atIso: nowIso,
        cityId: initialCityId,
        kind: 'opening_standing',
        deltaEquity: PHASE7_INITIAL_VENTURE_EQUITY,
        resultingEquity: PHASE7_INITIAL_VENTURE_EQUITY,
        deltaSupportUnits: PHASE7_INITIAL_SUPPORT_UNITS,
        resultingSupportUnits: PHASE7_INITIAL_SUPPORT_UNITS,
        summary: `Opening soft venture standing (+${PHASE7_INITIAL_VENTURE_EQUITY} Venture Equity, +${PHASE7_INITIAL_SUPPORT_UNITS} Support Units).`,
        idempotencyKey: 'p7_opening_seed',
      },
    ],
    lastContextSnapshot: {
      careerStanding: 0,
      credentialIds: [],
      favorBalance: 12,
    },
    lastUpdatedAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase7HudSlice(
  state: VenturesState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase7HudVenturesSlice {
  return {
    ventureEquity: state.ventureEquity,
    supportUnits: state.supportUnits,
    equityLabel: 'Venture Equity',
    supportLabel: 'Support Units',
    propertiesHeldCount: state.properties.length,
    activeVenturesCount: state.ventures.filter((v) => v.status === 'active').length,
    approvedPermitsCount: state.permits.filter((p) => p.status === 'approved').length,
    remittancesSentCount: state.remittances.length,
    homeCityId: state.homeCityId,
    venturesRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 7 host port backed by `applyPhase7ActionLocal` and localStorage.
 * Drop-in replaceable with TRC's `TrcPhase7HostPort`.
 */
export class LocalPredictivePhase7HostPort implements JapaPhase7HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: VenturesState;

  constructor(characterId: string, initialCityId: CityId) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialVenturesState(characterId, initialCityId);
  }

  async loadVenturesState(): Promise<VenturesState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase7Action(req: Phase7ActionRequest): Promise<Phase7ActionResult> {
    const result = applyPhase7ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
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

  private readFromStorage(expectedCharacterId: string): VenturesState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE7_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<VenturesState>;
      if (
        parsed &&
        parsed.schema === PHASE7_VENTURES_SCHEMA &&
        typeof parsed.revision === 'number' &&
        typeof parsed.ventureEquity === 'number' &&
        Array.isArray(parsed.properties) &&
        Array.isArray(parsed.ventures) &&
        Array.isArray(parsed.ledger)
      ) {
        const base = createInitialVenturesState(
          parsed.characterId ?? expectedCharacterId,
          parsed.homeCityId ?? 'lagos',
        );
        return {
          ...base,
          ...parsed,
          permits: Array.isArray(parsed.permits) ? parsed.permits : base.permits,
          remittances: Array.isArray(parsed.remittances) ? parsed.remittances : [],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: VenturesState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE7_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
