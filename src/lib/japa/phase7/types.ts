import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 7 Property, Ventures, Migration & Diaspora Remittance schema.
 * Mirrors TRC's `japa.phase7.ventures.v1` contract so `JapaPhase7HostPort`
 * swaps cleanly from LocalPredictivePhase7HostPort to TRC server authority.
 *
 * Isolation guarantee:
 * - Uses soft non-monetary units strictly (`ventureEquity`, `supportUnits`).
 * - ZERO TRC Coin, wallet, raffle, prize balance, salary, tuition, or money fines.
 * - Cross-phase eligibility accepts `context: { careerStanding, credentialIds, favorBalance }`
 *   from Phase 3/6 state; TRC re-derives these server-side on authoritative mount.
 */
export const PHASE7_VENTURES_SCHEMA = 'japa.phase7.ventures.v1' as const;

export const PHASE7_INITIAL_VENTURE_EQUITY = 18;
export const PHASE7_INITIAL_SUPPORT_UNITS = 10;
export const PHASE7_MAX_SOFT_UNIT_CAP = 9999;

export type Phase7HubTab = 'properties' | 'ventures' | 'migration' | 'remittances';

/**
 * Cross-phase context passed from Phase 3 (Career/Education) and Phase 6 (Favor)
 * on every Phase 7 request. TRC re-derives these server-side.
 */
export interface Phase7CrossPhaseContext {
  careerStanding: number;
  credentialIds: string[];
  favorBalance: number;
}

export type PropertyKind = 'studio_lease' | 'loft_residence' | 'work_atelier' | 'townhouse';

export interface PropertyListingDef {
  propertyId: string;
  cityId: CityId;
  name: string;
  districtLabel: string;
  kind: PropertyKind;
  description: string;
  /** Soft Venture Equity required to open lease */
  leaseEquityCost: number;
  /** Soft Venture Equity required to acquire full deed */
  acquireEquityCost: number;
  /** Minimum Phase 3 careerStanding required */
  minCareerStanding: number;
  /** Minimum Phase 6 Favor required for local landlord reference */
  minFavorBalance: number;
  comfortRating: number;
}

export interface HeldPropertyRecord {
  propertyId: string;
  cityId: CityId;
  name: string;
  districtLabel: string;
  kind: PropertyKind;
  tenure: 'leased' | 'owned';
  condition: number; // 0..100
  acquiredAtIso: string;
  lastMaintainedAtIso: string;
  maintenanceCount: number;
}

export type VentureCategory = 'hospitality' | 'creative_studio' | 'logistics' | 'civic_tech' | 'community_retail';

export interface VentureBlueprintDef {
  ventureId: string;
  cityId: CityId;
  name: string;
  category: VentureCategory;
  description: string;
  /** Soft Venture Equity required to found */
  launchEquityCost: number;
  minCareerStanding: number;
  requiredCredentialIds: string[];
  minFavorBalance: number;
  cycleEquityYield: number;
  cycleSupportYield: number;
}

export interface ActiveVentureRecord {
  ventureId: string;
  cityId: CityId;
  name: string;
  category: VentureCategory;
  status: 'active' | 'paused';
  standing: number; // 0..100
  staffCount: number;
  cyclesCompleted: number;
  foundedAtIso: string;
  lastCycleAtIso: string | null;
  activeMilestone: string;
}

export type MigrationPermitStatus = 'eligible' | 'approved';

export interface JurisdictionRuleDef {
  cityId: CityId;
  jurisdictionName: string;
  regionLabel: string;
  permitTrackName: string;
  minCareerStanding: number;
  minFavorBalance: number;
  recommendedCredentialIds: string[];
  /** Soft Venture Equity filing contribution (never real currency/fees) */
  filingEquityCost: number;
  summary: string;
  simulationNotice: string;
}

