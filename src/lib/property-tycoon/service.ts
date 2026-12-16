import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { ArenaMatchRecord, ArenaServerService } from "@/lib/arena/server-service";
import {
  isLedgerEnabled,
  postEntryContribution,
  postTopUpContribution,
  refundEntry,
  refundTopUp,
  refundTycoonMatch,
  settleTycoonMatch,
  startingCashForStake,
  validateEntryTrc,
  type TycoonLedgerDeps,
} from "@/lib/finance/property-tycoon-ledger";
import { MAX_PLAYERS, MIN_PLAYERS, startingCashForMode } from "@/lib/games/property-tycoon/catalogue";
import { applyAuthorisedTopUp, createTycoonMatch, tickTycoon } from "@/lib/games/property-tycoon/engine";
import { projectTycoonForViewer } from "@/lib/games/property-tycoon/projection";
import {
  TYCOON_INTENT_TYPES,
  type CompletionObjective,
  type EconomyMode,
  type PrizeStructure,
  type TycoonIntentType,
  type TycoonSnapshot,
  type TycoonState,
} from "@/lib/games/property-tycoon/types";
import { hashToken, issueBridgeNonce, issueSeatToken, verifySeatToken } from "./session-token";
import type {
  PublicRoomView,
  RoomRecord,
  RoomStore,
  RoomVisibility,
  SeatRecord,
} from "./types";

/* ───────────────────────────── result plumbing ───────────────────────────── */

export type ServiceFailure = { ok: false; status: number; code: string; message: string };
export type ServiceResult<T extends object = object> = ({ ok: true } & T) | ServiceFailure;

const fail = (status: number, code: string, message: string): ServiceFailure => ({ ok: false, status, code, message });

export const HEARTBEAT_STALE_MS = 25_000;
const LOBBY_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_INVITES = 12;
const INTENT_WINDOW_MS = 10_000;
const INTENT_LIMIT = 24;
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export interface TycoonServiceDeps {
  rooms: RoomStore;
  arena: ArenaServerService;
  /** null => real-value rooms can never be created or started. */
  ledger: TycoonLedgerDeps | null;
  displayNameFor: (userId: string) => Promise<string>;
  now?: () => number;
  /** Server-only RNG seed source (never exposed). */
  newSeed?: () => string;
  newId?: () => string;
  tokenSecret?: string;
}

export interface CreateRoomInput {
  visibility?: RoomVisibility;
  mode?: EconomyMode;
  objective?: CompletionObjective;
  prizeStructure?: PrizeStructure;
  durationSec?: number;
  turnTimerSec?: number;
  seasonIntervalSec?: number;
  entryTrc?: number;
  minPlayers?: number;
  maxPlayers?: number;
  invitedUserIds?: string[];
}

export interface SeatSession {
  roomId: string;
  seat: number;
  /** Returned once; only its hash is stored. */
  seatToken: string;
  expiresAtMs: number;
  bridgeNonce: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clampInt(v: unknown, lo: number, hi: number, dflt: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.floor(v) : dflt;
  return Math.min(hi, Math.max(lo, n));
}

export function generateRoomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i += 1) out += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  return out;
}

export class PropertyTycoonService {
  private readonly now: () => number;
  private readonly intentHits = new Map<string, number[]>();
  /** Per-instance approximate spectator presence (match -> viewer key -> last seen ms). */
  private readonly presence = new Map<string, Map<string, number>>();

  constructor(private readonly deps: TycoonServiceDeps) {
    this.now = deps.now ?? (() => Date.now());
  }

  /* ───────────────────────────── rooms ───────────────────────────── */

  private realValueAvailable(): boolean {
    return Boolean(this.deps.ledger && isLedgerEnabled(this.deps.ledger));
  }

  /** Non-secret capability flags for the client. Real-value is true only with the flag AND the ledger path. */
  publicConfig(): { enabled: true; realValueEnabled: boolean } {
    return { enabled: true, realValueEnabled: this.realValueAvailable() };
  }

