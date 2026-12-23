/**
 * Private rooms and bookable competition rooms, discovery, seating, waiting list and spectator access.
 *
 * Money: stake is escrowed when a seat is booked and returned on leave / cancel / abandoned game. The prize
 * breakdown (10% commission, positions) is fixed at creation and shown before anyone joins. A paid room runs ONE
 * game per booking: after the game the seats are released and the room reopens, admitting the waiting list at that
 * boundary (stake reserved first, never mid-game).
 */
import { createHash, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import {
  MANDATORY_HOUSE_COMMISSION_PERCENT,
  PRIZE_PRESETS,
  calculatePrizePool,
  validatePrizeFormula,
  type PrizeDistributionFormula,
  type PrizePoolBreakdown,
} from "@/lib/games/whot/marketplace/finance";
import type { WhotRuleset } from "@/lib/games/whot/rulesets/types";
import { noOpRoomRentalGateway, type RentalDurationHours, type RoomRentalGateway } from "@/lib/games/private-room-rentals";
import type { PrivateRoomGame } from "@/lib/games/private-room-access";
import { openEntry, refundEntry, type LedgerDeps } from "./ledger";
import { fitFormula, type WhotMatchService } from "./match-service";
import { resolveRuleset, type ProfileLookup } from "./matchmaking";
import { isCardThemeId, isTableTheme, sanitizeCustomRuleset } from "./profile-service";
import { isSuspended, loadSettings, paidPlayGate, validateStake, whotRealValueEnv } from "./settings";
import { StoreConflictError, fail, ok, type MatchRow, type RoomKind, type RoomRow, type RoomSeatRow, type ServiceResult, type WaitlistRow, type WhotStore } from "./types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MIN_LEAD_MS = 5 * 60_000;
const MAX_LEAD_MS = 60 * 86_400_000;

export interface NotifyFn {
  (userIds: string[], note: { title: string; body: string; url: string }): Promise<void>;
}

export interface RoomDeps {
  store: WhotStore;
  matches: WhotMatchService;
  ledger: LedgerDeps;
  profile: ProfileLookup;
  nameOf?: (userId: string) => Promise<string | null>;
  notify?: NotifyFn;
  realValue?: () => boolean;
  now?: () => number;
  rentals?: RoomRentalGateway;
  privateRoomAccess?: (game: PrivateRoomGame, roomId: string, userId: string) => Promise<boolean>;
}

export interface CreateRoomInput {
  kind?: RoomKind;
  title: string;
  description?: string;
  visibility?: "public" | "private";
  rulesetId?: string;
  customRuleset?: unknown;
  maxPlayers?: number;
  minPlayers?: number;
  stake?: number;
  termsAccepted?: boolean;
  rentalDurationHours?: RentalDurationHours;
  rentalTermsAccepted?: boolean;
  prizePreset?: keyof typeof PRIZE_PRESETS | "custom";
  prizeFormula?: PrizeDistributionFormula;
  spectatorsAllowed?: boolean;
  waitlistAllowed?: boolean;
  cardTheme?: string;
  tableTheme?: string;
  passcode?: string;
  startsAt?: number;
  regOpensAt?: number;
  regClosesAt?: number;
}

export interface RoomFilters {
  kind?: RoomKind;
  status?: RoomRow["status"];
  paid?: boolean;
  minStake?: number;
  maxStake?: number;
  rulesetId?: string;
  maxPlayers?: number;
  seatsAvailable?: boolean;
  startsWithinHours?: number;
  q?: string;
  sort?: "soonest" | "newest" | "stake_desc" | "stake_asc" | "seats";
  limit?: number;
}

export interface RoomListing {
  id: string;
  code: string | null;
  kind: RoomKind;
  title: string;
  description: string;
  status: RoomRow["status"];
  visibility: RoomRow["visibility"];
  hostUserId: string;
  hostName: string;
  rulesetId: string;
  rulesetName: string;
  customRuleset: boolean;
  ranked: boolean;
  maxPlayers: number;
  minPlayers: number;
  seatsTaken: number;
  stakeTrc: number;
  prize: PrizePoolBreakdown | null;
  prizeFormula: PrizeDistributionFormula;
  spectatorsAllowed: boolean;
  waitlistAllowed: boolean;
  waitlistCount: number;
  hasPasscode: boolean;
  cardTheme: string;
  tableTheme: string;
  startsAt: number | null;
  regOpensAt: number | null;
  regClosesAt: number | null;
  matchId: string | null;
  gamesPlayed: number;
  createdAt: number;
  expiresAt?: number | null;
}

export function previewPrize(stake: number, players: number, formula: PrizeDistributionFormula): PrizePoolBreakdown | null {
  if (stake <= 0 || players < 2) return null;
  return calculatePrizePool({ buyInPerPlayer: stake, participantCount: players, formula: fitFormula(formula, players) });
}

const hashPass = (pass: string, salt: string) => createHash("sha256").update(`${salt}:${pass}`).digest("hex");
const makeCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

function passOk(room: RoomRow, passcode: string | undefined): boolean {
  if (!room.passcodeHash) return true;
  if (!passcode) return false;
  const [salt, hash] = room.passcodeHash.split(":");
  const a = Buffer.from(hashPass(passcode, salt));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

export class WhotRoomService {
  constructor(private readonly deps: RoomDeps) {}
  private get store() {
    return this.deps.store;
  }
  private now() {
    return (this.deps.now ?? Date.now)();
  }
  private gateDeps() {
    return { store: this.store, realValue: this.deps.realValue ?? whotRealValueEnv, now: this.deps.now };
  }

  // ── create ─────────────────────────────────────────────────────────────────

  async createRoom(hostId: string, input: CreateRoomInput): Promise<ServiceResult<{ room: RoomListing }>> {
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    if (!settings.enabled) return fail(503, "DISABLED", "TRC Whot Arena is switched off");
    if (await isSuspended(this.store, hostId, now)) return fail(403, "SUSPENDED", "Your account is suspended from TRC Whot Arena.");
    const kind: RoomKind = input.kind === "competition" ? "competition" : "casual";
    const title = (input.title ?? "").trim();
    if (title.length < 1 || title.length > 80) return fail(400, "INVALID_TITLE", "Title must be 1-80 characters");
    const description = (input.description ?? "").trim().slice(0, 400);
    const stake = Number(input.stake ?? 0);
    const stakeCheck = validateStake(settings, stake);
    if (!stakeCheck.ok) return stakeCheck;
    const paid = stake > 0;
    const visibility: RoomRow["visibility"] = input.visibility === "private" ? "private" : "public";
    const rentalDurationHours: RentalDurationHours = input.rentalDurationHours === 48 ? 48 : 24;
    const isRentedPrivateRoom = kind === "casual" && visibility === "private" && paid;
    if (isRentedPrivateRoom && input.rentalTermsAccepted !== true) {
      return fail(400, "RENTAL_TERMS_REQUIRED", "Confirm the separate private-room rental charge: 200 TRC for 24 hours or 300 TRC for 48 hours.");
    }
    if (paid && input.termsAccepted !== true) {
      return fail(400, "TERMS_REQUIRED", `Confirm the ${stake} TRC buy-in, escrow terms and 10% platform commission before creating this room.`);
    }

    let ruleset: WhotRuleset | null = null;
    if (input.customRuleset) {
      if (paid || kind === "competition") return fail(400, "RULESET_NOT_ALLOWED", "Custom rulesets are for free casual rooms only");
      const clean = sanitizeCustomRuleset(input.customRuleset);
      if (!clean.ok) return clean;
      ruleset = clean.ruleset;
    } else {
      ruleset = resolveRuleset(input.rulesetId ?? "TRC_WHOT_STANDARD_V1", paid);
      if (!ruleset) return fail(400, "RULESET_NOT_ALLOWED", paid ? "Only approved rulesets can be played for TRC Coin" : "Unknown ruleset");
    }
    const maxPlayers = Number(input.maxPlayers ?? ruleset.maxPlayers);
    const minPlayers = Number(input.minPlayers ?? Math.max(2, ruleset.minPlayers));
    if (!Number.isInteger(maxPlayers) || maxPlayers < Math.max(2, ruleset.minPlayers) || maxPlayers > Math.min(6, ruleset.maxPlayers)) {
      return fail(400, "INVALID_PLAYER_COUNT", `This ruleset supports ${ruleset.minPlayers}-${ruleset.maxPlayers} players`);
    }
    if (!Number.isInteger(minPlayers) || minPlayers < 2 || minPlayers > maxPlayers) return fail(400, "INVALID_PLAYER_COUNT", "minPlayers must be between 2 and maxPlayers");

    const formula = input.prizePreset && input.prizePreset !== "custom" ? PRIZE_PRESETS[input.prizePreset] : (input.prizeFormula ?? PRIZE_PRESETS.winner_takes_all);
    if (!formula) return fail(400, "INVALID_PRIZE", "Unknown prize preset");
    const fv = validatePrizeFormula(formula, maxPlayers);
    if (paid && !fv.valid) return fail(400, "INVALID_PRIZE", fv.errors.join(" "));

    let startsAt: number | null = null;
    let regOpensAt: number | null = null;
    let regClosesAt: number | null = null;
    if (kind === "competition") {
      startsAt = Number(input.startsAt);
      if (!Number.isFinite(startsAt) || startsAt < now + MIN_LEAD_MS || startsAt > now + MAX_LEAD_MS) {
        return fail(400, "INVALID_START", "Start time must be between 5 minutes and 60 days from now");
      }
      regOpensAt = input.regOpensAt != null ? Number(input.regOpensAt) : now;
      regClosesAt = input.regClosesAt != null ? Number(input.regClosesAt) : startsAt;
      if (!Number.isFinite(regOpensAt) || !Number.isFinite(regClosesAt) || regClosesAt <= regOpensAt || regClosesAt > startsAt) {
        return fail(400, "INVALID_WINDOW", "Registration must close after it opens and no later than the start time");
      }
    }
    if (paid) {
      const gate = await paidPlayGate(this.gateDeps(), settings, hostId);
      if (!gate.ok) return gate;
    }
    const active = await this.store.select("rooms", { hostUserId: hostId, status: { in: ["open", "registration_closed", "live"] } });
    if (active.length >= settings.maxActiveRoomsPerHost) return fail(409, "ROOM_LIMIT", `You can host up to ${settings.maxActiveRoomsPerHost} rooms at a time`);
    if (kind === "casual") {
      const seated = await this.activeCasualSeat(hostId);
      if (seated) return fail(409, "ALREADY_SEATED", "Leave your current room before hosting another");
    }

    const salt = randomUUID().slice(0, 8);
    const passcode = typeof input.passcode === "string" && input.passcode.trim() ? input.passcode.trim().slice(0, 32) : null;
    const cardTheme = isCardThemeId(input.cardTheme) ? input.cardTheme : "classic_nigerian";
    const tableTheme = isTableTheme(input.tableTheme) ? input.tableTheme : "obsidian_gold";
    const ranked = kind === "competition" ? true : false;

    let room: RoomRow | null = null;
    for (let i = 0; i < 6 && !room; i++) {
      try {
        room = await this.store.insert("rooms", {
          code: makeCode(),
          hostUserId: hostId,
          kind,
          visibility,
          title,
          description,
          status: "open",
          rulesetId: ruleset.id,
          rulesetVersion: ruleset.version,
          ruleset,
          ranked,
          maxPlayers,
          minPlayers,
          stakeTrc: stake,
          prizeFormula: formula,
          spectatorsAllowed: input.spectatorsAllowed !== false,
          waitlistAllowed: input.waitlistAllowed !== false,
          cardTheme,
          tableTheme,
          passcodeHash: passcode ? `${salt}:${hashPass(passcode, salt)}` : null,
          startsAt,
          regOpensAt,
          regClosesAt,
          matchId: null,
          gamesPlayed: 0,
          version: 0,
          createdAt: now,
          updatedAt: now,
          expiresAt: isRentedPrivateRoom ? now + rentalDurationHours * 60 * 60_000 : null,
          closedAt: null,
        });
      } catch (err) {
        if (!(err instanceof StoreConflictError)) throw err;
      }
    }
    if (!room) return fail(503, "CODE_EXHAUSTED", "Could not allocate a room code; try again");
    if (kind === "casual") {
      const seated = await this.joinInternal(room, hostId, undefined, true);
      if (!seated.ok) {
        await this.store.update("rooms", { id: room.id }, { status: "cancelled", closedAt: now, updatedAt: now });
        return seated;
      }
    }
    if (isRentedPrivateRoom) {
      try {
        const rental = await (this.deps.rentals ?? noOpRoomRentalGateway).hold({
          game: "whot", roomId: room.id, hostUserId: hostId, durationHours: rentalDurationHours,
        });
        await this.store.update("rooms", { id: room.id }, { expiresAt: rental.expiresAt, updatedAt: now });
        room.expiresAt = rental.expiresAt;
      } catch (error) {
        await this.cancelInternal(room, "private-room rental could not be reserved");
        return fail(402, "ROOM_RENTAL", error instanceof Error ? error.message : "Could not reserve the private-room rental.");
      }
    }
    return ok({ room: (await this.listingFor((await this.store.one("rooms", { id: room.id }))!, hostId, true))! });
  }

  private async activeCasualSeat(userId: string): Promise<RoomRow | null> {
    const seats = await this.store.select("roomSeats", { userId, leftAt: { isNull: true } });
    if (seats.length === 0) return null;
    const rooms = await this.store.select("rooms", { id: { in: seats.map((s) => s.roomId) }, kind: "casual", status: { in: ["open", "registration_closed", "live"] } }, { limit: 1 });
    return rooms[0] ?? null;
  }

  // ── read ───────────────────────────────────────────────────────────────────

  async resolve(ref: string): Promise<RoomRow | null> {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) return this.store.one("rooms", { id: ref });
    return this.store.one("rooms", { code: ref.trim().toUpperCase() });
  }

  async seatsOf(roomId: string): Promise<RoomSeatRow[]> {
    return this.store.select("roomSeats", { roomId, leftAt: { isNull: true } }, { order: ["seat", "asc"] });
  }

  private async hostName(room: RoomRow): Promise<string> {
    return (await this.deps.nameOf?.(room.hostUserId)) ?? "Host";
  }

  async listingFor(room: RoomRow, viewerId: string | null, revealCode: boolean): Promise<RoomListing | null> {
    const seats = await this.seatsOf(room.id);
    const waiting = await this.store.count("waitlist", { roomId: room.id, status: "queued" });
    const isHostOrSeated = viewerId != null && (room.hostUserId === viewerId || seats.some((s) => s.userId === viewerId));
    return {
      id: room.id,
      code: room.visibility === "public" || isHostOrSeated || revealCode ? room.code : null,
      kind: room.kind,
      title: room.title,
      description: room.description,
      status: room.status,
      visibility: room.visibility,
      hostUserId: room.hostUserId,
      hostName: await this.hostName(room),
      rulesetId: room.rulesetId,
      rulesetName: room.ruleset.name,
      customRuleset: room.ruleset.origin === "custom",
      ranked: room.ranked,
      maxPlayers: room.maxPlayers,
      minPlayers: room.minPlayers,
      seatsTaken: seats.length,
      stakeTrc: room.stakeTrc,
      prize: previewPrize(room.stakeTrc, room.maxPlayers, room.prizeFormula),
      prizeFormula: room.prizeFormula,
      spectatorsAllowed: room.spectatorsAllowed,
      waitlistAllowed: room.waitlistAllowed,
      waitlistCount: waiting,
      hasPasscode: Boolean(room.passcodeHash),
      cardTheme: room.cardTheme,
      tableTheme: room.tableTheme,
      startsAt: room.startsAt,
      regOpensAt: room.regOpensAt,
      regClosesAt: room.regClosesAt,
      matchId: room.status === "live" && room.spectatorsAllowed ? room.matchId : null,
      gamesPlayed: room.gamesPlayed,
      createdAt: room.createdAt,
      expiresAt: room.expiresAt ?? null,
    };
  }

  /** Public room discovery. Private rooms are never listed. */
  async list(filters: RoomFilters, viewerId: string | null): Promise<RoomListing[]> {
    const now = this.now();
    const status = filters.status ? [filters.status] : (["open", "registration_closed", "live"] as RoomRow["status"][]);
    let rooms = await this.store.select("rooms", { visibility: "public", status: { in: status }, ...(filters.kind ? { kind: filters.kind } : {}) }, { order: ["createdAt", "desc"], limit: 200 });
    rooms = rooms.filter((r) => {
      if (filters.paid === true && r.stakeTrc <= 0) return false;
      if (filters.paid === false && r.stakeTrc > 0) return false;
      if (filters.minStake != null && r.stakeTrc < filters.minStake) return false;
      if (filters.maxStake != null && r.stakeTrc > filters.maxStake) return false;
      if (filters.rulesetId && r.rulesetId !== filters.rulesetId) return false;
      if (filters.maxPlayers && r.maxPlayers !== filters.maxPlayers) return false;
      if (filters.startsWithinHours != null && (r.startsAt == null || r.startsAt > now + filters.startsWithinHours * 3_600_000)) return false;
      if (filters.q) {
        const q = filters.q.toLowerCase();
        if (!r.title.toLowerCase().includes(q) && !r.description.toLowerCase().includes(q)) return false;
      }
      return true;
    });
    const listings: RoomListing[] = [];
    for (const r of rooms) {
      const l = await this.listingFor(r, viewerId, false);
      if (!l) continue;
      if (filters.seatsAvailable && l.seatsTaken >= l.maxPlayers) continue;
      listings.push(l);
    }
    const sort = filters.sort ?? "soonest";
    listings.sort((a, b) => {
      switch (sort) {
        case "newest":
          return b.createdAt - a.createdAt;
        case "stake_desc":
          return b.stakeTrc - a.stakeTrc;
        case "stake_asc":
          return a.stakeTrc - b.stakeTrc;
        case "seats":
          return b.maxPlayers - b.seatsTaken - (a.maxPlayers - a.seatsTaken);
        default:
          return (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity) || b.createdAt - a.createdAt;
      }
    });
    return listings.slice(0, Math.min(filters.limit ?? 50, 100));
  }

  async detail(ref: string, viewerId: string, ctx: { code?: string; passcode?: string } = {}): Promise<ServiceResult<{ room: RoomListing; seats: Pick<RoomSeatRow, "seat" | "userId" | "displayName" | "avatarId" | "ready">[]; you: { seated: boolean; waitlisted: boolean; isHost: boolean; waitlistPosition: number | null } }>> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    const seats = await this.seatsOf(room.id);
    const isHost = room.hostUserId === viewerId;
    const seated = seats.some((s) => s.userId === viewerId);
    const mine = await this.store.one("waitlist", { roomId: room.id, userId: viewerId, status: "queued" });
    const waitlisted = mine != null;
    const approvedRequest = room.visibility === "private" && !isHost && !seated
      ? await this.deps.privateRoomAccess?.("whot", room.id, viewerId) ?? false
      : false;
    if (room.visibility === "private" && !isHost && !seated && !waitlisted && !approvedRequest && ctx.code?.toUpperCase() !== room.code) {
      return fail(404, "ROOM_NOT_FOUND", "Room not found");
    }
    const ahead = mine ? await this.store.count("waitlist", { roomId: room.id, status: "queued", seq: { lt: mine.seq } }) : 0;
    return ok({
      room: (await this.listingFor(room, viewerId, ctx.code?.toUpperCase() === room.code))!,
      seats: seats.map((s) => ({ seat: s.seat, userId: s.userId, displayName: s.displayName, avatarId: s.avatarId, ready: s.ready })),
      you: { seated, waitlisted, isHost, waitlistPosition: mine ? ahead + 1 : null },
    });
  }

  /** Spectator access rule used by the match service for room tables. */
  canSpectate = async (match: MatchRow, userId: string, ctx: { code?: string }): Promise<boolean> => {
    if (!match.roomId) return true;
    const room = await this.store.one("rooms", { id: match.roomId });
    if (!room) return true;
    if (room.visibility === "public") return true;
    if (room.hostUserId === userId) return true;
    if (ctx.code && ctx.code.toUpperCase() === room.code) return true;
    if (await this.deps.privateRoomAccess?.("whot", room.id, userId)) return true;
    return (await this.store.count("roomSeats", { roomId: room.id, userId })) > 0 || (await this.store.count("waitlist", { roomId: room.id, userId, status: "queued" })) > 0;
  };

  // ── join / leave / ready ───────────────────────────────────────────────────────

  async join(ref: string, userId: string, ctx: { code?: string; passcode?: string; termsAccepted?: boolean } = {}): Promise<ServiceResult<{ room: RoomListing; seat: number }>> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    const approvedRequest = room.visibility === "private" && room.hostUserId !== userId
      ? await this.deps.privateRoomAccess?.("whot", room.id, userId) ?? false
      : false;
    if (room.visibility === "private" && room.hostUserId !== userId && !approvedRequest && ctx.code?.toUpperCase() !== room.code) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (!passOk(room, ctx.passcode)) return fail(403, "BAD_PASSCODE", "Wrong room passcode");
    if (room.stakeTrc > 0 && ctx.termsAccepted !== true) {
      return fail(400, "TERMS_REQUIRED", `Accept the ${room.stakeTrc} TRC buy-in, escrow terms and 10% platform commission before joining.`);
    }
    const res = await this.joinInternal(room, userId, undefined, false);
    if (!res.ok) return res;
    return ok({ room: (await this.listingFor((await this.store.one("rooms", { id: room.id }))!, userId, true))!, seat: res.seat });
  }

  private async joinInternal(room: RoomRow, userId: string, _unused: undefined, isHostSeat: boolean): Promise<ServiceResult<{ seat: number }>> {
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    if (!settings.enabled) return fail(503, "DISABLED", "TRC Whot Arena is switched off");
    if (room.status !== "open") return fail(409, "ROOM_CLOSED", "This room is not open for joining");
    if (await isSuspended(this.store, userId, now)) return fail(403, "SUSPENDED", "Your account is suspended from TRC Whot Arena.");
    if (room.stakeTrc > 0) {
      const gate = await paidPlayGate(this.gateDeps(), settings, userId);
      if (!gate.ok) return gate;
    }
    if (!isHostSeat && room.kind === "casual") {
      const other = await this.activeCasualSeat(userId);
      if (other && other.id !== room.id) return fail(409, "ALREADY_SEATED", "Leave your current room first");
    }
    if (await this.deps.matches.activeMatchFor(userId)) return fail(409, "ALREADY_IN_MATCH", "You are already in a live match");
    const entry = await openEntry(this.deps.ledger, { userId, sourceType: "room", sourceId: room.id, stakeTrc: room.stakeTrc });
    if (!entry.ok) return entry;
    const taken = await this.store.takeRoomSeat(room.id, userId, entry.entry.id);
    if (!taken.ok) {
      await refundEntry(this.deps.ledger, entry.entry.id);
      const map: Record<string, [number, string]> = {
        full: [409, "This room is full"],
        closed: [409, "Registration for this room is closed"],
        not_open: [409, "Registration has not opened yet"],
        already_seated: [409, "You already have a seat in this room"],
        not_found: [404, "Room not found"],
      };
      const [status, msg] = map[taken.reason] ?? [409, "Could not take a seat"];
      return fail(status, taken.reason.toUpperCase(), msg);
    }
    const profile = await this.deps.profile(userId);
    await this.store.update("roomSeats", { roomId: room.id, userId }, { displayName: profile.displayName, avatarId: profile.avatarId, entryId: entry.entry.id });
    await this.store.update("waitlist", { roomId: room.id, userId, status: "queued" }, { status: "cancelled", resolvedAt: now });
    return ok({ seat: taken.seat ?? 0 });
  }

  async leave(ref: string, userId: string): Promise<ServiceResult<{ cancelled: boolean }>> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.status === "live") return fail(409, "ROOM_LIVE", "A game is in progress; resign from the table instead");
    if (room.status === "completed" || room.status === "cancelled") return fail(409, "ROOM_CLOSED", "This room is closed");
    const seat = (await this.seatsOf(room.id)).find((s) => s.userId === userId);
    if (!seat) return fail(404, "NOT_SEATED", "You are not seated in this room");
    const [left] = await this.store.update("roomSeats", { roomId: room.id, userId, leftAt: { isNull: true } }, { leftAt: this.now() });
    if (!left) return ok({ cancelled: false });
    if (seat.entryId) {
      const r = await refundEntry(this.deps.ledger, seat.entryId);
      if (!r.ok) console.error("[whot] room leave refund pending", r.message);
    }
    if (room.kind === "casual" && room.hostUserId === userId) {
      const rest = await this.seatsOf(room.id);
      if (rest.length === 0) {
        await this.cancelInternal(room, "host left");
        return ok({ cancelled: true });
      }
      await this.store.update("rooms", { id: room.id }, { hostUserId: rest[0].userId, updatedAt: this.now() });
    }
    return ok({ cancelled: false });
  }

  async setReady(ref: string, userId: string, ready: boolean): Promise<ServiceResult> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.status !== "open") return fail(409, "ROOM_CLOSED", "This room is not open");
    const rows = await this.store.update("roomSeats", { roomId: room.id, userId, leftAt: { isNull: true } }, { ready });
    return rows.length ? ok({}) : fail(404, "NOT_SEATED", "You are not seated in this room");
  }

  // ── waiting list (join the NEXT game) ───────────────────────────────────────────

  async joinWaitlist(ref: string, userId: string, input: { termsAccepted?: boolean }): Promise<ServiceResult<{ position: number }>> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (!room.waitlistAllowed) return fail(409, "WAITLIST_OFF", "This room has no waiting list");
    if (room.status !== "live" && room.status !== "open") return fail(409, "ROOM_CLOSED", "This room is closed");
    if (room.kind === "competition") return fail(409, "NOT_AVAILABLE", "Book a seat in a competition before registration closes");
    const seats = await this.seatsOf(room.id);
    if (seats.some((s) => s.userId === userId)) return fail(409, "ALREADY_SEATED", "You are already seated");
    if (room.status === "open" && seats.length < room.maxPlayers) return fail(409, "SEATS_AVAILABLE", "There is a free seat; join directly");
    const settings = await loadSettings(this.store, this.now());
    if (room.stakeTrc > 0) {
      if (input.termsAccepted !== true) return fail(400, "TERMS_REQUIRED", `Accept the terms first: ${room.stakeTrc} TRC will be reserved from your wallet when a seat opens (10% platform commission applies to the pot).`);
      const gate = await paidPlayGate(this.gateDeps(), settings, userId);
      if (!gate.ok) return gate;
    }
    const profile = await this.deps.profile(userId);
    try {
      const row = await this.store.insert("waitlist", {
        roomId: room.id,
        userId,
        target: "next_game",
        status: "queued",
        termsAcceptedAt: input.termsAccepted ? this.now() : null,
        displayName: profile.displayName,
        avatarId: profile.avatarId,
        resolvedAt: null,
        createdAt: this.now(),
      });
      const ahead = await this.store.count("waitlist", { roomId: room.id, status: "queued", seq: { lt: row.seq } });
      return ok({ position: ahead + 1 });
    } catch (err) {
      if (err instanceof StoreConflictError) return fail(409, "ALREADY_WAITING", "You are already on the waiting list");
      throw err;
    }
  }

  async leaveWaitlist(ref: string, userId: string): Promise<ServiceResult> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    const rows = await this.store.update("waitlist", { roomId: room.id, userId, status: "queued" }, { status: "cancelled", resolvedAt: this.now() });
    return rows.length ? ok({}) : fail(404, "NOT_WAITING", "You are not on the waiting list");
  }

  /** At a game boundary only: reserve stakes FIRST, then seat, FIFO. */
  async admitWaitlist(roomId: string): Promise<WaitlistRow[]> {
    const room = await this.store.one("rooms", { id: roomId });
    if (!room || room.status !== "open") return [];
    const admitted: WaitlistRow[] = [];
    const queue = await this.store.select("waitlist", { roomId, status: "queued" }, { order: ["seq", "asc"], limit: 50 });
    for (const w of queue) {
      const seats = await this.seatsOf(roomId);
      if (seats.length >= room.maxPlayers) break;
      const [claimed] = await this.store.update("waitlist", { id: w.id, status: "queued" }, { status: "admitted", resolvedAt: this.now() });
      if (!claimed) continue;
      const res = await this.joinInternal(room, w.userId, undefined, false);
      if (!res.ok) {
        await this.store.update("waitlist", { id: w.id }, { status: "rejected" });
        continue;
      }
      admitted.push(claimed);
    }
    if (admitted.length > 0) {
      await this.deps.notify?.(admitted.map((w) => w.userId), { title: "You're in the next game", body: `${room.title}: a seat opened and your waiting-list spot was confirmed.`, url: `/games/whot-arena/rooms/${room.id}` });
    }
    return admitted;
  }

  // ── start / cancel ───────────────────────────────────────────────────────────────

  async start(ref: string, userId: string, opts: { staff?: boolean } = {}): Promise<ServiceResult<{ matchId: string }>> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== userId && !opts.staff) return fail(403, "NOT_HOST", "Only the host can start the game");
    if (room.kind === "competition" && !opts.staff && this.now() < (room.startsAt ?? 0)) {
      const seats = await this.seatsOf(room.id);
      if (seats.length < room.maxPlayers) return fail(409, "TOO_EARLY", "A competition starts at its scheduled time (or when every seat is booked)");
    }
    return this.startInternal(room);
  }

  private async startInternal(room: RoomRow): Promise<ServiceResult<{ matchId: string }>> {
    const now = this.now();
    if (room.status !== "open" && room.status !== "registration_closed") return fail(409, "ROOM_NOT_STARTABLE", "This room cannot be started now");
    let seats = await this.seatsOf(room.id);
    // Players who are somewhere else live (e.g. a booked competition clashing with a game) are released with a refund.
    for (const s of seats) {
      if (await this.deps.matches.activeMatchFor(s.userId)) {
        await this.store.update("roomSeats", { roomId: room.id, userId: s.userId, leftAt: { isNull: true } }, { leftAt: now });
        if (s.entryId) await refundEntry(this.deps.ledger, s.entryId);
      }
    }
    seats = await this.seatsOf(room.id);
    if (seats.length < Math.max(2, room.minPlayers)) return fail(409, "NOT_ENOUGH_PLAYERS", `At least ${Math.max(2, room.minPlayers)} players are needed`);
    if (room.kind === "casual") {
      const unready = seats.filter((s) => s.userId !== room.hostUserId && !s.ready);
      if (unready.length > 0) return fail(409, "NOT_READY", "Every player must be ready");
    }
    const [claimed] = await this.store.update("rooms", { id: room.id, status: { in: ["open", "registration_closed"] } }, { status: "live", updatedAt: now });
    if (!claimed) return fail(409, "ROOM_NOT_STARTABLE", "This room was just started");
    try {
      const match = await this.deps.matches.createMatch({
        kind: room.kind === "competition" ? "competition" : "room",
        ranked: room.ranked,
        title: room.title,
        ruleset: room.ruleset,
        stake: room.stakeTrc,
        seats: seats.map((s) => ({ userId: s.userId, displayName: s.displayName, avatarId: s.avatarId, entryId: s.entryId })),
        roomId: room.id,
        cardTheme: room.cardTheme,
        tableTheme: room.tableTheme,
        spectatorsAllowed: room.spectatorsAllowed,
        formula: room.prizeFormula,
      });
      await this.store.update("rooms", { id: room.id }, { matchId: match.id, updatedAt: now });
      if (room.kind === "casual" && room.visibility === "private" && room.stakeTrc > 0) {
        try {
          await (this.deps.rentals ?? noOpRoomRentalGateway).settle("whot", room.id);
        } catch (rentalError) {
          console.error("[whot] rental settlement pending; match remains live for reconciliation", room.id, rentalError);
        }
      }
      await this.deps.notify?.(seats.map((s) => s.userId), { title: "Your Whot game is starting", body: room.title, url: `/games/whot-arena/match/${match.id}` });
      return ok({ matchId: match.id });
    } catch (err) {
      console.error("[whot] room start failed", err);
      await this.store.update("rooms", { id: room.id }, { status: "open", matchId: null, updatedAt: now });
      return fail(500, "START_FAILED", "Could not start the game; seats and stakes are untouched");
    }
  }

  async cancel(ref: string, userId: string, opts: { staff?: boolean } = {}): Promise<ServiceResult> {
    const room = await this.resolve(ref);
    if (!room) return fail(404, "ROOM_NOT_FOUND", "Room not found");
    if (room.hostUserId !== userId && !opts.staff) return fail(403, "NOT_HOST", "Only the host can cancel the room");
    if (room.status === "live") return fail(409, "ROOM_LIVE", "A game is in progress");
    if (room.status === "completed" || room.status === "cancelled") return fail(409, "ROOM_CLOSED", "This room is already closed");
    await this.cancelInternal(room, "cancelled by host");
    return ok({});
  }

  private async cancelInternal(room: RoomRow, reason: string): Promise<void> {
    const now = this.now();
    const [claimed] = await this.store.update("rooms", { id: room.id, status: { in: ["open", "registration_closed"] } }, { status: "cancelled", closedAt: now, updatedAt: now });
    if (!claimed) return;
    const seats = await this.seatsOf(room.id);
    for (const s of seats) {
      await this.store.update("roomSeats", { roomId: room.id, userId: s.userId, leftAt: { isNull: true } }, { leftAt: now });
      if (s.entryId) {
        const r = await refundEntry(this.deps.ledger, s.entryId);
        if (!r.ok) console.error("[whot] room cancel refund pending", r.message);
      }
    }
    await this.store.update("waitlist", { roomId: room.id, status: "queued" }, { status: "expired", resolvedAt: now });
    try { await (this.deps.rentals ?? noOpRoomRentalGateway).refund("whot", room.id); }
    catch (error) { console.error("[whot] private room rent refund pending", error); }
    if (seats.length > 0) {
      await this.deps.notify?.(seats.map((s) => s.userId), { title: "Room cancelled", body: `${room.title} was cancelled (${reason}). Any stake has been refunded.`, url: "/games/whot-arena" });
    }
  }

  // ── match hooks ──────────────────────────────────────────────────────────────────

  /** Game finished and settled. Idempotent: only acts while the room still points at this match. */
  onMatchEnded = async (match: MatchRow): Promise<void> => {
    if (!match.roomId) return;
    const room = await this.store.one("rooms", { id: match.roomId });
    if (!room || room.status !== "live" || room.matchId !== match.id) return;
    await this.boundary(room, true);
  };

  /** Game cancelled/abandoned and refunded. */
  onMatchTerminated = async (match: MatchRow): Promise<void> => {
    if (!match.roomId) return;
    const room = await this.store.one("rooms", { id: match.roomId });
    if (!room || room.status !== "live" || room.matchId !== match.id) return;
    await this.boundary(room, false);
  };

  private async boundary(room: RoomRow, completed: boolean): Promise<void> {
    const now = this.now();
    if (room.kind === "competition") {
      await this.store.update("rooms", { id: room.id, status: "live" }, { status: completed ? "completed" : "cancelled", closedAt: now, gamesPlayed: room.gamesPlayed + (completed ? 1 : 0), updatedAt: now });
      await this.store.update("waitlist", { roomId: room.id, status: "queued" }, { status: "expired", resolvedAt: now });
      return;
    }
    // Casual room: paid seats are released (their stake was settled or refunded); free seats stay and re-ready.
    if (room.stakeTrc > 0) await this.store.update("roomSeats", { roomId: room.id, leftAt: { isNull: true } }, { leftAt: now });
    else await this.store.update("roomSeats", { roomId: room.id, leftAt: { isNull: true } }, { ready: false });
    const [reopened] = await this.store.update("rooms", { id: room.id, status: "live" }, { status: "open", matchId: null, gamesPlayed: room.gamesPlayed + (completed ? 1 : 0), updatedAt: now });
    if (reopened) await this.admitWaitlist(room.id);
  }

  // ── sweeper ──────────────────────────────────────────────────────────────────────

  async sweep(): Promise<{ started: number; cancelled: number; closed: number; reconciled: number }> {
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    try { await this.deps.rentals?.reconcileActive?.(); } catch (error) { console.error("[whot] private room rental reconciliation failed", error); }
    let started = 0;
    let cancelled = 0;
    let closed = 0;
    let reconciled = 0;
    // Registration windows
    for (const r of await this.store.select("rooms", { kind: "competition", status: "open", regClosesAt: { lte: now } })) {
      const [row] = await this.store.update("rooms", { id: r.id, status: "open" }, { status: "registration_closed", updatedAt: now });
      if (row) closed += 1;
    }
    // Scheduled starts
    for (const r of await this.store.select("rooms", { kind: "competition", status: { in: ["open", "registration_closed"] }, startsAt: { lte: now } })) {
      const seats = await this.seatsOf(r.id);
      if (seats.length >= Math.max(2, r.minPlayers)) {
        const res = await this.startInternal(r);
        if (res.ok) started += 1;
        else if (res.code === "NOT_ENOUGH_PLAYERS") {
          await this.cancelInternal((await this.store.one("rooms", { id: r.id })) ?? r, "not enough players");
          cancelled += 1;
        }
      } else {
        await this.cancelInternal(r, "not enough players booked");
        cancelled += 1;
      }
    }
    // Fixed rental expiry for private rooms; live matches are never cut off mid-game.
    for (const r of await this.store.select("rooms", { visibility: "private", status: "open", expiresAt: { lte: now } })) {
      await this.cancelInternal(r, "private room rental expired");
      cancelled += 1;
    }
    // End a private wager room at the exact end of the host's paid 24/48-hour rental.
    // Cancellation refunds any still-held player entry and the room-rent clearing account.
    for (const r of await this.store.select("rooms", {
      kind: "casual",
      visibility: "private",
      status: "open",
      expiresAt: { lte: now },
    })) {
      await this.cancelInternal(r, "private-room rental expired");
      cancelled += 1;
    }

    // Idle casual rooms. A rented private wager room follows its selected 24/48-hour expiry,
    // not the shorter default idle timeout.
    for (const r of await this.store.select("rooms", { kind: "casual", status: "open", updatedAt: { lt: now - settings.roomTtlMinutes * 60_000 } })) {
      if (r.visibility === "private" && r.stakeTrc > 0 && r.expiresAt != null) continue;
      await this.cancelInternal(r, "idle timeout");
      cancelled += 1;
    }
    // Rooms whose match ended but whose hook never ran (crash)
    for (const r of await this.store.select("rooms", { status: "live" })) {
      if (!r.matchId) continue;
      const m = await this.store.one("matches", { id: r.matchId });
      if (!m) continue;
      if (m.status === "completed" && (m.stakeTrc === 0 || m.settlementStatus === "settled")) {
        await this.onMatchEnded(m);
        reconciled += 1;
      } else if ((m.status === "cancelled" || m.status === "abandoned") && (m.stakeTrc === 0 || m.settlementStatus === "refunded")) {
        await this.onMatchTerminated(m);
        reconciled += 1;
      }
    }
    // Waiting-list spots attached to closed rooms
    for (const w of await this.store.select("waitlist", { status: "queued" })) {
      const r = await this.store.one("rooms", { id: w.roomId });
      if (!r || r.status === "completed" || r.status === "cancelled") await this.store.update("waitlist", { id: w.id }, { status: "expired", resolvedAt: now });
    }
    return { started, cancelled, closed, reconciled };
  }
}

export { MANDATORY_HOUSE_COMMISSION_PERCENT };
