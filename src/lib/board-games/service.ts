import { createHash, randomBytes, randomUUID } from "node:crypto";
import { computeCheckersAIMoveWithReasoning } from "@/lib/games/checkers/ai";
import type { AIReasoningReport } from "@/lib/games/checkers/ai-reasoning";
import { applyCheckersDrawOffer, applyCheckersMove, applyCheckersResign, createCheckersGame, getBasicAutomaticCheckersMove } from "@/lib/games/checkers/engine";
import type { CheckersGameState } from "@/lib/games/checkers/types";
import { computeScrabbleAIMove } from "@/lib/games/scrabble/ai";
import { SCRABBLE_RULESETS } from "@/lib/games/scrabble/constants";
import { getScrabbleDictionary } from "@/lib/games/scrabble/dictionary";
import {
  applyScrabbleChallenge,
  applyScrabbleExchange,
  applyScrabblePass,
  applyScrabblePlayMove,
  applyScrabbleResign,
  createScrabbleGame,
  finalizeScrabbleGame,
  sanitizeScrabbleStateForViewer,
} from "@/lib/games/scrabble/engine";
import type { PlacedTile, ScrabbleGameState, ScrabbleTile } from "@/lib/games/scrabble/types";
import { MANDATORY_HOUSE_COMMISSION_BPS, WINNER_TAKES_ALL, calculatePrizePool, validatePrizeFormula, type PrizeFormula } from "./finance";
import { openEntry, refundEntry, settleMatch, type LedgerDeps } from "./ledger";
import { noOpRoomRentalGateway, type RentalDurationHours, type RoomRentalGateway } from "@/lib/games/private-room-rentals";
import type { PrivateRoomGame } from "@/lib/games/private-room-access";
import type { BoardStore } from "./memory-store";
import {
  CHECKERS_RULES,
  SCRABBLE_RULES,
  bucketKey,
  outcomeOf,
  periodStart,
  ratePlayers,
  type DisputeRow,
  type DisputeStatus,
  type GameId,
  type GameSettings,
  type HistoryOpponent,
  type HistoryRow,
  type LedgerRefRow,
  type MatchRow,
  type ProfileCard,
  type RoomFilters,
  type RoomRow,
  type SocialRow,
  type StatsRow,
  type SuspensionRow,
} from "./model";

const ABANDON_MS = 90_000;
const ROOM_TTL_MS = 60 * 60_000;
const QUEUE_TTL_MS = 15 * 60_000;
const COLLUSION_WINDOW_MS = 10 * 60_000;
const COLLUSION_MAX_MATCHES = 5;
const COLORS = ["#D4A359", "#3B6BFF", "#2CEAA3", "#FF4D2E"];

const ALLOWED_REACTION_TOKENS = new Set([
  "gg",
  "wow",
  "laugh",
  "fire",
  "clap",
  "cry",
  "think",
  "love",
  "shock",
  "salute",
  "👏",
  "🔥",
  "🧠",
  "🎯",
  "👑",
  "🤝",
]);

export type Step<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code: string; message: string };

const fail = (status: number, code: string, message: string): Step<never> => ({ ok: false, status, code, message });

export interface CreateRoomInput {
  game: GameId;
  name: string;
  visibility?: "public" | "private";
  entryFee?: number;
  maxPlayers?: number;
  ruleset: string;
  turnTimerSeconds?: number;
  matchDurationMinutes?: number;
  allowSpectators?: boolean;
  allowSpectatorChat?: boolean;
  spectatorDelaySeconds?: number;
  formula?: PrizeFormula;
  ratingMin?: number | null;
  ratingMax?: number | null;
  termsAccepted?: boolean;
  rentalDurationHours?: RentalDurationHours;
  rentalTermsAccepted?: boolean;
}

export interface QueueInput {
  game: GameId;
  ruleset: string;
  entryFee?: number;
  termsAccepted?: boolean;
  playerCount?: number;
  ratingMin?: number | null;
  ratingMax?: number | null;
  /** Defaults to Quick Match for Checkers; false opts into custom rules and rating filters. */
  quickMatch?: boolean;
}

export interface MoveInput {
  expectedVersion: number;
  clientActionId: string;
  kind: "play" | "exchange" | "pass" | "challenge" | "resign" | "move" | "draw";
  placements?: Array<{ row: number; col: number; tileId: string; assignedLetter?: string }>;
  tileIds?: string[];
  from?: { row: number; col: number };
  to?: { row: number; col: number };
  path?: Array<{ row: number; col: number }>;
  drawAction?: "offer" | "accept" | "decline";
}

export interface RoomView extends Omit<RoomRow, "code"> {
  code: string | null;
  hostName: string;
  seated: number;
  spectatorCount: number;
  commissionBps: number;
  players: Array<{ userId: string; displayName: string; rating: number; ready: boolean; seat: number }>;
}

interface SoloSession {
  game: GameId;
  difficulty: "beginner" | "intermediate" | "expert";
  state: ScrabbleGameState | CheckersGameState;
}

function tokenPair(): { plain: string; hash: string } {
  const plain = randomBytes(18).toString("base64url");
  return { plain, hash: createHash("sha256").update(plain).digest("hex") };
}

