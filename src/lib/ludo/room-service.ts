import { randomUUID, randomInt } from "node:crypto";
import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";
import { holdHostFee, refundHeldFee, settleHeldFee, type LudoLedgerDeps } from "./ledger";
import type { LudoMatchService, Participant } from "./match-service";
import { rulesetEnabled, rulesetVersionFor } from "./settings";
import {
  DuplicateKeyError,
  SeatConflictError,
  fail,
  type FeeState,
  type LudoStore,
  type MatchRecord,
  type RoomInviteRecord,
  type RoomRecord,
  type RoomSeatRecord,
  type ServiceResult,
} from "./types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const NAME_RE = /^[\p{L}\p{N} _.\-!']{1,60}$/u;

export interface RoomView {
  room: RoomRecord;
  seats: RoomSeatRecord[];
  invites: Array<RoomInviteRecord & { displayName: string }>;
  yourSeat: number | null;
  isHost: boolean;
  feeNote: string;
}

export class LudoRoomService {
  constructor(
    private readonly deps: {
      store: LudoStore;
      matches: LudoMatchService;
      ledger?: LudoLedgerDeps | null;
      now?: () => number;
      privateRoomAccess?: (game: "ludo", roomId: string, userId: string) => Promise<boolean>;
    }
  ) {}

  private now(): number {
    return (this.deps.now ?? (() => Date.now()))();
  }
  private get store(): LudoStore {
    return this.deps.store;
  }

  private async makeCode(): Promise<string> {
    for (let i = 0; i < 8; i += 1) {
      let code = "";
      for (let j = 0; j < 6; j += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!(await this.store.getRoomByCode(code))) return code;
    }
    throw new Error("Could not allocate a room code");
  }

  private async displayNameFor(userId: string): Promise<string> {
    return (await this.store.getUser(userId))?.displayName ?? "Player";
  }

  /* ───────────────────────────── create / view ───────────────────────────── */

