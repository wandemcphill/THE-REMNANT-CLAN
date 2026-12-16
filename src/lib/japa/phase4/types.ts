import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 4 Relationships, Family & Emotional Life schema identifier.
 * Mirrors TRC's `japa.phase4.relationships.v1` contract so `JapaPhase4HostPort`
 * can swap seamlessly from LocalPredictivePhase4HostPort to `/api/japa/relationships`.
 *
 * Isolation guarantee: ZERO currency, TRC Coin, wallet, raffle, salary, or price fields.
 * Safeguarding guarantee: Adult-only (age >= 18) for all relationship & romantic subjects.
 */
export const PHASE4_RELATIONSHIPS_SCHEMA = 'japa.phase4.relationships.v1' as const;

export const PHASE4_MIN_ADULT_AGE = 18;

export type EmotionKey =
  | 'connection'
  | 'trust'
  | 'mood'
  | 'stress'
  | 'belonging'
  | 'confidence';

export const EMOTION_KEYS: readonly EmotionKey[] = [
  'connection',
  'trust',
  'mood',
  'stress',
  'belonging',
  'confidence',
] as const;

export type EmotionMap = Record<EmotionKey, number>;

export const DEFAULT_EMOTIONS: Readonly<EmotionMap> = {
  connection: 58,
  trust: 62,
  mood: 68,
  stress: 26,
  belonging: 54,
  confidence: 66,
};

export type RelationshipStage =
  | 'acquaintance'
  | 'friend'
  | 'close_friend'
  | 'dating'
  | 'exclusive'
  | 'married'
  | 'estranged';

export type RomanticConsentState = 'not_discussed' | 'mutual' | 'declined';

export type FamilyRole = 'none' | 'chosen_family' | 'partner' | 'spouse';

export type LocationBoundaryMode = 'off' | 'close_bonds' | 'district_only';

export interface ConsentBoundaryProfile {
  /** Whether adult subjects may initiate social introductions */
  allowSocialInvites: boolean;
  /** Whether adult subjects may propose romantic progression */
  allowRomanceInvites: boolean;
  /** Whether shared community event invitations are permitted */
  allowSharedEventInvites: boolean;
  /** Revocable, permission-based location visibility */
  locationBoundary: LocationBoundaryMode;
  /** Explicit commitment stance */
  commitmentPreference: 'open_to_friendship' | 'dating_intentionally' | 'focused_on_career';
  /** Permanently respected blocked subject IDs */
  blockedSubjectIds: string[];
  /** Audited reported subject IDs */
  reportedSubjectIds: string[];
}

export interface ConsentBoundaryPatch {
  allowSocialInvites?: boolean;
  allowRomanceInvites?: boolean;
  allowSharedEventInvites?: boolean;
  locationBoundary?: LocationBoundaryMode;
  commitmentPreference?: 'open_to_friendship' | 'dating_intentionally' | 'focused_on_career';
}

export interface RelationshipBond {
  subjectId: string;
  displayName: string;
  /** Must be >= 18; underage subjects are never permitted */
  ageYears: number;
  occupation: string;
  cityId: CityId;
  stage: RelationshipStage;
  familyRole: FamilyRole;
  /** 0..100 distinct relationship dimensions */
  affinity: number;
  trust: number;
  compatibility: number;
  satisfaction: number;
  romanticConsent: RomanticConsentState;
  /** Subject's personal stance on romance so rejection has real agency */
  subjectOpenToRomance: boolean;
  blocked: boolean;
  reported: boolean;
  sharedMemoryCount: number;
  lastInteractionAtIso: string | null;
}

export type RelationshipMemoryCategory =
  | 'greeting'
  | 'conversation'
  | 'venue_hangout'
  | 'milestone'
  | 'boundary'
  | 'conflict';

export interface RelationshipMemory {
  memoryId: string;
  atIso: string;
  cityId: CityId;
  subjectId: string | null;
  subjectName: string;
  venueId?: string;
  category: RelationshipMemoryCategory;
  title: string;
  detail: string;
}

export type SocialInteractionKind =
  | 'greet'
  | 'converse'
  | 'deep_talk'
  | 'venue_hangout'
  | 'celebrate'
  | 'apologize';

export type SocialVenueKind =
  | 'cafe_table'
  | 'plaza_social'
  | 'residence_lounge'
  | 'street_encounter';

export interface SocialVenueDef {
  venueId: string;
  name: string;
  kind: SocialVenueKind;
  cityScope: CityId | 'global';
  description: string;
  emotionDeltas: Partial<EmotionMap>;
  bondDeltas: {
    affinity: number;
    trust: number;
    satisfaction: number;
  };
}

export interface RelationshipsState {
  schema: typeof PHASE4_RELATIONSHIPS_SCHEMA;
  revision: number;
  characterId: string;
  playerAgeYears: number;
  cityId: CityId;
  emotions: EmotionMap;
  boundaries: ConsentBoundaryProfile;
  bonds: RelationshipBond[];
  memories: RelationshipMemory[];
  lastUpdatedAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase4ActionType =
  | 'tick'
  | 'update_boundaries'
  | 'social_interact'
  | 'propose_stage'
  | 'toggle_block'
  | 'report_subject'
  | 'add_bond';

export interface Phase4ActionRequest {
  schema: typeof PHASE4_RELATIONSHIPS_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase4ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  playerAgeYears?: number;
  interactionId?: string;
  subjectId?: string;
  subjectProfile?: {
    subjectId: string;
    displayName: string;
    ageYears: number;
    occupation: string;
    cityId: CityId;
    subjectOpenToRomance?: boolean;
  };
  interactionKind?: SocialInteractionKind;
  venueId?: string;
  targetStage?: RelationshipStage;
  boundaryPatch?: ConsentBoundaryPatch;
  blocked?: boolean;
  reportReason?: string;
}

export type Phase4ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'underage'
  | 'unknown_subject'
  | 'unknown_venue'
  | 'blocked'
  | 'consent_declined'
  | 'boundaries_disabled'
  | 'stage_requirements_unmet'
  | 'idempotency_replay';

export interface Phase4ActionResult {
  ok: boolean;
  state: RelationshipsState;
  appliedAction?: Phase4ActionType;
  rejectCode?: Phase4ActionRejectCode;
  message: string;
  memory?: RelationshipMemory;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface Phase4HudRelationshipsSlice {
  emotions: EmotionMap;
  dominantMoodLabel: string;
  activeBondCount: number;
  closeBondCount: number;
  partnerName: string | null;
  memoryCount: number;
  relationshipsRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