function initials(name: string): string {
  const clean = name.replace(/^@/, "").trim();
  const parts = clean.split(/\s+/).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() ?? "P").join("") || "P";
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export class BoardGameService {
  private solo = new Map<string, SoloSession>();
  private tournamentMatchHandler: ((boardMatchId: string) => Promise<void>) | null = null;

  setTournamentMatchHandler(handler: ((boardMatchId: string) => Promise<void>) | null): void {
    this.tournamentMatchHandler = handler;
  }

  constructor(
    private readonly store: BoardStore,
    private readonly now: () => number = Date.now,
    private readonly realValue: () => boolean = () => false,
    private readonly onTick?: (matchId: string, version: number) => void,
    private readonly rentals: RoomRentalGateway = noOpRoomRentalGateway,
    private readonly privateRoomAccess: (game: PrivateRoomGame, roomId: string, userId: string) => Promise<boolean> = async () => false,
  ) {}

  private ledger(): LedgerDeps {
    return { store: this.store, poster: this.store.poster, realValue: this.realValue, now: this.now };
  }

  private async ratingFor(userId: string, game: GameId, ruleset: string): Promise<number> {
    const stat = await this.store.stats(userId, game, ruleset);
    if (stat) return stat.rating;
    return (await this.store.profile(userId)).rating;
  }

  async viewerContext(userId: string) {
    const signedIn = userId !== "guest" && Boolean(userId);
    const [scrabbleSettings, checkersSettings] = await Promise.all([
      this.store.settings("scrabble"),
      this.store.settings("checkers"),
    ]);
    if (!signedIn) {
      return {
        signedIn: false,
        userId: "guest",
        profile: { userId: "guest", username: "guest", displayName: "Guest", avatarUrl: null, rating: 1500 },
        walletBalance: 0,
        realValueEnabled: false,
        settings: { scrabble: scrabbleSettings, checkers: checkersSettings },
        invites: [] as Array<{ roomId: string; roomName: string; game: GameId; entryFee: number; ruleset: string; hostName: string }>,
      };
    }
    const [profile, walletBalance, rawInvites, activeTicket] = await Promise.all([
      this.store.profile(userId),
      this.store.walletBalance(userId),
      this.store.invitesForUser(userId),
      this.store.activeTicket(userId),
    ]);
    const invites: Array<{ roomId: string; roomName: string; game: GameId; entryFee: number; ruleset: string; hostName: string }> = [];
    for (const inv of rawInvites) {
      const room = await this.store.room(inv.roomId);
      if (!room || room.status !== "open") continue;
      const host = await this.store.profile(room.hostId);
      invites.push({
        roomId: room.id,
        roomName: room.name,
        game: room.game,
        entryFee: room.entryFee,
        ruleset: room.ruleset,
        hostName: host.displayName,
      });
    }
    return {
      signedIn: true,
      userId,
      profile,
      walletBalance,
      realValueEnabled: this.realValue() && Boolean(this.store.poster),
      settings: { scrabble: scrabbleSettings, checkers: checkersSettings },
      invites,
      activeTicket,
    };
  }

  private async gate(userId: string, game: GameId, stake: number): Promise<Step> {
    const settings = await this.store.settings(game);
    if (!settings.enabled) return fail(403, "GAME_DISABLED", "This game is switched off.");
    const ban = await this.store.suspension(userId, game);
    if (ban && (ban.untilAt == null || ban.untilAt > this.now())) return fail(403, "SUSPENDED", "You are suspended from this game.");
    if (stake > 0) {
      if (!settings.wageringEnabled) return fail(403, "WAGERING_DISABLED", "Wagering is switched off for this game.");
      if (!Number.isInteger(stake) || stake < settings.minBuyIn || stake > settings.maxBuyIn) {
        return fail(400, "STAKE_OUT_OF_RANGE", `Buy-in must be between ${settings.minBuyIn} and ${settings.maxBuyIn} TRC Coin.`);
      }
    }
    return { ok: true };
  }

  private async rulesOk(game: GameId, ruleset: string, players: number): Promise<Step> {
    const settings = await this.store.settings(game);
    if (!settings.rulesets.includes(ruleset)) return fail(400, "RULESET", "That ruleset is not available.");
    if (game === "scrabble" && ruleset === "nigerian_pack_scrabble" && !settings.nigerianPackEnabled) {
      return fail(400, "RULESET", "The Nigerian vocabulary pack is switched off.");
    }
    if (game === "checkers" && players !== 2) return fail(400, "PLAYERS", "Checkers rooms seat exactly 2 players.");
    if (game === "scrabble" && players !== 2 && players !== 4) return fail(400, "PLAYERS", "Scrabble rooms seat 2 or 4 players.");
    return { ok: true };
  }

  private async hydrateRoom(room: RoomRow, viewerId?: string, suppliedCode?: string | null): Promise<RoomView> {
    const [host, seats, settings] = await Promise.all([
      this.store.profile(room.hostId),
      this.store.seats(room.id),
      this.store.settings(room.game),
    ]);
    const spectatorCount = room.matchId ? (await this.store.spectators(room.matchId)).length : 0;
    const isSeated = viewerId ? seats.some((s) => s.userId === viewerId) : false;
    const invited = viewerId && viewerId !== "guest" ? await this.store.invite(room.id, viewerId) : null;
    const approvedRequest = viewerId && viewerId !== "guest" && room.visibility === "private"
      ? await this.privateRoomAccess(room.game, room.id, viewerId)
      : false;
    const canSeeCode =
      room.visibility === "private" &&
      (room.hostId === viewerId ||
        isSeated ||
        invited?.status === "accepted" ||
        invited?.status === "pending" ||
        approvedRequest ||
        (suppliedCode != null && suppliedCode.toUpperCase() === room.code));
    return {
      ...room,
      code: room.visibility === "private" && canSeeCode ? room.code : null,
      hostName: host.displayName,
      seated: seats.length,
      spectatorCount,
      commissionBps: MANDATORY_HOUSE_COMMISSION_BPS,
      players: seats.map((s) => ({
        userId: s.userId,
        displayName: s.displayName,
        rating: s.rating,
        ready: s.ready,
        seat: s.seat,
      })),
    };
  }

  async createRoom(userId: string, input: CreateRoomInput): Promise<Step<{ room: RoomRow; roomView: RoomView; seatToken: string; matchId: string | null }>> {
    const game = input.game;
    const entryFee = Math.floor(input.entryFee ?? 0);
    // Preserve Public as the default. A room is private only when the creator selects it.
    const visibility = input.visibility === "private" ? "private" : "public";
    if (entryFee < 0) return fail(400, "STAKE", "Entry fee cannot be negative.");
    if (entryFee > 0 && input.termsAccepted !== true) {
      return fail(400, "TERMS_REQUIRED", "Confirm the TRC buy-in, escrow and fixed 10% platform commission before creating this room.");
    }
    const isRentedPrivateRoom = visibility === "private" && entryFee > 0;
    const rentalDurationHours: RentalDurationHours = input.rentalDurationHours === 48 ? 48 : 24;
    if (isRentedPrivateRoom && input.rentalTermsAccepted !== true) {
      return fail(400, "RENTAL_TERMS_REQUIRED", "Confirm the separate private-room rental charge: 200 TRC for 24 hours or 300 TRC for 48 hours.");
    }
    const maxPlayers = input.maxPlayers ?? 2;
    const gated = await this.gate(userId, game, entryFee);
    if (!gated.ok) return gated;
    const rules = await this.rulesOk(game, input.ruleset, maxPlayers);
    if (!rules.ok) return rules;
    const settings = await this.store.settings(game);
    // Competitive Checkers and Draughts use a fixed 45-second per-move clock.
    // A timeout auto-plays a basic legal move instead of forfeiting the match.
    const turn = game === "checkers" ? 45 : input.turnTimerSeconds ?? 90;
    const duration = input.matchDurationMinutes ?? 30;
    if (game === "scrabble" && (turn < settings.minTurnTimer || turn > settings.maxTurnTimer)) {
      return fail(400, "TIMER", `Turn timer must be between ${settings.minTurnTimer}s and ${settings.maxTurnTimer}s.`);
    }
    if (duration < settings.minMatchMinutes || duration > settings.maxMatchMinutes) {
      return fail(400, "TIMER", `Match length must be between ${settings.minMatchMinutes} and ${settings.maxMatchMinutes} minutes.`);
    }
    const formula = input.formula ?? WINNER_TAKES_ALL;
    const formulaCheck = validatePrizeFormula(formula, maxPlayers);
    if (!formulaCheck.valid) return fail(400, "FORMULA", formulaCheck.errors.join(" "));
    if (!settings.spectatorsEnabled && input.allowSpectators) {
      return fail(400, "SPECTATORS", "Spectators are switched off for this game.");
    }
    const profile = await this.store.profile(userId);
    const rating = await this.ratingFor(userId, game, input.ruleset);
    if (input.ratingMin != null && input.ratingMax != null && input.ratingMin > input.ratingMax) {
      return fail(400, "RATING", "Rating range is empty.");
    }
    const now = this.now();
    const id = randomUUID();
    const seat = tokenPair();
    const allowSpectators = input.allowSpectators !== false && settings.spectatorsEnabled;
    const room: RoomRow = {
      id,
      game,
      name: input.name.trim().slice(0, 60) || (game === "scrabble" ? "Scrabble table" : "Checkers table"),
      hostId: userId,
      visibility,
      code: visibility === "private" ? randomBytes(3).toString("hex").toUpperCase() : null,
      entryFee,
      maxPlayers,
      ruleset: input.ruleset,
      turnTimerSeconds: turn,
      matchDurationMinutes: duration,
      allowSpectators,
      allowSpectatorChat: allowSpectators && input.allowSpectatorChat !== false,
      spectatorDelaySeconds: entryFee > 0 ? Math.max(0, Math.min(300, Math.floor(input.spectatorDelaySeconds ?? settings.defaultSpectatorDelay))) : 0,
      formula,
      status: "forming",
      ratingMin: input.ratingMin ?? null,
      ratingMax: input.ratingMax ?? null,
      matchId: null,
      expiresAt: isRentedPrivateRoom ? now + rentalDurationHours * 60 * 60_000 : now + ROOM_TTL_MS,
      createdAt: now,
    };
    await this.store.insertRoom(room);
    const entry = await openEntry(this.ledger(), { userId, sourceType: "room", sourceId: id, stake: entryFee });
    if (!entry.ok) {
      room.status = "cancelled";
      await this.store.saveRoom(room);
      return entry;
    }
    room.status = "open";
    await this.store.saveRoom(room);
    const taken = await this.store.takeSeat({
      roomId: id,
      userId,
      seat: 0,
      entryId: entry.entry.id,
      ready: true,
      displayName: profile.displayName,
      rating,
      tokenHash: seat.hash,
      leftAt: null,
      joinedAt: now,
    });
    if (!taken.ok) {
      await refundEntry(this.ledger(), entry.entry.id);
      room.status = "cancelled";
      await this.store.saveRoom(room);
      return fail(409, "SEAT", "Could not seat the host.");
    }
    if (isRentedPrivateRoom) {
      try {
        const rental = await this.rentals.hold({ game, roomId: id, hostUserId: userId, durationHours: rentalDurationHours });
        room.expiresAt = rental.expiresAt;
        await this.store.saveRoom(room);
      } catch (error) {
        await refundEntry(this.ledger(), entry.entry.id);
        // The hold RPC may have committed even if the response was lost. Its refund
        // is idempotent and is a no-op when no rental row was created.
        try { await this.rentals.refund(game, id); } catch (refundError) {
          console.error("[board-games] ambiguous room rental hold refund pending", id, refundError);
        }
        room.status = "cancelled";
        await this.store.saveRoom(room);
        return fail(402, "ROOM_RENTAL", error instanceof Error ? error.message : "Could not reserve the private room rental.");
      }
    }
    const started = await this.maybeStart(room.id);
    const saved = (await this.store.room(room.id))!;
    return {
      ok: true,
      room: saved,
      roomView: await this.hydrateRoom(saved, userId, saved.code),
      seatToken: seat.plain,
      matchId: started,
    };
  }

  async roomDetail(userId: string, roomId: string, code?: string): Promise<Step<{ room: RoomView }>> {
    const room = await this.store.room(roomId);
    if (!room) return fail(404, "ROOM", "Room not found.");
    const seats = await this.store.seats(room.id);
    const isSeated = seats.some((s) => s.userId === userId);
    const invite = userId !== "guest" ? await this.store.invite(room.id, userId) : null;
    const approvedRequest = room.visibility === "private" && userId !== "guest"
      ? await this.privateRoomAccess(room.game, room.id, userId)
      : false;
    if (
      room.visibility === "private" &&
      room.hostId !== userId &&
      !isSeated &&
      invite?.status !== "pending" &&
      invite?.status !== "accepted" &&
      !approvedRequest &&
      (!code || code.toUpperCase() !== room.code)
    ) {
      return fail(403, "PRIVATE", "This private room requires an invitation or the room code.");
    }
    return { ok: true, room: await this.hydrateRoom(room, userId, code) };
  }

  async joinRoom(userId: string, roomId: string, code?: string, termsAccepted = false): Promise<Step<{ room: RoomRow; roomView: RoomView; seatToken: string; matchId: string | null }>> {
    const room = await this.store.room(roomId);
    if (!room || room.status !== "open") return fail(404, "ROOM", "That room is not open.");
    const existingSeats = await this.store.seats(room.id);
    if (existingSeats.some((s) => s.userId === userId)) {
      return fail(409, "SEAT", "You are already seated.");
    }
    const gated = await this.gate(userId, room.game, room.entryFee);
    if (!gated.ok) return gated;
    if (room.entryFee > 0 && termsAccepted !== true) {
      return fail(400, "TERMS_REQUIRED", "Confirm the TRC Coin buy-in is escrowed and a fixed 10% platform commission is deducted before prize distribution.");
    }
    const invite = await this.store.invite(room.id, userId);
    const approvedRequest = room.visibility === "private"
      ? await this.privateRoomAccess(room.game, room.id, userId)
      : false;
    const allowed =
      room.visibility === "public" ||
      room.hostId === userId ||
      (code && code.trim().toUpperCase() === room.code) ||
      invite?.status === "accepted" ||
      invite?.status === "pending" ||
      approvedRequest;
    if (!allowed) return fail(403, "PRIVATE", "This private room needs an invite or the room code.");
    const profile = await this.store.profile(userId);
    const rating = await this.ratingFor(userId, room.game, room.ruleset);
    if ((room.ratingMin != null && rating < room.ratingMin) || (room.ratingMax != null && rating > room.ratingMax)) {
      return fail(403, "RATING", "Your rating is outside this room's range.");
    }
    const entry = await openEntry(this.ledger(), { userId, sourceType: "room", sourceId: room.id, stake: room.entryFee });
    if (!entry.ok) return entry;
    const seat = tokenPair();
    const taken = await this.store.takeSeat({
      roomId: room.id,
      userId,
      seat: 99,
      entryId: entry.entry.id,
      ready: true,
      displayName: profile.displayName,
      rating,
      tokenHash: seat.hash,
      leftAt: null,
      joinedAt: this.now(),
    });
    if (!taken.ok) {
      if (taken.reason !== "seated") await refundEntry(this.ledger(), entry.entry.id);
      return fail(409, "SEAT", taken.reason === "full" ? "That room is full." : "You are already seated.");
    }
    if (invite && invite.status === "pending") {
      invite.status = "accepted";
      await this.store.saveInvite(invite);
    }
    const matchId = await this.maybeStart(room.id);
    const saved = (await this.store.room(room.id))!;
    return {
      ok: true,
      room: saved,
      roomView: await this.hydrateRoom(saved, userId, saved.code),
      seatToken: seat.plain,
      matchId,
    };
  }

  async invite(hostId: string, roomId: string, userIdOrHandle: string): Promise<Step<{ invitedUserId: string; displayName: string }>> {
    const room = await this.store.room(roomId);
    if (!room || room.hostId !== hostId || room.status !== "open") {
      return fail(403, "ROOM", "Only the host of an open room can invite.");
    }
    const resolved = await this.store.findUserByHandle(userIdOrHandle);
    const targetId = resolved?.userId ?? (/^[0-9a-f-]{36}$/i.test(userIdOrHandle.trim()) ? userIdOrHandle.trim() : null);
    if (!targetId) return fail(404, "USER_NOT_FOUND", "Could not find a TRC member with that username.");
    if (targetId === hostId) return fail(400, "INVITE", "You are already hosting this room.");
    const profile = resolved ?? (await this.store.profile(targetId));
    await this.store.saveInvite({ roomId: room.id, userId: targetId, invitedBy: hostId, status: "pending", createdAt: this.now() });
    return { ok: true, invitedUserId: targetId, displayName: profile.displayName };
  }

  async respondInvite(userId: string, roomId: string, accept: boolean): Promise<Step> {
    const invite = await this.store.invite(roomId, userId);
    if (!invite) return fail(404, "INVITE", "No invite was found.");
    invite.status = accept ? "accepted" : "declined";
    await this.store.saveInvite(invite);
    return { ok: true };
  }

  async cancelRoom(userId: string, roomId: string): Promise<Step> {
    const room = await this.store.room(roomId);
    if (!room) return fail(404, "ROOM", "Room not found.");
    if (room.hostId !== userId) return fail(403, "ROOM", "Only the host can cancel.");
    if (room.status !== "open" && room.status !== "forming") return fail(409, "ROOM", "A started match cannot be cancelled here.");
    const seats = await this.store.seats(room.id);
    for (const seat of seats) {
      const refunded = await refundEntry(this.ledger(), seat.entryId);
      if (!refunded.ok) return refunded;
    }
    try {
      await this.rentals.refund(room.game, room.id);
    } catch (error) {
      return fail(503, "ROOM_RENTAL_REFUND", error instanceof Error ? error.message : "Room rent refund is pending. Please retry.");
    }
    room.status = "cancelled";
    await this.store.saveRoom(room);
    return { ok: true };
  }

  async listRooms(filters: RoomFilters): Promise<RoomView[]> {
    await this.processDue();
    const rooms = await this.store.listRooms(filters);
    const views: RoomView[] = [];
    for (const room of rooms) {
      views.push(await this.hydrateRoom(room, filters.mineUserId));
    }
    return views;
  }

  async enqueue(userId: string, input: QueueInput): Promise<Step<{ ticketId: string; matchId: string | null }>> {
    await this.processDue();
    const stake = Math.floor(input.entryFee ?? 0);
    if (stake < 0) return fail(400, "STAKE", "Stake cannot be negative.");
    if (stake > 0 && input.termsAccepted !== true) {
      return fail(400, "TERMS_REQUIRED", "Confirm the TRC Coin matchmaking buy-in is held in escrow and the platform deducts a fixed 10% commission before payouts.");
    }
    const playerCount = input.playerCount ?? 2;
    // Quick Match uses a shared standard ruleset to avoid fragmenting the player pool.
    // Custom matchmaking preserves the requested ruleset and rating filters.
    const isCheckersQuickMatch = input.game === "checkers" && input.quickMatch !== false;
    const ruleset = isCheckersQuickMatch ? "english_american" : input.ruleset;
    const gated = await this.gate(userId, input.game, stake);
    if (!gated.ok) return gated;
    const rules = await this.rulesOk(input.game, ruleset, playerCount);
    if (!rules.ok) return rules;
    if (await this.store.activeTicket(userId)) return fail(409, "QUEUE", "You are already in the matchmaking queue.");
    const profile = await this.store.profile(userId);
    const rating = await this.ratingFor(userId, input.game, ruleset);
    const ticketId = randomUUID();
    const entry = await openEntry(this.ledger(), { userId, sourceType: "queue", sourceId: ticketId, stake });
    if (!entry.ok) return entry;
    const now = this.now();
    const key = bucketKey(input.game, ruleset, playerCount, stake);
    try {
      await this.store.insertTicket({
        id: ticketId,
        userId,
        game: input.game,
        ruleset,
        playerCount,
        stake,
        bucketKey: key,
        entryId: entry.entry.id,
        rating,
        ratingMin: isCheckersQuickMatch ? null : input.ratingMin ?? null,
        ratingMax: isCheckersQuickMatch ? null : input.ratingMax ?? null,
        status: "queued",
        matchId: null,
        displayName: profile.displayName,
        expiresAt: now + QUEUE_TTL_MS,
        enqueuedAt: now,
      });
    } catch {
      await refundEntry(this.ledger(), entry.entry.id);
      return fail(409, "QUEUE", "You are already in the matchmaking queue.");
    }
    const matchId = await this.claimBucket(key, playerCount);
    return { ok: true, ticketId, matchId };
  }

  async queueStatus(userId: string, ticketId?: string): Promise<Step<{ ticket: Awaited<ReturnType<BoardStore["ticketById"]>> }>> {
    await this.processDue();
    const ticket = ticketId
      ? await this.store.ticketById(ticketId)
      : await this.store.activeTicket(userId);
    if (ticketId && (!ticket || ticket.userId !== userId)) return fail(404, "TICKET", "Queue ticket not found.");

    // Polling is also a recovery path: a ticket left queued after a concurrent
    // claim attempt gets another chance to pair without waiting for a new user.
    if (ticket?.status === "queued") {
      await this.claimBucket(ticket.bucketKey, ticket.playerCount);
      const refreshed = await this.store.ticketById(ticket.id);
      return { ok: true, ticket: refreshed ?? ticket };
    }
    return { ok: true, ticket };
  }

  async cancelQueue(userId: string): Promise<Step> {
    const ticket = await this.store.activeTicket(userId);
    if (!ticket) return { ok: true };

    // Compare-and-set the status so a cancellation racing with a successful
    // matchmaking claim cannot overwrite "matched" or refund an active match.
    const cancelled = await this.store.cancelQueuedTicket(ticket.id, userId);
    if (!cancelled) {
      const latest = await this.store.ticketById(ticket.id);
      if (latest?.status === "matched") {
        return fail(409, "QUEUE_MATCHED", "An opponent was found just before cancellation. Opening your match now.");
      }
      if (latest?.status === "queued") {
        return fail(409, "QUEUE", "The queue changed while cancelling. Please try again.");
      }
      return { ok: true };
    }

    const refunded = await refundEntry(this.ledger(), cancelled.entryId);
    if (!refunded.ok) return refunded;
    return { ok: true };
  }

  private async claimBucket(key: string, playerCount: number): Promise<string | null> {
    const matchId = randomUUID();
    const picked = await this.store.claimQueue(key, playerCount, matchId, this.now());
    if (picked.length < playerCount) return null;
    const settings = await this.store.settings(picked[0].game);
    await this.startMatch({
      matchId,
      room: null,
      roomName: `Matched ${picked[0].game === "scrabble" ? "Scrabble" : "Checkers"} Table`,
      game: picked[0].game,
      ruleset: picked[0].ruleset,
      stake: picked[0].stake,
      formula: WINNER_TAKES_ALL,
      turnTimerSeconds: picked[0].game === "scrabble" ? 90 : 45,
      matchDurationMinutes: 30,
      allowSpectators: settings.spectatorsEnabled,
      allowSpectatorChat: settings.spectatorsEnabled,
      spectatorDelaySeconds: picked[0].stake > 0 ? settings.defaultSpectatorDelay : 0,
      visibility: "public",
      code: null,
      ranked: true,
      players: picked.map((ticket, index) => ({
        userId: ticket.userId,
        displayName: ticket.displayName,
        rating: ticket.rating,
        entryId: ticket.entryId,
        tokenHash: tokenPair().hash,
        seat: index,
      })),
    });
    return matchId;
  }

  private async maybeStart(roomId: string): Promise<string | null> {
    const room = await this.store.room(roomId);
    if (!room || room.status !== "open") return room?.matchId ?? null;
    const seats = await this.store.seats(room.id);
    if (seats.length < room.maxPlayers || seats.some((seat) => !seat.ready)) return null;
    const matchId = randomUUID();
    room.status = "in_progress";
    room.matchId = matchId;
    await this.store.saveRoom(room);
    await this.startMatch({
      matchId,
      room,
      roomName: room.name,
      game: room.game,
      ruleset: room.ruleset,
      stake: room.entryFee,
      formula: room.formula,
      turnTimerSeconds: room.turnTimerSeconds,
      matchDurationMinutes: room.matchDurationMinutes,
      allowSpectators: room.allowSpectators,
      allowSpectatorChat: room.allowSpectatorChat,
      spectatorDelaySeconds: room.spectatorDelaySeconds,
      visibility: room.visibility,
      code: room.code,
      ranked: true,
      players: seats
        .slice()
        .sort((a, b) => a.seat - b.seat)
        .map((seat) => ({
          userId: seat.userId,
          displayName: seat.displayName,
          rating: seat.rating,
          entryId: seat.entryId,
          tokenHash: seat.tokenHash,
          seat: seat.seat,
        })),
    });
    if (room.visibility === "private" && room.entryFee > 0) {
      try {
        await this.rentals.settle(room.game, room.id);
      } catch (rentalError) {
        console.error("[board-games] rental settlement pending; match remains active for reconciliation", room.id, rentalError);
      }
    }
    return matchId;
  }

  private async startMatch(input: {
    matchId: string;
    room: RoomRow | null;
    roomName: string;
    game: GameId;
    ruleset: string;
    stake: number;
    formula: PrizeFormula;
    turnTimerSeconds: number;
    matchDurationMinutes: number;
    allowSpectators: boolean;
    allowSpectatorChat: boolean;
    spectatorDelaySeconds: number;
    visibility: "public" | "private";
    code: string | null;
    ranked: boolean;
    players: Array<{ userId: string; displayName: string; rating: number; entryId: string; tokenHash: string; seat: number }>;
  }): Promise<void> {
    const state = this.freshState(input);
    const now = this.now();
    const match: MatchRow = {
      id: input.matchId,
      roomId: input.room?.id ?? null,
      roomName: input.roomName,
      game: input.game,
      ruleset: input.ruleset,
      state,
      version: 1,
      stake: input.stake,
      formula: input.formula,
      status: "active",
      settlementStatus: input.stake > 0 ? "pending" : "none",
      turnDeadlineAt: now + input.turnTimerSeconds * 1000,
      matchDeadlineAt: now + input.matchDurationMinutes * 60_000,
      turnTimerSeconds: input.turnTimerSeconds,
      spectatorDelaySeconds: input.spectatorDelaySeconds,
      allowSpectators: input.allowSpectators,
      allowSpectatorChat: input.allowSpectatorChat,
      visibility: input.visibility,
      code: input.code,
      publicLog: [{ at: now, version: 1, state: publicState(input.game, state) }],
      payouts: null,
      commission: 0,
      suspiciousFlag: null,
      createdAt: now,
      completedAt: null,
      ranked: input.ranked,
    };
    await this.store.insertMatch(match);
    await this.store.insertPlayers(
      input.players.map((player) => ({
        matchId: input.matchId,
        userId: player.userId,
        seat: player.seat,
        tokenHash: player.tokenHash,
        lastSeenAt: now,
        connected: true,
      })),
    );
    for (const player of input.players) {
      const entry = await this.store.entryById(player.entryId);
      if (!entry) continue;
      entry.status = entry.stake === 0 ? "free" : "in_match";
      entry.matchId = input.matchId;
      entry.updatedAt = now;
      await this.store.saveEntry(entry);
    }
    this.onTick?.(input.matchId, 1);
  }

  private freshState(input: {
    matchId: string;
    game: GameId;
    ruleset: string;
    turnTimerSeconds: number;
    players: Array<{ userId: string; displayName: string; rating: number }>;
  }): ScrabbleGameState | CheckersGameState {
    const people = input.players.map((player, index) => ({
      id: player.userId,
      displayName: player.displayName,
      avatarInitials: initials(player.displayName),
      avatarColor: COLORS[index % COLORS.length],
      rating: player.rating,
    }));
    if (input.game === "checkers") {
      const state = createCheckersGame({
        matchId: input.matchId,
        rulesetId: input.ruleset,
        turnTimerSeconds: input.turnTimerSeconds,
        allowUndo: false,
        darkPlayer: people[0],
        lightPlayer: people[1],
      });
      state.players[0].timeRemainingSeconds = input.turnTimerSeconds;
      state.players[1].timeRemainingSeconds = input.turnTimerSeconds;
      return state;
    }
    const meta = SCRABBLE_RULESETS.find((item) => item.id === input.ruleset);
    const dict = getScrabbleDictionary(input.ruleset);
    const state = createScrabbleGame({
      matchId: input.matchId,
      ruleset: input.ruleset,
      dictionaryVersion: dict.version,
      validationMode: meta?.validationMode ?? "strict_auto",
      turnTimerSeconds: input.turnTimerSeconds,
      players: people,
    });
    for (const player of state.players) player.timeRemainingSeconds = input.turnTimerSeconds;
    return state;
  }

  async act(
    userId: string,
    matchId: string,
    input: MoveInput,
  ): Promise<Step<{ version: number; state: unknown; role: "player"; payouts: Record<string, number> | null; settlementStatus: string }>> {
    let match = await this.store.match(matchId);
    if (!match) return fail(404, "MATCH", "Match not found.");
    // Checkers moves must not wait for the global maintenance sweep (which scans
    // every live match, settlements, expired rooms/queues and room rentals).
    // Scrabble retains its existing timeout processing path.
    if (match.game !== "checkers") {
      await this.processDue();
      match = await this.store.match(matchId);
      if (!match) return fail(404, "MATCH", "Match not found.");
    }
    const players = await this.store.players(matchId);
    if (!players.some((player) => player.userId === userId)) return fail(403, "SPECTATOR", "Spectators cannot move.");
    if (match.status === "active" && match.game === "checkers") {
      const deadline = await this.advanceCheckersDeadline(match);
      match = deadline.match;
      if (deadline.expired === "turn") {
        return fail(409, "TURN_EXPIRED", `The ${match.turnTimerSeconds}-second move clock expired. TRC played a legal move; the board is being updated.`);
      }
      if (deadline.expired === "match") {
        return fail(409, "MATCH_EXPIRED", "The match time limit has expired.");
      }
    }
    if (match.status !== "active") {
      return {
        ok: true,
        version: match.version,
        state: viewFor(match, userId, this.now()),
        role: "player",
        payouts: match.payouts,
        settlementStatus: match.settlementStatus,
      };
    }
    const duplicate = await this.findEvent(match, input.clientActionId);
    if (duplicate) {
      return {
        ok: true,
        version: match.version,
        state: viewFor(match, userId, this.now()),
        role: "player",
        payouts: match.payouts,
        settlementStatus: match.settlementStatus,
      };
    }
    if (match.version !== input.expectedVersion) return fail(409, "VERSION", "The table moved. Refresh and try that action again.");
    const applied = applyHuman(match, userId, input);
    if (!applied.ok) return fail(400, "ILLEGAL", applied.error);
    return this.persist(match, userId, input.clientActionId, input.kind, applied.state);
  }

  private async advanceCheckersDeadline(
    match: MatchRow,
  ): Promise<{ match: MatchRow; expired: "turn" | "match" | null }> {
    if (match.game !== "checkers" || match.status !== "active") return { match, expired: null };

    const now = this.now();
    if (now >= match.turnDeadlineAt) {
      const state = clone(match.state) as CheckersGameState;
      const playerId = state.players.find((player) => player.color === state.currentTurn)?.id;
      const move = getBasicAutomaticCheckersMove(state);
      if (playerId && move) {
        const applied = applyCheckersMove(state, playerId, move);
        if (applied.ok) {
          await this.persist(match, playerId, `clock:auto:${match.version}`, "auto_move", applied.state);
        }
      }
      const latest = await this.store.match(match.id);
      return { match: latest ?? match, expired: "turn" };
    }

    if (now >= match.matchDeadlineAt) {
      const ended = endByDuration(match);
      await this.persist(match, "clock:duration", `duration:${match.version}`, "duration", ended);
      const latest = await this.store.match(match.id);
      return { match: latest ?? match, expired: "match" };
    }

    return { match, expired: null };
  }

  private async findEvent(match: MatchRow, clientActionId: string): Promise<boolean> {
    const probe = await this.store.commitMatch(match.id, -1, match, {
      matchId: match.id,
      clientActionId,
      version: -1,
      kind: "probe",
      userId: "probe",
      createdAt: this.now(),
    });
    return !probe.ok && probe.reason === "duplicate_action";
  }

  private async persist(
    match: MatchRow,
    userId: string,
    clientActionId: string,
    kind: string,
    state: ScrabbleGameState | CheckersGameState,
  ): Promise<Step<{ version: number; state: unknown; role: "player"; payouts: Record<string, number> | null; settlementStatus: string }>> {
    const now = this.now();
    const completed = state.status === "completed";
    const turnChanged = didTurnAdvance(match.game, match.state, state);
    const next: MatchRow = {
      ...match,
      state,
      version: match.version + 1,
      status: completed ? "completed" : "active",
      completedAt: completed ? now : null,
      turnDeadlineAt: completed ? match.turnDeadlineAt : turnChanged ? now + match.turnTimerSeconds * 1000 : match.turnDeadlineAt,
      publicLog: [...match.publicLog, { at: now, version: match.version + 1, state: publicState(match.game, state) }].slice(-50),
    };
    const committed = await this.store.commitMatch(match.id, match.version, next, {
      matchId: match.id,
      clientActionId,
      version: next.version,
      kind,
      userId,
      createdAt: now,
    });
    if (!committed.ok) {
      if (committed.reason === "duplicate_action") {
        const current = (await this.store.match(match.id))!;
        return {
          ok: true,
          version: current.version,
          state: viewFor(current, userId, now),
          role: "player",
          payouts: current.payouts,
          settlementStatus: current.settlementStatus,
        };
      }
      return fail(409, "VERSION", "The table moved. Refresh and try that action again.");
    }
    let saved = next;
    if (completed) {
      await this.finish(next);
      saved = (await this.store.match(match.id)) ?? next;
      if (this.tournamentMatchHandler) await this.tournamentMatchHandler(saved.id);
    }
    this.onTick?.(match.id, saved.version);
    return {
      ok: true,
      version: saved.version,
      state: viewFor(saved, userId, this.now()),
      role: "player",
      payouts: saved.payouts,
      settlementStatus: saved.settlementStatus,
    };
  }

  async snapshot(
    userId: string,
    matchId: string,
    opts?: { spectate?: boolean; code?: string },
  ): Promise<
    Step<{
      version: number;
      state: unknown;
      role: "player" | "spectator";
      spectatorCount: number;
      viewerId: string;
      roomName: string;
      game: GameId;
      ruleset: string;
      stake: number;
      formula: PrizeFormula;
      commissionBps: number;
      payouts: Record<string, number> | null;
      commission: number;
      settlementStatus: string;
      status: string;
      spectatorDelaySeconds: number;
      allowSpectators: boolean;
      allowSpectatorChat: boolean;
      turnTimerSeconds: number;
      turnRemainingSeconds: number;
      matchRemainingSeconds: number;
      players: Array<{ userId: string; username: string; displayName: string; avatarUrl: string | null; rating: number; connected: boolean; seat: number }>;
      social: SocialRow[];
    }>
  > {
    let match = await this.store.match(matchId);
    if (!match) return fail(404, "MATCH", "Match not found.");
    if (match.game === "checkers") {
      const deadline = await this.advanceCheckersDeadline(match);
      match = deadline.match;
    } else {
      await this.processDue();
      match = (await this.store.match(matchId)) ?? match;
    }
    if (match.status === "completed" && this.tournamentMatchHandler) {
      await this.tournamentMatchHandler(match.id);
    }
    const seated = await this.store.players(matchId);
    const mine = userId !== "guest" ? seated.find((player) => player.userId === userId) : undefined;
    if (mine && !opts?.spectate) {
      const now = this.now();
      // Faster Checkers refreshes should not turn into an equally fast stream of
      // presence writes. Five seconds is comfortably inside the 90-second
      // abandonment window while keeping reconnect state fresh.
      if (!mine.connected || now - mine.lastSeenAt >= 5_000) {
        mine.lastSeenAt = now;
        mine.connected = true;
        await this.store.savePlayer(mine);
      }
      return this.present(match, userId, "player");
    }
    if (!match.allowSpectators) return fail(403, "SPECTATOR", "This match is not open to spectators.");
    if (match.visibility === "private" && opts?.code?.toUpperCase() !== match.code) {
      return fail(403, "PRIVATE", "This private match needs the room code.");
    }
    if (userId && userId !== "guest") {
      const now = this.now();
      await this.store.joinSpectator({ matchId, userId, joinedAt: now, lastSeenAt: now });
    }
    return this.present((await this.store.match(matchId))!, userId === "guest" ? null : userId, "spectator");
  }

  private async present(
    match: MatchRow,
    userId: string | null,
    role: "player" | "spectator",
  ): Promise<
    Step<{
      version: number;
      state: unknown;
      role: "player" | "spectator";
      spectatorCount: number;
      viewerId: string;
      roomName: string;
      game: GameId;
      ruleset: string;
      stake: number;
      formula: PrizeFormula;
      commissionBps: number;
      payouts: Record<string, number> | null;
      commission: number;
      settlementStatus: string;
      status: string;
      spectatorDelaySeconds: number;
      allowSpectators: boolean;
      allowSpectatorChat: boolean;
      turnTimerSeconds: number;
      turnRemainingSeconds: number;
      matchRemainingSeconds: number;
      players: Array<{ userId: string; username: string; displayName: string; avatarUrl: string | null; rating: number; connected: boolean; seat: number }>;
      social: SocialRow[];
    }>
  > {
    const now = this.now();
    const [seated, settings, spectators, social] = await Promise.all([
      this.store.players(match.id),
      this.store.settings(match.game),
      this.store.spectators(match.id),
      this.store.socialForMatch(match.id),
    ]);
    const cards = [];
    for (const player of seated) {
      const [profile, rating] = await Promise.all([
        this.store.profile(player.userId),
        this.ratingFor(player.userId, match.game, match.ruleset),
      ]);
      cards.push({
        userId: player.userId,
        username: profile.username,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        rating,
        connected: player.connected && now - player.lastSeenAt < ABANDON_MS,
        seat: player.seat,
      });
    }
    const state = role === "spectator" ? delayedState(match, now) : viewFor(match, userId, now);
    const turnRemainingSeconds = match.status === "active" ? Math.max(0, Math.ceil((match.turnDeadlineAt - now) / 1000)) : 0;
    const matchRemainingSeconds = match.status === "active" ? Math.max(0, Math.ceil((match.matchDeadlineAt - now) / 1000)) : 0;
    return {
      ok: true,
      version: match.version,
      state,
      role,
      spectatorCount: spectators.length,
      viewerId: userId ?? "",
      roomName: match.roomName,
      game: match.game,
      ruleset: match.ruleset,
      stake: match.stake,
      formula: match.formula,
      commissionBps: MANDATORY_HOUSE_COMMISSION_BPS,
      payouts: match.payouts,
      commission: match.commission,
      settlementStatus: match.settlementStatus,
      status: match.status,
      spectatorDelaySeconds: match.stake > 0 ? match.spectatorDelaySeconds : 0,
      allowSpectators: match.allowSpectators,
      allowSpectatorChat: match.allowSpectatorChat,
      turnTimerSeconds: match.turnTimerSeconds,
      turnRemainingSeconds,
      matchRemainingSeconds,
      players: cards,
      social,
    };
  }

  async social(
    userId: string,
    matchId: string,
    input: { kind: "chat" | "emoji" | "sticker"; body: string },
  ): Promise<Step<{ version: number; social: SocialRow }>> {
    const match = await this.store.match(matchId);
    if (!match || match.status === "cancelled") return fail(404, "MATCH", "Match not found.");
    const seated = await this.store.players(matchId);
    const isPlayer = seated.some((player) => player.userId === userId);
    const watching = (await this.store.spectators(matchId)).some((row) => row.userId === userId);
    if (!isPlayer && !watching) return fail(403, "SOCIAL", "Join the table or the spectator rail first.");
    if (!isPlayer && !match.allowSpectatorChat) return fail(403, "SOCIAL_MUTED", "Spectator chat is disabled for this room.");
    const body = input.body.trim();
    if (input.kind === "chat") {
      if (!body || body.length > 140) return fail(400, "SOCIAL", "Chat must be 1 to 140 characters.");
      if (/https?:|www\.|\b\d{8,}\b/i.test(body)) return fail(400, "SOCIAL", "Links and phone numbers are blocked at the table.");
    } else if (input.kind === "emoji") {
      if (!ALLOWED_REACTION_TOKENS.has(body)) return fail(400, "SOCIAL", "Unknown emoji reaction.");
    } else if (!/^[a-z0-9_-]{1,40}$/i.test(body)) {
      return fail(400, "SOCIAL", "Unknown sticker.");
    }
    const recent = await this.store.socialSince(userId, this.now() - 10_000);
    if (recent.length >= 5) return fail(429, "SOCIAL", "Slow down a moment.");
    const profile = await this.store.profile(userId);
    const before = match.version;
    const row: SocialRow = {
      id: randomUUID(),
      matchId,
      userId,
      senderName: profile.displayName,
      senderRole: isPlayer ? "player" : "spectator",
      kind: input.kind,
      body,
      createdAt: this.now(),
    };
    await this.store.insertSocial(row);
    const after = await this.store.match(matchId);
    if (!after || after.version !== before) return fail(500, "SOCIAL", "Social activity touched the match.");
    this.onTick?.(matchId, after.version);
    return { ok: true, version: after.version, social: row };
  }

  async leaderboard(input: {
    game: GameId;
    ruleset?: string;
    period: "daily" | "weekly" | "monthly" | "seasonal" | "all_time";
    category?: string;
    friendsOf?: string;
    limit?: number;
  }): Promise<
    Array<{
      rank: number;
      userId: string;
      username: string;
      displayName: string;
      avatarUrl: string | null;
      isFriend: boolean;
      rating: number;
      matches: number;
      wins: number;
      losses: number;
      draws: number;
      winRate: number;
      points: number;
      averageScore: number;
      bestScore: number;
      captures: number;
      kings: number;
      streak: number;
      bestStreak: number;
    }>
  > {
    const since = periodStart(input.period, this.now());
    const rows = await this.store.history(input.game, input.ruleset ?? null, since);
    const friendList = input.friendsOf ? await this.store.friendIds(input.friendsOf) : [];
    const friendSet = new Set(friendList);
    const allowedUsers = input.friendsOf ? new Set([input.friendsOf, ...friendList]) : null;
    const grouped = new Map<string, HistoryRow[]>();
    for (const row of rows) {
      if (allowedUsers && !allowedUsers.has(row.userId)) continue;
      const list = grouped.get(row.userId) ?? [];
      list.push(row);
      grouped.set(row.userId, list);
    }
    const stats = await this.store.listStats(input.game, input.ruleset ?? null);
    const statsByUserRule = new Map(stats.map((row) => [`${row.userId}:${row.ruleset}`, row]));
    const board = [];
    for (const [userId, list] of grouped) {
      const profile = await this.store.profile(userId);
      const wins = list.filter((row) => row.result === "win").length;
      const losses = list.filter((row) => row.result === "loss").length;
      const draws = list.filter((row) => row.result === "draw").length;
      const matches = list.length;
      const ruleset = input.ruleset ?? list[0].ruleset;
      const stat = statsByUserRule.get(`${userId}:${ruleset}`);
      const points = list.reduce((sum, row) => sum + row.score, 0);
      board.push({
        rank: 0,
        userId,
        username: profile.username,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        isFriend: friendSet.has(userId),
        rating: stat?.rating ?? profile.rating,
        matches,
        wins,
        losses,
        draws,
        winRate: matches ? wins / matches : 0,
        points,
        averageScore: matches ? Math.round(points / matches) : 0,
        bestScore: list.reduce((best, row) => Math.max(best, row.score), 0),
        captures: list.reduce((sum, row) => sum + row.captures, 0),
        kings: list.reduce((sum, row) => sum + row.kings, 0),
        streak: stat?.streak ?? 0,
        bestStreak: stat?.bestStreak ?? 0,
      });
    }
    const category = input.category ?? "rating";
    board.sort((a, b) => scoreCategory(b, category) - scoreCategory(a, category) || b.rating - a.rating || b.wins - a.wins);
    const sliced = board.slice(0, input.limit ?? 50);
    sliced.forEach((entry, idx) => {
      entry.rank = idx + 1;
    });
    return sliced;
  }

  async playerStats(
    userId: string,
    game: GameId,
  ): Promise<{ profile: ProfileCard; walletBalance: number; stats: StatsRow[]; history: HistoryRow[]; ledger: LedgerRefRow[] }> {
    const [profile, walletBalance, history, recentLedger] = await Promise.all([
      this.store.profile(userId),
      this.store.walletBalance(userId),
      this.store.historyForUser(userId, game),
      this.store.recentLedgerRefs(100),
    ]);
    const defaultRulesets = game === "scrabble" ? [...SCRABBLE_RULES] : [...CHECKERS_RULES];
    const rules = new Set<string>([...defaultRulesets, ...history.map((row) => row.ruleset)]);
    const stats: StatsRow[] = [];
    for (const ruleset of rules) {
      const row = await this.store.stats(userId, game, ruleset);
      if (row) {
        stats.push(row);
      } else {
        stats.push({
          userId,
          game,
          ruleset,
          rating: 1500,
          matches: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          points: 0,
          bestScore: 0,
          captures: 0,
          kings: 0,
          streak: 0,
          bestStreak: 0,
          soloPlayed: 0,
          soloWins: 0,
          updatedAt: this.now(),
        });
      }
    }
    const userLedger = recentLedger.filter((ref) => ref.userId === userId);
    return { profile, walletBalance, stats, history, ledger: userLedger };
  }

  async recordSoloResult(userId: string, input: { game: GameId; ruleset: string; won: boolean }): Promise<Step> {
    if (!userId || userId === "guest") return { ok: true };
    const rules = await this.rulesOk(input.game, input.ruleset, 2);
    if (!rules.ok) return rules;
    const prior = await this.store.stats(userId, input.game, input.ruleset);
    const base: StatsRow = prior ?? {
      userId,
      game: input.game,
      ruleset: input.ruleset,
      rating: 1500,
      matches: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      points: 0,
      bestScore: 0,
      captures: 0,
      kings: 0,
      streak: 0,
      bestStreak: 0,
      soloPlayed: 0,
      soloWins: 0,
      updatedAt: this.now(),
    };
    await this.store.saveStats({
      ...base,
      soloPlayed: (base.soloPlayed ?? 0) + 1,
      soloWins: (base.soloWins ?? 0) + (input.won ? 1 : 0),
      updatedAt: this.now(),
    });
    return { ok: true };
  }

  async openDispute(userId: string, matchId: string, note: string): Promise<Step> {
    const match = await this.store.match(matchId);
    if (!match) return fail(404, "MATCH", "Match not found.");
    const players = await this.store.players(matchId);
    if (!players.some((player) => player.userId === userId)) return fail(403, "DISPUTE", "Only a player can open a dispute.");
    const clean = note.trim().slice(0, 500);
    if (clean.length < 3) return fail(400, "DISPUTE", "Describe the issue briefly.");
    const now = this.now();
    await this.store.insertDispute({
      id: randomUUID(),
      matchId,
      game: match.game,
      userId,
      note: clean,
      status: "open",
      resolutionNote: "",
      createdAt: now,
      updatedAt: now,
    });
    return { ok: true };
  }

  async adminUpdate(
    game: GameId,
    patch: Partial<{
      enabled: boolean;
      wageringEnabled: boolean;
      commissionBps: number;
      minBuyIn: number;
      maxBuyIn: number;
      rulesets: string[];
      spectatorsEnabled: boolean;
      defaultSpectatorDelay: number;
      minTurnTimer: number;
      maxTurnTimer: number;
      minMatchMinutes: number;
      maxMatchMinutes: number;
      nigerianPackEnabled: boolean;
    }>,
  ): Promise<Step<{ settings: GameSettings }>> {
    const settings = await this.store.settings(game);
    const cleanedPatch = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const next: GameSettings = { ...settings, ...cleanedPatch, game, updatedAt: this.now() };
    if (next.commissionBps !== MANDATORY_HOUSE_COMMISSION_BPS) {
      return fail(400, "COMMISSION", "TRC wager games use a fixed 10% platform commission.");
    }
    if (next.minBuyIn < 1 || next.minBuyIn > next.maxBuyIn) {
      return fail(400, "STAKE", "Minimum buy-in must be >= 1 and cannot exceed maximum buy-in.");
    }
    if (next.minTurnTimer < 10 || next.minTurnTimer > next.maxTurnTimer) {
      return fail(400, "TIMER", "Minimum turn timer must be >= 10s and cannot exceed maximum turn timer.");
    }
    if (next.minMatchMinutes < 1 || next.minMatchMinutes > next.maxMatchMinutes) {
      return fail(400, "TIMER", "Minimum match duration must be >= 1 min and cannot exceed maximum duration.");
    }
    if (next.defaultSpectatorDelay < 0 || next.defaultSpectatorDelay > 300) {
      return fail(400, "DELAY", "Default spectator delay must be between 0 and 300 seconds.");
    }
    const known: readonly string[] = game === "scrabble" ? SCRABBLE_RULES : CHECKERS_RULES;
    if (next.rulesets.length === 0 || next.rulesets.some((ruleset) => !known.includes(ruleset))) {
      return fail(400, "RULESET", "Select at least one valid ruleset.");
    }
    await this.store.saveSettings(next);
    return { ok: true, settings: next };
  }

  async adminSuspend(game: GameId, userIdOrHandle: string, reason: string, untilAt: number | null): Promise<Step> {
    const resolved = await this.store.findUserByHandle(userIdOrHandle);
    const userId = resolved?.userId ?? userIdOrHandle.trim();
    if (!userId) return fail(400, "USER", "Choose a user to suspend.");
    await this.store.saveSuspension({ userId, game, untilAt, reason: reason.trim().slice(0, 200) || "Suspended by staff", createdAt: this.now() });
    return { ok: true };
  }

  async adminUnsuspend(game: GameId, userIdOrHandle: string): Promise<Step> {
    const resolved = await this.store.findUserByHandle(userIdOrHandle);
    const userId = resolved?.userId ?? userIdOrHandle.trim();
    if (!userId) return fail(400, "USER", "Choose a user.");
    await this.store.deleteSuspension(userId, game);
    return { ok: true };
  }

  async adminResolveDispute(disputeId: string, status: DisputeStatus, resolutionNote = ""): Promise<Step> {
    const all = await this.store.listDisputes();
    const target = all.find((d) => d.id === disputeId);
    if (!target) return fail(404, "DISPUTE", "Dispute not found.");
    await this.store.saveDispute({
      ...target,
      status,
      resolutionNote: resolutionNote.trim().slice(0, 300),
      updatedAt: this.now(),
    });
    return { ok: true };
  }

  async adminOverview(game?: GameId): Promise<{
    settings: { scrabble: GameSettings; checkers: GameSettings };
    dictionary: { id: string; name: string; version: string; wordCount: number; nigerianWordCount: number };
    rooms: RoomView[];
    matches: MatchRow[];
    completedMatches: MatchRow[];
    suspiciousMatches: MatchRow[];
    disputes: DisputeRow[];
    suspensions: SuspensionRow[];
    escrow: { heldEntries: number; heldTrc: number; pendingSettlements: number };
    recentLedger: LedgerRefRow[];
  }> {
    const [scrabbleSettings, checkersSettings, rooms, matches, completedMatches, disputes, suspensions, held, pendingSettlements, recentLedger] =
      await Promise.all([
        this.store.settings("scrabble"),
        this.store.settings("checkers"),
        this.listRooms({ game, status: "all", visibility: "all" }),
        this.store.liveMatches(game),
        this.store.completedMatches(game, 30),
        this.store.listDisputes(game),
        this.store.listSuspensions(game),
        this.store.heldEntries(),
        this.store.pendingSettlementMatches(),
        this.store.recentLedgerRefs(40),
      ]);
    const stdDict = getScrabbleDictionary("standard_english");
    const ngDict = getScrabbleDictionary("nigerian_pack_scrabble");
    return {
      settings: { scrabble: scrabbleSettings, checkers: checkersSettings },
      dictionary: {
        id: stdDict.id,
        name: stdDict.name,
        version: stdDict.version,
        wordCount: stdDict.getWordCount(),
        nigerianWordCount: Math.max(0, ngDict.getWordCount() - stdDict.getWordCount()),
      },
      rooms,
      matches,
      completedMatches,
      suspiciousMatches: completedMatches.filter((m) => Boolean(m.suspiciousFlag)),
      disputes,
      suspensions,
      escrow: {
        heldEntries: held.filter((e) => e.stake > 0).length,
        heldTrc: held.reduce((sum, e) => sum + e.stake, 0),
        pendingSettlements: pendingSettlements.length,
      },
      recentLedger,
    };
  }

  async startSolo(
    sessionId: string,
    input: { game?: GameId; ruleset: string; difficulty: "beginner" | "intermediate" | "expert" },
  ): Promise<Step<{ state: ScrabbleGameState | CheckersGameState }>> {
    const game: GameId = input.game === "checkers" ? "checkers" : "scrabble";
    const settings = await this.store.settings(game);
    if (!settings.enabled) return fail(403, "GAME_DISABLED", `${game === "scrabble" ? "Scrabble" : "Checkers"} is switched off.`);
    const rules = await this.rulesOk(game, input.ruleset, 2);
    if (!rules.ok) return rules;
    if (game === "checkers") {
      const state = createCheckersGame({
        matchId: `solo-${sessionId}`,
        rulesetId: input.ruleset,
        turnTimerSeconds: 45,
        allowUndo: true,
        darkPlayer: { id: sessionId, displayName: "You", avatarInitials: "YO", avatarColor: COLORS[0], rating: 1500 },
        lightPlayer: {
          id: "ai",
          displayName: `TRC AI (${input.difficulty})`,
          avatarInitials: "AI",
          avatarColor: COLORS[1],
          rating: input.difficulty === "beginner" ? 1200 : input.difficulty === "intermediate" ? 1580 : 1940,
          isBot: true,
          botDifficulty: input.difficulty,
        },
      });
      this.solo.set(sessionId, { game: "checkers", difficulty: input.difficulty, state });
      return { ok: true, state: clone(state) };
    }
    const meta = SCRABBLE_RULESETS.find((item) => item.id === input.ruleset);
    const dict = getScrabbleDictionary(input.ruleset);
    const state = createScrabbleGame({
      matchId: `solo-${sessionId}`,
      ruleset: input.ruleset,
      dictionaryVersion: dict.version,
      validationMode: meta?.validationMode ?? "strict_auto",
      turnTimerSeconds: 90,
      players: [
        { id: sessionId, displayName: "You", avatarInitials: "YO", avatarColor: COLORS[0], rating: 1500 },
        {
          id: "ai",
          displayName: `TRC AI (${input.difficulty})`,
          avatarInitials: "AI",
          avatarColor: COLORS[1],
          rating: input.difficulty === "beginner" ? 1200 : input.difficulty === "intermediate" ? 1550 : 1900,
          isBot: true,
          botDifficulty: input.difficulty,
        },
      ],
    });
    this.solo.set(sessionId, { game: "scrabble", difficulty: input.difficulty, state });
    return { ok: true, state: sanitizeScrabbleStateForViewer(state, sessionId) };
  }

  async soloAct(
    sessionId: string,
    input: MoveInput,
  ): Promise<Step<{ state: ScrabbleGameState | CheckersGameState; ai?: { action: string; score?: number; notation?: string; reasoning?: AIReasoningReport | null } }>> {
    const session = this.solo.get(sessionId);
    if (!session) return fail(404, "SOLO", "Start a solo game first.");
    if (session.game === "checkers") {
      const current = session.state as CheckersGameState;
      const applied = applyHuman({ game: "checkers", ruleset: current.rulesetId, state: current }, sessionId, input);
      if (!applied.ok) return fail(400, "ILLEGAL", applied.error);
      let state = applied.state as CheckersGameState;
      state.allowUndo = true;
      let ai: { action: string; notation?: string; reasoning?: AIReasoningReport | null } | undefined;
      if (state.status === "active" && state.currentTurn === "light") {
        const decision = computeCheckersAIMoveWithReasoning(state, session.difficulty);
        if (decision.move) {
          const bot = applyCheckersMove(state, "ai", decision.move);
          if (bot.ok) {
            state = { ...bot.state, allowUndo: true };
            ai = { action: "move", notation: decision.move.notation, reasoning: decision.reasoning };
          }
        }
      }
      session.state = state;
      return { ok: true, state: clone(state), ai };
    }
    const scrabbleState = session.state as ScrabbleGameState;
    const applied = applyHuman({ game: "scrabble", ruleset: scrabbleState.ruleset, state: scrabbleState }, sessionId, input);
    if (!applied.ok) return fail(400, "ILLEGAL", applied.error);
    let state = applied.state as ScrabbleGameState;
    let ai: { action: string; score?: number; reasoning?: AIReasoningReport | null } | undefined;
    if (state.status === "active" && state.players[state.currentTurnIndex]?.id === "ai") {
      const dict = getScrabbleDictionary(state.ruleset);
      const decision = computeScrabbleAIMove(state, session.difficulty, dict);
      const bot =
        decision.action === "play"
          ? applyScrabblePlayMove(state, "ai", decision.placements ?? [], dict)
          : decision.action === "exchange"
            ? applyScrabbleExchange(state, "ai", decision.exchangeTileIds ?? [])
            : applyScrabblePass(state, "ai");
      if (bot.ok) {
        state = bot.state;
        ai = { action: decision.action, score: decision.estimatedScore, reasoning: decision.reasoning };
      }
    }
    session.state = state;
    return { ok: true, state: sanitizeScrabbleStateForViewer(state, sessionId), ai };
  }

  async processDue(): Promise<{ forfeits: number; autoMoves: number; refunds: number; settled: number; expiredRooms: number; expiredTickets: number }> {
    try { await this.rentals.reconcileActive?.(); } catch (error) { console.error("[board-games] private room rental reconciliation failed", error); }
    const now = this.now();
    let forfeits = 0;
    let autoMoves = 0;
    let refunds = 0;
    let settled = 0;
    let expiredRooms = 0;
    let expiredTickets = 0;

    // 1. Live matches: turn timeouts, duration caps, and all-away abandonments.
    for (const match of await this.store.liveMatches()) {
      if (match.status !== "active") continue;
      const players = await this.store.players(match.id);
      const stale = players.length > 0 && players.every((player) => now - player.lastSeenAt > ABANDON_MS);
      const tournamentFixture = match.game === "checkers"
        ? await this.store.tournamentMatchByBoardMatch(match.id)
        : null;
      // Never abandon a tournament fixture simply because both clients are
      // temporarily away; preserve the bracket match so its players can resume.
      if (stale && tournamentFixture) {
        continue;
      }
      // All-away abandonment remains a separate safety rule for ordinary rooms.
      if (stale) {
        const refundedMatch = await this.abandon(match);
        if (refundedMatch) refunds += 1;
      } else if (now >= match.turnDeadlineAt) {
        if (match.game === "checkers") {
          const state = clone(match.state) as CheckersGameState;
          const playerId = state.players.find((player) => player.color === state.currentTurn)?.id;
          const move = getBasicAutomaticCheckersMove(state);
          if (playerId && move) {
            const applied = applyCheckersMove(state, playerId, move);
            if (applied.ok) {
              const saved = await this.persist(match, playerId, `clock:auto:${match.version}`, "auto_move", applied.state);
              if (saved.ok) autoMoves += 1;
            }
          }
        } else {
          const resigned = forfeitClock(match);
          if (resigned) {
            await this.persist(match, resigned.userId, `clock:${match.version}`, "timeout", resigned.state);
            forfeits += 1;
          }
        }
      } else if (now >= match.matchDeadlineAt) {
        const ended = endByDuration(match);
        await this.persist(match, "clock:duration", `duration:${match.version}`, "duration", ended);
        forfeits += 1;
      }
    }

    // 2. Retry pending settlements on completed wagered matches (idempotent).
    for (const pending of await this.store.pendingSettlementMatches()) {
      await this.finish(pending);
      const refreshed = await this.store.match(pending.id);
      if (refreshed?.settlementStatus === "settled") settled += 1;
    }

    // 3. Expire stale open rooms and refund held stakes.
    for (const room of await this.store.expiredOpenRooms(now)) {
      const seats = await this.store.seats(room.id);
      let allRefunded = true;
      for (const seat of seats) {
        const r = await refundEntry(this.ledger(), seat.entryId);
        if (!r.ok) allRefunded = false;
      }
      if (allRefunded) {
        try {
          await this.rentals.refund(room.game, room.id);
        } catch {
          allRefunded = false;
        }
      }
      if (allRefunded) {
        room.status = "cancelled";
        await this.store.saveRoom(room);
        expiredRooms += 1;
      }
    }

    // 4. Expire stale queue tickets and refund held stakes.
    for (const ticket of await this.store.expiredQueueTickets(now)) {
      ticket.status = "expired";
      await this.store.saveTicket(ticket);
      const r = await refundEntry(this.ledger(), ticket.entryId);
      if (r.ok) expiredTickets += 1;
    }

    return { forfeits, autoMoves, refunds, settled, expiredRooms, expiredTickets };
  }

  private async abandon(match: MatchRow): Promise<boolean> {
    const next: MatchRow = {
      ...match,
      status: "cancelled",
      settlementStatus: match.stake > 0 ? "refunded" : "none",
      completedAt: this.now(),
      version: match.version + 1,
    };
    const committed = await this.store.commitMatch(match.id, match.version, next, {
      matchId: match.id,
      clientActionId: `abandon:${match.version}`,
      version: next.version,
      kind: "abandon",
      userId: "clock",
      createdAt: this.now(),
    });
    if (!committed.ok) return false;
    if (match.roomId) {
      const room = await this.store.room(match.roomId);
      if (room) {
        room.status = "cancelled";
        await this.store.saveRoom(room);
      }
    }
    for (const entry of await this.store.entriesForMatch(match.id)) {
      if (entry.status === "in_match" || entry.status === "held" || entry.status === "free") {
        await refundEntry(this.ledger(), entry.id);
      }
    }
    return true;
  }

  private async finish(match: MatchRow): Promise<void> {
    const current = await this.store.match(match.id);
    if (!current || current.settlementStatus === "settled" || current.settlementStatus === "refunded") return;

    if (current.roomId) {
      const room = await this.store.room(current.roomId);
      if (room && room.status === "in_progress") {
        room.status = "completed";
        await this.store.saveRoom(room);
      }
    }

    const state = current.state as ScrabbleGameState | CheckersGameState;
    const draw = "isDraw" in state && state.isDraw;
    if (current.stake > 0) {
      const entries = (await this.store.entriesForMatch(current.id)).filter(
        (entry) => entry.status === "in_match" || entry.status === "settled",
      );
      const prize = calculatePrizePool({
        buyInPerPlayer: current.stake,
        participantCount: entries.length,
        formula: current.formula,
        commissionBps: MANDATORY_HOUSE_COMMISSION_BPS,
      });
      const ranking = rankPlayers(state);
      const drawIds = "winnerIds" in state && state.winnerIds.length > 0 ? state.winnerIds : state.players.map((player) => player.id);
      const explicitPayouts = draw ? splitEven(prize.netPrizePool, drawIds) : undefined;
      const settled = await settleMatch(this.ledger(), {
        matchId: current.id,
        game: current.game,
        prize,
        ranking,
        entries,
        explicitPayouts,
      });
      if (!settled.ok) return;
      current.settlementStatus = "settled";
      current.payouts = settled.payouts;
      current.commission = settled.commission;
      await this.store.insertMatch(current);
    }
    if (!current.ranked) return;
    await this.record(current, state);
  }

  private async detectManipulation(match: MatchRow, state: ScrabbleGameState | CheckersGameState, playerIds: string[]): Promise<string | null> {
    const moveCount = state.history.length;
    if (match.stake === 0 && moveCount === 0 && !state.isDraw) {
      // Zero-move free resignation should still settle, check pair frequency for rating farming.
      const recent = await this.store.history(match.game, match.ruleset, this.now() - COLLUSION_WINDOW_MS);
      const samePairMatches = new Set(
        recent
          .filter((r) => playerIds.includes(r.userId))
          .map((r) => r.matchId),
      );
      if (samePairMatches.size >= 2) {
        return "zero_move_repeat_resignation";
      }
    }
    const recent = await this.store.history(match.game, match.ruleset, this.now() - COLLUSION_WINDOW_MS);
    const byMatch = new Map<string, Set<string>>();
    for (const row of recent) {
      const set = byMatch.get(row.matchId) ?? new Set<string>();
      set.add(row.userId);
      byMatch.set(row.matchId, set);
    }
    const key = [...playerIds].sort().join("|");
    let pairCount = 0;
    for (const participants of byMatch.values()) {
      if ([...participants].sort().join("|") === key) pairCount += 1;
    }
    if (pairCount >= COLLUSION_MAX_MATCHES) {
      return "rapid_pair_collusion_throttle";
    }
    return null;
  }

  private async record(match: MatchRow, state: ScrabbleGameState | CheckersGameState): Promise<void> {
    const results = resultRows(state);
    const playerIds = results.map((r) => r.userId);
    const suspicious = await this.detectManipulation(match, state, playerIds);
    if (suspicious && !match.suspiciousFlag) {
      match.suspiciousFlag = suspicious;
      await this.store.insertMatch(match);
    }

    const previous = await Promise.all(
      results.map(async (row) => (await this.store.stats(row.userId, match.game, match.ruleset))?.rating ?? (await this.store.profile(row.userId)).rating),
    );
    const rated = suspicious
      ? new Map(results.map((row, index) => [row.userId, previous[index]]))
      : ratePlayers(results.map((row, index) => ({ userId: row.userId, rating: previous[index], result: row.result })));

    const profiles = await Promise.all(results.map((row) => this.store.profile(row.userId)));
    const finishedAt = match.completedAt ?? this.now();
    const durationSeconds = Math.max(1, Math.round((finishedAt - match.createdAt) / 1000));
    const replayMoves = extractPublicReplayMoves(state);

    const history: HistoryRow[] = results.map((row, idx) => {
      const opponents: HistoryOpponent[] = results
        .map((other, oIdx) => ({
          userId: other.userId,
          displayName: profiles[oIdx].displayName,
          score: other.score,
          ratingBefore: previous[oIdx],
          ratingAfter: rated.get(other.userId) ?? previous[oIdx],
        }))
        .filter((other) => other.userId !== row.userId);
      return {
        userId: row.userId,
        matchId: match.id,
        game: match.game,
        ruleset: match.ruleset,
        mode: match.stake > 0 ? "paid" : "free",
        stake: match.stake,
        result: row.result,
        score: row.score,
        captures: row.captures,
        kings: row.kings,
        prize: match.payouts?.[row.userId] ?? 0,
        durationSeconds,
        ratingBefore: previous[idx],
        ratingAfter: rated.get(row.userId) ?? previous[idx],
        opponents,
        replayMoves,
        finishedAt,
      };
    });
    const inserted = await this.store.insertHistory(history);
    if (inserted === 0 || suspicious) return;
    for (const row of results) {
      const prior = await this.store.stats(row.userId, match.game, match.ruleset);
      const base: StatsRow = prior ?? {
        userId: row.userId,
        game: match.game,
        ruleset: match.ruleset,
        rating: previous[results.findIndex((item) => item.userId === row.userId)] ?? 1500,
        matches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        points: 0,
        bestScore: 0,
        captures: 0,
        kings: 0,
        streak: 0,
        bestStreak: 0,
        soloPlayed: 0,
        soloWins: 0,
        updatedAt: this.now(),
      };
      const win = row.result === "win";
      const streak = win ? base.streak + 1 : 0;
      await this.store.saveStats({
        ...base,
        rating: rated.get(row.userId) ?? base.rating,
        matches: base.matches + 1,
        wins: base.wins + (win ? 1 : 0),
        losses: base.losses + (row.result === "loss" ? 1 : 0),
        draws: base.draws + (row.result === "draw" ? 1 : 0),
        points: base.points + row.score,
        bestScore: Math.max(base.bestScore, row.score),
        captures: base.captures + row.captures,
        kings: base.kings + row.kings,
        streak,
        bestStreak: Math.max(base.bestStreak, streak),
        updatedAt: this.now(),
      });
    }
  }
}

