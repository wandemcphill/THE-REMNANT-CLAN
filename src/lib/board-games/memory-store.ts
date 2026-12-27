import { randomUUID } from "node:crypto";
import type { TrcCoinPostTransactionInput } from "@/lib/finance/types";
import {
  defaultSettings,
  type BoardTournamentEntryRow,
  type BoardTournamentMatchRow,
  type BoardTournamentRow,
  type DisputeRow,
  type EntryRow,
  type EventRow,
  type GameId,
  type GameSettings,
  type HistoryRow,
  type InviteRow,
  type LedgerRefRow,
  type MatchRow,
  type PlayerRow,
  type ProfileCard,
  type RoomFilters,
  type RoomRow,
  type SeatRow,
  type SocialRow,
  type SpectatorRow,
  type StatsRow,
  type SuspensionRow,
  type TicketRow,
} from "./model";

export class StoreConflictError extends Error {
  constructor() {
    super("conflict");
    this.name = "StoreConflictError";
  }
}

export interface CoinPostResult {
  ok: true;
  id: string;
  replayed: boolean;
}

export interface CoinPostFailure {
  ok: false;
  definitive: boolean;
  message: string;
}

export interface CoinPoster {
  post(input: TrcCoinPostTransactionInput): Promise<CoinPostResult | CoinPostFailure>;
}

/** In-memory ledger used by tests and by the rehearsal runtime. Balances are integer coins. */
export class MemoryCoinPoster implements CoinPoster {
  readonly balances = new Map<string, number>();
  readonly seen = new Map<string, string>();
  posts = 0;

  setBalance(account: string, amount: number): void {
    this.balances.set(account, amount);
  }

  balance(account: string): number {
    return this.balances.get(account) ?? 0;
  }

  async post(input: TrcCoinPostTransactionInput): Promise<CoinPostResult | CoinPostFailure> {
    const prior = this.seen.get(input.idempotency_key);
    if (prior) return { ok: true, id: prior, replayed: true };
    const next = new Map(this.balances);
    for (const posting of input.postings) {
      const code = posting.account_code;
      if (!code) return { ok: false, definitive: true, message: "missing account_code" };
      const amount = Number(posting.amount);
      if (!Number.isFinite(amount)) return { ok: false, definitive: true, message: "bad amount" };
      const current = next.get(code) ?? 0;
      if (current + amount < -0.0001 && (code.startsWith("user:") || code === "platform:trc_coin:board_escrow")) {
        return { ok: false, definitive: true, message: "insufficient" };
      }
      next.set(code, current + amount);
    }
    this.balances.clear();
    for (const [key, value] of next) this.balances.set(key, value);
    const id = randomUUID();
    this.seen.set(input.idempotency_key, id);
    this.posts += 1;
    return { ok: true, id, replayed: false };
  }
}

export interface CommitResult {
  ok: true;
  version: number;
}

