/**
 * TRC WHOT ARENA — client network adapter.
 *
 * Everything the browser knows about money, identity and results comes from the server through these typed wrappers.
 * The client only ever sends INTENTS (play this card, join this queue); the server decides, escrows, settles.
 * This module also owns the purely cosmetic local profile used for offline practice (no wallet, no prizes).
 */
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';
import type {
  PublicMatch,
  MatchSnapshot,
  ClientAction,
} from '@/lib/whot/match-service';
import type { RoomListing, CreateRoomInput, RoomFilters } from '@/lib/whot/room-service';
import type { TournamentListing, CreateTournamentInput } from '@/lib/whot/tournament-service';
import type { QueueStatus } from '@/lib/whot/matchmaking';
import type { PublicSocialEvent } from '@/lib/whot/social-service';
import type { PlayerStatsRow } from '@/lib/whot/types';
import {
  NIGERIAN_AVATAR_REGISTRY,
  type AvatarCustomisationState,
} from '@/lib/games/whot/avatars/registry';
import type { CardThemeId } from '@/lib/games/whot/cards/catalogue';
import type { ServerAdCampaign } from '@/games/trc-whot-arena/game/advertising/adController';

export type { PublicMatch, MatchSnapshot, ClientAction, RoomListing, TournamentListing, QueueStatus, PublicSocialEvent, PlayerStatsRow };

export type GraphicsQualityMode = 'auto' | 'high' | 'balanced' | 'low';

export interface AIPracticeProgress {
  version: 1;
  level: number;
  gamesPlayed: number;
  wins: number;
  processedMatchIds: string[];
}

// ── Typed fetch ───────────────────────────────────────────────────────────────

export type ApiResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code?: string; error: string };

async function call<T extends object>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...init,
      headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
    });
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      /* non-JSON error body */
    }
    if (!res.ok || json.ok === false) {
      const error =
        res.status === 401
          ? 'Please sign in to TRC to play online.'
          : res.status === 429
          ? 'Slow down a little and try again.'
          : typeof json.error === 'string'
          ? json.error
          : 'Something went wrong. Try again.';
      return { ok: false, status: res.status, code: typeof json.code === 'string' ? json.code : undefined, error };
    }
    return json as { ok: true } & T;
  } catch {
    return { ok: false, status: 0, code: 'NETWORK', error: 'You appear to be offline.' };
  }
}

const post = <T extends object>(path: string, body: unknown = {}) =>
  call<T>(path, { method: 'POST', body: JSON.stringify(body) });