function didTurnAdvance(game: GameId, beforeRaw: unknown, after: ScrabbleGameState | CheckersGameState): boolean {
  if (game === "checkers") {
    const before = beforeRaw as CheckersGameState;
    const next = after as CheckersGameState;
    return before.turnNumber !== next.turnNumber || before.currentTurn !== next.currentTurn;
  }
  const before = beforeRaw as ScrabbleGameState;
  const next = after as ScrabbleGameState;
  return before.turnNumber !== next.turnNumber || before.currentTurnIndex !== next.currentTurnIndex;
}

/** Public move records only — never persists Scrabble letter racks or tileBag order. */
function extractPublicReplayMoves(state: ScrabbleGameState | CheckersGameState): Array<Record<string, unknown>> {
  if ("winnerColor" in state) {
    return state.history.map((m) => ({
      turnNumber: m.turnNumber,
      color: m.color,
      playerId: m.playerId,
      playerName: m.playerName,
      from: m.from,
      to: m.to,
      path: m.path,
      captured: m.captured,
      promoted: m.promoted,
      notation: m.notation,
      timestamp: m.timestamp,
    }));
  }
  return state.history.map((m) => ({
    turnNumber: m.turnNumber,
    playerId: m.playerId,
    playerName: m.playerName,
    action: m.action,
    words: m.words ?? [],
    pointsAwarded: m.pointsAwarded,
    placements: m.placements ?? [],
    exchangedCount: m.exchangedCount,
    challengeTargetTurn: m.challengeTargetTurn,
    timestamp: m.timestamp,
  }));
}