export interface BoardStore {
  poster: CoinPoster | null;
  walletBalance(userId: string): Promise<number>;
  dailyBonusWalletBalance(userId: string): Promise<number>;
  referralWalletBalance(userId: string): Promise<number>;
  profile(userId: string): Promise<ProfileCard>;
  findUserByHandle(handleOrId: string): Promise<ProfileCard | null>;
  friendIds(userId: string): Promise<string[]>;
  settings(game: GameId): Promise<GameSettings>;
  saveSettings(row: GameSettings): Promise<void>;
  insertRoom(room: RoomRow): Promise<void>;
  room(id: string): Promise<RoomRow | null>;
  roomByCode(code: string): Promise<RoomRow | null>;
  saveRoom(room: RoomRow): Promise<void>;
  listRooms(filters: RoomFilters): Promise<RoomRow[]>;
  expiredOpenRooms(now: number): Promise<RoomRow[]>;
  seats(roomId: string): Promise<SeatRow[]>;
  takeSeat(seat: SeatRow): Promise<{ ok: true; seat: number } | { ok: false; reason: "full" | "seated" | "closed" }>;
  saveSeat(seat: SeatRow): Promise<void>;
  invite(roomId: string, userId: string): Promise<InviteRow | null>;
  invitesForUser(userId: string): Promise<InviteRow[]>;
  saveInvite(row: InviteRow): Promise<void>;
  match(id: string): Promise<MatchRow | null>;
  insertMatch(row: MatchRow): Promise<void>;
  commitMatch(
    id: string,
    expectedVersion: number,
    next: MatchRow,
    event: EventRow | null,
  ): Promise<CommitResult | { ok: false; reason: "version_conflict" | "duplicate_action" | "not_found" | "terminal" }>;
  players(matchId: string): Promise<PlayerRow[]>;
  insertPlayers(rows: PlayerRow[]): Promise<void>;
  savePlayer(row: PlayerRow): Promise<void>;
  spectators(matchId: string): Promise<SpectatorRow[]>;
  joinSpectator(row: SpectatorRow): Promise<void>;
  insertEntry(row: EntryRow): Promise<EntryRow>;
  entryById(id: string): Promise<EntryRow | null>;
  openEntry(userId: string, sourceType: EntryRow["sourceType"], sourceId: string): Promise<EntryRow | null>;
  entriesForSource(sourceType: EntryRow["sourceType"], sourceId: string): Promise<EntryRow[]>;
  entriesForMatch(matchId: string): Promise<EntryRow[]>;
  heldEntries(): Promise<EntryRow[]>;
  insertTournament(row: BoardTournamentRow): Promise<void>;
  tournament(id: string): Promise<BoardTournamentRow | null>;
  listTournaments(): Promise<BoardTournamentRow[]>;
  saveTournament(row: BoardTournamentRow): Promise<void>;
  claimTournamentStatus(id: string, from: BoardTournamentRow["status"], to: BoardTournamentRow["status"]): Promise<boolean>;
  registerTournamentEntry(row: BoardTournamentEntryRow, accessCode?: string | null): Promise<{ ok: boolean; reason?: "closed" | "full" | "duplicate" | "code" }>;
  tournamentEntry(tournamentId: string, userId: string): Promise<BoardTournamentEntryRow | null>;
  tournamentEntries(tournamentId: string): Promise<BoardTournamentEntryRow[]>;
  saveTournamentEntry(row: BoardTournamentEntryRow): Promise<void>;
  insertTournamentMatches(rows: BoardTournamentMatchRow[]): Promise<void>;
  tournamentMatches(tournamentId: string): Promise<BoardTournamentMatchRow[]>;
  tournamentMatch(id: string): Promise<BoardTournamentMatchRow | null>;
  tournamentMatchByBoardMatch(boardMatchId: string): Promise<BoardTournamentMatchRow | null>;
  saveTournamentMatch(row: BoardTournamentMatchRow): Promise<void>;
  claimTournamentMatchStatus(id: string, from: BoardTournamentMatchRow["status"], to: BoardTournamentMatchRow["status"]): Promise<boolean>;
  completeTournamentMatchIfLive(id: string, winnerUserId: string, loserUserId: string, completedAt: number): Promise<BoardTournamentMatchRow | null>;
  setTournamentMatchSlot(id: string, slot: 1 | 2, userId: string | null): Promise<boolean>;
  saveEntry(row: EntryRow): Promise<void>;
  putLedger(row: LedgerRefRow): Promise<{ row: LedgerRefRow; inserted: boolean }>;
  ledgerForMatch(matchId: string): Promise<LedgerRefRow[]>;
  recentLedgerRefs(limit?: number): Promise<LedgerRefRow[]>;
  insertTicket(row: TicketRow): Promise<void>;
  ticketById(id: string): Promise<TicketRow | null>;
  activeTicket(userId: string): Promise<TicketRow | null>;
  cancelQueuedTicket(ticketId: string, userId: string): Promise<TicketRow | null>;
  queuedInBucket(bucketKey: string): Promise<TicketRow[]>;
  claimQueue(bucketKey: string, count: number, matchId: string, now: number): Promise<TicketRow[]>;
  expiredQueueTickets(now: number): Promise<TicketRow[]>;
  saveTicket(row: TicketRow): Promise<void>;
  insertHistory(rows: HistoryRow[]): Promise<number>;
  history(game: GameId, ruleset: string | null, since: number): Promise<HistoryRow[]>;
  historyForUser(userId: string, game: GameId): Promise<HistoryRow[]>;
  stats(userId: string, game: GameId, ruleset: string): Promise<StatsRow | null>;
  saveStats(row: StatsRow): Promise<void>;
  listStats(game: GameId, ruleset: string | null): Promise<StatsRow[]>;
  insertSocial(row: SocialRow): Promise<void>;
  socialSince(userId: string, since: number): Promise<SocialRow[]>;
  socialForMatch(matchId: string): Promise<SocialRow[]>;
  insertDispute(row: DisputeRow): Promise<void>;
  saveDispute(row: DisputeRow): Promise<void>;
  listDisputes(game?: GameId): Promise<DisputeRow[]>;
  suspension(userId: string, game: GameId): Promise<SuspensionRow | null>;
  saveSuspension(row: SuspensionRow): Promise<void>;
  deleteSuspension(userId: string, game: GameId): Promise<void>;
  listSuspensions(game?: GameId): Promise<SuspensionRow[]>;
  liveMatches(game?: GameId): Promise<MatchRow[]>;
  pendingSettlementMatches(): Promise<MatchRow[]>;
  completedMatches(game?: GameId, limit?: number): Promise<MatchRow[]>;
}