  async createRoom(userId: string, input: CreateRoomInput): Promise<ServiceResult<{ room: PublicRoomView; session: SeatSession }>> {
    const mode: EconomyMode = (["FRIENDLY", "EQUAL_CAPITAL", "CAPITALIST"] as const).includes(input.mode as EconomyMode)
      ? (input.mode as EconomyMode)
      : "FRIENDLY";
    const visibility: RoomVisibility = (["public", "private", "invite"] as const).includes(input.visibility as RoomVisibility)
      ? (input.visibility as RoomVisibility)
      : "public";
    const objective: CompletionObjective =
      input.objective === "BANKRUPTCY_CHAMPIONSHIP" ? "BANKRUPTCY_CHAMPIONSHIP" : "TIMED_CHAMPIONSHIP";
    const prizeStructure: PrizeStructure = input.prizeStructure === "TOP_THREE_SPLIT" ? "TOP_THREE_SPLIT" : "WINNER_TAKES_ALL";

    let entryTrc = 0;
    if (mode !== "FRIENDLY") {
      if (!this.realValueAvailable()) {
        return fail(403, "REAL_VALUE_DISABLED", "Real-value Property Tycoon modes are unavailable right now. Play Friendly mode instead.");
      }
      entryTrc = Math.floor(Number(input.entryTrc));
      const bad = validateEntryTrc(entryTrc);
      if (bad) return fail(400, "BAD_ENTRY", bad);
    }

    const minPlayers = clampInt(input.minPlayers, MIN_PLAYERS, MAX_PLAYERS, MIN_PLAYERS);
    const maxPlayers = clampInt(input.maxPlayers, minPlayers, MAX_PLAYERS, MAX_PLAYERS);
    const invited = [...new Set((input.invitedUserIds ?? []).filter((id) => typeof id === "string" && UUID_RE.test(id) && id !== userId))].slice(
      0,
      MAX_INVITES
    );
    if (visibility === "invite" && invited.length === 0) {
      return fail(400, "NO_INVITES", "Invite-only rooms need at least one invited player.");
    }

    const existing = await this.deps.rooms.findActiveSeatForUser(userId);
    if (existing) return fail(409, "ALREADY_SEATED", "Leave your current room first.");

    const nowMs = this.now();
    let room: RoomRecord | null = null;
    for (let attempt = 0; attempt < 5 && !room; attempt += 1) {
      const candidate: RoomRecord = {
        id: (this.deps.newId ?? randomUUID)(),
        code: generateRoomCode(),
        hostUserId: userId,
        visibility,
        mode,
        objective,
        prizeStructure,
        durationSec: objective === "BANKRUPTCY_CHAMPIONSHIP" ? 0 : clampInt(input.durationSec, 300, 14_400, 1800),
        turnTimerSec: clampInt(input.turnTimerSec, 10, 300, 60),
        seasonIntervalSec: clampInt(input.seasonIntervalSec, 5, 3600, 120),
        entryTrc,
        minPlayers,
        maxPlayers,
        status: "lobby",
        matchId: null,
        tournamentId: null,
        invitedUserIds: invited,
        createdAtMs: nowMs,
        startedAtMs: null,
        expiresAtMs: nowMs + LOBBY_TTL_MS,
        settledAtMs: null,
      };
      try {
        room = await this.deps.rooms.createRoom(candidate);
      } catch (err) {
        if (!/duplicate|unique/i.test(err instanceof Error ? err.message : "")) throw err;
      }
    }
    if (!room) return fail(503, "CODE_COLLISION", "Could not allocate a room code; try again.");

    const joined = await this.seatUser(room, userId, true);
    if (!joined.ok) {
      await this.deps.rooms.updateRoom(room.id, { status: "cancelled" });
      return joined;
    }
    return { ok: true, room: await this.view(room.id, userId), session: joined.session };
  }

  async listPublicRooms(): Promise<PublicRoomView[]> {
    const rooms = await this.deps.rooms.listOpenPublicRooms(30, this.now());
    const out: PublicRoomView[] = [];
    for (const r of rooms) out.push(await this.viewOf(r, null));
    return out;
  }

  async getRoomView(userId: string | null, roomId: string): Promise<ServiceResult<{ room: PublicRoomView }>> {
    const room = await this.deps.rooms.getRoom(roomId);
    if (!room) return fail(404, "NOT_FOUND", "Room not found");
    if (!(await this.canSee(room, userId))) return fail(404, "NOT_FOUND", "Room not found");
    return { ok: true, room: await this.viewOf(room, userId) };
  }

  private async canSee(room: RoomRecord, userId: string | null): Promise<boolean> {
    if (room.visibility === "public") return true;
    if (!userId) return false;
    if (room.hostUserId === userId || room.invitedUserIds.includes(userId)) return true;
    return Boolean(await this.deps.rooms.getSeat(room.id, userId));
  }

  /** Room that owns a match, for the play page (host, tournament link, join code visibility rules apply). */
  async getRoomViewByMatch(userId: string | null, isStaff: boolean, matchId: string): Promise<ServiceResult<{ room: PublicRoomView; viewerIsHost: boolean; viewerReady: boolean }>> {
    const room = await this.deps.rooms.getRoomByMatchId(matchId);
    if (!room || !(await this.mayView(room, userId, isStaff))) return fail(404, "NOT_FOUND", "Match not found");
    const seat = userId ? await this.deps.rooms.getSeat(room.id, userId) : null;
    return {
      ok: true,
      room: await this.viewOf(room, userId),
      viewerIsHost: Boolean(userId && room.hostUserId === userId),
      viewerReady: Boolean(seat && seat.leftAtMs === null && seat.ready),
    };
  }