function splitEven(net: number, userIds: string[]): Map<string, number> {
  const ids = [...new Set(userIds)].sort();
  const each = Math.floor(net / Math.max(1, ids.length));
  let remainder = net - each * ids.length;
  const out = new Map<string, number>();
  for (const id of ids) {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    out.set(id, each + extra);
  }
  return out;
}

function applyHuman(
  match: Pick<MatchRow, "game" | "ruleset" | "state">,
  userId: string,
  input: MoveInput,
): { ok: true; state: ScrabbleGameState | CheckersGameState } | { ok: false; error: string } {
  if (match.game === "checkers") {
    const state = clone(match.state) as CheckersGameState;
    if (state.allowUndo) state.allowUndo = false;
    if (input.kind === "resign") return applyCheckersResign(state, userId);
    if (input.kind === "draw") return applyCheckersDrawOffer(state, userId, input.drawAction ?? "offer");
    if (input.kind !== "move" || !input.from || !input.to) return { ok: false, error: "A checkers move needs a from and to square." };
    return applyCheckersMove(state, userId, { from: input.from, to: input.to, path: input.path });
  }
  const state = clone(match.state) as ScrabbleGameState;
  const dict = getScrabbleDictionary(match.ruleset);
  if (input.kind === "resign") return applyScrabbleResign(state, userId);
  if (input.kind === "pass") return applyScrabblePass(state, userId);
  if (input.kind === "challenge") return applyScrabbleChallenge(state, userId, dict);
  if (input.kind === "exchange") return applyScrabbleExchange(state, userId, input.tileIds ?? []);
  if (input.kind !== "play") return { ok: false, error: "Unknown action." };
  const placements = resolvePlacements(state, userId, input.placements ?? []);
  if (!placements.ok) return placements;
  return applyScrabblePlayMove(state, userId, placements.placements, dict);
}