function ratingFits(ticket: { rating: number }, other: { ratingMin: number | null; ratingMax: number | null }): boolean {
  if (other.ratingMin != null && ticket.rating < other.ratingMin) return false;
  if (other.ratingMax != null && ticket.rating > other.ratingMax) return false;
  return true;
}

export class MemoryBoardStore implements BoardStore {
  poster: CoinPoster | null;
  profiles = new Map<string, ProfileCard>();
  follows = new Set<string>();
  private settingsRows = new Map<GameId, GameSettings>();
  private rooms = new Map<string, RoomRow>();
  private seatRows: SeatRow[] = [];
  private invites: InviteRow[] = [];
  private matches = new Map<string, MatchRow>();
  private playerRows: PlayerRow[] = [];
  private spectatorRows: SpectatorRow[] = [];
  private events: EventRow[] = [];
  private entries: EntryRow[] = [];
  private ledger: LedgerRefRow[] = [];
  private tickets: TicketRow[] = [];
  private historyRows: HistoryRow[] = [];
  private statRows: StatsRow[] = [];
  private social: SocialRow[] = [];
  private disputes: DisputeRow[] = [];
  private suspensions: SuspensionRow[] = [];
  private tournaments = new Map<string, BoardTournamentRow>();
  private tournamentEntriesRows: BoardTournamentEntryRow[] = [];
  private tournamentMatchesRows: BoardTournamentMatchRow[] = [];

  constructor(poster: CoinPoster | null = null, now = Date.now()) {
    this.poster = poster;
    this.settingsRows.set("scrabble", defaultSettings("scrabble", now));
    this.settingsRows.set("checkers", defaultSettings("checkers", now));
  }

  async walletBalance(userId: string): Promise<number> {
    if (this.poster instanceof MemoryCoinPoster) return this.poster.balance(`user:${userId}:trc_coin`);
    return 0;
  }

  async dailyBonusWalletBalance(userId: string): Promise<number> {
    if (this.poster instanceof MemoryCoinPoster) return Math.max(0, this.poster.balance(`user:${userId}:trc_coin:daily_bonus`));
    return 0;
  }

  async referralWalletBalance(userId: string): Promise<number> {
    if (this.poster instanceof MemoryCoinPoster) return Math.max(0, this.poster.balance(`user:${userId}:trc_coin:referral`));
    return 0;
  }

  async profile(userId: string): Promise<ProfileCard> {
    const existing = this.profiles.get(userId);
    if (existing) return structuredClone(existing);
    return {
      userId,
      username: `player_${userId.slice(0, 6)}`,
      displayName: userId === "guest" ? "Guest" : `Player ${userId.slice(0, 4)}`,
      avatarUrl: null,
      rating: 1500,
    };
  }

  async findUserByHandle(handleOrId: string): Promise<ProfileCard | null> {
    const clean = handleOrId.trim().replace(/^@/, "").toLowerCase();
    if (!clean) return null;
    for (const card of this.profiles.values()) {
      if (card.userId.toLowerCase() === clean || card.username.toLowerCase() === clean || card.displayName.toLowerCase() === clean) {
        return structuredClone(card);
      }
    }
    return null;
  }

  async friendIds(userId: string): Promise<string[]> {
    const ids = new Set<string>();
    for (const edge of this.follows) {
      const [a, b] = edge.split(">");
      if (a === userId && this.follows.has(`${b}>${a}`)) ids.add(b);
    }
    return [...ids];
  }

  async settings(game: GameId): Promise<GameSettings> {
    return structuredClone(this.settingsRows.get(game)!);
  }

  async saveSettings(row: GameSettings): Promise<void> {
    this.settingsRows.set(row.game, structuredClone(row));
  }

  async insertRoom(room: RoomRow): Promise<void> {
    this.rooms.set(room.id, structuredClone(room));
  }

  async room(id: string): Promise<RoomRow | null> {
    const upper = id.toUpperCase();
    const row = this.rooms.get(id) ?? [...this.rooms.values()].find((item) => item.code === upper);
    return row ? structuredClone(row) : null;
  }

  async roomByCode(code: string): Promise<RoomRow | null> {
    const upper = code.toUpperCase();
    const row = [...this.rooms.values()].find((item) => item.code === upper);
    return row ? structuredClone(row) : null;
  }

