import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 5 Phone, Social Discovery & Presence schema identifier.
 * Mirrors TRC's `japa.phase5.social.v1` contract so `JapaPhase5HostPort`
 * can swap seamlessly from LocalPredictivePhase5HostPort to `/api/japa/social`.
 *
 * Isolation guarantee:
 * - ZERO real telephone numbers (uses in-world JAPA handle + virtual code only)
 * - ZERO TRC Coin, wallet, raffle, salary, or price fields
 * - Strict adult-only (ageYears >= 18) discovery filter
 * - Local predictive lobby clearly tagged `local_predictive` until TRC realtime ships
 */
export const PHASE5_SOCIAL_SCHEMA = 'japa.phase5.social.v1' as const;

export const PHASE5_MIN_ADULT_AGE = 18;

export type PresenceStatus = 'available' | 'busy' | 'away' | 'invisible';

export type LocationShareScope = 'off' | 'contacts_only' | 'district_lobby';

export type PhoneSectionTab = 'contacts' | 'messages' | 'discover' | 'events' | 'presence';

export interface PhoneIdentity {
  /** In-world JAPA handle — never a real user telephone number */
  handle: string;
  /** In-world virtual JAPA phone code (e.g. JAPA-VI-4821) */
  virtualCode: string;
}

export interface PhoneContact {
  contactId: string;
  displayName: string;
  handle: string;
  ageYears: number;
  occupation: string;
  cityId: CityId;
  source: 'world_character' | 'discovered_peer';
  muted: boolean;
  blocked: boolean;
  reported: boolean;
  addedAtIso: string;
}

export interface PhoneMessage {
  messageId: string;
  senderId: string;
  senderName: string;
  atIso: string;
  kind: 'text' | 'voice_note' | 'missed_call' | 'meetup_card';
  body: string;
  read: boolean;
}

export interface PhoneMessageThread {
  contactId: string;
  contactName: string;
  messages: PhoneMessage[];
  lastMessageAtIso: string;
}

export interface DiscoverablePeer {
  peerId: string;
  displayName: string;
  handle: string;
  ageYears: number;
  occupation: string;
  cityId: CityId;
  districtId: string;
  activityHint: string;
  lobbyNodeLabel: string;
  introduced: boolean;
  contactExchanged: boolean;
  declined: boolean;
  blocked: boolean;
}

export interface LobbyPeerPresence {
  peerId: string;
  displayName: string;
  handle: string;
  ageYears: number;
  cityId: CityId;
  districtId: string;
  status: Exclude<PresenceStatus, 'invisible'>;
  nodeLabel: string;
  mode: 'local_predictive' | 'trc_realtime';
}

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'expired';

export interface PhoneInvitation {
  invitationId: string;
  fromContactId: string;
  fromName: string;
  cityId: CityId;
  venueLabel: string;
  title: string;
  note: string;
  createdAtIso: string;
  expiresAtIso: string;
  status: InvitationStatus;
}

export interface PresenceProfile {
  status: PresenceStatus;
  discoverable: boolean;
  locationSharing: LocationShareScope;
  locationExpiresAtIso: string | null;
  activeLobbyId: string;
  activeLobbyNode: string;
  checkedInAtIso: string | null;
}

export interface SocialPhoneState {
  schema: typeof PHASE5_SOCIAL_SCHEMA;
  revision: number;
  characterId: string;
  playerAgeYears: number;
  cityId: CityId;
  phoneIdentity: PhoneIdentity;
  presence: PresenceProfile;
  contacts: PhoneContact[];
  threads: PhoneMessageThread[];
  discoverablePeers: DiscoverablePeer[];
  invitations: PhoneInvitation[];
  lobbyPeers: LobbyPeerPresence[];
  lastUpdatedAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase5ActionType =
  | 'tick'
  | 'update_presence'
  | 'checkin_lobby_node'
  | 'introduce_peer'
  | 'exchange_contact'
  | 'decline_peer'
  | 'send_message'
  | 'mark_thread_read'
  | 'send_invitation'
  | 'respond_invitation'
  | 'toggle_mute_contact'
  | 'toggle_block_contact'
  | 'report_contact';

export interface Phase5ActionRequest {
  schema: typeof PHASE5_SOCIAL_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase5ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  playerAgeYears?: number;
  interactionId?: string;
  contactId?: string;
  peerId?: string;
  messageBody?: string;
  messageKind?: 'text' | 'voice_note';
  invitationId?: string;
  invitationResponse?: 'accepted' | 'declined';
  venueLabel?: string;
  inviteTitle?: string;
  inviteNote?: string;
  presencePatch?: {
    status?: PresenceStatus;
    discoverable?: boolean;
    locationSharing?: LocationShareScope;
    locationDurationMinutes?: number;
  };
  lobbyNodeLabel?: string;
  muted?: boolean;
  blocked?: boolean;
  reportReason?: string;
  /** Optional custom peer candidate for validation testing */
  peerCandidate?: {
    peerId: string;
    displayName: string;
    ageYears: number;
    handle: string;
    occupation: string;
  };
}

export type Phase5ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'underage'
  | 'unknown_contact'
  | 'unknown_peer'
  | 'unknown_invitation'
  | 'blocked'
  | 'declined'
  | 'invitation_expired'
  | 'empty_message'
  | 'idempotency_replay';

export interface Phase5ActionResult {
  ok: boolean;
  state: SocialPhoneState;
  appliedAction?: Phase5ActionType;
  rejectCode?: Phase5ActionRejectCode;
  message: string;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface Phase5HudSocialSlice {
  phoneHandle: string;
  presenceStatus: PresenceStatus;
  discoverable: boolean;
  locationSharing: LocationShareScope;
  contactCount: number;
  unreadMessageCount: number;
  pendingInvitationCount: number;
  nearbyLobbyPeerCount: number;
  activeLobbyNode: string;
  socialRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