  async joinRoom(userId: string, ref: { roomId?: string; code?: string }): Promise<ServiceResult<{ room: PublicRoomView; session: SeatSession }>> {
    const room = ref.roomId
      ? await this.deps.rooms.getRoom(ref.roomId)
      : ref.code
        ? await this.deps.rooms.getRoomByCode(String(ref.code).trim().toUpperCase())
        : null;
    if (!room) return fail(404, "NOT_FOUND", "Room not found");

    const mine = await this.deps.rooms.getSeat(room.id, userId);
    const isActiveSeat = Boolean(mine && mine.leftAtMs === null);
    if (room.status === "cancelled" || room.status === "completed") return fail(409, "ROOM_CLOSED", "This room is closed.");
    // Reconnect: an active seat gets a fresh token (which revokes any other session).
    if (!isActiveSeat) {
      if (room.status !== "lobby") return fail(409, "ALREADY_STARTED", "This match has already started.");
      if (room.visibility === "invite" && room.hostUserId !== userId && !room.invitedUserIds.includes(userId)) {
        return fail(403, "NOT_INVITED", "This room is invite-only.");
      }
      if (room.visibility === "private" && !ref.code && room.hostUserId !== userId) {
        return fail(403, "CODE_REQUIRED", "Join private rooms with their code.");
      }
      const other = await this.deps.rooms.findActiveSeatForUser(userId);
      if (other && other.roomId !== room.id) return fail(409, "ALREADY_SEATED", "Leave your current room first.");
    }
    const res = await this.seatUser(room, userId, false);
    if (!res.ok) return res;
    return { ok: true, room: await this.view(room.id, userId), session: res.session };
  }

  /** Seats (or re-seats) a user and issues a fresh server session token. */
  private async seatUser(room: RoomRecord, userId: string, isHost: boolean): Promise<ServiceResult<{ session: SeatSession }>> {
    const nowMs = this.now();
    const existing = await this.deps.rooms.getSeat(room.id, userId);
    let seat: SeatRecord | null = existing && existing.leftAtMs === null ? existing : null;

    if (!seat) {
      const seats = await this.deps.rooms.listSeats(room.id);
      if (seats.length >= room.maxPlayers) return fail(409, "ROOM_FULL", "This room is full.");

      // Real-value: the stake moves into escrow BEFORE a seat exists. No seat without a posted entry.
      let entryPosted = false;
      if (room.entryTrc > 0) {
        if (!this.deps.ledger || !this.realValueAvailable()) {
          return fail(403, "REAL_VALUE_DISABLED", "Real-value rooms are unavailable right now.");
        }
        const posted = await postEntryContribution(this.deps.ledger, { matchId: room.id, userId, entryTrc: room.entryTrc });
        if (!posted.ok) {
          return fail(posted.code === "REAL_VALUE_DISABLED" ? 403 : 402, posted.code, posted.reason);
        }
        entryPosted = true;
      }

      const name = (await this.deps.displayNameFor(userId)).slice(0, 40) || "Player";
      const taken = new Set(seats.map((s) => s.seat));
      let inserted: SeatRecord | null = null;
      for (let attempt = 0; attempt < 4 && !inserted; attempt += 1) {
        let n = 1;
        while (taken.has(n)) n += 1;
        if (n > room.maxPlayers) break;
        const record: SeatRecord = {
          roomId: room.id,
          userId,
          seat: n,
          displayName: name,
          ready: isHost,
          connected: true,
          forfeited: false,
          entryPosted,
          lastHeartbeatMs: nowMs,
          sessionTokenHash: null,
          sessionExpiresMs: null,
          joinedAtMs: nowMs,
          leftAtMs: null,
        };
        try {
          inserted = existing
            ? await this.deps.rooms.updateSeat(room.id, userId, { ...record })
            : await this.deps.rooms.insertSeat(record);
        } catch (err) {
          if (!/duplicate|unique/i.test(err instanceof Error ? err.message : "")) throw err;
          taken.add(n);
        }
      }
      if (!inserted) {
        if (entryPosted && this.deps.ledger) await refundEntry(this.deps.ledger, { matchId: room.id, userId });
        return fail(409, "ROOM_FULL", "This room is full.");
      }
      seat = inserted;
    }

    const issued = issueSeatToken({ roomId: room.id, userId, nowMs }, this.deps.tokenSecret);
    await this.deps.rooms.updateSeat(room.id, userId, {
      sessionTokenHash: issued.tokenHash,
      sessionExpiresMs: issued.expiresAtMs,
      connected: true,
      lastHeartbeatMs: nowMs,
    });
    return {
      ok: true,
      session: {
        roomId: room.id,
        seat: seat.seat,
        seatToken: issued.token,
        expiresAtMs: issued.expiresAtMs,
        bridgeNonce: issueBridgeNonce(),
      },
    };
  }