function resolvePlacements(
  state: ScrabbleGameState,
  userId: string,
  specs: NonNullable<MoveInput["placements"]>,
): { ok: true; placements: PlacedTile[] } | { ok: false; error: string } {
  const player = state.players.find((item) => item.id === userId);
  if (!player) return { ok: false, error: "You are not seated." };
  const rack = new Map(player.rack.map((tile) => [tile.id, tile]));
  const placements: PlacedTile[] = [];
  for (const spec of specs) {
    const tile = rack.get(spec.tileId);
    if (!tile) return { ok: false, error: "That tile is not on your rack." };
    const played: ScrabbleTile = tile.isBlank ? { ...tile, assignedLetter: (spec.assignedLetter ?? "").toUpperCase() } : { ...tile };
    placements.push({ row: spec.row, col: spec.col, tile: played });
  }
  return { ok: true, placements };
}

function forfeitClock(match: MatchRow): { userId: string; state: ScrabbleGameState | CheckersGameState } | null {
  if (match.game === "scrabble") {
    const state = clone(match.state) as ScrabbleGameState;
    const userId = state.players[state.currentTurnIndex]?.id;
    if (!userId) return null;
    const next = applyScrabbleResign(state, userId);
    return next.ok ? { userId, state: next.state } : null;
  }
  const state = clone(match.state) as CheckersGameState;
  const userId = state.players.find((player) => player.color === state.currentTurn)?.id;
  if (!userId) return null;
  const next = applyCheckersResign(state, userId);
  return next.ok ? { userId, state: next.state } : null;
}