  async create(
    hostId: string,
    input: { name: string; rulesetId: RulesetId; playerCount: number; aiFill?: boolean; aiDifficulty?: Difficulty }
  ): Promise<ServiceResult<{ view: RoomView }>> {
    const settings = await this.deps.matches.settings();
    const name = String(input.name ?? "").trim();
    if (!NAME_RE.test(name)) return fail(400, "BAD_NAME", "Room name must be 1-60 letters, numbers or simple punctuation");
    if (input.rulesetId !== "classic" && input.rulesetId !== "naija") return fail(400, "BAD_RULESET", "Unknown ruleset");
    if (![2, 3, 4].includes(input.playerCount)) return fail(400, "BAD_PLAYER_COUNT", "Choose 2, 3 or 4 players");
    const difficulty = input.aiDifficulty ?? "normal";
    if (!["easy", "normal", "hard"].includes(difficulty)) return fail(400, "BAD_DIFFICULTY", "Unknown difficulty");
    if (!rulesetEnabled(settings, input.rulesetId)) return fail(403, "RULESET_DISABLED", "This ruleset is currently unavailable");
    if (await this.store.getSuspension(hostId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");
    if (await this.store.findActiveSeatForUser(hostId)) return fail(409, "IN_ROOM", "You are already in a room");
    if (await this.store.findActiveMatchForUser(hostId)) return fail(409, "IN_MATCH", "Finish your current match first");

    // Ludo rooms are currently free-entry; private-room rent applies only to wager rooms.
    // Tournament entry fees remain separate and are still charged by the tournament service.
    const feeTrc = 0;
    const now = this.now();
    const room: RoomRecord = {
      id: randomUUID(),
      code: await this.makeCode(),
      hostUserId: hostId,
      name,
      rulesetId: input.rulesetId,
      rulesetVersion: rulesetVersionFor(input.rulesetId),
      playerCount: input.playerCount,
      aiFill: Boolean(input.aiFill),
      aiDifficulty: difficulty,
      status: "lobby",
      feeTrc,
      feeState: "none",
      matchId: null,
      rematchOf: null,
      createdAtMs: now,
      expiresAtMs: now + settings.roomTtlMinutes * 60_000,
      startedAtMs: null,
      closedAtMs: null,
    };
    try {
      await this.store.insertRoom(room);
    } catch (e) {
      if (e instanceof DuplicateKeyError) return fail(409, "CODE_COLLISION", "Please try again");
      throw e;
    }
    if (feeTrc > 0) {
      const held = await holdHostFee(this.deps.ledger!, { scope: "room", scopeId: room.id, userId: hostId, amountTrc: feeTrc });
      if (!held.ok) {
        await this.store.updateRoom(room.id, { status: "cancelled", closedAtMs: this.now() });
        return fail(held.code === "INSUFFICIENT_FUNDS_OR_REJECTED" ? 402 : 503, held.code, held.reason);
      }
      await this.store.updateRoom(room.id, { feeState: "held" });
    }
    await this.store.insertSeat({
      roomId: room.id,
      userId: hostId,
      seat: 0,
      displayName: await this.displayNameFor(hostId),
      ready: true,
      connected: true,
      lastSeenAtMs: this.now(),
      joinedAtMs: this.now(),
      leftAtMs: null,
    });
    return this.view(room.id, hostId);
  }

  async view(roomId: string, userId: string, isStaff = false): Promise<ServiceResult<{ view: RoomView }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    const seats = await this.store.listSeats(roomId);
    const mine = seats.find((s) => s.userId === userId) ?? null;
    const invites = await this.store.listInvites(roomId);
    const myInvite = invites.find((i) => i.invitedUserId === userId && i.status === "pending");
    const isHost = room.hostUserId === userId;
    const approvedRequest = !mine && !myInvite && !isHost && !isStaff
      ? await this.deps.privateRoomAccess?.("ludo", roomId, userId) ?? false
      : false;
    if (!mine && !myInvite && !isHost && !isStaff && !approvedRequest) return fail(403, "NOT_IN_ROOM", "You are not part of this room");
    const named = await Promise.all(
      invites.map(async (i) => ({ ...i, displayName: await this.displayNameFor(i.invitedUserId) }))
    );
    return {
      ok: true,
      view: {
        room,
        seats,
        // Only the host (and staff) see everyone invited; an invitee sees just their own invitation.
        invites: isHost || isStaff ? named : named.filter((i) => i.invitedUserId === userId),
        yourSeat: mine?.seat ?? null,
        isHost,
        feeNote: "Free-entry Ludo room. No room rent or participant buy-in applies.",
      },
    };
  }

  async listMine(userId: string): Promise<ServiceResult<{ rooms: RoomRecord[]; invites: Array<RoomInviteRecord & { roomName: string; hostName: string }> }>> {
    const rooms = await this.store.listRooms({ userId, limit: 30 });
    const pending = await this.store.listInvitesForUser(userId);
    const invites: Array<RoomInviteRecord & { roomName: string; hostName: string }> = [];
    for (const i of pending) {
      const r = await this.store.getRoom(i.roomId);
      if (r && r.status === "lobby") invites.push({ ...i, roomName: r.name, hostName: await this.displayNameFor(r.hostUserId) });
    }
    return { ok: true, rooms, invites };
  }

  /* ───────────────────────────── invites / join ───────────────────────────── */

  async invite(
    hostId: string,
    roomId: string,
    identifiers: string[]
  ): Promise<ServiceResult<{ invited: string[]; unknown: string[]; skipped: string[] }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== hostId) return fail(403, "NOT_HOST", "Only the host can invite players");
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "This room is no longer open");
    const ids = (Array.isArray(identifiers) ? identifiers : [])
      .filter((s) => typeof s === "string")
      .map((s) => s.trim().replace(/^@/, ""))
      .filter(Boolean)
      .slice(0, 12);
    if (ids.length === 0) return fail(400, "NO_INVITEES", "Enter at least one TRC ID");
    const users = await this.store.resolveUsers(ids);
    const found = new Set(users.flatMap((u) => [u.id, u.username.toLowerCase()]));
    const unknown = ids.filter((i) => !found.has(i.toLowerCase()));
    const seats = await this.store.listSeats(roomId);
    const existing = await this.store.listInvites(roomId);
    const pendingCount = existing.filter((i) => i.status === "pending").length;
    const invited: string[] = [];
    const skipped: string[] = [];
    for (const u of users) {
      const capacityLeft = room.playerCount - seats.length - pendingCount - invited.length;
      if (u.id === hostId || seats.some((s) => s.userId === u.id) || capacityLeft <= 0 || (await this.store.getSuspension(u.id))) {
        skipped.push(u.username);
        continue;
      }
      await this.store.upsertInvite({
        id: randomUUID(),
        roomId,
        invitedUserId: u.id,
        invitedBy: hostId,
        status: "pending",
        createdAtMs: this.now(),
        respondedAtMs: null,
      });
      invited.push(u.username);
    }
    return { ok: true, invited, unknown, skipped };
  }

  async respond(userId: string, roomId: string, accept: boolean): Promise<ServiceResult<{ view?: RoomView; declined?: boolean }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    const invite = await this.store.getInvite(roomId, userId);
    if (!invite || invite.status !== "pending") {
      if (accept && room.status === "lobby" && await this.deps.privateRoomAccess?.("ludo", roomId, userId)) {
        if (await this.store.getSuspension(userId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");
        const active = await this.store.findActiveSeatForUser(userId);
        if (active && active.roomId !== roomId) return fail(409, "IN_ROOM", "Leave your current room first");
        if (await this.store.findActiveMatchForUser(userId)) return fail(409, "IN_MATCH", "Finish your current match first");
        const seatsNow = await this.store.listSeats(roomId);
        if (seatsNow.length >= room.playerCount) return fail(409, "ROOM_FULL", "This room is full");
        for (let seat = 0; seat < room.playerCount; seat += 1) {
          if (seatsNow.some((s) => s.seat === seat)) continue;
          try {
            await this.store.insertSeat({
              roomId, userId, seat,
              displayName: await this.displayNameFor(userId),
              ready: false, connected: true, lastSeenAtMs: this.now(),
              joinedAtMs: this.now(), leftAtMs: null,
            });
            return this.view(roomId, userId);
          } catch (error) {
            if (error instanceof SeatConflictError) continue;
            throw error;
          }
        }
        return fail(409, "ROOM_FULL", "This room is full");
      }
      return fail(403, "NO_INVITE", "You do not have an open invitation to this room");
    }
    if (!accept) {
      await this.store.updateInvite(invite.id, { status: "declined", respondedAtMs: this.now() });
      return { ok: true, declined: true };
    }
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "This room is no longer open");
    if (await this.store.getSuspension(userId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");
    const already = await this.store.findActiveSeatForUser(userId);
    if (already && already.roomId !== roomId) return fail(409, "IN_ROOM", "Leave your current room first");
    if (await this.store.findActiveMatchForUser(userId)) return fail(409, "IN_MATCH", "Finish your current match first");
    const seats = await this.store.listSeats(roomId);
    if (seats.some((s) => s.userId === userId)) return this.view(roomId, userId);
    for (let seat = 0; seat < room.playerCount; seat += 1) {
      if (seats.some((s) => s.seat === seat)) continue;
      try {
        await this.store.insertSeat({
          roomId,
          userId,
          seat,
          displayName: await this.displayNameFor(userId),
          ready: false,
          connected: true,
          lastSeenAtMs: this.now(),
          joinedAtMs: this.now(),
          leftAtMs: null,
        });
        await this.store.updateInvite(invite.id, { status: "accepted", respondedAtMs: this.now() });
        return this.view(roomId, userId);
      } catch (e) {
        if (e instanceof SeatConflictError) continue; // lost the race for this seat: try the next one
        throw e;
      }
    }
    return fail(409, "ROOM_FULL", "This room is full");
  }

  async setReady(userId: string, roomId: string, ready: boolean): Promise<ServiceResult<{ view: RoomView }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "This room is no longer open");
    const seat = await this.store.getSeat(roomId, userId);
    if (!seat || seat.leftAtMs !== null) return fail(403, "NOT_IN_ROOM", "You are not seated in this room");
    if (room.hostUserId === userId) return this.view(roomId, userId); // the host is always ready
    await this.store.updateSeat(roomId, userId, { ready: Boolean(ready), lastSeenAtMs: this.now(), connected: true });
    return this.view(roomId, userId);
  }

  async heartbeat(userId: string, roomId: string): Promise<void> {
    const seat = await this.store.getSeat(roomId, userId);
    if (seat && seat.leftAtMs === null) await this.store.updateSeat(roomId, userId, { lastSeenAtMs: this.now(), connected: true });
  }

  async setAiFill(hostId: string, roomId: string, aiFill: boolean, difficulty?: Difficulty): Promise<ServiceResult<{ view: RoomView }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== hostId) return fail(403, "NOT_HOST", "Only the host can change this");
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "This room is no longer open");
    const d = difficulty ?? room.aiDifficulty;
    if (!["easy", "normal", "hard"].includes(d)) return fail(400, "BAD_DIFFICULTY", "Unknown difficulty");
    await this.store.updateRoom(roomId, { aiFill: Boolean(aiFill), aiDifficulty: d });
    return this.view(roomId, hostId);
  }

  async leave(userId: string, roomId: string): Promise<ServiceResult<{ closed: boolean }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId === userId) {
      const res = await this.cancel(userId, roomId);
      return res.ok ? { ok: true, closed: true } : res;
    }
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "Use resign inside the match instead");
    const seat = await this.store.getSeat(roomId, userId);
    if (!seat || seat.leftAtMs !== null) return fail(403, "NOT_IN_ROOM", "You are not seated in this room");
    await this.store.updateSeat(roomId, userId, { leftAtMs: this.now(), ready: false, connected: false });
    const invite = await this.store.getInvite(roomId, userId);
    if (invite) await this.store.updateInvite(invite.id, { status: "revoked", respondedAtMs: this.now() });
    return { ok: true, closed: false };
  }

  async kick(hostId: string, roomId: string, targetUserId: string): Promise<ServiceResult<{ view: RoomView }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== hostId) return fail(403, "NOT_HOST", "Only the host can remove players");
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "This room is no longer open");
    if (targetUserId === hostId) return fail(400, "CANNOT_KICK_HOST", "The host cannot be removed");
    const seat = await this.store.getSeat(roomId, targetUserId);
    if (!seat || seat.leftAtMs !== null) return fail(404, "NOT_SEATED", "That player is not in the room");
    await this.store.updateSeat(roomId, targetUserId, { leftAtMs: this.now(), ready: false, connected: false });
    const invite = await this.store.getInvite(roomId, targetUserId);
    if (invite) await this.store.updateInvite(invite.id, { status: "revoked", respondedAtMs: this.now() });
    return this.view(roomId, hostId);
  }

  /* ───────────────────────────── start / close ───────────────────────────── */

  async start(hostId: string, roomId: string): Promise<ServiceResult<{ view: RoomView; matchId: string }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== hostId) return fail(403, "NOT_HOST", "Only the host can start the match");
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "This room is no longer open");
    const settings = await this.deps.matches.settings();
    if (!rulesetEnabled(settings, room.rulesetId)) return fail(403, "RULESET_DISABLED", "This ruleset is currently unavailable");
    const seats = await this.store.listSeats(roomId);
    if (seats.some((s) => s.userId !== hostId && !s.ready)) return fail(409, "NOT_READY", "Every seated player must be ready");
    const needAi = room.playerCount - seats.length;
    if (needAi > 0 && !room.aiFill) return fail(409, "ROOM_NOT_FULL", `Waiting for ${needAi} more player(s), or enable computer fill`);
    if (seats.length < 1 || (seats.length < 2 && !room.aiFill)) return fail(409, "NOT_ENOUGH_PLAYERS", "A match needs at least two seats");

    // Exactly one start wins; a double click or two tabs cannot create two matches.
    if (!(await this.store.claimRoomStatus(roomId, "lobby", "in_progress"))) {
      return fail(409, "ROOM_CLOSED", "This room is already starting");
    }
    try {
      const participants: Participant[] = seats.map((s) => ({ userId: s.userId, displayName: s.displayName }));
      for (let i = 0; i < needAi; i += 1) {
        participants.push({ userId: null, displayName: `Computer ${i + 1}`, isAi: true, aiDifficulty: room.aiDifficulty });
      }
      const match = await this.deps.matches.createMatch({ kind: "room", rulesetId: room.rulesetId, participants, roomId });
      await this.store.updateRoom(roomId, { matchId: match.id, startedAtMs: this.now() });
      const out = await this.view(roomId, hostId);
      return out.ok ? { ...out, matchId: match.id } : out;
    } catch (err) {
      await this.store.claimRoomStatus(roomId, "in_progress", "lobby");
      console.error("[ludo] room start failed", err);
      return fail(500, "START_FAILED", "Could not start the match; please try again");
    }
  }

  async cancel(hostId: string, roomId: string): Promise<ServiceResult<{ refunded: string }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== hostId) return fail(403, "NOT_HOST", "Only the host can cancel the room");
    if (room.status !== "lobby") return fail(409, "ROOM_CLOSED", "Only an open lobby can be cancelled");
    if (!(await this.store.claimRoomStatus(roomId, "lobby", "cancelled"))) return fail(409, "ROOM_CLOSED", "This room is already closed");
    const settings = await this.deps.matches.settings();
    const refunded = await this.closeFee(room, settings.cancelRefundBps);
    await this.store.updateRoom(roomId, { closedAtMs: this.now(), feeState: refunded.feeState });
    await this.releaseInvites(roomId);
    return { ok: true, refunded: refunded.refundedTrc };
  }

  /** Staff intervention: cancel a lobby (refund per policy) or abandon a running room match (refund per abandoned policy). */
  async adminCancel(roomId: string): Promise<ServiceResult<{ status: string }>> {
    const room = await this.store.getRoom(roomId);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.status === "lobby") {
      if (!(await this.store.claimRoomStatus(roomId, "lobby", "cancelled"))) return fail(409, "ROOM_CLOSED", "Already closed");
      const settings = await this.deps.matches.settings();
      const out = await this.closeFee(room, settings.cancelRefundBps);
      await this.store.updateRoom(roomId, { closedAtMs: this.now(), feeState: out.feeState });
      await this.releaseInvites(roomId);
      return { ok: true, status: "cancelled" };
    }
    if (room.status === "in_progress" && room.matchId) {
      await this.deps.matches.cancelMatch(room.matchId, "abandoned"); // the match hook refunds and closes the room
      return { ok: true, status: "cancelled" };
    }
    return fail(409, "ROOM_CLOSED", "This room is already closed");
  }
  private async releaseInvites(roomId: string): Promise<void> {
    for (const i of await this.store.listInvites(roomId)) {
      if (i.status === "pending") await this.store.updateInvite(i.id, { status: "expired", respondedAtMs: this.now() });
    }
  }

  /** Refunds `refundBps` of the held fee to the host and settles the remainder. No-ops without a posted hold. */
  private async closeFee(room: RoomRecord, refundBps: number): Promise<{ feeState: FeeState; refundedTrc: string }> {
    if (room.feeTrc <= 0 || !this.deps.ledger) return { feeState: room.feeState, refundedTrc: "0" };
    const settings = await this.deps.matches.settings();
    const res = await refundHeldFee(this.deps.ledger, { scope: "room", scopeId: room.id, refundBps, settings });
    if (!res.ok) {
      if (res.code === "NOTHING_TO_SETTLE") return { feeState: room.feeState, refundedTrc: "0" };
      console.error("[ludo] room fee refund failed; the sweeper will retry", room.id, res.reason);
      return { feeState: room.feeState, refundedTrc: "0" };
    }
    const feeState: FeeState = refundBps >= 10_000 ? "refunded" : refundBps > 0 ? "partial_refund" : "settled";
    return { feeState, refundedTrc: res.refundedTrc };
  }

  /**
   * Match completion hook (idempotent). A delivered match settles the host's fee to revenue/treasury/burn;
   * a cancelled/abandoned match refunds per the abandoned-refund policy.
   */
  async onMatchEnded(match: MatchRecord): Promise<void> {
    if (!match.roomId) return;
    const room = await this.store.getRoom(match.roomId);
    if (!room) return;
    if (match.status === "completed") {
      if (room.status === "in_progress" && (await this.store.claimRoomStatus(room.id, "in_progress", "completed"))) {
        await this.store.updateRoom(room.id, { closedAtMs: this.now() });
      }
      if (room.feeTrc > 0 && this.deps.ledger && room.feeState !== "settled") {
        const settings = await this.deps.matches.settings();
        const res = await settleHeldFee(this.deps.ledger, { scope: "room", scopeId: room.id, settings });
        if (res.ok) await this.store.updateRoom(room.id, { feeState: "settled" });
        else if (res.code !== "NOTHING_TO_SETTLE") console.error("[ludo] room fee settle failed; sweeper retries", room.id, res.reason);
      }
      return;
    }
    if (room.status === "in_progress" && (await this.store.claimRoomStatus(room.id, "in_progress", "cancelled"))) {
      const settings = await this.deps.matches.settings();
      const out = await this.closeFee(room, settings.abandonedRefundBps);
      await this.store.updateRoom(room.id, { closedAtMs: this.now(), feeState: out.feeState });
    }
  }

  /* ───────────────────────────── rematch ───────────────────────────── */

  async rematch(hostId: string, roomId: string): Promise<ServiceResult<{ view: RoomView }>> {
    const old = await this.store.getRoom(roomId);
    if (!old) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (old.hostUserId !== hostId) return fail(403, "NOT_HOST", "Only the host can start a rematch");
    if (old.status !== "completed") return fail(409, "NOT_FINISHED", "A rematch is only available after the match ends");
    const mine = await this.store.listRooms({ userId: hostId, status: "lobby", limit: 20 });
    const existing = mine.find((r) => r.rematchOf === roomId);
    if (existing) return this.view(existing.id, hostId);
    const created = await this.create(hostId, {
      name: old.name,
      rulesetId: old.rulesetId,
      playerCount: old.playerCount,
      aiFill: old.aiFill,
      aiDifficulty: old.aiDifficulty,
    });
    if (!created.ok) return created;
    await this.store.updateRoom(created.view.room.id, { rematchOf: roomId });
    const prior = (await this.store.listSeats(roomId)).filter((s) => s.userId !== hostId);
    for (const s of prior) {
      await this.store.upsertInvite({
        id: randomUUID(),
        roomId: created.view.room.id,
        invitedUserId: s.userId,
        invitedBy: hostId,
        status: "pending",
        createdAtMs: this.now(),
        respondedAtMs: null,
      });
    }
    return this.view(created.view.room.id, hostId);
  }

  /* ───────────────────────────── sweeper ───────────────────────────── */

  async sweep(): Promise<{ expired: number; dropped: number; settled: number }> {
    const now = this.now();
    const settings = await this.deps.matches.settings();
    let expired = 0;
    let dropped = 0;
    let settled = 0;

    for (const room of await this.store.listRooms({ status: "lobby", expiredBeforeMs: now, limit: 100 })) {
      if (!(await this.store.claimRoomStatus(room.id, "lobby", "expired"))) continue;
      const out = await this.closeFee(room, settings.expiryRefundBps);
      await this.store.updateRoom(room.id, { closedAtMs: now, feeState: out.feeState });
      await this.releaseInvites(room.id);
      expired += 1;
    }

    // Lobby disconnects: a guest who stops sending heartbeats loses their seat. The host's room just expires.
    for (const room of await this.store.listRooms({ status: "lobby", limit: 100 })) {
      for (const s of await this.store.listSeats(room.id)) {
        if (s.userId !== room.hostUserId && now - s.lastSeenAtMs > settings.reconnectGraceSeconds * 1000) {
          await this.store.updateSeat(room.id, s.userId, { leftAtMs: now, ready: false, connected: false });
          dropped += 1;
        }
      }
    }

    // Rooms whose match is over: settle (completed) or refund (cancelled/abandoned). Idempotent.
    for (const room of await this.store.listRooms({ status: "in_progress", limit: 100 })) {
      if (!room.matchId) continue;
      const m = await this.store.getMatch(room.matchId);
      if (m && ["completed", "cancelled", "abandoned"].includes(m.status)) {
        await this.onMatchEnded(m);
        settled += 1;
      }
    }
    for (const room of await this.store.listRooms({ status: "completed", limit: 50 })) {
      if (room.feeTrc > 0 && room.feeState !== "settled" && room.matchId) {
        const m = await this.store.getMatch(room.matchId);
        if (m) await this.onMatchEnded(m);
      }
    }
    return { expired, dropped, settled };
  }
}
