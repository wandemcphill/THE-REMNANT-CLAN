import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase8ActionLocal } from './applyAction';
import {
  LIFE_STAGE_LABELS,
  SAFETY_COURSES_CATALOGUE,
  listCivicCasesForCity,
  listCommunityServicesForCity,
} from './catalogues';
import {
  CivicCaseDef,
  CommunityServiceDef,
  ConsequencesState,
  PHASE8_CONSEQUENCES_SCHEMA,
  Phase8ActionRequest,
  Phase8ActionResult,
  Phase8HudConsequencesSlice,
  SafetyCourseDef,
} from './types';

export interface JapaPhase8HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadConsequencesState(): Promise<ConsequencesState>;
  applyPhase8Action(req: Phase8ActionRequest): Promise<Phase8ActionResult>;
  listCivicCaseTemplates(cityId: CityId): CivicCaseDef[];
  listCommunityServices(cityId: CityId): CommunityServiceDef[];
  listSafetyCourses(): readonly SafetyCourseDef[];
}

export const PHASE8_INTERACTION_IDS = {
  civicDesk: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:consequences:civic_desk`,
  hearingRoom: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:consequences:hearing_room`,
  serviceBoard: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:consequences:service_board`,
  safetyKiosk: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:consequences:safety_kiosk`,
  legacyDesk: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:consequences:legacy_desk`,
} as const;

const PHASE8_STORAGE_KEY = 'japa_trc_dev_phase8_consequences_v1';

export function createInitialConsequencesState(
  characterId: string,
  initialCityId: CityId,
  nowIso = new Date().toISOString(),
): ConsequencesState {
  return {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    revision: 1,
    characterId,
    cityId: initialCityId,
    ageYears: 24,
    lifeStage: 'young_adult',
    isRetired: false,
    isDeceased: false,
    canonicalEndedAtIso: null,
    civicStanding: 72,
    safetyPreparedness: 35,
    communityServiceHoursRequired: 0,
    communityServiceHoursCompleted: 0,
    completedSafetyCourseIds: [],
    cases: [
      {
        caseId: 'p8_case_starter_mediation',
        caseTemplateId: 'case_courtyard_hours',
        cityId: initialCityId,
        title: 'Courtyard Quiet Hours Mediation',
        category: 'mediation',
        status: 'open',
        summary:
          'Friendly neighborhood mediation inviting residents to confirm shared evening terrace hours.',
        outcomeNote: null,
        openedAtIso: nowIso,
        resolvedAtIso: null,
        serviceHoursAssigned: 0,
      },
    ],
    legacyPlan: {
      beneficiaryName: 'Family Trust & District Library',
      estateDirective: 'Preserve studio notes, civic standing awards, and community library contributions.',
      memorialNote: 'Built bridges across Lagos, London, and Atlanta with steady kindness.',
      updatedAtIso: null,
    },
    auditLog: [
      {
        entryId: 'p8_aud_1_opening',
        atIso: nowIso,
        cityId: initialCityId,
        kind: 'civic_record_opened',
        summary: 'Adult civic standing & life-stage record initialized (Age 24 · Young Adult).',
        permanent: false,
        idempotencyKey: 'p8_opening_seed',
      },
    ],
    lastUpdatedAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase8HudSlice(
  state: ConsequencesState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase8HudConsequencesSlice {
  const openCasesCount = state.cases.filter((c) => c.status !== 'resolved').length;
  const serviceHoursRemaining = Math.max(
    0,
    state.communityServiceHoursRequired - state.communityServiceHoursCompleted,
  );
  return {
    ageYears: state.ageYears,
    lifeStage: state.lifeStage,
    lifeStageLabel: LIFE_STAGE_LABELS[state.lifeStage] ?? 'Adult',
    civicStanding: state.civicStanding,
    safetyPreparedness: state.safetyPreparedness,
    openCasesCount,
    serviceHoursRemaining,
    isRetired: state.isRetired,
    isDeceased: state.isDeceased,
    consequencesRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 8 host port backed by `applyPhase8ActionLocal` and localStorage.
 * Drop-in replaceable with TRC's `TrcPhase8HostPort`.
 */
export class LocalPredictivePhase8HostPort implements JapaPhase8HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: ConsequencesState;

  constructor(characterId: string, initialCityId: CityId) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialConsequencesState(characterId, initialCityId);
  }

  async loadConsequencesState(): Promise<ConsequencesState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase8Action(req: Phase8ActionRequest): Promise<Phase8ActionResult> {
    const result = applyPhase8ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  listCivicCaseTemplates(cityId: CityId): CivicCaseDef[] {
    return listCivicCasesForCity(cityId);
  }

  listCommunityServices(cityId: CityId): CommunityServiceDef[] {
    return listCommunityServicesForCity(cityId);
  }

  listSafetyCourses(): readonly SafetyCourseDef[] {
    return SAFETY_COURSES_CATALOGUE;
  }

  private readFromStorage(expectedCharacterId: string): ConsequencesState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE8_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<ConsequencesState>;
      if (
        parsed &&
        parsed.schema === PHASE8_CONSEQUENCES_SCHEMA &&
        typeof parsed.revision === 'number' &&
        typeof parsed.civicStanding === 'number' &&
        Array.isArray(parsed.cases) &&
        Array.isArray(parsed.auditLog)
      ) {
        const base = createInitialConsequencesState(
          parsed.characterId ?? expectedCharacterId,
          parsed.cityId ?? 'lagos',
        );
        return {
          ...base,
          ...parsed,
          legacyPlan: parsed.legacyPlan ? { ...base.legacyPlan, ...parsed.legacyPlan } : base.legacyPlan,
          completedSafetyCourseIds: Array.isArray(parsed.completedSafetyCourseIds)
            ? parsed.completedSafetyCourseIds
            : [],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: ConsequencesState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE8_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