function endByDuration(match: MatchRow): ScrabbleGameState | CheckersGameState {
  if (match.game === "scrabble") {
    const state = clone(match.state) as ScrabbleGameState;
    return finalizeScrabbleGame(state, "Match clock expired.");
  }
  const state = clone(match.state) as CheckersGameState;
  return { ...state, status: "completed", winnerColor: null, winnerId: null, isDraw: true, endReason: "Match clock expired." };
}

function publicState(game: GameId, state: ScrabbleGameState | CheckersGameState): unknown {
  if (game === "scrabble") return sanitizeScrabbleStateForViewer(clone(state) as ScrabbleGameState, null);
  const checkers = clone(state) as CheckersGameState;
  checkers.allowUndo = false;
  return checkers;
}

function viewFor(match: MatchRow, userId: string | null, now: number): unknown {
  const state = clone(match.state) as ScrabbleGameState | CheckersGameState;
  paintClock(match, state, now);
  if (match.game === "scrabble") return sanitizeScrabbleStateForViewer(state as ScrabbleGameState, userId);
  (state as CheckersGameState).allowUndo = false;
  return state;
}

function delayedState(match: MatchRow, now: number): unknown {
  if (match.status !== "active") {
    return publicState(match.game, match.state as ScrabbleGameState | CheckersGameState);
  }
  const delay = match.stake > 0 ? match.spectatorDelaySeconds * 1000 : 0;
  const visible = match.publicLog.filter((snap) => snap.at + delay <= now);
  const snap = visible[visible.length - 1] ?? match.publicLog[0];
  return snap?.state ?? publicState(match.game, match.state as ScrabbleGameState | CheckersGameState);
}