  async saveRoom(room: RoomRow): Promise<void> {
    this.rooms.set(room.id, structuredClone(room));
  }

  async listRooms(filters: RoomFilters): Promise<RoomRow[]> {
    const wantedStatus = filters.status ?? "open";
    return [...this.rooms.values()]
      .filter((room) => {
        if (wantedStatus === "open" && room.status !== "open") return false;
        if (wantedStatus === "in_progress" && room.status !== "in_progress") return false;
        if (wantedStatus === "all" && room.status !== "open" && room.status !== "in_progress") return false;
        if (filters.visibility && filters.visibility !== "all" && room.visibility !== filters.visibility) return false;
        if (room.visibility === "private" && filters.visibility !== "private" && filters.mineUserId !== room.hostId) {
          const invited = filters.mineUserId
            ? this.invites.some((inv) => inv.roomId === room.id && inv.userId === filters.mineUserId && inv.status !== "declined")
            : false;
          if (!invited) return false;
        }
        if (filters.game && room.game !== filters.game) return false;
        if (filters.free && room.entryFee !== 0) return false;
        if (filters.wagered && room.entryFee === 0) return false;
        if (filters.minBuyIn != null && room.entryFee < filters.minBuyIn) return false;
        if (filters.maxBuyIn != null && room.entryFee > filters.maxBuyIn) return false;
        if (filters.entry != null && room.entryFee !== filters.entry) return false;
        if (filters.ruleset && room.ruleset !== filters.ruleset) return false;
        if (filters.playerCount && room.maxPlayers !== filters.playerCount) return false;
        if (filters.spectators != null && room.allowSpectators !== filters.spectators) return false;
        if (filters.q && !room.name.toLowerCase().includes(filters.q.toLowerCase())) return false;
        if (
          filters.rating != null &&
          ((room.ratingMin != null && filters.rating < room.ratingMin) ||
            (room.ratingMax != null && filters.rating > room.ratingMax))
        ) {
          return false;
        }
        if (filters.available) {
          if (room.status !== "open") return false;
          const seated = this.seatRows.filter((seat) => seat.roomId === room.id && seat.leftAt == null).length;
          if (seated >= room.maxPlayers) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((room) => structuredClone(room));
  }

  async expiredOpenRooms(now: number): Promise<RoomRow[]> {
    return [...this.rooms.values()]
      .filter((room) => (room.status === "open" || room.status === "forming") && room.expiresAt <= now)
      .map((room) => structuredClone(room));
  }

  async seats(roomId: string): Promise<SeatRow[]> {
    return this.seatRows
      .filter((seat) => seat.roomId === roomId && seat.leftAt == null)
      .sort((a, b) => a.seat - b.seat)
      .map((seat) => structuredClone(seat));
  }

  async takeSeat(seat: SeatRow): Promise<{ ok: true; seat: number } | { ok: false; reason: "full" | "seated" | "closed" }> {
    const room = this.rooms.get(seat.roomId);
    if (!room || room.status !== "open") return { ok: false, reason: "closed" };
    if (this.seatRows.some((row) => row.roomId === seat.roomId && row.userId === seat.userId && row.leftAt == null)) {
      return { ok: false, reason: "seated" };
    }
    const taken = new Set(this.seatRows.filter((row) => row.roomId === seat.roomId && row.leftAt == null).map((row) => row.seat));
    if (taken.size >= room.maxPlayers) return { ok: false, reason: "full" };
    let seatNo = seat.seat >= 0 && seat.seat < room.maxPlayers && !taken.has(seat.seat) ? seat.seat : 0;
    while (taken.has(seatNo)) seatNo += 1;
    const prevIdx = this.seatRows.findIndex((row) => row.roomId === seat.roomId && row.userId === seat.userId);
    const placed = { ...structuredClone(seat), seat: seatNo, leftAt: null };
    if (prevIdx >= 0) this.seatRows[prevIdx] = placed;
    else this.seatRows.push(placed);
    return { ok: true, seat: seatNo };
  }

  async saveSeat(seat: SeatRow): Promise<void> {
    const index = this.seatRows.findIndex((row) => row.roomId === seat.roomId && row.userId === seat.userId);
    if (index >= 0) this.seatRows[index] = structuredClone(seat);
  }

  async invite(roomId: string, userId: string): Promise<InviteRow | null> {
    const row = this.invites.find((item) => item.roomId === roomId && item.userId === userId);
    return row ? structuredClone(row) : null;
  }

  async invitesForUser(userId: string): Promise<InviteRow[]> {
    return this.invites
      .filter((item) => item.userId === userId && item.status === "pending")
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => structuredClone(row));
  }

  async saveInvite(row: InviteRow): Promise<void> {
    const index = this.invites.findIndex((item) => item.roomId === row.roomId && item.userId === row.userId);
    if (index >= 0) this.invites[index] = structuredClone(row);
    else this.invites.push(structuredClone(row));
  }

  async match(id: string): Promise<MatchRow | null> {
    const row = this.matches.get(id);
    return row ? structuredClone(row) : null;
  }

  async insertMatch(row: MatchRow): Promise<void> {
    this.matches.set(row.id, structuredClone(row));
  }

  async commitMatch(
    id: string,
    expectedVersion: number,
    next: MatchRow,
    event: EventRow | null,
  ): Promise<CommitResult | { ok: false; reason: "version_conflict" | "duplicate_action" | "not_found" | "terminal" }> {
    const current = this.matches.get(id);
    if (!current) return { ok: false, reason: "not_found" };
    if (current.status !== "active" && next.status === "active") return { ok: false, reason: "terminal" };
    if (event && this.events.some((item) => item.matchId === id && item.clientActionId === event.clientActionId)) {
      return { ok: false, reason: "duplicate_action" };
    }
    if (current.version !== expectedVersion) return { ok: false, reason: "version_conflict" };
    this.matches.set(id, structuredClone(next));
    if (event) this.events.push(structuredClone(event));
    return { ok: true, version: next.version };
  }

  async players(matchId: string): Promise<PlayerRow[]> {
    return this.playerRows
      .filter((row) => row.matchId === matchId)
      .sort((a, b) => a.seat - b.seat)
      .map((row) => structuredClone(row));
  }

  async insertPlayers(rows: PlayerRow[]): Promise<void> {
    this.playerRows.push(...rows.map((row) => structuredClone(row)));
  }

  async savePlayer(row: PlayerRow): Promise<void> {
    const index = this.playerRows.findIndex((item) => item.matchId === row.matchId && item.userId === row.userId);
    if (index >= 0) this.playerRows[index] = structuredClone(row);
  }

  async spectators(matchId: string): Promise<SpectatorRow[]> {
    return this.spectatorRows.filter((row) => row.matchId === matchId).map((row) => structuredClone(row));
  }

  async joinSpectator(row: SpectatorRow): Promise<void> {
    const idx = this.spectatorRows.findIndex((item) => item.matchId === row.matchId && item.userId === row.userId);
    if (idx >= 0) this.spectatorRows[idx].lastSeenAt = row.lastSeenAt;
    else this.spectatorRows.push(structuredClone(row));
  }

  async insertEntry(row: EntryRow): Promise<EntryRow> {
    const open = this.entries.find(
      (item) =>
        item.userId === row.userId &&
        item.sourceType === row.sourceType &&
        item.sourceId === row.sourceId &&
        ["pending", "held", "free", "in_match"].includes(item.status),
    );
    if (open) throw new StoreConflictError();
    this.entries.push(structuredClone(row));
    return structuredClone(row);
  }

  async entryById(id: string): Promise<EntryRow | null> {
    const row = this.entries.find((item) => item.id === id);
    return row ? structuredClone(row) : null;
  }

  async openEntry(userId: string, sourceType: EntryRow["sourceType"], sourceId: string): Promise<EntryRow | null> {
    const row = this.entries.find(
      (item) =>
        item.userId === userId &&
        item.sourceType === sourceType &&
        item.sourceId === sourceId &&
        ["pending", "held", "free", "in_match"].includes(item.status),
    );
    return row ? structuredClone(row) : null;
  }

  async entriesForSource(sourceType: EntryRow["sourceType"], sourceId: string): Promise<EntryRow[]> {
    return this.entries.filter((item) => item.sourceType === sourceType && item.sourceId === sourceId).map((item) => structuredClone(item));
  }

  async entriesForMatch(matchId: string): Promise<EntryRow[]> {
    return this.entries.filter((item) => item.matchId === matchId).map((item) => structuredClone(item));
  }

  async heldEntries(): Promise<EntryRow[]> {
    return this.entries.filter((item) => item.status === "held" || item.status === "in_match").map((item) => structuredClone(item));
  }

  async saveEntry(row: EntryRow): Promise<void> {
    const index = this.entries.findIndex((item) => item.id === row.id);
    if (index >= 0) this.entries[index] = structuredClone(row);
  }

  async insertTournament(row: BoardTournamentRow): Promise<void> {
    if (this.tournaments.has(row.id)) throw new StoreConflictError();
    this.tournaments.set(row.id, structuredClone(row));
  }

  async tournament(id: string): Promise<BoardTournamentRow | null> {
    const row = this.tournaments.get(id);
    return row ? structuredClone(row) : null;
  }

  async listTournaments(): Promise<BoardTournamentRow[]> {
    return [...this.tournaments.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => structuredClone(row));
  }

  async saveTournament(row: BoardTournamentRow): Promise<void> {
    this.tournaments.set(row.id, structuredClone(row));
  }

  async claimTournamentStatus(
    id: string,
    from: BoardTournamentRow["status"],
    to: BoardTournamentRow["status"],
  ): Promise<boolean> {
    const row = this.tournaments.get(id);
    if (!row || row.status !== from) return false;
    row.status = to;
    return true;
  }

  async registerTournamentEntry(
    row: BoardTournamentEntryRow,
    accessCode?: string | null,
  ): Promise<{ ok: boolean; reason?: "closed" | "full" | "duplicate" | "code" }> {
    const tournament = this.tournaments.get(row.tournamentId);
    if (!tournament || tournament.status !== "registration") return { ok: false, reason: "closed" };
    if (tournament.visibility === "private" && accessCode?.toUpperCase() !== tournament.accessCode) return { ok: false, reason: "code" };
    if (this.tournamentEntriesRows.some((entry) => entry.tournamentId === row.tournamentId && entry.userId === row.userId)) {
      return { ok: false, reason: "duplicate" };
    }
    const activeEntries = this.tournamentEntriesRows.filter((entry) =>
      entry.tournamentId === row.tournamentId && entry.status !== "withdrawn");
    if (activeEntries.length >= tournament.maxEntrants) return { ok: false, reason: "full" };
    const nextSeed = Math.max(0, ...this.tournamentEntriesRows
      .filter((entry) => entry.tournamentId === row.tournamentId)
      .map((entry) => entry.seed)) + 1;
    this.tournamentEntriesRows.push(structuredClone({ ...row, seed: nextSeed }));
    return { ok: true };
  }

  async tournamentEntry(tournamentId: string, userId: string): Promise<BoardTournamentEntryRow | null> {
    const row = this.tournamentEntriesRows.find((entry) => entry.tournamentId === tournamentId && entry.userId === userId);
    return row ? structuredClone(row) : null;
  }

  async tournamentEntries(tournamentId: string): Promise<BoardTournamentEntryRow[]> {
    return this.tournamentEntriesRows
      .filter((row) => row.tournamentId === tournamentId)
      .sort((a, b) => a.seed - b.seed)
      .map((row) => structuredClone(row));
  }

  async saveTournamentEntry(row: BoardTournamentEntryRow): Promise<void> {
    const index = this.tournamentEntriesRows.findIndex((entry) => entry.id === row.id);
    if (index >= 0) this.tournamentEntriesRows[index] = structuredClone(row);
    else this.tournamentEntriesRows.push(structuredClone(row));
  }

  async insertTournamentMatches(rows: BoardTournamentMatchRow[]): Promise<void> {
    const ids = new Set(this.tournamentMatchesRows.map((row) => row.id));
    if (rows.some((row) => ids.has(row.id))) throw new StoreConflictError();
    this.tournamentMatchesRows.push(...rows.map((row) => structuredClone(row)));
  }

  async tournamentMatches(tournamentId: string): Promise<BoardTournamentMatchRow[]> {
    return this.tournamentMatchesRows
      .filter((row) => row.tournamentId === tournamentId)
      .sort((a, b) => a.roundNumber - b.roundNumber || a.matchNumber - b.matchNumber)
      .map((row) => structuredClone(row));
  }

  async tournamentMatch(id: string): Promise<BoardTournamentMatchRow | null> {
    const row = this.tournamentMatchesRows.find((entry) => entry.id === id);
    return row ? structuredClone(row) : null;
  }

  async tournamentMatchByBoardMatch(boardMatchId: string): Promise<BoardTournamentMatchRow | null> {
    const row = this.tournamentMatchesRows.find((entry) => entry.boardMatchId === boardMatchId);
    return row ? structuredClone(row) : null;
  }

  async saveTournamentMatch(row: BoardTournamentMatchRow): Promise<void> {
    const index = this.tournamentMatchesRows.findIndex((entry) => entry.id === row.id);
    if (index >= 0) this.tournamentMatchesRows[index] = structuredClone(row);
    else this.tournamentMatchesRows.push(structuredClone(row));
  }

  async claimTournamentMatchStatus(
    id: string,
    from: BoardTournamentMatchRow["status"],
    to: BoardTournamentMatchRow["status"],
  ): Promise<boolean> {
    const row = this.tournamentMatchesRows.find((entry) => entry.id === id);
    if (!row || row.status !== from) return false;
    row.status = to;
    return true;
  }

  async completeTournamentMatchIfLive(
    id: string,
    winnerUserId: string,
    loserUserId: string,
    completedAt: number,
  ): Promise<BoardTournamentMatchRow | null> {
    const row = this.tournamentMatchesRows.find((entry) => entry.id === id && entry.status === "live");
    if (!row) return null;
    row.status = "completed";
    row.winnerUserId = winnerUserId;
    row.loserUserId = loserUserId;
    row.completedAt = completedAt;
    row.progressionAdvanced = false;
    return structuredClone(row);
  }

  async setTournamentMatchSlot(id: string, slot: 1 | 2, userId: string | null): Promise<boolean> {
    const row = this.tournamentMatchesRows.find((entry) => entry.id === id);
    if (!row) return false;
    const ready = slot === 1 ? row.slotOneReady : row.slotTwoReady;
    const existing = slot === 1 ? row.slotOneUserId : row.slotTwoUserId;
    if (ready) return existing === userId;
    if (slot === 1) {
      row.slotOneUserId = userId;
      row.slotOneReady = true;
    } else {
      row.slotTwoUserId = userId;
      row.slotTwoReady = true;
    }
    return true;
  }

  async putLedger(row: LedgerRefRow): Promise<{ row: LedgerRefRow; inserted: boolean }> {
    const existing = this.ledger.find((item) => item.idempotencyKey === row.idempotencyKey);
    if (existing) {
      if (row.status !== "pending" && existing.status !== "posted") {
        existing.status = row.status;
        existing.txnId = row.txnId ?? existing.txnId;
      }
      return { row: structuredClone(existing), inserted: false };
    }
    this.ledger.push(structuredClone(row));
    return { row: structuredClone(row), inserted: true };
  }

  async ledgerForMatch(matchId: string): Promise<LedgerRefRow[]> {
    return this.ledger.filter((item) => item.scopeType === "match" && item.scopeId === matchId).map((item) => structuredClone(item));
  }

  async recentLedgerRefs(limit = 50): Promise<LedgerRefRow[]> {
    return this.ledger
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
      .map((item) => structuredClone(item));
  }

  async insertTicket(row: TicketRow): Promise<void> {
    if (this.tickets.some((item) => item.userId === row.userId && item.status === "queued")) throw new StoreConflictError();
    this.tickets.push(structuredClone(row));
  }

  async ticketById(id: string): Promise<TicketRow | null> {
    const row = this.tickets.find((item) => item.id === id);
    return row ? structuredClone(row) : null;
  }

  async activeTicket(userId: string): Promise<TicketRow | null> {
    const row = this.tickets.find((item) => item.userId === userId && item.status === "queued");
    return row ? structuredClone(row) : null;
  }

  async cancelQueuedTicket(ticketId: string, userId: string): Promise<TicketRow | null> {
    const ticket = this.tickets.find((item) => item.id === ticketId && item.userId === userId && item.status === "queued");
    if (!ticket) return null;
    ticket.status = "cancelled";
    return structuredClone(ticket);
  }

  async queuedInBucket(bucketKey: string): Promise<TicketRow[]> {
    return this.tickets
      .filter((item) => item.bucketKey === bucketKey && item.status === "queued")
      .sort((a, b) => a.enqueuedAt - b.enqueuedAt)
      .map((item) => structuredClone(item));
  }

  async claimQueue(bucketKey: string, count: number, matchId: string, now: number): Promise<TicketRow[]> {
    const candidates = this.tickets
      .filter((item) => item.bucketKey === bucketKey && item.status === "queued" && item.expiresAt > now)
      .sort((a, b) => a.enqueuedAt - b.enqueuedAt);
    const picked: TicketRow[] = [];
    for (const ticket of candidates) {
      const fits = picked.every((other) => ratingFits(ticket, other) && ratingFits(other, ticket));
      if (!fits) continue;
      picked.push(ticket);
      if (picked.length === count) break;
    }
    if (picked.length < count) return [];
    for (const ticket of picked) {
      ticket.status = "matched";
      ticket.matchId = matchId;
    }
    return picked.map((row) => structuredClone(row));
  }

  async expiredQueueTickets(now: number): Promise<TicketRow[]> {
    return this.tickets.filter((item) => item.status === "queued" && item.expiresAt <= now).map((row) => structuredClone(row));
  }

  async saveTicket(row: TicketRow): Promise<void> {
    const index = this.tickets.findIndex((item) => item.id === row.id);
    if (index >= 0) this.tickets[index] = structuredClone(row);
  }

  async insertHistory(rows: HistoryRow[]): Promise<number> {
    let inserted = 0;
    for (const row of rows) {
      if (this.historyRows.some((item) => item.userId === row.userId && item.matchId === row.matchId)) continue;
      this.historyRows.push(structuredClone(row));
      inserted += 1;
    }
    return inserted;
  }

  async history(game: GameId, ruleset: string | null, since: number): Promise<HistoryRow[]> {
    return this.historyRows
      .filter((row) => row.game === game && (ruleset == null || row.ruleset === ruleset) && row.finishedAt >= since)
      .map((row) => structuredClone(row));
  }

  async historyForUser(userId: string, game: GameId): Promise<HistoryRow[]> {
    return this.historyRows
      .filter((row) => row.userId === userId && row.game === game)
      .sort((a, b) => b.finishedAt - a.finishedAt)
      .map((row) => structuredClone(row));
  }

  async stats(userId: string, game: GameId, ruleset: string): Promise<StatsRow | null> {
    const row = this.statRows.find((item) => item.userId === userId && item.game === game && item.ruleset === ruleset);
    return row ? structuredClone(row) : null;
  }

  async saveStats(row: StatsRow): Promise<void> {
    const index = this.statRows.findIndex(
      (item) => item.userId === row.userId && item.game === row.game && item.ruleset === row.ruleset,
    );
    if (index >= 0) this.statRows[index] = structuredClone(row);
    else this.statRows.push(structuredClone(row));
  }

  async listStats(game: GameId, ruleset: string | null): Promise<StatsRow[]> {
    return this.statRows.filter((row) => row.game === game && (ruleset == null || row.ruleset === ruleset)).map((row) => structuredClone(row));
  }

  async insertSocial(row: SocialRow): Promise<void> {
    this.social.push(structuredClone(row));
  }

  async socialSince(userId: string, since: number): Promise<SocialRow[]> {
    return this.social.filter((row) => row.userId === userId && row.createdAt >= since);
  }

  async socialForMatch(matchId: string): Promise<SocialRow[]> {
    return this.social
      .filter((row) => row.matchId === matchId)
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(-80)
      .map((row) => structuredClone(row));
  }

  async insertDispute(row: DisputeRow): Promise<void> {
    this.disputes.push(structuredClone(row));
  }

  async saveDispute(row: DisputeRow): Promise<void> {
    const idx = this.disputes.findIndex((item) => item.id === row.id);
    if (idx >= 0) this.disputes[idx] = structuredClone(row);
  }

  async listDisputes(game?: GameId): Promise<DisputeRow[]> {
    return this.disputes
      .filter((row) => !game || row.game === game)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((row) => structuredClone(row));
  }

  async suspension(userId: string, game: GameId): Promise<SuspensionRow | null> {
    const row = this.suspensions.find((item) => item.userId === userId && item.game === game);
    return row ? structuredClone(row) : null;
  }

  async saveSuspension(row: SuspensionRow): Promise<void> {
    const index = this.suspensions.findIndex((item) => item.userId === row.userId && item.game === row.game);
    if (index >= 0) this.suspensions[index] = structuredClone(row);
    else this.suspensions.push(structuredClone(row));
  }

  async deleteSuspension(userId: string, game: GameId): Promise<void> {
    this.suspensions = this.suspensions.filter((item) => !(item.userId === userId && item.game === game));
  }

  async listSuspensions(game?: GameId): Promise<SuspensionRow[]> {
    return this.suspensions.filter((row) => !game || row.game === game).map((row) => structuredClone(row));
  }

  async liveMatches(game?: GameId): Promise<MatchRow[]> {
    return [...this.matches.values()]
      .filter((row) => row.status === "active" && (!game || row.game === game))
      .map((row) => structuredClone(row));
  }

  async pendingSettlementMatches(): Promise<MatchRow[]> {
    return [...this.matches.values()]
      .filter((row) => row.status === "completed" && row.settlementStatus === "pending")
      .map((row) => structuredClone(row));
  }

  async completedMatches(game?: GameId, limit = 30): Promise<MatchRow[]> {
    return [...this.matches.values()]
      .filter((row) => (row.status === "completed" || row.status === "cancelled") && (!game || row.game === game))
      .sort((a, b) => (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt))
      .slice(0, limit)
      .map((row) => structuredClone(row));
  }
}