  async setReady(userId: string, roomId: string, ready: boolean): Promise<ServiceResult<{ room: PublicRoomView }>> {
    const room = await this.deps.rooms.getRoom(roomId);
    if (!room) return fail(404, "NOT_FOUND", "Room not found");
    const seat = await this.deps.rooms.getSeat(roomId, userId);
    if (!seat || seat.leftAtMs !== null) return fail(403, "NOT_SEATED", "You are not seated in this room.");
    if (room.status !== "lobby") return fail(409, "NOT_LOBBY", "The match is no longer in the lobby.");
    await this.deps.rooms.updateSeat(roomId, userId, { ready: Boolean(ready), lastHeartbeatMs: this.now() });
    return { ok: true, room: await this.view(roomId, userId) };
  }

  async leaveRoom(userId: string, roomId: string): Promise<ServiceResult<{ room: PublicRoomView | null }>> {
    const room = await this.deps.rooms.getRoom(roomId);
    if (!room) return fail(404, "NOT_FOUND", "Room not found");
    const seat = await this.deps.rooms.getSeat(roomId, userId);
    if (!seat || seat.leftAtMs !== null) return fail(403, "NOT_SEATED", "You are not seated in this room.");
    if (room.status === "in_progress") {
      return fail(409, "MATCH_IN_PROGRESS", "Use FORFEIT_MATCH to leave a running match.");
    }
    if (room.status !== "lobby") return { ok: true, room: null };

    if (seat.entryPosted && this.deps.ledger) {
      const refunded = await refundEntry(this.deps.ledger, { matchId: roomId, userId });
      if (!refunded.ok && refunded.code !== "NOTHING_TO_SETTLE") {
        return fail(503, refunded.code, "Could not refund your entry yet; you are still seated. Try again.");
      }
    }
    await this.deps.rooms.updateSeat(roomId, userId, { leftAtMs: this.now(), ready: false, entryPosted: false, sessionTokenHash: null });
    const remaining = await this.deps.rooms.listSeats(roomId);
    if (remaining.length === 0) {
      await this.deps.rooms.updateRoom(roomId, { status: "cancelled" });
      return { ok: true, room: null };
    }
    if (room.hostUserId === userId) {
      await this.deps.rooms.updateRoom(roomId, { hostUserId: remaining[0].userId });
      await this.deps.rooms.updateSeat(roomId, remaining[0].userId, { ready: true });
    }
    return { ok: true, room: await this.view(roomId, null) };
  }

  /** Host (or staff) cancels a lobby; every posted entry is refunded before the room closes. */
  async cancelRoom(userId: string, roomId: string, isStaff = false): Promise<ServiceResult<{ refunded: number }>> {
    const room = await this.deps.rooms.getRoom(roomId);
    if (!room) return fail(404, "NOT_FOUND", "Room not found");
    if (room.hostUserId !== userId && !isStaff) return fail(403, "NOT_HOST", "Only the host can cancel this room.");
    if (room.status === "cancelled") return { ok: true, refunded: 0 };
    if (room.status === "completed") return fail(409, "ROOM_CLOSED", "This match is already complete.");

    let refunded = 0;
    if (room.entryTrc > 0 && this.deps.ledger) {
      const res = await refundTycoonMatch(this.deps.ledger, { matchId: roomId });
      if (!res.ok && res.code !== "NOTHING_TO_SETTLE") {
        return fail(503, res.code, "Refund could not be confirmed; the room stays open so it can be retried.");
      }
      if (res.ok) refunded = res.refunds.length;
    }
    if (room.status === "in_progress" && room.matchId) {
      try {
        await this.deps.arena.cancelMatch({ matchId: room.matchId, reason: isStaff ? "staff_cancelled" : "host_cancelled" });
      } catch {
        // Already terminal: the refund above is authoritative for money.
      }
    }
    await this.deps.rooms.updateRoom(roomId, { status: "cancelled", settledAtMs: this.now() });
    return { ok: true, refunded };
  }