function paintClock(match: MatchRow, state: ScrabbleGameState | CheckersGameState, now: number): void {
  if (state.status !== "active") return;
  const remaining = Math.max(0, Math.ceil((match.turnDeadlineAt - now) / 1000));
  if (match.game === "scrabble") {
    const scrabble = state as ScrabbleGameState;
    const player = scrabble.players[scrabble.currentTurnIndex];
    if (player) player.timeRemainingSeconds = remaining;
  } else {
    const checkers = state as CheckersGameState;
    const player = checkers.players.find((item) => item.color === checkers.currentTurn);
    if (player) player.timeRemainingSeconds = remaining;
  }
}

function rankPlayers(state: ScrabbleGameState | CheckersGameState): Array<{ userId: string; position: number }> {
  if ("winnerColor" in state) {
    if (state.isDraw) return state.players.map((player) => ({ userId: player.id, position: 1 }));
    return [...state.players]
      .sort((a, b) => (a.id === state.winnerId ? -1 : b.id === state.winnerId ? 1 : 0))
      .map((player, index) => ({ userId: player.id, position: index + 1 }));
  }
  const winners = new Set(state.winnerIds);
  const ordered = [...state.players].sort((a, b) => {
    const aWin = winners.has(a.id) ? 1 : 0;
    const bWin = winners.has(b.id) ? 1 : 0;
    if (aWin !== bWin) return bWin - aWin;
    return b.score - a.score;
  });
  return ordered.map((player, index) => {
    const prev = ordered[index - 1];
    const tied = prev && winners.has(player.id) === winners.has(prev.id) && player.score === prev.score;
    return { userId: player.id, position: tied ? index : index + 1 };
  });
}

