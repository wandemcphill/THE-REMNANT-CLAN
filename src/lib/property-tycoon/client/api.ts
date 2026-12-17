import type { TycoonSnapshot } from "@/lib/games/property-tycoon/types";
import type { ChatChannel, ChatMessage } from "../chat";
import type { TournamentView } from "../tournament-service";
import type { PublicRoomView } from "../types";

/**
 * Browser-side client for /api/property-tycoon/*. It never sends an actor, user id or role:
 * the server derives those from the Supabase session. The seat token is the only credential it
 * adds, and it is held by the React host (never handed to the Godot iframe).
 */

export interface SeatSessionInfo {
  roomId: string;
  seat: number;
  seatToken: string;
  expiresAtMs: number;
  bridgeNonce: string;
}

export type ApiFailure = { ok: false; status: number; code: string; error: string };
export type ApiResult<T extends object> = ({ ok: true } & T) | ApiFailure;

export interface SnapshotResponse {
  snapshot: TycoonSnapshot;
  events: Array<Record<string, unknown> & { seq: number; kind?: string }>;
  highestSeq: number;
  role: "player" | "spectator";
  presence: { players: number; spectators: number };
}

export interface RoomByMatchResponse {
  room: PublicRoomView;
  viewerIsHost: boolean;
  viewerReady: boolean;
}

export interface CreateRoomBody {
  visibility?: string;
  mode?: string;
  objective?: string;
  maxPlayers?: number;
  entryTrc?: number;
  durationSec?: number;
  turnTimerSec?: number;
}

type Fetch = typeof fetch;

export class TycoonApi {
  constructor(private readonly fetchImpl: Fetch = (...a) => fetch(...a), private readonly base = "/api/property-tycoon") {}

  private async call<T extends object>(method: "GET" | "POST", path: string, body?: unknown, seatToken?: string | null): Promise<ApiResult<T>> {
    try {
      const headers: Record<string, string> = {};
      if (body !== undefined) headers["content-type"] = "application/json";
      if (seatToken) headers["x-ptt-seat-token"] = seatToken;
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
    return this.call<{ enabled: boolean; realValueEnabled: boolean }>("GET", "/config");
  }
  listRooms() {
    return this.call<{ rooms: PublicRoomView[] }>("GET", "/rooms");
  }
  createRoom(body: CreateRoomBody) {
    return this.call<{ room: PublicRoomView; session: SeatSessionInfo }>("POST", "/rooms", body);
  }
  joinByCode(code: string) {
    return this.call<{ room: PublicRoomView; session: SeatSessionInfo }>("POST", "/rooms/join", { code });
  }
  joinRoom(roomId: string) {
    return this.call<{ room: PublicRoomView; session: SeatSessionInfo }>("POST", `/rooms/${encodeURIComponent(roomId)}/join`, {});
  }
  getRoom(roomId: string) {
    return this.call<{ room: PublicRoomView }>("GET", `/rooms/${encodeURIComponent(roomId)}`);
  }
  setReady(roomId: string, ready: boolean) {
    return this.call<{ room: PublicRoomView }>("POST", `/rooms/${encodeURIComponent(roomId)}/ready`, { ready });
  }
  leaveRoom(roomId: string) {
    return this.call<{ room: PublicRoomView | null }>("POST", `/rooms/${encodeURIComponent(roomId)}/leave`, {});
  }
  startRoom(roomId: string) {
    return this.call<{ matchId: string; room: PublicRoomView }>("POST", `/rooms/${encodeURIComponent(roomId)}/start`, {});
  }
  cancelRoom(roomId: string) {
    return this.call<{ refunded: number }>("POST", `/rooms/${encodeURIComponent(roomId)}/cancel`, {});
  }
  roomByMatch(matchId: string) {
    return this.call<RoomByMatchResponse>("GET", `/matches/${encodeURIComponent(matchId)}/room`);
  }
  snapshot(matchId: string, sinceSeq: number) {
    return this.call<SnapshotResponse>("GET", `/matches/${encodeURIComponent(matchId)}/snapshot?since=${Math.max(0, Math.floor(sinceSeq))}`);
  }
  /** Reconnect: issues a fresh seat session (the previous token is revoked server-side). */
  reconnect(matchId: string) {
    return this.call<{ session: SeatSessionInfo }>("POST", `/matches/${encodeURIComponent(matchId)}/session`, {});
  }
  heartbeat(matchId: string, seatToken: string) {
    return this.call<{ serverTimeMs: number }>("POST", `/matches/${encodeURIComponent(matchId)}/session`, { heartbeat: true }, seatToken);
  }
  submitAction(
    matchId: string,
    action: { type: string; clientActionId: string; payload?: Record<string, unknown>; expectedVersion?: number },
    seatToken: string | null
  ) {
    return this.call<{ snapshot: TycoonSnapshot; deduplicated: boolean; highestSeq: number }>(
      "POST",
      `/matches/${encodeURIComponent(matchId)}/actions`,
      { type: action.type, clientActionId: action.clientActionId, payload: action.payload, expectedVersion: action.expectedVersion },
      seatToken
    );
  }
  topUp(matchId: string, body: { packId: string; requestId: string }, seatToken: string | null) {
    return this.call<{ snapshot: TycoonSnapshot }>("POST", `/matches/${encodeURIComponent(matchId)}/topup`, body, seatToken);
  }
  chatRead(matchId: string, sinceMs: number) {
    return this.call<{ channel: ChatChannel; messages: ChatMessage[] }>("GET", `/matches/${encodeURIComponent(matchId)}/chat?since=${Math.max(0, Math.floor(sinceMs))}`);
  }
  chatPost(matchId: string, body: string, stickerId?: string) {
    return this.call<{ message: ChatMessage }>("POST", `/matches/${encodeURIComponent(matchId)}/chat`, stickerId ? { body, stickerId } : { body });
  }
  listTournaments() {
    return this.call<{ tournaments: Array<{ id: string; title: string; status: string; created_at?: string }> }>("GET", "/tournaments");
  }
  tournament(tournamentId: string) {
    return this.call<{ tournament: TournamentView }>("GET", `/tournaments/${encodeURIComponent(tournamentId)}`);
  }
  registerTournament(tournamentId: string) {
    return this.call<{ entrants: number }>("POST", `/tournaments/${encodeURIComponent(tournamentId)}/register`, {});
  }
  startTournament(tournamentId: string) {
    return this.call<{ round: number; tables: number }>("POST", `/tournaments/${encodeURIComponent(tournamentId)}/start`, {});
  }
}
