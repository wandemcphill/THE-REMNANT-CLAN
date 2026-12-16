/**
 * JAPA Platform Bridge — TRC host ↔ JAPA module (identity + save/load only).
 * Identity and character save/load only — no economic APIs.
 */

export type JapaBridgeStatus = 'success' | 'failure' | 'pending' | 'disconnected';

export interface JapaBridgeResult<T> {
  status: JapaBridgeStatus;
  data?: T;
  errorCode?: string;
  errorMessage?: string;
  isDevelopmentData: boolean;
  timestampIso: string;
}

export interface JapaTrcIdentity {
  trcUserId: string;
  username: string;
  displayName: string;
  isAuthenticatedByTRC: boolean;
}

export interface JapaPlayerRecord {
  japaPlayerId: string;
  trcUserId: string;
}

export interface JapaCharacterSave {
  characterId: string;
  playerId: string;
  displayName: string;
  cityId: string;
  characterAssetId: string | null;
  appearance: Record<string, unknown>;
  position: { x: number; y: number; z: number; yaw: number };
  saveBlob: Record<string, unknown>;
  updatedAt: string | null;
}

export interface JapaPlatformBridge {
  getIdentity(): JapaTrcIdentity;
  ensurePlayer(): Promise<JapaBridgeResult<JapaPlayerRecord>>;
  loadCharacter(): Promise<JapaBridgeResult<JapaCharacterSave | null>>;
  saveCharacter(
    payload: Omit<JapaCharacterSave, 'characterId' | 'playerId' | 'updatedAt'> & {
      characterId?: string;
    },
  ): Promise<JapaBridgeResult<JapaCharacterSave>>;
}

function stamp<T>(
  partial: Omit<JapaBridgeResult<T>, 'timestampIso' | 'isDevelopmentData'> & {
    isDevelopmentData?: boolean;
  },
): JapaBridgeResult<T> {
  return {
    ...partial,
    isDevelopmentData: partial.isDevelopmentData ?? false,
    timestampIso: new Date().toISOString(),
  };
}

export function createJapaProductionBridge(identity: JapaTrcIdentity): JapaPlatformBridge {
  return {
    getIdentity: () => identity,
    async ensurePlayer() {
      try {
        const res = await fetch('/api/japa/player', { method: 'POST' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return stamp({
            status: 'failure',
            errorCode: 'PLAYER_ENSURE_FAILED',
            errorMessage: json.error || res.statusText,
          });
        }
        return stamp({
          status: 'success',
          data: {
            japaPlayerId: json.japaPlayerId as string,
            trcUserId: json.trcUserId as string,
          },
        });
      } catch (err) {
        return stamp({
          status: 'failure',
          errorCode: 'NETWORK',
          errorMessage: err instanceof Error ? err.message : 'Network error',
        });
      }
    },
    async loadCharacter() {
      try {
        const res = await fetch('/api/japa/character');
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return stamp({
            status: 'failure',
            errorCode: 'CHARACTER_LOAD_FAILED',
            errorMessage: json.error || res.statusText,
          });
        }
        return stamp({
          status: 'success',
          data: (json.character as JapaCharacterSave | null) ?? null,
        });
      } catch (err) {
        return stamp({
          status: 'failure',
          errorCode: 'NETWORK',
          errorMessage: err instanceof Error ? err.message : 'Network error',
        });
      }
    },
    async saveCharacter(payload) {
      try {
        const res = await fetch('/api/japa/character', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return stamp({
            status: 'failure',
            errorCode: 'CHARACTER_SAVE_FAILED',
            errorMessage: json.error || res.statusText,
          });
        }
        return stamp({
          status: 'success',
          data: json.character as JapaCharacterSave,
        });
      } catch (err) {
        return stamp({
          status: 'failure',
          errorCode: 'NETWORK',
          errorMessage: err instanceof Error ? err.message : 'Network error',
        });
      }
    },
  };
}
