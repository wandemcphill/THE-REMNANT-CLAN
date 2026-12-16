import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase3ActionLocal } from './applyAction';
import {
  getCourse,
  listCoursesForCity,
  listExamsForCity,
  listJobsForCity,
  listSchoolsForCity,
} from './catalogues';
import {
  CourseDef,
  DEFAULT_CAREER_SKILLS,
  ExamDef,
  IdentityState,
  JobDef,
  PHASE3_IDENTITY_SCHEMA,
  Phase3ActionRequest,
  Phase3ActionResult,
  Phase3HudIdentitySlice,
  SchoolDef,
} from './types';

export interface JapaPhase3HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadIdentityState(): Promise<IdentityState>;
  applyPhase3Action(req: Phase3ActionRequest): Promise<Phase3ActionResult>;
  listSchoolsCatalogue(cityId: CityId): SchoolDef[];
  listCoursesCatalogue(cityId: CityId): CourseDef[];
  listExamsCatalogue(cityId: CityId): ExamDef[];
  listJobsCatalogue(cityId: CityId): JobDef[];
}

/**
 * Canonical Phase 3 interaction ID builders matching Grok's contract.
 */
export const PHASE3_INTERACTION_IDS = {
  schoolBoard: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:school_board:enroll`,
  schoolDesk: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:school_desk:study`,
  officeTraining: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:office_training:study`,
  examHall: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:exam_hall:sit`,
  officeDesk: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:office_desk:work`,
  cafeShift: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:cafe_counter:shift`,
  streetDispatch: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:street_dispatch:shift`,
  studioDesk: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:studio_desk:work`,
} as const;

const PHASE3_STORAGE_KEY = 'japa_trc_dev_phase3_identity_v1';

export function createInitialIdentityState(
  characterId: string,
  preferredName: string,
  cityId: CityId,
  araAppearancePreset = 'david_kalu',
  nowIso = new Date().toISOString(),
): IdentityState {
  return {
    schema: PHASE3_IDENTITY_SCHEMA,
    revision: 1,
    characterId,
    cityId,
    biography: {
      preferredName,
      ageYears: 26,
      languages:
        cityId === 'lagos'
          ? ['English', 'Yoruba', 'Nigerian Pidgin']
          : cityId === 'london'
            ? ['English']
            : ['English'],
      araAppearancePreset,
      shortBio: 'Arriving with ambition to learn a craft, build standing, and make a mark across cities.',
    },
    education: {
      stage: 'unassigned',
      activeSchoolId: null,
      activeCourseId: null,
      courseProgress: 0,
      completedCourseIds: [],
      earnedCredentialIds: [],
      studySessionsCompleted: 0,
      lastStudyAtIso: null,
    },
    employment: {
      status: 'unemployed',
      activeJobId: null,
      activeJobTitle: null,
      activeEmployerName: null,
      activeCityId: null,
      careerStanding: 20,
      pendingApplicationJobIds: [],
      shiftsCompleted: 0,
      lastShiftAtIso: null,
    },
    skills: { ...DEFAULT_CAREER_SKILLS },
    timeline: [
      {
        eventId: 'p3_evt_1_arrival',
        atIso: nowIso,
        cityId,
        category: 'biography',
        title: `Settled in ${cityId === 'london' ? 'London' : cityId === 'atlanta' ? 'Atlanta' : 'Lagos'}`,
        detail: `${preferredName} began a new chapter with eyes on education and work.`,
      },
    ],
    lastTickAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase3HudSlice(
  state: IdentityState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase3HudIdentitySlice {
  const activeCourse = state.education.activeCourseId
    ? getCourse(state.education.activeCourseId)
    : undefined;
  return {
    preferredName: state.biography.preferredName,
    ageYears: state.biography.ageYears,
    educationStage: state.education.stage,
    activeCourseId: state.education.activeCourseId,
    activeCourseName: activeCourse?.name ?? null,
    courseProgress: state.education.courseProgress,
    earnedCredentialCount: state.education.earnedCredentialIds.length,
    employmentStatus: state.employment.status,
    activeJobId: state.employment.activeJobId,
    activeJobTitle: state.employment.activeJobTitle,
    activeEmployerName: state.employment.activeEmployerName,
    careerStanding: state.employment.careerStanding,
    identityRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 3 host port backed by `applyPhase3ActionLocal`
 * and localStorage (`saveBlob.phase3Identity` dev mirror). Drop-in replaceable
 * with TRC's `/api/japa/identity` HTTP port without changing any UI/engine types.
 */
export class LocalPredictivePhase3HostPort implements JapaPhase3HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: IdentityState;

  constructor(
    characterId: string,
    preferredName: string,
    initialCityId: CityId,
    araAppearancePreset = 'david_kalu',
  ) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialIdentityState(characterId, preferredName, initialCityId, araAppearancePreset);
  }

  async loadIdentityState(): Promise<IdentityState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase3Action(req: Phase3ActionRequest): Promise<Phase3ActionResult> {
    const result = applyPhase3ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  listSchoolsCatalogue(cityId: CityId): SchoolDef[] {
    return listSchoolsForCity(cityId);
  }

  listCoursesCatalogue(cityId: CityId): CourseDef[] {
    return listCoursesForCity(cityId);
  }

  listExamsCatalogue(cityId: CityId): ExamDef[] {
    return listExamsForCity(cityId);
  }

  listJobsCatalogue(cityId: CityId): JobDef[] {
    return listJobsForCity(cityId);
  }

  private readFromStorage(expectedCharacterId: string): IdentityState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE3_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<IdentityState>;
      if (
        parsed &&
        parsed.schema === PHASE3_IDENTITY_SCHEMA &&
        typeof parsed.revision === 'number' &&
        parsed.biography &&
        parsed.education &&
        parsed.employment &&
        parsed.skills
      ) {
        const base = createInitialIdentityState(
          parsed.characterId ?? expectedCharacterId,
          parsed.biography.preferredName ?? 'Adaeze Okafor',
          parsed.cityId ?? 'lagos',
          parsed.biography.araAppearancePreset ?? 'david_kalu',
        );
        return {
          ...base,
          ...parsed,
          biography: { ...base.biography, ...parsed.biography },
          education: { ...base.education, ...parsed.education },
          employment: { ...base.employment, ...parsed.employment },
          skills: { ...DEFAULT_CAREER_SKILLS, ...parsed.skills },
          timeline: Array.isArray(parsed.timeline) ? parsed.timeline : base.timeline,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: IdentityState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE3_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
