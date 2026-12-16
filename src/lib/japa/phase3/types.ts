import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 3 Identity, Education & Career schema identifier.
 * Mirrors TRC's `japa.phase3.identity.v1` contract so `JapaPhase3HostPort`
 * can swap seamlessly from LocalPredictivePhase3HostPort to `/api/japa/identity`.
 *
 * Isolation guarantee: ZERO currency, salary, tuition, wallet, TRC Coin, or raffle fields.
 */
export const PHASE3_IDENTITY_SCHEMA = 'japa.phase3.identity.v1' as const;

export const PHASE3_MIN_ADULT_AGE = 18;
export const PHASE3_WORK_SHIFT_COOLDOWN_SECONDS = 60;
export const PHASE3_STUDY_COOLDOWN_SECONDS = 8;

export type CareerSkillKey =
  | 'communication'
  | 'numeracy'
  | 'digital'
  | 'operations'
  | 'creative'
  | 'leadership'
  | 'civic'
  | 'trade';

export const CAREER_SKILL_KEYS: readonly CareerSkillKey[] = [
  'communication',
  'numeracy',
  'digital',
  'operations',
  'creative',
  'leadership',
  'civic',
  'trade',
] as const;

export type CareerSkillMap = Record<CareerSkillKey, number>;

export const DEFAULT_CAREER_SKILLS: Readonly<CareerSkillMap> = {
  communication: 22,
  numeracy: 20,
  digital: 24,
  operations: 18,
  creative: 20,
  leadership: 14,
  civic: 16,
  trade: 18,
};

export interface BiographyProfile {
  preferredName: string;
  ageYears: number;
  languages: string[];
  araAppearancePreset: string;
  shortBio: string;
}

export interface BiographyPatch {
  preferredName?: string;
  ageYears?: number;
  languages?: string[];
  araAppearancePreset?: string;
  shortBio?: string;
}

export type EducationStage =
  | 'unassigned'
  | 'enrolled'
  | 'exam_ready'
  | 'credentialed';

export interface EducationProgress {
  stage: EducationStage;
  activeSchoolId: string | null;
  activeCourseId: string | null;
  /** 0..100 progress within the active enrolled course */
  courseProgress: number;
  completedCourseIds: string[];
  earnedCredentialIds: string[];
  studySessionsCompleted: number;
  lastStudyAtIso: string | null;
}

export type EmploymentStatus = 'unemployed' | 'seeking' | 'employed';

export interface EmploymentProgress {
  status: EmploymentStatus;
  activeJobId: string | null;
  activeJobTitle: string | null;
  activeEmployerName: string | null;
  activeCityId: CityId | null;
  /** Soft professional reputation 0..100 (never currency) */
  careerStanding: number;
  pendingApplicationJobIds: string[];
  shiftsCompleted: number;
  lastShiftAtIso: string | null;
}

export type TimelineEventCategory =
  | 'biography'
  | 'education'
  | 'credential'
  | 'career'
  | 'shift';

export interface TimelineEvent {
  eventId: string;
  atIso: string;
  cityId: CityId;
  category: TimelineEventCategory;
  title: string;
  detail: string;
}

export interface IdentityState {
  schema: typeof PHASE3_IDENTITY_SCHEMA;
  revision: number;
  characterId: string;
  cityId: CityId;
  biography: BiographyProfile;
  education: EducationProgress;
  employment: EmploymentProgress;
  skills: CareerSkillMap;
  timeline: TimelineEvent[];
  lastTickAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase3ActionType =
  | 'tick'
  | 'update_biography'
  | 'enroll_course'
  | 'study_session'
  | 'sit_exam'
  | 'apply_job'
  | 'accept_job'
  | 'resign_job'
  | 'work_shift';

export interface Phase3ActionRequest {
  schema: typeof PHASE3_IDENTITY_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase3ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  interactionId?: string;
  biographyPatch?: BiographyPatch;
  courseId?: string;
  examId?: string;
  jobId?: string;
  durationSeconds?: number;
}

export type Phase3ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'unauthorized'
  | 'underage'
  | 'unknown_school'
  | 'unknown_course'
  | 'unknown_exam'
  | 'unknown_job'
  | 'wrong_city'
  | 'not_enrolled'
  | 'already_enrolled'
  | 'exam_locked'
  | 'already_employed'
  | 'not_employed'
  | 'requirements_unmet'
  | 'cooldown'
  | 'idempotency_replay';

export interface Phase3ActionResult {
  ok: boolean;
  state: IdentityState;
  appliedAction?: Phase3ActionType;
  rejectCode?: Phase3ActionRejectCode;
  message: string;
  timelineEvent?: TimelineEvent;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export type WorkplaceVenueKind =
  | 'office_desk'
  | 'cafe_counter'
  | 'street_dispatch'
  | 'studio_desk';

export interface SchoolDef {
  schoolId: string;
  name: string;
  cityScope: CityId | 'global';
  focus: string;
  description: string;
}

export interface CourseDef {
  courseId: string;
  schoolId: string;
  name: string;
  cityScope: CityId | 'global';
  description: string;
  progressPerSession: number;
  sessionSkillGains: Partial<Record<CareerSkillKey, number>>;
  examId: string;
}

export interface ExamDef {
  examId: string;
  courseId: string;
  name: string;
  cityScope: CityId | 'global';
  minCourseProgress: number;
  minSkills: Partial<Record<CareerSkillKey, number>>;
  awardsCredentialId: string;
  description: string;
}

export interface CredentialDef {
  credentialId: string;
  name: string;
  cityScope: CityId | 'global';
  issuerName: string;
  summary: string;
}

export interface JobDef {
  jobId: string;
  title: string;
  employerName: string;
  cityScope: CityId | 'global';
  venue: WorkplaceVenueKind;
  description: string;
  requiredCredentialIds: string[];
  minSkills: Partial<Record<CareerSkillKey, number>>;
  shiftStandingGain: number;
  shiftSkillGains: Partial<Record<CareerSkillKey, number>>;
  suggestedVitalCosts?: {
    energy?: number;
    hydration?: number;
    hunger?: number;
  };
}

export interface Phase3HudIdentitySlice {
  preferredName: string;
  ageYears: number;
  educationStage: EducationStage;
  activeCourseId: string | null;
  activeCourseName: string | null;
  courseProgress: number;
  earnedCredentialCount: number;
  employmentStatus: EmploymentStatus;
  activeJobId: string | null;
  activeJobTitle: string | null;
  activeEmployerName: string | null;
  careerStanding: number;
  identityRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
