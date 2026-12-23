import type { RulesetId } from "@/lib/games/ludo/types";
import { defaultLudoSettings } from "./settings";
import {
  DuplicateKeyError,
  SeatConflictError,
  type CommitInput,
  type CommitResult,
  type DirectoryUser,
  type HistoryRecord,
  type LedgerRef,
  type LudoSettings,
  type LudoStore,
  type MatchListFilter,
  type MatchPlayerRecord,
  type MatchRecord,
  type OwnershipRecord,
  type PurchaseRecord,
  type QueueTicket,
  type RoomInviteRecord,
  type RoomRecord,
  type RoomSeatRecord,
  type RoomStatus,
  type StatsRecord,
  type Suspension,
  type ThemeRecord,
  type TournamentEntryRecord,
  type TournamentRecord,
  type TournamentStatus,
  type TournamentTableRecord,
} from "./types";

const clone = <T>(v: T): T => structuredClone(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_THEMES: ThemeRecord[] = [
  ["classic", "Classic", 0, null, true, 10],
  ["wooden", "Wooden", 0, null, true, 20],
  ["african_heritage", "African Heritage", 0, null, true, 30],
  ["marble", "Marble", 60, 12, false, 40],
  ["royal_gold", "Royal Gold", 120, 25, false, 50],
  ["neon", "Neon", 90, 18, false, 60],
  ["luxury", "Luxury", 150, 30, false, 70],
  ["seasonal", "Seasonal: Detty December", 80, 16, false, 80],
].map(([id, name, price, rental, free, order]) => ({
  id: id as string,
  name: name as string,
  description: "",
  kind: "board" as const,
  priceTrc: price as number,
  rentalPriceTrc: rental as number | null,
  isFreeStarter: free as boolean,
  isActive: true,
  sortOrder: order as number,
  seasonTag: id === "seasonal" ? "detty-december" : null,
  bundleItems: [],
  palette: {},
}));

/**
 * In-memory Ludo store. It reproduces the database's atomicity rules (CAS commit, unique action ids,
 * one active ticket per user, unique idempotency keys, ruleset-partitioned queue claims) so the services
 * can be tested for concurrency and idempotency without a database. Used for tests and rehearsal.
 */
export class InMemoryLudoStore implements LudoStore {
  settings: LudoSettings = defaultLudoSettings();
  audit: Array<{ id: number; changedBy: string | null; changedAtMs: number; before: unknown; after: unknown }> = [];
  users = new Map<string, DirectoryUser>();
  suspensions = new Map<string, Suspension>();
  matches = new Map<string, MatchRecord>();
  players = new Map<string, MatchPlayerRecord[]>();
  events = new Map<string, Array<{ seq: number; type: string; actorUserId: string | null; clientActionId: string | null; payload: Record<string, unknown>; createdAtMs: number }>>();
  tickets = new Map<string, QueueTicket>();
  rooms = new Map<string, RoomRecord>();
  seats: RoomSeatRecord[] = [];
  invites = new Map<string, RoomInviteRecord>();
  tournaments = new Map<string, TournamentRecord>();
  entries: TournamentEntryRecord[] = [];
  tables = new Map<string, TournamentTableRecord>();
  refs = new Map<string, LedgerRef>();
  themes = new Map<string, ThemeRecord>(DEFAULT_THEMES.map((t) => [t.id, t]));
  ownership: OwnershipRecord[] = [];
  purchases = new Map<string, PurchaseRecord>();
  equipped = new Map<string, Record<string, string>>();
  stats = new Map<string, StatsRecord>();
  history: HistoryRecord[] = [];
  now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  addUser(u: DirectoryUser): void {
    this.users.set(u.id, u);
  }

  // settings -------------------------------------------------------------------
  async getSettings() {
    return clone(this.settings);
  }
  async updateSettings(patch: Partial<LudoSettings>, updatedBy: string) {
    const before = clone(this.settings);
    this.settings = { ...this.settings, ...clone(patch), updatedBy, updatedAtMs: this.now() };
    this.audit.push({ id: this.audit.length + 1, changedBy: updatedBy, changedAtMs: this.now(), before, after: clone(this.settings) });
    return clone(this.settings);
  }
  async listSettingsAudit(limit: number) {
    return clone(this.audit.slice(-limit).reverse());
  }

  // identity -------------------------------------------------------------------
  async resolveUsers(identifiers: string[]) {
    const out: DirectoryUser[] = [];
    for (const raw of identifiers) {
      const id = raw.trim();
      const found = [...this.users.values()].find(
        (u) => (UUID.test(id) && u.id === id.toLowerCase()) || u.username.toLowerCase() === id.toLowerCase()
      );
      if (found && !out.some((o) => o.id === found.id)) out.push(clone(found));
    }
    return out;
  }
  async getUser(id: string) {
    const u = this.users.get(id);
    return u ? clone(u) : null;
  }
  async getSuspension(userId: string) {
    const s = this.suspensions.get(userId);
    if (!s) return null;
    if (s.untilAtMs !== null && s.untilAtMs <= this.now()) return null;
    return clone(s);
  }
  async setSuspension(s: Suspension) {
    this.suspensions.set(s.userId, clone(s));
  }
  async clearSuspension(userId: string) {
    this.suspensions.delete(userId);
  }

  // matches --------------------------------------------------------------------
  async insertMatch(match: MatchRecord, players: MatchPlayerRecord[]) {
    if (this.matches.has(match.id)) throw new DuplicateKeyError("match exists");
    this.matches.set(match.id, clone(match));
    this.players.set(match.id, clone(players));
    this.events.set(match.id, []);
  }
  async getMatch(id: string) {
    const m = this.matches.get(id);
    return m ? clone(m) : null;
  }
  async getPlayers(matchId: string) {
    return clone(this.players.get(matchId) ?? []).sort((a, b) => a.seat - b.seat);
  }
  async updatePlayer(matchId: string, seat: number, patch: Partial<MatchPlayerRecord>) {
    const p = (this.players.get(matchId) ?? []).find((x) => x.seat === seat);
    if (p) Object.assign(p, clone(patch));
  }
  async commitMatch(input: CommitInput): Promise<CommitResult> {
    const m = this.matches.get(input.matchId);
    if (!m) return { ok: false, reason: "not_found" };
    if (m.stateVersion !== input.expectedVersion) return { ok: false, reason: "version_conflict" };
    if (["completed", "cancelled", "abandoned"].includes(m.status) && input.status !== m.status) return { ok: false, reason: "terminal" };
    const log = this.events.get(input.matchId)!;
    for (const e of input.events) {
      if (log.some((x) => x.seq === e.seq) || (e.clientActionId && log.some((x) => x.clientActionId === e.clientActionId))) {
        return { ok: false, reason: "duplicate_action" };
      }
    }
    for (const e of input.events) {
      log.push({
        seq: e.seq,
        type: e.type,
        actorUserId: e.actorUserId ?? null,
        clientActionId: e.clientActionId ?? null,
        payload: clone(e.payload ?? {}),
        createdAtMs: this.now(),
      });
    }
    m.state = clone(input.state);
    m.stateVersion += 1;
    m.status = input.status;
    m.turnDeadlineAtMs = input.turnDeadlineAtMs;
    if (input.winnerUserId) m.winnerUserId = input.winnerUserId;
    if (input.winnerColor !== undefined && input.winnerColor !== null) m.winnerColor = input.winnerColor;
    if (input.result) m.result = clone(input.result);
    if (input.status === "live" && m.startedAtMs === null) m.startedAtMs = this.now();
    if (["completed", "cancelled", "abandoned"].includes(input.status) && m.completedAtMs === null) m.completedAtMs = this.now();
    m.updatedAtMs = this.now();
    return { ok: true, version: m.stateVersion };
  }
  async listMatches(f: MatchListFilter) {
    const statuses = f.status ? (Array.isArray(f.status) ? f.status : [f.status]) : null;
    let rows = [...this.matches.values()].filter(
      (m) =>
        (!statuses || statuses.includes(m.status)) &&
        (!f.roomId || m.roomId === f.roomId) &&
        (!f.tournamentId || m.tournamentId === f.tournamentId) &&
        (!f.kind || m.kind === f.kind) &&
        (!f.userId || (this.players.get(m.id) ?? []).some((p) => p.userId === f.userId))
    );
    rows = rows.sort((a, b) => b.updatedAtMs - a.updatedAtMs).slice(0, f.limit ?? 50);
    return clone(rows);
  }
  async listDueMatches(nowMs: number, limit: number) {
    const rows = [...this.matches.values()].filter((m) => m.status === "live" && m.turnDeadlineAtMs !== null && m.turnDeadlineAtMs <= nowMs);
    return clone(rows.slice(0, limit));
  }
  async findActiveMatchForUser(userId: string) {
    const m = [...this.matches.values()].find(
      (x) => ["waiting", "live"].includes(x.status) && (this.players.get(x.id) ?? []).some((p) => p.userId === userId && !p.forfeited)
    );
    return m ? clone(m) : null;
  }
  async listEvents(matchId: string) {
    return clone(this.events.get(matchId) ?? []).map((e) => ({
      seq: e.seq,
      type: e.type,
      actorUserId: e.actorUserId,
      payload: e.payload,
      createdAtMs: e.createdAtMs,
    }));
  }

  // queue ----------------------------------------------------------------------
  async insertTicket(t: QueueTicket) {
    const existing = [...this.tickets.values()].find((x) => x.userId === t.userId && x.status === "queued");
    if (existing) return { ticket: clone(existing), inserted: false };
    this.tickets.set(t.id, clone(t));
    return { ticket: clone(t), inserted: true };
  }
  async getActiveTicket(userId: string) {
    const t = [...this.tickets.values()].find((x) => x.userId === userId && x.status === "queued");
    return t ? clone(t) : null;
  }
  async getTicket(id: string) {
    const t = this.tickets.get(id);
    return t ? clone(t) : null;
  }
  async updateTicket(id: string, patch: Partial<QueueTicket>) {
    const t = this.tickets.get(id);
    if (t) Object.assign(t, clone(patch));
  }
  async expireTickets(nowMs: number) {
    let n = 0;
    for (const t of this.tickets.values()) {
      if (t.status === "queued" && t.expiresAtMs <= nowMs) {
        t.status = "expired";
        n += 1;
      }
    }
    return n;
  }
  async claimQueue(rulesetId: RulesetId, version: string, count: number, matchId: string, nowMs: number) {
    const bucket = [...this.tickets.values()]
      .filter(
        (t) =>
          t.status === "queued" &&
          t.expiresAtMs > nowMs &&
          t.rulesetId === rulesetId &&
          t.rulesetVersion === version &&
          t.playerCount === count
      )
      .sort((a, b) => a.enqueuedAtMs - b.enqueuedAtMs);
    if (bucket.length < count) return [];
    const picked = bucket.slice(0, count);
    for (const t of picked) {
      t.status = "matched";
      t.matchId = matchId;
    }
    return picked.map((t) => t.userId);
  }
  async countQueue() {
    const buckets = new Map<string, { rulesetId: string; rulesetVersion: string; playerCount: number; queued: number }>();
    for (const t of this.tickets.values()) {
      if (t.status !== "queued") continue;
      const k = `${t.rulesetId}|${t.rulesetVersion}|${t.playerCount}`;
      const b = buckets.get(k) ?? { rulesetId: t.rulesetId, rulesetVersion: t.rulesetVersion, playerCount: t.playerCount, queued: 0 };
      b.queued += 1;
      buckets.set(k, b);
    }
    return [...buckets.values()];
  }

  // rooms ----------------------------------------------------------------------
  async insertRoom(r: RoomRecord) {
    if ([...this.rooms.values()].some((x) => x.code === r.code)) throw new DuplicateKeyError("room code exists");
    this.rooms.set(r.id, clone(r));
  }
  async getRoom(id: string) {
    const r = this.rooms.get(id);
    return r ? clone(r) : null;
  }
  async getRoomByCode(code: string) {
    const r = [...this.rooms.values()].find((x) => x.code === code);
    return r ? clone(r) : null;
  }
  async updateRoom(id: string, patch: Partial<RoomRecord>) {
    const r = this.rooms.get(id);
    if (!r) throw new Error("room not found");
    Object.assign(r, clone(patch));
    return clone(r);
  }
  async claimRoomStatus(id: string, from: RoomStatus, to: RoomStatus) {
    const r = this.rooms.get(id);
    if (!r || r.status !== from) return false;
    r.status = to;
    return true;
  }
  async listRooms(f: { status?: RoomStatus; userId?: string; limit?: number; expiredBeforeMs?: number }) {
    const memberRooms = f.userId
      ? new Set(this.seats.filter((s) => s.userId === f.userId && s.leftAtMs === null).map((s) => s.roomId))
      : null;
    const rows = [...this.rooms.values()]
      .filter(
        (r) =>
          (!f.status || r.status === f.status) &&
          (!f.expiredBeforeMs || r.expiresAtMs <= f.expiredBeforeMs) &&
          (!f.userId || r.hostUserId === f.userId || memberRooms!.has(r.id))
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, f.limit ?? 50);
    return clone(rows);
  }
  async listSeats(roomId: string) {
    return clone(this.seats.filter((s) => s.roomId === roomId && s.leftAtMs === null)).sort((a, b) => a.seat - b.seat);
  }
  async getSeat(roomId: string, userId: string) {
    const s = this.seats.find((x) => x.roomId === roomId && x.userId === userId);
    return s ? clone(s) : null;
  }
  async insertSeat(s: RoomSeatRecord) {
    if (this.seats.some((x) => x.roomId === s.roomId && x.seat === s.seat && x.leftAtMs === null)) {
      throw new SeatConflictError("seat taken");
    }
    const existing = this.seats.find((x) => x.roomId === s.roomId && x.userId === s.userId);
    if (existing) {
      if (existing.leftAtMs === null) throw new SeatConflictError("already seated");
      Object.assign(existing, clone(s));
      return;
    }
    this.seats.push(clone(s));
  }
  async updateSeat(roomId: string, userId: string, patch: Partial<RoomSeatRecord>) {
    const s = this.seats.find((x) => x.roomId === roomId && x.userId === userId);
    if (s) Object.assign(s, clone(patch));
  }
  async findActiveSeatForUser(userId: string) {
    for (const s of this.seats) {
      if (s.userId !== userId || s.leftAtMs !== null) continue;
      const r = this.rooms.get(s.roomId);
      if (r && (r.status === "lobby" || r.status === "in_progress")) return clone(s);
    }
    return null;
  }
  async upsertInvite(i: RoomInviteRecord) {
    const existing = [...this.invites.values()].find((x) => x.roomId === i.roomId && x.invitedUserId === i.invitedUserId);
    if (existing) {
      Object.assign(existing, { status: i.status, invitedBy: i.invitedBy, createdAtMs: i.createdAtMs, respondedAtMs: null });
      return clone(existing);
    }
    this.invites.set(i.id, clone(i));
    return clone(i);
  }
  async getInvite(roomId: string, invitedUserId: string) {
    const i = [...this.invites.values()].find((x) => x.roomId === roomId && x.invitedUserId === invitedUserId);
    return i ? clone(i) : null;
  }
  async listInvites(roomId: string) {
    return clone([...this.invites.values()].filter((i) => i.roomId === roomId));
  }
  async listInvitesForUser(userId: string) {
    return clone([...this.invites.values()].filter((i) => i.invitedUserId === userId && i.status === "pending"));
  }
  async updateInvite(id: string, patch: Partial<RoomInviteRecord>) {
    const i = this.invites.get(id);
    if (i) Object.assign(i, clone(patch));
  }

  // tournaments -----------------------------------------------------------------
  async insertTournament(t: TournamentRecord) {
    this.tournaments.set(t.id, clone(t));
  }
  async getTournament(id: string) {
    const t = this.tournaments.get(id);
    return t ? clone(t) : null;
  }
  async updateTournament(id: string, patch: Partial<TournamentRecord>) {
    const t = this.tournaments.get(id);
    if (!t) throw new Error("tournament not found");
    Object.assign(t, clone(patch));
    return clone(t);
  }
  async claimTournamentStatus(id: string, from: TournamentStatus, to: TournamentStatus) {
    const t = this.tournaments.get(id);
    if (!t || t.status !== from) return false;
    t.status = to;
    return true;
  }
  async listTournaments(f: { status?: TournamentStatus; userId?: string; limit?: number }) {
    const mine = f.userId
      ? new Set(this.entries.filter((e) => e.userId === f.userId && !["declined", "withdrawn"].includes(e.status)).map((e) => e.tournamentId))
      : null;
    const rows = [...this.tournaments.values()]
      .filter((t) => (!f.status || t.status === f.status) && (!f.userId || t.organiserUserId === f.userId || mine!.has(t.id)))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, f.limit ?? 50);
    return clone(rows);
  }
  async upsertEntry(e: TournamentEntryRecord) {
    if (e.slot !== null && this.entries.some((x) => x.tournamentId === e.tournamentId && x.slot === e.slot && x.userId !== e.userId)) {
      throw new SeatConflictError("slot taken");
    }
    const i = this.entries.findIndex((x) => x.tournamentId === e.tournamentId && x.userId === e.userId);
    if (i >= 0) this.entries[i] = clone(e);
    else this.entries.push(clone(e));
  }
  async getEntry(tournamentId: string, userId: string) {
    const e = this.entries.find((x) => x.tournamentId === tournamentId && x.userId === userId);
    return e ? clone(e) : null;
  }
  async listEntries(tournamentId: string) {
    return clone(this.entries.filter((e) => e.tournamentId === tournamentId));
  }
  async listEntriesForUser(userId: string) {
    return clone(this.entries.filter((e) => e.userId === userId));
  }
  async updateEntry(tournamentId: string, userId: string, patch: Partial<TournamentEntryRecord>) {
    const e = this.entries.find((x) => x.tournamentId === tournamentId && x.userId === userId);
    if (e) Object.assign(e, clone(patch));
  }
  async insertTables(tables: TournamentTableRecord[]) {
    for (const t of tables) {
      if ([...this.tables.values()].some((x) => x.tournamentId === t.tournamentId && x.roundNumber === t.roundNumber && x.tableNumber === t.tableNumber)) {
        throw new DuplicateKeyError("table exists");
      }
    }
    for (const t of tables) this.tables.set(t.id, clone(t));
  }
  async listTables(tournamentId: string) {
    return clone([...this.tables.values()].filter((t) => t.tournamentId === tournamentId)).sort(
      (a, b) => a.roundNumber - b.roundNumber || a.tableNumber - b.tableNumber
    );
  }
  async getTable(id: string) {
    const t = this.tables.get(id);
    return t ? clone(t) : null;
  }
  async getTableByMatch(matchId: string) {
    const t = [...this.tables.values()].find((x) => x.matchId === matchId);
    return t ? clone(t) : null;
  }
  async updateTable(id: string, patch: Partial<TournamentTableRecord>) {
    const t = this.tables.get(id);
    if (t) Object.assign(t, clone(patch));
  }
  async completeTableIfLive(id: string, patch: Pick<TournamentTableRecord, "winnerUserId" | "qualifierUserIds"> & Partial<Pick<TournamentTableRecord, "matchId">>) {
    const t = this.tables.get(id);
    if (!t || t.status !== "live") return false;
    Object.assign(t, clone(patch), { status: "completed" });
    return true;
  }
  async populatePendingTable(id: string, patch: Pick<TournamentTableRecord, "playerIds" | "seatsExpected" | "winnerUserId" | "qualifierUserIds" | "readyDeadlineAtMs" | "status">) {
    const t = this.tables.get(id);
    if (!t || t.status !== "pending") return false;
    Object.assign(t, clone(patch));
    return true;
  }
  async claimTableStatus(id: string, from: TournamentTableRecord["status"], to: TournamentTableRecord["status"]) {
    const t = this.tables.get(id);
    if (!t || t.status !== from) return false;
    t.status = to;
    return true;
  }

  // ledger ---------------------------------------------------------------------
  async insertRefIfAbsent(ref: LedgerRef) {
    const existing = this.refs.get(ref.idempotencyKey);
    if (existing) return { ref: clone(existing), inserted: false };
    const stored = { ...clone(ref), createdAtMs: this.now() };
    this.refs.set(ref.idempotencyKey, stored);
    return { ref: clone(stored), inserted: true };
  }
  async markRefPosted(key: string, txnId: string) {
    const r = this.refs.get(key);
    if (r) Object.assign(r, { status: "posted", txnId, error: null });
  }
  async markRefFailed(key: string, error: string) {
    const r = this.refs.get(key);
    if (r && r.status !== "posted") Object.assign(r, { status: "failed", error });
  }
  async listRefs(scopeType: LedgerRef["scopeType"], scopeId: string) {
    return clone([...this.refs.values()].filter((r) => r.scopeType === scopeType && r.scopeId === scopeId));
  }
  async listRecentRefs(limit: number) {
    return clone([...this.refs.values()].sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)).slice(0, limit));
  }

  // themes ---------------------------------------------------------------------
  async listThemes(activeOnly: boolean) {
    return clone([...this.themes.values()].filter((t) => !activeOnly || t.isActive)).sort((a, b) => a.sortOrder - b.sortOrder);
  }
  async getTheme(id: string) {
    const t = this.themes.get(id);
    return t ? clone(t) : null;
  }
  async upsertTheme(t: ThemeRecord) {
    this.themes.set(t.id, clone(t));
  }
  async listOwnership(userId: string) {
    return clone(this.ownership.filter((o) => o.userId === userId));
  }
  async upsertOwnership(o: OwnershipRecord) {
    const i = this.ownership.findIndex((x) => x.userId === o.userId && x.themeId === o.themeId);
    if (i >= 0) this.ownership[i] = clone(o);
    else this.ownership.push(clone(o));
  }
  async deleteOwnership(userId: string, themeId: string) {
    this.ownership = this.ownership.filter((o) => !(o.userId === userId && o.themeId === themeId));
  }
  async insertPurchaseIfAbsent(p: PurchaseRecord) {
    const existing = [...this.purchases.values()].find((x) => x.idempotencyKey === p.idempotencyKey);
    if (existing) return { purchase: clone(existing), inserted: false };
    this.purchases.set(p.id, clone(p));
    return { purchase: clone(p), inserted: true };
  }
  async updatePurchase(id: string, patch: Partial<PurchaseRecord>) {
    const p = this.purchases.get(id);
    if (p) Object.assign(p, clone(patch));
  }
  async listPurchases(f: { userId?: string; limit?: number }) {
    return clone(
      [...this.purchases.values()]
        .filter((p) => !f.userId || p.userId === f.userId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, f.limit ?? 100)
    );
  }
  async getEquipped(userId: string) {
    return clone(this.equipped.get(userId) ?? {});
  }
  async setEquipped(userId: string, slots: Record<string, string>) {
    this.equipped.set(userId, clone(slots));
  }

  // stats ----------------------------------------------------------------------
  private statsFor(userId: string): StatsRecord {
    let s = this.stats.get(userId);
    if (!s) {
      s = {
        userId, gamesPlayed: 0, wins: 0, losses: 0, forfeits: 0, classicPlayed: 0, classicWins: 0,
        naijaPlayed: 0, naijaWins: 0, captures: 0, tokensHome: 0, tournamentsPlayed: 0, tournamentsWon: 0,
      };
      this.stats.set(userId, s);
    }
    return s;
  }
  async bumpStats(i: { userId: string; rulesetId: RulesetId; won: boolean; forfeit: boolean; captures: number; tokensHome: number }) {
    const s = this.statsFor(i.userId);
    s.gamesPlayed += 1;
    s.wins += i.won ? 1 : 0;
    s.losses += i.won ? 0 : 1;
    s.forfeits += i.forfeit ? 1 : 0;
    if (i.rulesetId === "classic") {
      s.classicPlayed += 1;
      s.classicWins += i.won ? 1 : 0;
    } else {
      s.naijaPlayed += 1;
      s.naijaWins += i.won ? 1 : 0;
    }
    s.captures += Math.max(0, i.captures);
    s.tokensHome += Math.max(0, i.tokensHome);
  }
  async bumpTournamentStats(userId: string, won: boolean) {
    const s = this.statsFor(userId);
    s.tournamentsPlayed += 1;
    s.tournamentsWon += won ? 1 : 0;
  }
  async getStats(userId: string) {
    return clone(this.statsFor(userId));
  }
  async insertHistoryIfAbsent(h: HistoryRecord) {
    if (this.history.some((x) => x.userId === h.userId && x.matchId === h.matchId)) return false;
    this.history.push(clone(h));
    return true;
  }
  async listHistory(userId: string, limit: number) {
    return clone(this.history.filter((h) => h.userId === userId).sort((a, b) => b.finishedAtMs - a.finishedAtMs).slice(0, limit));
  }
}
