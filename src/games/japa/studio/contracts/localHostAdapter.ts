import {
  CityId,
  JapaHostAdapter,
  JapaInteractionEvent,
  PlayerSaveState,
} from './types';
import { getCityById, isCityPlayable } from './cityCatalogue';

const SAVE_STORAGE_KEY = 'japa_trc_dev_save_v1';
const EVENTS_STORAGE_KEY = 'japa_trc_dev_events_v1';
const MAX_LOCAL_EVENTS = 40;

export function serializeSaveState(state: PlayerSaveState): string {
  return JSON.stringify(state);
}

export function deserializeSaveState(raw: string | null): PlayerSaveState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerSaveState>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.cityId !== 'string' ||
      !isCityPlayable(parsed.cityId as CityId) ||
      !parsed.position ||
      typeof parsed.position.x !== 'number' ||
      typeof parsed.position.z !== 'number'
    ) {
      return null;
    }
    const city = getCityById(parsed.cityId as CityId)!;
    return {
      schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1,
      trcUserId: typeof parsed.trcUserId === 'string' ? parsed.trcUserId : 'trc-dev-member-001',
      playerCharacterId:
        typeof parsed.playerCharacterId === 'string' ? parsed.playerCharacterId : 'japa-char-001',
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName : 'Kemi Adeyemi',
      cityId: city.cityId,
      districtId: city.districtId,
      activeInteriorBuildingId:
        typeof parsed.activeInteriorBuildingId === 'string' ? parsed.activeInteriorBuildingId : null,
      position: {
        x: Number.isFinite(parsed.position.x) ? parsed.position.x : city.spawnPosition.x,
        y: 0,
        z: Number.isFinite(parsed.position.z) ? parsed.position.z : city.spawnPosition.z,
      },
      heading: typeof parsed.heading === 'number' && Number.isFinite(parsed.heading) ? parsed.heading : city.spawnHeading,
      timeOfDay:
        typeof parsed.timeOfDay === 'number' && Number.isFinite(parsed.timeOfDay)
          ? ((parsed.timeOfDay % 24) + 24) % 24
          : city.defaultTimeOfDay,
      weather: parsed.weather === 'rain' ? 'rain' : 'clear',
      fogEnabled: parsed.fogEnabled === true,
      playerCharacterPreset:
        typeof parsed.playerCharacterPreset === 'string' && parsed.playerCharacterPreset.trim().length > 0
          ? parsed.playerCharacterPreset.trim()
          : undefined,
      playerCarryProp:
        typeof parsed.playerCarryProp === 'string' ? parsed.playerCarryProp : undefined,
      playerExpression:
        typeof parsed.playerExpression === 'string' ? parsed.playerExpression : undefined,
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export class LocalDevHostAdapter implements JapaHostAdapter {
  readonly mode = 'dev_local_adapter' as const;
  private recentEvents: JapaInteractionEvent[] = [];

  constructor() {
    this.recentEvents = this.loadEventsFromStorage();
  }

  getAuthenticatedIdentity() {
    return {
      trcUserId: 'trc-dev-member-001',
      trcDisplayName: 'TRC Member (Dev Preview)',
      playerCharacterId: 'japa-char-001',
      playerCharacterName: 'Kemi Adeyemi',
    };
  }

  loadPlayerState(): PlayerSaveState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      return deserializeSaveState(window.localStorage.getItem(SAVE_STORAGE_KEY));
    } catch {
      return null;
    }
  }

  savePlayerState(state: PlayerSaveState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveState(state));
    } catch {
      // Storage quota or private browsing mode — fail gracefully
    }
  }

  recordInteraction(
    event: Omit<JapaInteractionEvent, 'eventId' | 'timestampIso' | 'authorityStatus'>,
  ): JapaInteractionEvent {
    const fullEvent: JapaInteractionEvent = {
      ...event,
      eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestampIso: new Date().toISOString(),
      authorityStatus: 'dev_local_pending_grok',
    };
    this.recentEvents = [fullEvent, ...this.recentEvents].slice(0, MAX_LOCAL_EVENTS);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(this.recentEvents));
      }
    } catch {
      // Ignore storage failures
    }
    return fullEvent;
  }

  getRecentEvents(): JapaInteractionEvent[] {
    return [...this.recentEvents];
  }

  requestCityTravel(fromCity: CityId, toCity: CityId): { allowed: boolean; reason?: string } {
    if (!isCityPlayable(toCity)) {
      return {
        allowed: false,
        reason: 'Destination city bundle is not enabled in the live JAPA city catalogue.',
      };
    }
    if (fromCity === toCity) {
      return { allowed: true };
    }
    return { allowed: true };
  }

  private loadEventsFromStorage(): JapaInteractionEvent[] {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(EVENTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_LOCAL_EVENTS) : [];
    } catch {
      return [];
    }
  }
}