export interface MigrationPermitRecord {
  permitId: string;
  targetCityId: CityId;
  permitTrackName: string;
  status: MigrationPermitStatus;
  issuedAtIso: string;
  verifiedCareerStanding: number;
  verifiedFavorBalance: number;
  verifiedCredentialCount: number;
}

export interface RemittanceChannelDef {
  channelId: string;
  label: string;
  originCityId: CityId | 'global';
  destinationLabel: string;
  supportUnitsCost: number;
  description: string;
}

export interface RemittanceRecord {
  recordId: string;
  atIso: string;
  fromCityId: CityId;
  destinationLabel: string;
  recipientLabel: string;
  channelId: string;
  supportUnitsSent: number;
  note: string;
}

export type VentureLedgerKind =
  | 'opening_standing'
  | 'lease_property'
  | 'acquire_property'
  | 'maintain_property'
  | 'launch_venture'
  | 'venture_cycle'
  | 'hire_staff'
  | 'migration_filing'
  | 'relocate_city'
  | 'diaspora_remittance';

export interface VentureLedgerEntry {
  entryId: string;
  atIso: string;
  cityId: CityId;
  kind: VentureLedgerKind;
  deltaEquity: number;
  resultingEquity: number;
  deltaSupportUnits: number;
  resultingSupportUnits: number;
  summary: string;
  idempotencyKey: string;
}

export interface VenturesState {
  schema: typeof PHASE7_VENTURES_SCHEMA;
  revision: number;
  characterId: string;
  ageYears: number;
  homeCityId: CityId;
  currentCityId: CityId;
  /** Soft non-monetary venture equity units (never Coin or wallet) */
  ventureEquity: number;
  /** Soft non-monetary diaspora support units (never Coin or wallet) */
  supportUnits: number;
  properties: HeldPropertyRecord[];
  ventures: ActiveVentureRecord[];
  permits: MigrationPermitRecord[];
  remittances: RemittanceRecord[];
  ledger: VentureLedgerEntry[];
  lastContextSnapshot: Phase7CrossPhaseContext;
  lastUpdatedAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase7ActionType =
  | 'tick'
  | 'lease_property'
  | 'acquire_property'
  | 'maintain_property'
  | 'launch_venture'
  | 'run_venture_cycle'
  | 'hire_staff'
  | 'apply_migration_permit'
  | 'relocate_city'
  | 'send_remittance';

export interface Phase7ActionRequest {
  schema: typeof PHASE7_VENTURES_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase7ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  interactionId?: string;
  /** Required cross-phase context from Phase 3 & Phase 6 state */
  context: Phase7CrossPhaseContext;
  propertyId?: string;
  ventureId?: string;
  targetCityId?: CityId;
  channelId?: string;
  recipientLabel?: string;
  remittanceNote?: string;
}

export type Phase7ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'underage_character'
  | 'unknown_property'
  | 'already_held_property'
  | 'property_not_held'
  | 'unknown_venture'
  | 'already_launched_venture'
  | 'venture_not_found'
  | 'wrong_city'
  | 'insufficient_equity'
  | 'insufficient_support_units'
  | 'insufficient_career_standing'
  | 'insufficient_favor'
  | 'missing_credential'
  | 'permit_already_approved'
  | 'permit_required'
  | 'unknown_channel'
  | 'idempotency_replay';

export interface Phase7ActionResult {
  ok: boolean;
  state: VenturesState;
  appliedAction?: Phase7ActionType;
  rejectCode?: Phase7ActionRejectCode;
  message: string;
  ledgerEntry?: VentureLedgerEntry;
  relocatedToCityId?: CityId;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface Phase7HudVenturesSlice {
  ventureEquity: number;
  supportUnits: number;
  equityLabel: 'Venture Equity';
  supportLabel: 'Support Units';
  propertiesHeldCount: number;
  activeVenturesCount: number;
  approvedPermitsCount: number;
  remittancesSentCount: number;
  homeCityId: CityId;
  venturesRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
