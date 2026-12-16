import type { CityId } from '@/games/japa/studio/contracts/types';
import { applyPhase5ActionLocal } from './applyAction';
import {
  buildVirtualPhoneIdentity,
  createStarterContacts,
  createStarterInvitations,
  createStarterLobbyPeers,
  createStarterThreads,
  getDistrictLobbyId,
  getDistrictLobbyNodeName,
  PHASE5_DISCOVERABLE_PEERS,
} from './catalogues';
import {
  PHASE5_MIN_ADULT_AGE,
  PHASE5_SOCIAL_SCHEMA,
  Phase5ActionRequest,
  Phase5ActionResult,
  Phase5HudSocialSlice,
  SocialPhoneState,
} from './types';

export interface JapaPhase5HostPort {
  readonly authorityMode: 'local_predictive' | 'trc_authoritative';
  loadSocialState(): Promise<SocialPhoneState>;
  applyPhase5Action(req: Phase5ActionRequest): Promise<Phase5ActionResult>;
}

export const PHASE5_INTERACTION_IDS = {
  plazaBoard: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:plaza_board:browse`,
  lobbyNode: (cityId: CityId, districtId: string) =>
    `japa:${cityId}:${districtId}:lobby_node:checkin`,
} as const;

const PHASE5_STORAGE_KEY = 'japa_trc_dev_phase5_social_v1';

export function createInitialSocialPhoneState(
  characterId: string,
  preferredName: string,
  cityId: CityId,
  playerAgeYears = 26,
  nowIso = new Date().toISOString(),
): SocialPhoneState {
  return {
    schema: PHASE5_SOCIAL_SCHEMA,
    revision: 1,
    characterId,
    playerAgeYears: Math.max(PHASE5_MIN_ADULT_AGE, Math.floor(playerAgeYears)),
    cityId,
    phoneIdentity: buildVirtualPhoneIdentity(characterId, preferredName),
    presence: {
      status: 'available',
      discoverable: true,
      locationSharing: 'off',
      locationExpiresAtIso: null,
      activeLobbyId: getDistrictLobbyId(cityId),
      activeLobbyNode: getDistrictLobbyNodeName(cityId),
      checkedInAtIso: null,
    },
    contacts: createStarterContacts(nowIso),
    threads: createStarterThreads(nowIso),
    discoverablePeers: PHASE5_DISCOVERABLE_PEERS.map((p) => ({ ...p })),
    invitations: createStarterInvitations(nowIso),
    lobbyPeers: createStarterLobbyPeers(),
    lastUpdatedAtIso: nowIso,
    recentIdempotencyKeys: [],
  };
}

export function toPhase5HudSlice(
  state: SocialPhoneState,
  authorityMode: 'local_predictive' | 'trc_authoritative',
): Phase5HudSocialSlice {
  const unreadMessageCount = state.threads.reduce(
    (sum, t) => sum + t.messages.filter((m) => !m.read).length,
    0,
  );
  const pendingInvitationCount = state.invitations.filter(
    (i) => i.status === 'pending',
  ).length;
  const nearbyLobbyPeerCount = state.lobbyPeers.filter(
    (p) => p.cityId === state.cityId,
  ).length;

  return {
    phoneHandle: state.phoneIdentity.handle,
    presenceStatus: state.presence.status,
    discoverable: state.presence.discoverable,
    locationSharing: state.presence.locationSharing,
    contactCount: state.contacts.filter((c) => !c.blocked).length,
    unreadMessageCount,
    pendingInvitationCount,
    nearbyLobbyPeerCount,
    activeLobbyNode: state.presence.activeLobbyNode,
    socialRevision: state.revision,
    authorityMode,
  };
}

/**
 * Local predictive Phase 5 host port backed by `applyPhase5ActionLocal` and localStorage.
 * Drop-in replaceable with TRC's `/api/japa/social` and realtime presence service.
 */
export class LocalPredictivePhase5HostPort implements JapaPhase5HostPort {
  readonly authorityMode = 'local_predictive' as const;
  private state: SocialPhoneState;

  constructor(
    characterId: string,
    preferredName: string,
    initialCityId: CityId,
    playerAgeYears = 26,
  ) {
    this.state =
      this.readFromStorage(characterId, preferredName) ??
      createInitialSocialPhoneState(characterId, preferredName, initialCityId, playerAgeYears);
  }

  async loadSocialState(): Promise<SocialPhoneState> {
    this.writeToStorage(this.state);
    return structuredClone(this.state);
  }

  async applyPhase5Action(req: Phase5ActionRequest): Promise<Phase5ActionResult> {
    const result = applyPhase5ActionLocal(this.state, req);
    if (result.ok) {
      this.state = result.state;
      this.writeToStorage(this.state);
    }
    return {
      ...result,
      state: structuredClone(result.state),
    };
  }

  private readFromStorage(expectedCharacterId: string, preferredName: string): SocialPhoneState | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem(PHASE5_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SocialPhoneState>;
      if (
        parsed &&
        parsed.schema === PHASE5_SOCIAL_SCHEMA &&
        typeof parsed.revision === 'number' &&
        parsed.phoneIdentity &&
        parsed.presence &&
        Array.isArray(parsed.contacts)
      ) {
        const base = createInitialSocialPhoneState(
          parsed.characterId ?? expectedCharacterId,
          preferredName,
          parsed.cityId ?? 'lagos',
          parsed.playerAgeYears ?? 26,
        );
        return {
          ...base,
          ...parsed,
          presence: { ...base.presence, ...parsed.presence },
          contacts: parsed.contacts.filter((c) => c.ageYears >= PHASE5_MIN_ADULT_AGE),
          discoverablePeers: Array.isArray(parsed.discoverablePeers)
            ? parsed.discoverablePeers.filter((p) => p.ageYears >= PHASE5_MIN_ADULT_AGE)
            : base.discoverablePeers,
          threads: Array.isArray(parsed.threads) ? parsed.threads : base.threads,
          invitations: Array.isArray(parsed.invitations) ? parsed.invitations : base.invitations,
          lobbyPeers: Array.isArray(parsed.lobbyPeers) ? parsed.lobbyPeers : base.lobbyPeers,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private writeToStorage(state: SocialPhoneState): void {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      window.localStorage.setItem(PHASE5_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fail gracefully in restricted storage environments
    }
  }
}
