import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 8 Civic Standing, Non-Graphic Consequences, Safety,
 * Life-Stage Ageing & Canonical Legacy schema.
 * Mirrors TRC's `japa.phase8.consequences.v1` contract.
 *
 * Isolation & Safety guarantees:
 * - Strictly adult-only (>= 18).
 * - Strictly non-graphic civic mediation, compliance hearings, and community service.
 * - ZERO money fines, TRC Coin, wallet, raffle, or violent/weapon instruction.
 * - Permanent actions (`retire_permanently`, `record_canonical_death`) strictly require
 *   an explicit confirmation modal setting `confirmPermanent: true` and cannot be undone.
 */
export const PHASE8_CONSEQUENCES_SCHEMA = 'japa.phase8.consequences.v1' as const;

export type Phase8HubTab = 'civic' | 'hearings' | 'service' | 'safety' | 'legacy';

export type LifeStage =
  | 'young_adult'
  | 'established_adult'
  | 'midlife'
  | 'elder'
  | 'retired'
  | 'deceased';

export interface CivicCaseDef {
  caseTemplateId: string;
  cityScope: CityId | 'global';
  title: string;
  category: 'mediation' | 'permit_audit' | 'neighborhood_accord';
  summary: string;
  recommendedServiceHours: number;
  standingAwardOnResolution: number;
}

export interface CivicCaseRecord {
  caseId: string;
  caseTemplateId: string;
  cityId: CityId;
  title: string;
  category: 'mediation' | 'permit_audit' | 'neighborhood_accord';
  status: 'open' | 'hearing_attended' | 'resolved';
  summary: string;
  outcomeNote: string | null;
  openedAtIso: string;
  resolvedAtIso: string | null;
  serviceHoursAssigned: number;
}

export interface CommunityServiceDef {
  serviceId: string;
  cityScope: CityId | 'global';
  title: string;
  venueLabel: string;
  description: string;
  hoursCredited: number;
  civicStandingGain: number;
}

export interface SafetyCourseDef {
  courseId: string;
  title: string;
  category: 'situational_awareness' | 'emergency_readiness' | 'lawful_boundaries';
  description: string;
  preparednessGain: number;
}

export interface LegacyPlan {
  beneficiaryName: string;
  estateDirective: string;
  memorialNote: string;
  updatedAtIso: string | null;
}

export interface ConsequenceAuditEntry {
  entryId: string;
  atIso: string;
  cityId: CityId;
  kind:
    | 'civic_record_opened'
    | 'case_opened'
    | 'hearing_attended'
    | 'service_completed'
    | 'safety_trained'
    | 'life_stage_advanced'
    | 'legacy_updated'
    | 'permanent_retirement'
    | 'canonical_death';
  summary: string;
  permanent: boolean;
  idempotencyKey: string;
}

export interface ConsequencesState {
  schema: typeof PHASE8_CONSEQUENCES_SCHEMA;
  revision: number;
  characterId: string;
  cityId: CityId;
  ageYears: number;
  lifeStage: LifeStage;
  isRetired: boolean;
  isDeceased: boolean;
  canonicalEndedAtIso: string | null;
  /** Non-monetary civic reputation score (0..100) */
  civicStanding: number;
  /** Lawful safety & preparedness score (0..100) */
  safetyPreparedness: number;
  communityServiceHoursRequired: number;
  communityServiceHoursCompleted: number;
  completedSafetyCourseIds: string[];
  cases: CivicCaseRecord[];
  legacyPlan: LegacyPlan;
  auditLog: ConsequenceAuditEntry[];
  lastUpdatedAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase8ActionType =
  | 'tick'
  | 'open_civic_case'
  | 'attend_hearing'
  | 'complete_community_service'
  | 'complete_safety_course'
  | 'advance_life_stage'
  | 'update_legacy_plan'
  | 'retire_permanently'
  | 'record_canonical_death';

export interface Phase8ActionRequest {
  schema: typeof PHASE8_CONSEQUENCES_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase8ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  interactionId?: string;
  caseTemplateId?: string;
  caseId?: string;
  hearingResponse?: 'mediate_amicably' | 'submit_documentation' | 'accept_community_service';
  serviceId?: string;
  courseId?: string;
  legacyPayload?: {
    beneficiaryName: string;
    estateDirective: string;
    memorialNote: string;
  };
  /**
   * MUST be explicitly `true` from a confirmation modal for permanent actions
   * (`retire_permanently` and `record_canonical_death`).
   */
  confirmPermanent?: boolean;
  /** Optional explicit reflection note on retirement or canonical estate handover */
  permanentNote?: string;
}

export type Phase8ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'underage_character'
  | 'character_deceased_locked'
  | 'already_retired'
  | 'permanent_confirmation_required'
  | 'unknown_case'
  | 'case_already_resolved'
  | 'unknown_service'
  | 'unknown_safety_course'
  | 'course_already_completed'
  | 'max_living_stage_reached'
  | 'idempotency_replay';

export interface Phase8ActionResult {
  ok: boolean;
  state: ConsequencesState;
  appliedAction?: Phase8ActionType;
  rejectCode?: Phase8ActionRejectCode;
  message: string;
  auditEntry?: ConsequenceAuditEntry;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface Phase8HudConsequencesSlice {
  ageYears: number;
  lifeStage: LifeStage;
  lifeStageLabel: string;
  civicStanding: number;
  safetyPreparedness: number;
  openCasesCount: number;
  serviceHoursRemaining: number;
  isRetired: boolean;
  isDeceased: boolean;
  consequencesRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
