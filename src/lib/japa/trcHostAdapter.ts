/**
 * TRC-backed JapaHostAdapter for the AI Studio world module.
 * Sync save surface matches Studio contract; server persistence is best-effort via character API.
 */

import {
  LocalDevHostAdapter,
  deserializeSaveState,
  serializeSaveState,
} from '@/games/japa/studio/contracts/localHostAdapter';
import { getCityById, isCityPlayable } from '@/games/japa/studio/contracts/cityCatalogue';
import type {
  CityId,
  JapaHostAdapter,
  JapaInteractionEvent,
  PlayerSaveState,
} from '@/games/japa/studio/contracts/types';
import type { JapaPlatformBridge, JapaTrcIdentity } from '@/lib/japa/bridge';

const SAVE_STORAGE_KEY = 'japa_trc_authoritative_save_v1';
const EVENTS_STORAGE_KEY = 'japa_trc_authoritative_events_v1';
const MAX_EVENTS = 40;

export class TrcJapaHostAdapter implements JapaHostAdapter {
  readonly mode = 'trc_authoritative' as const;
  private recentEvents: JapaInteractionEvent[] = [];
  private characterId: string | null = null;

  constructor(
    private readonly identity: JapaTrcIdentity,
    private readonly bridge: JapaPlatformBridge,
  ) {
    this.recentEvents = this.readEvents();
    void this.hydrateFromServer();
  }

  getAuthenticatedIdentity() {
    return {
      trcUserId: this.identity.trcUserId,
      trcDisplayName: this.identity.displayName || this.identity.username,
      playerCharacterId: this.characterId || `japa-char-${this.identity.trcUserId.slice(0, 8)}`,
      playerCharacterName: this.identity.displayName || this.identity.username,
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
    const stamped: PlayerSaveState = {
      ...state,
      trcUserId: this.identity.trcUserId,
      playerName: this.identity.displayName || this.identity.username,
      playerCharacterId:
        this.characterId || state.playerCharacterId || this.getAuthenticatedIdentity().playerCharacterId,
      savedAtIso: new Date().toISOString(),
    };
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveState(stamped));
      }
    } catch {
      /* ignore quota */
    }
    void this.persistToServer(stamped);
  }

  recordInteraction(
    event: Omit<JapaInteractionEvent, 'eventId' | 'timestampIso' | 'authorityStatus'>,
  ): JapaInteractionEvent {
    const fullEvent: JapaInteractionEvent = {
      ...event,
      eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestampIso: new Date().toISOString(),
      authorityStatus: 'dev_local_pending_grok',
      trcUserId: this.identity.trcUserId,
    };
    this.recentEvents = [fullEvent, ...this.recentEvents].slice(0, MAX_EVENTS);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(this.recentEvents));
      }
    } catch {
      /* ignore */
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
    if (fromCity === toCity) return { allowed: true };
    return { allowed: true };
  }

  private readEvents(): JapaInteractionEvent[] {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(EVENTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_EVENTS) : [];
    } catch {
      return [];
    }
  }

  private async hydrateFromServer() {
    try {
      await this.bridge.ensurePlayer();
      const loaded = await this.bridge.loadCharacter();
      if (loaded.status !== 'success' || !loaded.data) return;
      this.characterId = loaded.data.characterId;
      const blob = loaded.data.saveBlob as { studioSave?: PlayerSaveState } | undefined;
      if (blob?.studioSave) {
        const city = getCityById(blob.studioSave.cityId);
        if (city && isCityPlayable(city.cityId)) {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveState(blob.studioSave));
          }
        }
      }
    } catch {
      /* server optional during mount */
    }
  }

  private async persistToServer(state: PlayerSaveState) {
    try {
      const result = await this.bridge.saveCharacter({
        characterId: this.characterId || undefined,
        displayName: state.playerName,
        cityId: state.cityId,
        characterAssetId: null,
        appearance: {
          araPreset: state.playerCharacterPreset ?? null,
          carryProp: state.playerCarryProp ?? null,
          expression: state.playerExpression ?? null,
        },
        position: {
          x: state.position.x,
          y: state.position.y,
          z: state.position.z,
          yaw: state.heading,
        },
        saveBlob: {
          studioSave: state,
          schema: 'japa.studio.player_save_v1',
        },
      });
      if (result.status === 'success' && result.data?.characterId) {
        this.characterId = result.data.characterId;
      }
    } catch {
      /* keep local save */
    }
  }
}

/** Dev-only fallback when TRC identity is unavailable. */
export function createDevJapaHostAdapter(): JapaHostAdapter {
  return new LocalDevHostAdapter();
}
