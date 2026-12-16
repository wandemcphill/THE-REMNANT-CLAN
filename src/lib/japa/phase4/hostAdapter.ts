import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase4ActionLocal, deriveDominantMoodLabel } from './applyAction';
import {
  listSocialVenuesForCity,
  PHASE4_STARTER_BONDS,
} from './catalogues';
import {
  DEFAULT_EMOTIONS,
  PHASE4_MIN_ADULT_AGE,
  PHASE4_RELATIONSHIPS_SCHEMA,
  Phase4ActionRequest,
  Phase4ActionResult,
  Phase4HudRelationshipsSlice,
  RelationshipsState,
  SocialVenueDef,
} from './types';

export interface JapaPhase4HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadRelationshipsState(): Promise<RelationshipsState>;
  applyPhase4Action(req: Phase4ActionRequest): Promise<Phase4ActionResult>;
  listSocialVenues(cityId: CityId): SocialVenueDef[];
}

export const PHASE4_INTERACTION_IDS = {
  cafeSocialTable: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:cafe_social:hangout`,
  residenceLounge: (cityId: CityId, buildingId: string) =>
    `japa:${cityId}:${buildingId}:residence_lounge:host`,
  plazaSocialBench: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:plaza_social:hangout`,
} as const;

const PHASE4_STORAGE_KEY = 'japa_trc_dev_phase4_relationships_v1';

export function createInitialRelationshipsState(
  characterId: string,
  cityId: CityId,
  playerAgeYears = 26,
  nowIso = new Date().toISOString(),
): RelationshipsState {
  const safeAge = Math.max(PHASE4_MIN_ADULT_AGE, Math.floor(playerAgeYears));
  return {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    revision: 1,
    characterId,
    playerAgeYears: safeAge,
    cityId,
    emotions: { ...DEFAULT_EMOTIONS },
    boundaries: {
      allowSocialInvites: true,
      allowRomanceInvites: true,
      allowSharedEventInvites: true,
      locationBoundary: 'close_bonds',
      commitmentPreference: 'open_to_friendship',
      blockedSubjectIds: [],
      reportedSubjectIds: [],
    },
    bonds: PHASE4_STARTER_BONDS.map((b) => ({ ...b })),
    memories: [
      {
        memoryId: 'p4_mem_1_initial_circle',
        atIso: nowIso,
        cityId,
        subjectId: null,
        subjectName: 'District Circle',
        category: 'greeting',
        title: 'Started a new social chapter',
        detail: 'Arrived in the district with personal boundaries set and new faces to meet.',
      },
    ],
    lastUpdatedAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase4HudSlice(
  state: RelationshipsState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase4HudRelationshipsSlice {
  const activeBonds = state.bonds.filter((b) => !b.blocked);
  const closeBonds = activeBonds.filter(
    (b) =>
      b.stage === 'close_friend' ||
      b.stage === 'dating' ||
      b.stage === 'exclusive' ||
      b.stage === 'married',
  );
  const partner = activeBonds.find(
    (b) => b.stage === 'married' || b.stage === 'exclusive' || b.stage === 'dating',
  );

  return {
    emotions: { ...state.emotions },
    dominantMoodLabel: deriveDominantMoodLabel(state.emotions),
    activeBondCount: activeBonds.length,
    closeBondCount: closeBonds.length,
    partnerName: partner?.displayName ?? null,
    memoryCount: state.memories.length,
    relationshipsRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 4 host port backed by `applyPhase4ActionLocal` and localStorage.
 * Drop-in replaceable with TRC's `/api/japa/relationships` HTTP port.
 */
export class LocalPredictivePhase4HostPort implements JapaPhase4HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: RelationshipsState;

  constructor(characterId: string, initialCityId: CityId, playerAgeYears = 26) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialRelationshipsState(characterId, initialCityId, playerAgeYears);
  }

  async loadRelationshipsState(): Promise<RelationshipsState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase4Action(req: Phase4ActionRequest): Promise<Phase4ActionResult> {
    const result = applyPhase4ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  listSocialVenues(cityId: CityId): SocialVenueDef[] {
    return listSocialVenuesForCity(cityId);
  }

  private readFromStorage(expectedCharacterId: string): RelationshipsState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE4_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<RelationshipsState>;
      if (
        parsed &&
        parsed.schema === PHASE4_RELATIONSHIPS_SCHEMA &&
        typeof parsed.revision === 'number' &&
        parsed.emotions &&
        parsed.boundaries &&
        Array.isArray(parsed.bonds)
      ) {
        const base = createInitialRelationshipsState(
          parsed.characterId ?? expectedCharacterId,
          parsed.cityId ?? 'lagos',
          parsed.playerAgeYears ?? 26,
        );
        return {
          ...base,
          ...parsed,
          emotions: { ...DEFAULT_EMOTIONS, ...parsed.emotions },
          boundaries: { ...base.boundaries, ...parsed.boundaries },
          bonds: parsed.bonds.filter((b) => b.ageYears >= PHASE4_MIN_ADULT_AGE),
          memories: Array.isArray(parsed.memories) ? parsed.memories : base.memories,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: RelationshipsState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE4_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