const qs = (obj: Record<string, string | number | boolean | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

// ── Public config ─────────────────────────────────────────────────────────────

export interface WhotConfig {
  enabled: boolean;
  persistent?: boolean;
  realValueEnabled: boolean;
  commissionPercent?: number;
  stakeTiers?: number[];
  minStakeTrc?: number;
  maxStakeTrc?: number;
  turnTimerSeconds?: number;
  reconnectGraceSeconds?: number;
  rulesets?: { id: string; version: number; name: string; minPlayers: number; maxPlayers: number; approvedForPaidCompetitive: boolean }[];
}

export interface WhotProfile {
  userId: string;
  displayName: string;
  username?: string | null;
  profilePhotoUrl?: string | null;
  avatarId: string;
  cardTheme: string;
  tableTheme: string;
  soundEnabled: boolean;
  musicEnabled: boolean;
  announcerEnabled: boolean;
  reduceEffects: boolean;
  muteGifts: boolean;
  muteChat: boolean;
  graphics: GraphicsQualityMode;
  highestAiLevel: number;
  aiPracticeProgress: AIPracticeProgress;
  stats: PlayerStatsRow | null;
  rulesets: { id: string; name: string; ruleset: WhotRuleset; createdAt: number }[];
  activeMatchId: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  username: string | null;
  value: number;
  gamesPlayed: number;
  wins: number;
  winRate: number;
}

export const whotApi = {
  config: () => call<Omit<WhotConfig, 'enabled'> & { enabled: boolean }>('/api/whot/config'),
  profile: () => call<WhotProfile>('/api/whot/profile'),
  updatePreferences: (patch: Partial<Pick<WhotProfile, 'avatarId' | 'cardTheme' | 'tableTheme' | 'soundEnabled' | 'musicEnabled' | 'announcerEnabled' | 'reduceEffects' | 'muteGifts' | 'muteChat' | 'graphics'>>) =>
    call<object>('/api/whot/profile', { method: 'PATCH', body: JSON.stringify(patch) }),
  recordPracticeResult: (result: { level: number; won: boolean; matchId: string }) =>
    post<{ highestAiLevel: number; aiPracticeProgress: AIPracticeProgress; promoted: boolean; challengeReset: boolean; replayed: boolean }>('/api/whot/practice', result),
  saveRuleset: (name: string, ruleset: WhotRuleset) => post<{ saved: { id: string } }>('/api/whot/profile', { name, ruleset }),
  deleteRuleset: (id: string) => call<object>(`/api/whot/profile${qs({ id })}`, { method: 'DELETE' }),

  queueStatus: () =>
    call<{ status: QueueStatus; lobby: { stakeTrc: number; playerCount: number; waiting: number }[] }>('/api/whot/queue'),
  queueJoin: (input: { rulesetId: string; playerCount: number; stake: number; termsAccepted?: boolean }) => post<{ status: QueueStatus }>('/api/whot/queue', input),
  queueLeave: () => call<object>('/api/whot/queue', { method: 'DELETE' }),

  rooms: (filters: Partial<Record<keyof RoomFilters | 'paid', string | number | boolean | undefined>> = {}) =>
    call<{ rooms: RoomListing[] }>(`/api/whot/rooms${qs(filters as Record<string, string | number | boolean | undefined>)}`),
  createRoom: (input: Partial<CreateRoomInput>) => post<{ room: RoomListing }>('/api/whot/rooms', input),
  room: (ref: string, ctx: { code?: string; passcode?: string } = {}) =>
    call<{
      room: RoomListing;
      seats: { seat: number; userId: string; displayName: string; avatarId: string; ready: boolean }[];
      you: { seated: boolean; waitlisted: boolean; isHost: boolean; waitlistPosition: number | null };
    }>(`/api/whot/rooms/${encodeURIComponent(ref)}${qs(ctx)}`),
  roomAction: (ref: string, action: 'join' | 'leave' | 'ready' | 'waitlist' | 'leave-waitlist' | 'start' | 'cancel', body: Record<string, unknown> = {}) =>
    post<{ room?: RoomListing; seat?: number; position?: number; matchId?: string; cancelled?: boolean }>(`/api/whot/rooms/${encodeURIComponent(ref)}/${action}`, body),

  tournaments: (filters: { status?: string; paid?: string } = {}) => call<{ tournaments: TournamentListing[] }>(`/api/whot/tournaments${qs(filters)}`),
  createTournament: (input: Partial<CreateTournamentInput>) => post<{ tournament: TournamentListing }>('/api/whot/tournaments', input),
  tournament: (ref: string, code?: string) =>
    call<{
      tournament: TournamentListing;
      entrants: { slot: number; userId: string; displayName: string; avatarId: string; status: string; eliminatedRound: number | null }[];
      tables: { id?: string; round?: number; tableNumber?: number; matchId?: string | null; status?: string }[];
      you: { registered: boolean; isOrganiser: boolean };
    }>(`/api/whot/tournaments/${encodeURIComponent(ref)}${qs({ code })}`),
  tournamentAction: (ref: string, action: 'register' | 'withdraw' | 'cancel' | 'launch', body: Record<string, unknown> = {}) =>
    post<object>(`/api/whot/tournaments/${encodeURIComponent(ref)}/${action}`, body),

  snapshot: (matchId: string, code?: string) => call<{ snapshot: MatchSnapshot }>(`/api/whot/matches/${encodeURIComponent(matchId)}/snapshot${qs({ code })}`),
  session: (matchId: string) => post<{ token: string; expiresAt: number }>(`/api/whot/matches/${encodeURIComponent(matchId)}/session`),
  act: (matchId: string, seatToken: string, action: ClientAction) =>
    post<{ snapshot: MatchSnapshot; replayed: boolean }>(`/api/whot/matches/${encodeURIComponent(matchId)}/actions`, {
      clientActionId: action.clientActionId,
      seatToken,
      action,
    }),
  social: (matchId: string, since = 0, code?: string) =>
    call<{ channel: string; events: PublicSocialEvent[] }>(`/api/whot/matches/${encodeURIComponent(matchId)}/social${qs({ since, code })}`),
  postSocial: (matchId: string, body: { kind: 'chat' | 'emoji' | 'sticker'; body: string; clientEventId?: string; code?: string }) =>
    post<{ event?: PublicSocialEvent }>(`/api/whot/matches/${encodeURIComponent(matchId)}/social`, body),
  report: (matchId: string, reason: string) => post<{ id: string }>(`/api/whot/matches/${encodeURIComponent(matchId)}/social`, { report: reason }),

  leaderboard: (category: string, period: string) => call<{ rows: LeaderboardEntry[] }>(`/api/whot/leaderboard${qs({ category, period, limit: 25 })}`),
  ads: () => call<{ campaigns: ServerAdCampaign[] }>('/api/whot/ads'),
};

/** Fire-and-forget billboard telemetry (impression/click). Only for sponsor creatives; never blocks gameplay. */
export function reportAdTelemetry(campaignId: string, surface: 'waiting_room' | 'round_break' | 'results' | 'podium' | 'leaderboard', kind: 'impression' | 'click'): void {
  try {
    void fetch('/api/arena/ads/telemetry', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        interactionId: `${campaignId}:${surface}:${kind}:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
        campaignId,
        surface,
        kind,
        renderedAtMs: Date.now(),
        tabVisible: typeof document === 'undefined' ? true : document.visibilityState === 'visible',
      }),
    });
  } catch {
    /* telemetry must never break the lounge */
  }
}

export function newClientActionId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `a_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

// ── Cosmetic local profile (offline practice only; no wallet, no prizes, no demo money) ──

export interface LocalPlayerProfile {
  userId: string;
  displayName: string;
  selectedAvatarId: string;
  avatarCustomisations: Record<string, AvatarCustomisationState>;
  /** Cosmetic only: earned by completing matches; spent on avatar style packs. Never convertible to TRC Coin. */
  avatarCustomisationTokens: number;
  unlockedAvatarStylePacks: string[];
  preferredCardTheme: CardThemeId;
  graphicsQuality: GraphicsQualityMode;
  highestUnlockedAiLevel: number;
  aiPracticeProgress: AIPracticeProgress;
  savedRulesets: WhotRuleset[];
}

const PROFILE_KEY = 'trc_whot_arena_profile_v2';

export function defaultLocalProfile(): LocalPlayerProfile {
  return {
    userId: 'local_player',
    displayName: 'You',
    selectedAvatarId: NIGERIAN_AVATAR_REGISTRY[0].avatarId,
    avatarCustomisations: {},
    avatarCustomisationTokens: 0,
    unlockedAvatarStylePacks: [],
    preferredCardTheme: 'classic_nigerian' as CardThemeId,
    graphicsQuality: 'auto',
    highestUnlockedAiLevel: 1,
    aiPracticeProgress: { version: 1, level: 1, gamesPlayed: 0, wins: 0, processedMatchIds: [] },
    savedRulesets: [],
  };
}

export function loadLocalPlayerProfile(): LocalPlayerProfile {
  const base = defaultLocalProfile();
  try {
    if (typeof window === 'undefined') return base;
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<LocalPlayerProfile>;
    const progress = p.aiPracticeProgress && typeof p.aiPracticeProgress === 'object'
      ? p.aiPracticeProgress as Partial<AIPracticeProgress>
      : {};
    const hasCurrentProgress = progress.version === 1;
    const lvl = hasCurrentProgress ? Number(p.highestUnlockedAiLevel) : 1;
    const gamesPlayed = Math.max(0, Math.min(4, Math.floor(Number(progress.gamesPlayed) || 0)));
    const wins = Math.max(0, Math.min(gamesPlayed, Math.floor(Number(progress.wins) || 0)));
    return {
      ...base,
      selectedAvatarId: NIGERIAN_AVATAR_REGISTRY.some((a) => a.avatarId === p.selectedAvatarId) ? (p.selectedAvatarId as string) : base.selectedAvatarId,
      avatarCustomisations: p.avatarCustomisations && typeof p.avatarCustomisations === 'object' ? p.avatarCustomisations : {},
      avatarCustomisationTokens: Math.max(0, Math.floor(Number(p.avatarCustomisationTokens) || 0)),
      unlockedAvatarStylePacks: Array.isArray(p.unlockedAvatarStylePacks) ? p.unlockedAvatarStylePacks.filter((x) => typeof x === 'string') : [],
      preferredCardTheme: (p.preferredCardTheme as CardThemeId) ?? base.preferredCardTheme,
      graphicsQuality: (['auto', 'high', 'balanced', 'low'] as const).includes(p.graphicsQuality as GraphicsQualityMode) ? (p.graphicsQuality as GraphicsQualityMode) : 'auto',
      highestUnlockedAiLevel: Number.isFinite(lvl) ? Math.min(5, Math.max(1, Math.floor(lvl))) : 1,
      aiPracticeProgress: {
        version: 1,
        level: Number.isFinite(lvl) ? Math.min(5, Math.max(1, Math.floor(lvl))) : 1,
        gamesPlayed,
        wins,
        processedMatchIds: Array.isArray(progress.processedMatchIds) ? progress.processedMatchIds.filter((x): x is string => typeof x === 'string').slice(-128) : [],
      },
      savedRulesets: Array.isArray(p.savedRulesets) ? p.savedRulesets : [],
    };
  } catch {
    return base;
  }
}

export function saveLocalPlayerProfile(profile: LocalPlayerProfile): void {
  try {
    if (typeof window === 'undefined') return;
    // userId/displayName are never persisted: online identity always comes from the signed-in TRC session.
    const { userId: _u, displayName: _d, ...rest } = profile;
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(rest));
  } catch {
    /* storage may be blocked; practice still works */
  }
}
