import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";
import type { MatchSnapshot } from "../match-service";
import type { QueueStatus } from "../matchmaking";
import type { RoomView } from "../room-service";
import type { CatalogueItem } from "../theme-service";
import type { TournamentView } from "../tournament-service";
import type { HistoryRecord, RoomInviteRecord, RoomRecord, StatsRecord, TournamentRecord } from "../types";

/**
 * Browser-side client for /api/ludo/*. It never sends an actor, user id or role: the server derives those from
 * the Supabase session. The seat token is the only credential it adds, and it is held by the React host
 * (never handed to the Godot iframe).
 */

export type ApiFailure = { ok: false; status: number; code: string; error: string };
export type ApiResult<T extends object> = ({ ok: true } & T) | ApiFailure;

export interface PublicConfig {
  enabled: boolean;
  realValueEnabled: boolean;
  rulesets?: { classic: { enabled: boolean; version: string }; naija: { enabled: boolean; version: string } };
  roomFeeTrc?: Record<string, number>;
  tournamentFeeTrc?: Record<string, number>;
  tournamentSizes?: number[];
  rentalDurationsDays?: number[];
  turnTimerSeconds?: number;
  reconnectGraceSeconds?: number;
}

export interface SeatSessionInfo {
  token: string;
  expiresAtMs: number;
  seat: number;
  color: number;
  bridgeNonce: string;
}

export interface MatchViewResponse {
  snapshot: MatchSnapshot;
  events: Array<Record<string, unknown> & { type: string }>;
  resync: boolean;
  loadouts: Record<string, Record<string, string>>;
  themes: Array<{ id: string; name: string; kind: string; palette: Record<string, string> }>;
}

export interface ActResponse {
  snapshot: MatchSnapshot;
  replayed: boolean;
  events: Array<Record<string, unknown> & { type: string }>;
  resync: boolean;
}

export type ClientAction = { type: "roll" } | { type: "move"; tokenIndex: number; dieIndex: number } | { type: "resign" };

type Fetch = typeof fetch;

export class LudoApi {
  constructor(private readonly fetchImpl: Fetch = (...a) => fetch(...a), private readonly base = "/api/ludo") {}

  private async call<T extends object>(method: "GET" | "POST", path: string, body?: unknown, seatToken?: string | null): Promise<ApiResult<T>> {
    try {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers["content-type"] = "application/json";
      if (seatToken) headers["x-ludo-seat-token"] = seatToken;
      const res = await this.fetchImpl(`${this.base}${path}`, {
        method,
        headers,
        credentials: "same-origin",
        cache: "no-store",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      let json: Record<string, unknown> = {};
      try {
        json = (await res.json()) as Record<string, unknown>;
      } catch {
        json = {};
      }
      if (res.ok && json.ok !== false) return json as { ok: true } & T;
      return {
        ok: false,
        status: res.status,
        code: typeof json.code === "string" ? json.code : res.status === 401 ? "UNAUTHENTICATED" : "REQUEST_FAILED",
        error: typeof json.error === "string" ? json.error : `Request failed (${res.status})`,
      };
    } catch {
      return { ok: false, status: 0, code: "NETWORK", error: "Network error" };
    }
  }

  config() {
    return this.call<PublicConfig>("GET", "/config");
  }

  /* matchmaking */
  queueStatus() {
    return this.call<{ status: QueueStatus }>("GET", "/queue");
  }
  queueJoin(rulesetId: RulesetId, playerCount: number) {
    return this.call<{ status: QueueStatus }>("POST", "/queue", { action: "join", rulesetId, playerCount });
  }
  queueCancel() {
    return this.call<{ cancelled: boolean }>("POST", "/queue", { action: "cancel" });
  }

  /* rooms */
  myRooms() {
    return this.call<{ rooms: RoomRecord[]; invites: Array<RoomInviteRecord & { roomName: string; hostName: string }> }>("GET", "/rooms");
  }
  createRoom(body: { name: string; rulesetId: RulesetId; playerCount: number; aiFill?: boolean; aiDifficulty?: Difficulty }) {
    return this.call<{ view: RoomView }>("POST", "/rooms", body);
  }
  room(roomId: string) {
    return this.call<{ view: RoomView }>("GET", `/rooms/${encodeURIComponent(roomId)}`);
  }
  roomAction(roomId: string, action: "invite" | "respond" | "ready" | "leave" | "kick" | "start" | "cancel" | "ai-fill" | "rematch", body: Record<string, unknown> = {}) {
    return this.call<{ view?: RoomView; matchId?: string; closed?: boolean; declined?: boolean; refunded?: string }>("POST", `/rooms/${encodeURIComponent(roomId)}/${action}`, body);
  }

  /* tournaments */
  myTournaments() {
    return this.call<{ tournaments: TournamentRecord[]; invites: Array<{ tournament: TournamentRecord; organiserName: string }> }>("GET", "/tournaments");
  }
  createTournament(body: { name: string; rulesetId: RulesetId; size: number; startsAtMs: number; tableSize: number; qualifiersPerTable: number; finalTableSize: number }) {
    return this.call<{ view: TournamentView }>("POST", "/tournaments", body);
  }
  tournament(tournamentId: string) {
    return this.call<{ view: TournamentView }>("GET", `/tournaments/${encodeURIComponent(tournamentId)}`);
  }
  tournamentAction(tournamentId: string, action: "invite" | "respond" | "withdraw" | "ready" | "launch" | "cancel", body: Record<string, unknown> = {}) {
    return this.call<{ view?: TournamentView; withdrawn?: boolean; declined?: boolean; refunded?: string }>("POST", `/tournaments/${encodeURIComponent(tournamentId)}/${action}`, body);
  }

  /* themes */
  themes() {
    return this.call<{ items: CatalogueItem[]; equipped: Record<string, string>; purchasesEnabled: boolean }>("GET", "/themes");
  }
  equipTheme(themeId: string) {
    return this.call<{ equipped: Record<string, string> }>("POST", "/themes", { action: "equip", themeId });
  }
  purchaseTheme(body: { themeId: string; mode: "permanent" | "rental"; rentalDays?: number; requestId: string }) {
    return this.call<Record<string, unknown>>("POST", "/themes", { action: "purchase", ...body });
  }

  /* stats */
  stats(limit = 30) {
    return this.call<{ stats: StatsRecord | null; history: HistoryRecord[] }>("GET", `/stats?limit=${limit}`);
  }

  /* matches */
  match(matchId: string, sinceSeq: number | null) {
    const q = sinceSeq === null ? "" : `?sinceSeq=${Math.max(0, Math.floor(sinceSeq))}`;
    return this.call<MatchViewResponse>("GET", `/matches/${encodeURIComponent(matchId)}/snapshot${q}`);
  }
  /** Reconnect: issues a fresh seat session (the previous token is revoked server-side). */
  reconnect(matchId: string) {
    return this.call<SeatSessionInfo>("POST", `/matches/${encodeURIComponent(matchId)}/session`, {});
  }
  heartbeat(matchId: string) {
    return this.call<{ serverTimeMs: number }>("POST", `/matches/${encodeURIComponent(matchId)}/session`, { heartbeat: true });
  }
  disconnect(matchId: string) {
    return this.call<object>("POST", `/matches/${encodeURIComponent(matchId)}/session`, { disconnect: true });
  }
  act(matchId: string, body: { clientActionId: string; action: ClientAction; expectedSeq?: number }, seatToken: string | null) {
    return this.call<ActResponse>("POST", `/matches/${encodeURIComponent(matchId)}/actions`, body, seatToken);
  }
}
