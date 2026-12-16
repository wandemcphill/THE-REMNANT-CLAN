import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 9 Production Polish, Settings, Opt-In Telemetry,
 * District Notices, World-Character Directory & Launch Readiness schema.
 * Mirrors TRC's `japa.phase9.production.v1` contract.
 *
 * Privacy & Isolation guarantees:
 * - Telemetry consent strictly defaults to OFF (`consented: false`).
 * - ZERO TRC Coin, wallet, raffle, salary, tuition, or money fines.
 * - Adult-only (>= 18).
 */
export const PHASE9_PRODUCTION_SCHEMA = 'japa.phase9.production.v1' as const;

export type Phase9HubTab = 'settings' | 'notices' | 'characters' | 'feedback' | 'readiness';

export type GraphicsQualityTier = 'low' | 'medium' | 'high';
export type FontScaleMode = 'normal' | 'large';

export interface ContentComfortSettings {
  calmCivicSummaries: boolean;
  hideStressWarnings: boolean;
  lowStimulationWeather: boolean;
}

export interface ProductionSettings {
  audioVolume: number; // 0..100
  audioMuted: boolean;
  graphicsQuality: GraphicsQualityTier;
  reducedMotion: boolean;
  highContrast: boolean;
  fontScale: FontScaleMode;
  contentComfort: ContentComfortSettings;
}

export interface TelemetryConsentState {
  /** Opt-in ONLY — strictly defaults to false */
  consented: boolean;
  promptDismissed: boolean;
  updatedAtIso: string | null;
}

export interface DistrictNotice {
  noticeId: string;
  cityId: CityId | 'global';
  category: 'civic' | 'culture' | 'transit' | 'maintenance';
  title: string;
  body: string;
  postedLabel: string;
  acknowledged: boolean;
}

export type WorldCharacterFidelityTier = 'active_district' | 'same_city_sim' | 'distant_city_sim';

export interface WorldCharacterCard {
  characterId: string;
  name: string;
  cityId: CityId;
  roleTitle: string;
  districtSpot: string;
  fidelityTier: WorldCharacterFidelityTier;
  currentGoal: string;
  recentTrajectory: string;
  followed: boolean;
  metCount: number;
  lastMetAtIso: string | null;
}

export type FeedbackCategory = 'bug' | 'world_feel' | 'accessibility' | 'city_suggestion';

export interface FeedbackEntry {
  entryId: string;
  atIso: string;
  cityId: CityId;
  category: FeedbackCategory;
  summary: string;
  status: 'logged_local' | 'submitted_trc';
}

export interface LaunchReadinessItem {
  checkId: string;
  phaseRange: string;
  label: string;
  status: 'ready' | 'attention';
  detail: string;
}

export interface ProductionState {
  schema: typeof PHASE9_PRODUCTION_SCHEMA;
  revision: number;
  characterId: string;
  cityId: CityId;
  settings: ProductionSettings;
  telemetry: TelemetryConsentState;
  notices: DistrictNotice[];
  worldCharacters: WorldCharacterCard[];
  feedbackLog: FeedbackEntry[];
  worldSimCycle: number;
  lastUpdatedAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase9ActionType =
  | 'tick'
  | 'update_settings'
  | 'set_telemetry_consent'
  | 'dismiss_telemetry_prompt'
  | 'acknowledge_notice'
  | 'toggle_follow_character'
  | 'meet_world_character'
  | 'submit_feedback'
  | 'advance_world_simulation';

export interface Phase9ActionRequest {
  schema: typeof PHASE9_PRODUCTION_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase9ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  interactionId?: string;
  settingsPatch?: Partial<Omit<ProductionSettings, 'contentComfort'>> & {
    contentComfort?: Partial<ContentComfortSettings>;
  };
  telemetryConsented?: boolean;
  noticeId?: string;
  targetWorldCharacterId?: string;
  feedbackPayload?: {
    category: FeedbackCategory;
    summary: string;
  };
}

export type Phase9ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'unknown_notice'
  | 'unknown_world_character'
  | 'empty_feedback'
  | 'idempotency_replay';

export interface Phase9ActionResult {
  ok: boolean;
  state: ProductionState;
  appliedAction?: Phase9ActionType;
  rejectCode?: Phase9ActionRejectCode;
  message: string;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface Phase9HudProductionSlice {
  graphicsQuality: GraphicsQualityTier;
  audioMuted: boolean;
  audioVolume: number;
  reducedMotion: boolean;
  highContrast: boolean;
  telemetryConsented: boolean;
  telemetryPromptPending: boolean;
  unreadNoticesCount: number;
  followedCharactersCount: number;
  feedbackCount: number;
  productionRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
