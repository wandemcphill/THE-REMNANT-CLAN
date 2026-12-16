import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase9ActionLocal } from './applyAction';
import {
  LAUNCH_READINESS_BASELINE,
  createStarterNotices,
  createStarterWorldCharacters,
} from './catalogues';
import {
  LaunchReadinessItem,
  PHASE9_PRODUCTION_SCHEMA,
  Phase9ActionRequest,
  Phase9ActionResult,
  Phase9HudProductionSlice,
  ProductionState,
} from './types';

export interface JapaPhase9HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadProductionState(): Promise<ProductionState>;
  applyPhase9Action(req: Phase9ActionRequest): Promise<Phase9ActionResult>;
  listLaunchReadinessChecks(): readonly LaunchReadinessItem[];
}

export const PHASE9_INTERACTION_IDS = {
  noticeBoard: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:production:notice_board`,
  feedbackKiosk: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:production:feedback_kiosk`,
} as const;

const PHASE9_STORAGE_KEY = 'japa_trc_dev_phase9_production_v1';

export function createInitialProductionState(
  characterId: string,
  initialCityId: CityId,
  nowIso = new Date().toISOString(),
): ProductionState {
  return {
    schema: PHASE9_PRODUCTION_SCHEMA,
    revision: 1,
    characterId,
    cityId: initialCityId,
    settings: {
      audioVolume: 75,
      audioMuted: false,
      graphicsQuality: 'high',
      reducedMotion: false,
      highContrast: false,
      fontScale: 'normal',
      contentComfort: {
        calmCivicSummaries: true,
        hideStressWarnings: false,
        lowStimulationWeather: false,
      },
    },
    telemetry: {
      consented: false,
      promptDismissed: false,
      updatedAtIso: null,
    },
    notices: createStarterNotices(),
    worldCharacters: createStarterWorldCharacters(),
    feedbackLog: [],
    worldSimCycle: 1,
    lastUpdatedAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase9HudSlice(
  state: ProductionState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase9HudProductionSlice {
  const unreadNoticesCount = state.notices.filter((n) => !n.acknowledged).length;
  const followedCharactersCount = state.worldCharacters.filter((c) => c.followed).length;
  return {
    graphicsQuality: state.settings.graphicsQuality,
    audioMuted: state.settings.audioMuted,
    audioVolume: state.settings.audioVolume,
    reducedMotion: state.settings.reducedMotion,
    highContrast: state.settings.highContrast,
    telemetryConsented: state.telemetry.consented,
    telemetryPromptPending: !state.telemetry.promptDismissed,
    unreadNoticesCount,
    followedCharactersCount,
    feedbackCount: state.feedbackLog.length,
    productionRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 9 host port backed by `applyPhase9ActionLocal` and localStorage.
 * Drop-in replaceable with TRC's `TrcPhase9HostPort`.
 */
export class LocalPredictivePhase9HostPort implements JapaPhase9HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: ProductionState;

  constructor(characterId: string, initialCityId: CityId) {
    this.state =
      this.readFromStorage(characterId) ??
      createInitialProductionState(characterId, initialCityId);
  }

  async loadProductionState(): Promise<ProductionState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase9Action(req: Phase9ActionRequest): Promise<Phase9ActionResult> {
    const result = applyPhase9ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  listLaunchReadinessChecks(): readonly LaunchReadinessItem[] {
    return LAUNCH_READINESS_BASELINE;
  }

  private readFromStorage(expectedCharacterId: string): ProductionState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE9_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<ProductionState>;
      if (
        parsed &&
        parsed.schema === PHASE9_PRODUCTION_SCHEMA &&
        typeof parsed.revision === 'number' &&
        parsed.settings &&
        parsed.telemetry &&
        Array.isArray(parsed.notices) &&
        Array.isArray(parsed.worldCharacters)
      ) {
        const base = createInitialProductionState(
          parsed.characterId ?? expectedCharacterId,
          parsed.cityId ?? 'lagos',
        );
        return {
          ...base,
          ...parsed,
          settings: {
            ...base.settings,
            ...parsed.settings,
            contentComfort: {
              ...base.settings.contentComfort,
              ...(parsed.settings.contentComfort ?? {}),
            },
          },
          telemetry: {
            ...base.telemetry,
            ...parsed.telemetry,
          },
          feedbackLog: Array.isArray(parsed.feedbackLog) ? parsed.feedbackLog : [],
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: ProductionState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE9_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