  async startRoom(userId: string, roomId: string): Promise<ServiceResult<{ matchId: string; room: PublicRoomView }>> {
    const room = await this.deps.rooms.getRoom(roomId);
    if (!room) return fail(404, "NOT_FOUND", "Room not found");
    if (room.hostUserId !== userId) return fail(403, "NOT_HOST", "Only the host can start the match.");
    if (room.status === "in_progress" && room.matchId) {
      return { ok: true, matchId: room.matchId, room: await this.view(roomId, userId) };
    }
    if (room.status !== "lobby") return fail(409, "NOT_LOBBY", "This room cannot be started.");

    const seats = await this.deps.rooms.listSeats(roomId);
    if (seats.length < room.minPlayers) return fail(409, "NOT_ENOUGH_PLAYERS", `Need at least ${room.minPlayers} players.`);
    if (seats.some((s) => !s.ready)) return fail(409, "NOT_READY", "Every seated player must be ready.");
    if (room.entryTrc > 0) {
      if (!this.deps.ledger || !this.realValueAvailable()) {
        return fail(403, "REAL_VALUE_DISABLED", "Real-value rooms are unavailable right now.");
      }
      if (seats.some((s) => !s.entryPosted)) return fail(409, "ENTRY_UNPAID", "Every player's entry must be confirmed first.");
    }

    // Single winner claims the start; everyone else sees a conflict.
    const claimed = await this.deps.rooms.claimRoomStatus(roomId, "lobby", "starting");
    if (!claimed) return fail(409, "NOT_LOBBY", "This room is already starting.");

    try {
      const nowMs = this.now();
      const matchId = (this.deps.newId ?? randomUUID)();
      const baseCash = startingCashForMode(room.mode);
      const cash = room.mode === "CAPITALIST" ? startingCashForStake(room.mode, room.entryTrc, baseCash) : baseCash;
      const seed = (this.deps.newSeed ?? defaultSeed)();
      const state = createTycoonMatch({
        matchId,
        seats: seats.map((s) => ({ userId: s.userId, displayName: s.displayName, seat: s.seat, startingCash: cash })),
        rngSeed: seed,
        nowMs,
        config: {
          mode: room.mode,
          objective: room.objective,
          prizeStructure: room.prizeStructure,
          durationSec: room.durationSec,
          turnTimerSec: room.turnTimerSec,
          seasonIntervalSec: room.seasonIntervalSec,
        },
      });
      await this.deps.arena.registerMatch({
        matchId,
        tournamentId: room.tournamentId ?? undefined,
        status: "live",
        broadcastDelayMs: 0,
        initialEngine: { gameType: "property_tycoon", state, seq: 0 },
      });
      await this.deps.rooms.updateRoom(roomId, { status: "in_progress", matchId, startedAtMs: nowMs });
      return { ok: true, matchId, room: await this.view(roomId, userId) };
    } catch (err) {
      await this.deps.rooms.claimRoomStatus(roomId, "starting", "lobby");
      return fail(503, "START_FAILED", err instanceof Error ? err.message : "Could not start the match");
    }
  }

  /* ───────────────────────────── play ───────────────────────────── */

  private rateLimited(userId: string): boolean {
    const nowMs = this.now();
    const recent = (this.intentHits.get(userId) ?? []).filter((t) => nowMs - t < INTENT_WINDOW_MS);
    if (recent.length >= INTENT_LIMIT) {
      this.intentHits.set(userId, recent);
      return true;
    }
    recent.push(nowMs);
    this.intentHits.set(userId, recent);
    if (this.intentHits.size > 5000) this.intentHits.delete(this.intentHits.keys().next().value as string);
    return false;
  }

  private async authoriseSeat(
    userId: string,
    matchId: string,
    seatToken: string | null | undefined
  ): Promise<ServiceResult<{ room: RoomRecord; seat: SeatRecord }>> {
    const room = await this.deps.rooms.getRoomByMatchId(matchId);
    if (!room) return fail(404, "NOT_FOUND", "Match not found");
    const seat = await this.deps.rooms.getSeat(room.id, userId);
    if (!seat || seat.leftAtMs !== null) return fail(403, "NOT_A_PLAYER", "You are not a player in this match.");
    let check;
    try {
      check = verifySeatToken(
        seatToken,
        {
          roomId: room.id,
          userId,
          storedHash: seat.sessionTokenHash,
          storedExpiresMs: seat.sessionExpiresMs,
          nowMs: this.now(),
        },
        this.deps.tokenSecret
      );
    } catch {
      return fail(503, "SESSION_UNAVAILABLE", "Session tokens are not configured on the server.");
    }
    if (!check.ok) return fail(401, "BAD_SEAT_TOKEN", `Seat session rejected (${check.reason}). Rejoin to get a new session.`);
    return { ok: true, room, seat };
  }