function resultRows(
  state: ScrabbleGameState | CheckersGameState,
): Array<{ userId: string; result: "win" | "loss" | "draw"; score: number; captures: number; kings: number }> {
  if ("winnerColor" in state) {
    return state.players.map((player) => ({
      userId: player.id,
      result: outcomeOf(player.id === state.winnerId, state.isDraw),
      score: player.capturesMade,
      captures: player.capturesMade,
      kings: player.kingsCreated,
    }));
  }
  return state.players.map((player) => ({
    userId: player.id,
    result: outcomeOf(state.winnerIds.includes(player.id), state.isDraw),
    score: player.score,
    captures: 0,
    kings: 0,
  }));
}

function scoreCategory(
  row: {
    rating: number;
    wins: number;
    winRate: number;
    matches: number;
    points: number;
    averageScore: number;
    bestScore: number;
    captures: number;
    kings: number;
  },
  category: string,
): number {
  if (category === "wins") return row.wins;
  if (category === "win_rate") return row.matches >= 1 ? row.winRate : -1;
  if (category === "games") return row.matches;
  if (category === "points") return row.points;
  if (category === "avg_score") return row.averageScore;
  if (category === "best_score") return row.bestScore;
  if (category === "captures") return row.captures;
  if (category === "kings") return row.kings;
  return row.rating;
}