  async submitIntent(
    userId: string,
    matchId: string,
    input: {
      type: unknown;
      payload?: unknown;
      clientActionId: unknown;
      expectedVersion?: unknown;
      seatToken?: string | null;
    }
  ): Promise<ServiceResult<{ snapshot: TycoonSnapshot; deduplicated: boolean; highestSeq: number }>> {
    if (typeof input.type !== "string" || !TYCOON_INTENT_TYPES.includes(input.type as TycoonIntentType)) {
      return fail(400, "UNKNOWN_INTENT", "Unknown intent");
    }
    if (typeof input.clientActionId !== "string" || input.clientActionId.length < 1 || input.clientActionId.length > 120) {
      return fail(400, "BAD_ACTION_ID", "clientActionId is required (1-120 chars)");
    }
    let payload: Record<string, unknown> | undefined;
    if (input.payload !== undefined && input.payload !== null) {
      if (typeof input.payload !== "object" || Array.isArray(input.payload) || JSON.stringify(input.payload).length > 4096) {
        return fail(400, "BAD_PAYLOAD", "payload must be a small object");
      }
      payload = input.payload as Record<string, unknown>;
    }
    const expectedVersion =
      typeof input.expectedVersion === "number" && Number.isInteger(input.expectedVersion) ? input.expectedVersion : undefined;

    const auth = await this.authoriseSeat(userId, matchId, input.seatToken);
    if (!auth.ok) return auth;
    if (this.rateLimited(userId)) return fail(429, "RATE_LIMITED", "Too many actions; slow down.");
    if (auth.room.status !== "in_progress") return fail(409, "NOT_ACTIVE", "This match is not running.");

    await this.touchSeat(auth.room.id, userId);
    // The actor is ALWAYS the authenticated user; nothing in `input` can name another actor.
    let res;
    try {
      res = await this.deps.arena.dispatchCommand({
        matchId,
        clientActionId: `${userId}:${input.clientActionId}`,
        occurredAtMs: this.now(),
        action: { gameType: "property_tycoon", type: "intent", userId, intentType: input.type as TycoonIntentType, payload, expectedVersion },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "dispatch failed";
      if (/changed concurrently|stale state/i.test(message)) return fail(409, "STALE_STATE", "Match changed; refresh and retry.");
      if (/is completed|is cancelled/i.test(message)) return fail(409, "NOT_ACTIVE", "This match is over.");
      return fail(500, "DISPATCH_FAILED", "Could not apply the action.");
    }
    if (res.tycoonRejection) {
      const status = res.tycoonRejection.code === "STALE_STATE" ? 409 : 422;
      return fail(status, res.tycoonRejection.code, res.tycoonRejection.reason);
    }
    await this.finalizeIfComplete(auth.room);
    const snap = await this.snapshotFor(matchId, userId, 0);
    if (!snap.ok) return snap;
    return { ok: true, snapshot: snap.snapshot, deduplicated: res.deduplicated, highestSeq: res.highestSeq };
  }

  async topUp(
    userId: string,
    matchId: string,
    input: { packId: unknown; requestId: unknown; seatToken?: string | null }
  ): Promise<ServiceResult<{ snapshot: TycoonSnapshot }>> {
    if (typeof input.packId !== "string" || typeof input.requestId !== "string" || !/^[A-Za-z0-9_\-]{8,64}$/.test(input.requestId)) {
      return fail(400, "BAD_REQUEST", "packId and a unique requestId (8-64 chars) are required");
    }
    const auth = await this.authoriseSeat(userId, matchId, input.seatToken);
    if (!auth.ok) return auth;
    if (this.rateLimited(userId)) return fail(429, "RATE_LIMITED", "Too many actions; slow down.");
    if (auth.room.mode !== "CAPITALIST") return fail(409, "NOT_ALLOWED", "Top-ups exist only in Capitalist mode.");
    if (!this.deps.ledger || !this.realValueAvailable()) {
      return fail(403, "REAL_VALUE_DISABLED", "Top-ups are unavailable: real-value modes are off. No TRC Coin was moved.");
    }
    const record = await this.deps.arena.getMatchRecord(matchId);
    if (!record || record.engine.gameType !== "property_tycoon" || record.status !== "live") {
      return fail(409, "NOT_ACTIVE", "This match is not running.");
    }
    // Dry-run the engine first so we never debit a wallet the engine would refuse to credit.
    const dry = applyAuthorisedTopUp(record.engine.state, { playerId: userId, packId: input.packId, nowMs: this.now() });
    if (!dry.ok) return fail(422, dry.code, dry.reason);

    const paid = await postTopUpContribution(this.deps.ledger, { matchId: auth.room.id, userId, packId: input.packId, requestId: input.requestId });
    if (!paid.ok) return fail(paid.code === "REAL_VALUE_DISABLED" ? 403 : 402, paid.code, paid.reason);

    try {
      const res = await this.deps.arena.dispatchCommand({
        matchId,
        clientActionId: `topup:${userId}:${input.requestId}`,
        occurredAtMs: this.now(),
        action: { gameType: "property_tycoon", type: "topup", userId, packId: input.packId },
      });
      if (res.tycoonRejection) throw new Error(res.tycoonRejection.reason);
    } catch (err) {
      const rev = await refundTopUp(this.deps.ledger, { matchId: auth.room.id, userId, requestId: input.requestId });
      return fail(
        rev.ok ? 409 : 503,
        rev.ok ? "TOPUP_REJECTED" : "TOPUP_REVERSAL_PENDING",
        rev.ok
          ? `Top-up rejected and your wallet was refunded (${err instanceof Error ? err.message : "engine"}).`
          : "Top-up could not be applied and the refund is pending reconciliation."
      );
    }
    const snap = await this.snapshotFor(matchId, userId, 0);
    if (!snap.ok) return snap;
    return { ok: true, snapshot: snap.snapshot };
  }

  async heartbeat(userId: string, matchId: string, seatToken?: string | null): Promise<ServiceResult<{ serverTimeMs: number }>> {
    const auth = await this.authoriseSeat(userId, matchId, seatToken);
    if (!auth.ok) return auth;
    await this.touchSeat(auth.room.id, userId);
    return { ok: true, serverTimeMs: this.now() };
  }

  private async touchSeat(roomId: string, userId: string) {
    await this.deps.rooms.updateSeat(roomId, userId, { lastHeartbeatMs: this.now(), connected: true });
  }

  /* ───────────────────────────── snapshot / spectate ───────────────────────────── */

  /** Connectivity derived from server-side heartbeats (never from client claims). */
  private async connectivity(roomId: string): Promise<Record<string, boolean>> {
    const nowMs = this.now();
    const out: Record<string, boolean> = {};
    for (const s of await this.deps.rooms.listSeats(roomId)) {
      out[s.userId] = nowMs - s.lastHeartbeatMs < HEARTBEAT_STALE_MS;
    }
    return out;
  }

  /** Drive the play clock for one match: commit only when something is due or the clock is stale. */
  async tickMatch(matchId: string): Promise<ArenaMatchRecord | null> {
    let record = await this.deps.arena.getMatchRecord(matchId);
    if (!record || record.engine.gameType !== "property_tycoon" || record.status !== "live") return record;
    const room = await this.deps.rooms.getRoomByMatchId(matchId);
    const connected = room ? await this.connectivity(room.id) : undefined;
    const nowMs = this.now();
    const state = record.engine.state;
    const preview = tickTycoon(state, nowMs, { connected });
    const stale = nowMs - state.lastTickMs >= 15_000;
    if (preview.events.length === 0 && !preview.changed && !stale) return record;
    const bucket = Math.floor(nowMs / 5000);
    try {
      await this.deps.arena.dispatchCommand({
        matchId,
        clientActionId: `tycoon-tick:${matchId}:v${state.version}:c${state.rngCounter}:b${bucket}`,
        occurredAtMs: nowMs,
        action: { gameType: "property_tycoon", type: "tick", connected },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (!/changed concurrently|stale state|is completed|is cancelled/i.test(message)) throw err;
    }
    record = await this.deps.arena.getMatchRecord(matchId);
    if (room) await this.finalizeIfComplete(room);
    return record;
  }

  private async mayView(room: RoomRecord, userId: string | null, isStaff: boolean): Promise<boolean> {
    if (room.visibility === "public") return true;
    if (!userId) return false;
    if (isStaff || room.hostUserId === userId || room.invitedUserIds.includes(userId)) return true;
    return Boolean(await this.deps.rooms.getSeat(room.id, userId));
  }

  async snapshotFor(
    matchId: string,
    userId: string | null,
    sinceSeq: number,
    opts: { isStaff?: boolean; viewerKey?: string } = {}
  ): Promise<ServiceResult<{ snapshot: TycoonSnapshot; events: unknown[]; highestSeq: number; role: "player" | "spectator"; presence: { players: number; spectators: number } }>> {
    const room = await this.deps.rooms.getRoomByMatchId(matchId);
    if (!room) return fail(404, "NOT_FOUND", "Match not found");
    if (!(await this.mayView(room, userId, Boolean(opts.isStaff)))) return fail(404, "NOT_FOUND", "Match not found");
    const record = await this.tickMatch(matchId);
    if (!record || record.engine.gameType !== "property_tycoon") return fail(404, "NOT_FOUND", "Match not found");
    const state: TycoonState = record.engine.state;

    // Role comes from the authoritative seat list. Staff who are not seated are spectators:
    // no role, query flag or header can upgrade a viewer into seeing hidden player-only data.
    const seat = userId ? await this.deps.rooms.getSeat(room.id, userId) : null;
    const isPlayer = Boolean(userId && seat && seat.leftAtMs === null && state.players.some((p) => p.id === userId));
    if (isPlayer && userId) await this.touchSeat(room.id, userId);

    const snapshot = projectTycoonForViewer(state, { role: isPlayer ? "player" : "spectator", userId: isPlayer ? userId! : undefined }, this.now());
    const events = record.events
      .filter((e) => e.seq > sinceSeq && e.type === "tycoon.event")
      .filter((e) => {
        if (e.visibility === "public") return true;
        if (e.visibility === "player_only" && isPlayer) {
          const recipients = (e.payload as { recipientIds?: string[] }).recipientIds;
          return Array.isArray(recipients) && recipients.includes(userId!);
        }
        return false; // host_only (audit stream) is never client-visible
      })
      .map((e) => {
        const { recipientIds: _r, ...rest } = e.payload as Record<string, unknown>;
        void _r;
        return { seq: e.seq, ...rest };
      });
    const highestSeq = record.events.reduce((m, e) => Math.max(m, e.seq), 0);
    const nowMs = this.now();
    if (!isPlayer) {
      const seen = this.presence.get(matchId) ?? new Map<string, number>();
      seen.set(opts.viewerKey ?? userId ?? "anon", nowMs);
      this.presence.set(matchId, seen);
      if (this.presence.size > 2000) this.presence.delete(this.presence.keys().next().value as string);
    }
    const seenNow = this.presence.get(matchId);
    let spectators = 0;
    if (seenNow) {
      for (const [k, t] of seenNow) {
        if (nowMs - t > 30_000) seenNow.delete(k);
        else spectators += 1;
      }
    }
    const players = state.players.filter((p) => p.connected && !p.isBankrupt).length;
    return { ok: true, snapshot, events, highestSeq, role: isPlayer ? "player" : "spectator", presence: { players, spectators } };
  }

  /** Issues a fresh seat session for reconnect after a reload (revokes the previous token). */
  async reconnect(userId: string, matchId: string): Promise<ServiceResult<{ session: SeatSession }>> {
    const room = await this.deps.rooms.getRoomByMatchId(matchId);
    if (!room) return fail(404, "NOT_FOUND", "Match not found");
    const seat = await this.deps.rooms.getSeat(room.id, userId);
    if (!seat || seat.leftAtMs !== null) return fail(403, "NOT_A_PLAYER", "You are not a player in this match.");
    if (room.status !== "in_progress") return fail(409, "NOT_ACTIVE", "This match is not running.");
    const seated = await this.seatUser(room, userId, false);
    if (!seated.ok) return seated;
    return { ok: true, session: seated.session };
  }

  /* ───────────────────────────── completion & sweeps ───────────────────────────── */

  /** Marks the room completed and settles real-value pots exactly once (idempotent). */
  async finalizeIfComplete(room: RoomRecord): Promise<void> {
    if (!room.matchId) return;
    const record = await this.deps.arena.getMatchRecord(room.matchId);
    if (!record || record.engine.gameType !== "property_tycoon") return;
    const state = record.engine.state;
    if (state.status !== "COMPLETED") return;
    const fresh = (await this.deps.rooms.getRoom(room.id)) ?? room;
    if (fresh.status === "in_progress") {
      await this.deps.rooms.claimRoomStatus(room.id, "in_progress", "completed");
    }
    if (fresh.settledAtMs) return;
    if (fresh.entryTrc <= 0) {
      await this.deps.rooms.updateRoom(room.id, { settledAtMs: this.now() });
      return;
    }
    if (!this.deps.ledger || !state.result) return;
    const res = await settleTycoonMatch(this.deps.ledger, {
      matchId: room.id,
      status: state.status,
      feePct: state.config.platformFeePct,
      prizeShares: state.result.prizeShares,
    });
    // Only a confirmed ledger settlement is recorded as settled; failures are retried by processDue.
    if (res.ok) await this.deps.rooms.updateRoom(room.id, { settledAtMs: this.now() });
  }

  async processDue(): Promise<{ ticked: number; expiredLobbies: number; settledRetries: number }> {
    const nowMs = this.now();
    let ticked = 0;
    let expiredLobbies = 0;
    let settledRetries = 0;

    for (const room of await this.deps.rooms.listRoomsByStatus("in_progress", 100)) {
      if (!room.matchId) continue;
      await this.tickMatch(room.matchId);
      await this.finalizeIfComplete(room);
      ticked += 1;
    }
    for (const room of await this.deps.rooms.listRoomsByStatus("lobby", 100)) {
      if (room.expiresAtMs > nowMs) continue;
      const res = await this.cancelRoom(room.hostUserId, room.id, true);
      if (res.ok) expiredLobbies += 1;
    }
    for (const room of await this.deps.rooms.listRoomsByStatus("completed", 100)) {
      if (room.settledAtMs) continue;
      await this.finalizeIfComplete(room);
      settledRetries += 1;
    }
    return { ticked, expiredLobbies, settledRetries };
  }

  /* ───────────────────────────── views ───────────────────────────── */

  private async view(roomId: string, viewerId: string | null): Promise<PublicRoomView> {
    const room = await this.deps.rooms.getRoom(roomId);
    if (!room) throw new Error("room vanished");
    return this.viewOf(room, viewerId);
  }

  private async viewOf(room: RoomRecord, viewerId: string | null): Promise<PublicRoomView> {
    const seats = await this.deps.rooms.listSeats(room.id);
    const isMember = Boolean(viewerId && (room.hostUserId === viewerId || seats.some((s) => s.userId === viewerId)));
    return {
      id: room.id,
      // The join code is only shown to people already in the room.
      code: isMember ? room.code : room.visibility === "public" ? room.code : null,
      hostUserId: room.hostUserId,
      visibility: room.visibility,
      mode: room.mode,
      objective: room.objective,
      prizeStructure: room.prizeStructure,
      durationSec: room.durationSec,
      turnTimerSec: room.turnTimerSec,
      entryTrc: room.entryTrc,
      minPlayers: room.minPlayers,
      maxPlayers: room.maxPlayers,
      status: room.status,
      matchId: room.matchId,
      tournamentId: room.tournamentId,
      seats: seats.map((s) => ({ userId: s.userId, seat: s.seat, displayName: s.displayName, ready: s.ready, connected: s.connected })),
    };
  }
}

function defaultSeed(): string {
  const salt = process.env.TRC_ARENA_RNG_SALT ?? "";
  return createHash("sha256").update(`${randomBytes(32).toString("hex")}:${salt}`).digest("hex");
}

export { hashToken };
