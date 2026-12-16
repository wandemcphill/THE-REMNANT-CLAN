import type { ArenaServerService } from "@/lib/arena/server-service";
import type { PropertyTycoonService, ServiceResult } from "./service";
import { PLAYERS_PER_TABLE, MAX_ENTRANTS, pickAdvancers, planRound, tournamentPrizeShares } from "./tournament";
import type { RoomRecord, RoomStore, SeatRecord, TournamentTableRecord } from "./types";

/**
 * Tournament orchestration on top of the existing trc_tournament_* tables:
 * entries = registration, stages = heats/final, fixtures = one row per table (bracket display),
 * and trc_property_tournament_tables = the multi-player table membership/result.
 * Real-value tournament prize pools are NOT handled here (they go through the existing
 * prize-funding desk); tournament tables are Friendly (no stake).
 */

export interface TycoonTournament {
  id: string;
  title: string;
  status: "registration" | "live" | "completed" | "cancelled";
  maxEntrants: number;
  createdBy: string;
  currentRound: number;
  finalRanking: string[] | null;
}

export interface TournamentView {
  id: string;
  name: string;
  status: TycoonTournament["status"];
  currentRound: number;
  entrants: number;
  maxEntrants: number;
  viewerRegistered: boolean;
  viewerRoomId: string | null;
  tables: {
    round: number;
    tableNumber: number;
    status: TournamentTableRecord["status"];
    isFinal: boolean;
    matchId: string | null;
    players: { name: string; advanced: boolean }[];
  }[];
  finalRanking: { name: string }[];
}

export interface TournamentEntry {
  tournamentId: string;
  userId: string;
  seed: number;
  status: "registered" | "active" | "eliminated" | "winner";
}

export interface TournamentStore {
  createTournament(t: TycoonTournament): Promise<TycoonTournament>;
  getTournament(id: string): Promise<TycoonTournament | null>;
  updateTournament(id: string, patch: Partial<TycoonTournament>): Promise<TycoonTournament>;
  listEntries(tournamentId: string): Promise<TournamentEntry[]>;
  addEntry(e: TournamentEntry): Promise<TournamentEntry>;
  updateEntry(tournamentId: string, userId: string, patch: Partial<TournamentEntry>): Promise<void>;
  listTables(tournamentId: string): Promise<TournamentTableRecord[]>;
  insertTable(t: TournamentTableRecord): Promise<TournamentTableRecord>;
  updateTable(id: string, patch: Partial<TournamentTableRecord>): Promise<void>;
  listLiveTournaments(): Promise<TycoonTournament[]>;
}

const fail = (status: number, code: string, message: string) => ({ ok: false as const, status, code, message });
const NO_SHOW_GRACE_MS = 3 * 60 * 1000;

export class TournamentService {
  constructor(
    private readonly deps: {
      store: TournamentStore;
      rooms: RoomStore;
      arena: ArenaServerService;
      tycoon: PropertyTycoonService;
      displayNameFor: (userId: string) => Promise<string>;
      now?: () => number;
      newId?: () => string;
    }
  ) {}

  private now() {
    return (this.deps.now ?? Date.now)();
  }
  private id() {
    return (this.deps.newId ?? (() => crypto.randomUUID()))();
  }

  async create(staffUserId: string, isStaff: boolean, input: { title: string; maxEntrants?: number }): Promise<ServiceResult<{ tournament: TycoonTournament }>> {
    if (!isStaff) return fail(403, "STAFF_ONLY", "Only staff can create tournaments.");
    const title = String(input.title ?? "").trim().slice(0, 120);
    if (title.length < 3) return fail(400, "BAD_TITLE", "Title is too short.");
    const max = Math.min(MAX_ENTRANTS, Math.max(2, Math.floor(Number(input.maxEntrants ?? MAX_ENTRANTS))));
    const tournament = await this.deps.store.createTournament({
      id: this.id(), title, status: "registration", maxEntrants: max, createdBy: staffUserId, currentRound: 0, finalRanking: null,
    });
    return { ok: true, tournament };
  }

  /** Secret-free bracket view shaped for the Godot tournament panel. Only the viewer's own table room id is exposed. */
  async view(viewerId: string | null, tournamentId: string): Promise<ServiceResult<{ tournament: TournamentView }>> {
    const t = await this.deps.store.getTournament(tournamentId);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    const [entries, tables] = await Promise.all([this.deps.store.listEntries(tournamentId), this.deps.store.listTables(tournamentId)]);
    const names = new Map<string, string>();
    const nameOf = async (id: string) => {
      if (!names.has(id)) names.set(id, ((await this.deps.displayNameFor(id)) || "Player").slice(0, 40));
      return names.get(id) as string;
    };
    const viewTables: TournamentView["tables"] = [];
    let viewerRoomId: string | null = null;
    for (const table of [...tables].sort((a, b) => a.roundNumber - b.roundNumber || a.tableNumber - b.tableNumber)) {
      const players: { name: string; advanced: boolean }[] = [];
      for (const pid of table.playerIds) players.push({ name: await nameOf(pid), advanced: table.advancedUserIds.includes(pid) });
      if (viewerId && table.playerIds.includes(viewerId) && table.status !== "completed" && table.roomId) viewerRoomId = table.roomId;
      viewTables.push({
        round: table.roundNumber,
        tableNumber: table.tableNumber,
        status: table.status,
        // The DB does not persist `isFinal`; a lone table in its round with at most one table's worth of players is the final.
        isFinal: Boolean(table.isFinal) || (tables.filter((x) => x.roundNumber === table.roundNumber).length === 1 && table.playerIds.length <= PLAYERS_PER_TABLE),
        matchId: table.arenaMatchId,
        players,
      });
    }
    const finalRanking: { name: string }[] = [];
    for (const uid of t.finalRanking ?? []) finalRanking.push({ name: await nameOf(uid) });
    return {
      ok: true,
      tournament: {
        id: t.id,
        name: t.title,
        status: t.status,
        currentRound: t.currentRound,
        entrants: entries.length,
        maxEntrants: t.maxEntrants,
        viewerRegistered: Boolean(viewerId && entries.some((e) => e.userId === viewerId)),
        viewerRoomId,
        tables: viewTables,
        finalRanking,
      },
    };
  }

  async register(userId: string, tournamentId: string): Promise<ServiceResult<{ entrants: number }>> {
    const t = await this.deps.store.getTournament(tournamentId);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    if (t.status !== "registration") return fail(409, "CLOSED", "Registration is closed.");
    const entries = await this.deps.store.listEntries(tournamentId);
    if (entries.some((e) => e.userId === userId)) return { ok: true, entrants: entries.length };
    if (entries.length >= t.maxEntrants) return fail(409, "FULL", `Tournament is full (${t.maxEntrants}).`);
    await this.deps.store.addEntry({ tournamentId, userId, seed: entries.length + 1, status: "registered" });
    return { ok: true, entrants: entries.length + 1 };
  }

  async start(staffUserId: string, isStaff: boolean, tournamentId: string): Promise<ServiceResult<{ round: number; tables: number }>> {
    if (!isStaff) return fail(403, "STAFF_ONLY", "Only staff can start tournaments.");
    const t = await this.deps.store.getTournament(tournamentId);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    if (t.status !== "registration") return fail(409, "NOT_REGISTRATION", "Tournament already started or closed.");
    const entries = await this.deps.store.listEntries(tournamentId);
    if (entries.length < 2) return fail(409, "NOT_ENOUGH", "Need at least 2 entrants.");
    const seeded = [...entries].sort((a, b) => a.seed - b.seed).map((e) => e.userId);
    for (const e of entries) await this.deps.store.updateEntry(tournamentId, e.userId, { status: "active" });
    await this.deps.store.updateTournament(tournamentId, { status: "live", currentRound: 1 });
    const tables = await this.openRound(tournamentId, seeded, 1);
    return { ok: true, round: 1, tables };
  }

  /** Creates a room per table with players pre-seated (invite-only, no stake). */
  private async openRound(tournamentId: string, seeded: string[], roundNumber: number): Promise<number> {
    const plan = planRound(seeded, roundNumber);
    const nowMs = this.now();
    for (const table of plan.tables) {
      const roomId = this.id();
      const host = table.playerIds[0];
      const room: RoomRecord = {
        id: roomId,
        code: Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "X"),
        hostUserId: host,
        visibility: "invite",
        mode: "FRIENDLY",
        objective: "TIMED_CHAMPIONSHIP",
        prizeStructure: "WINNER_TAKES_ALL",
        durationSec: roundNumber === 1 && !plan.isFinal ? 900 : 1200,
        turnTimerSec: 45,
        seasonIntervalSec: 120,
        entryTrc: 0,
        minPlayers: 2,
        maxPlayers: Math.max(2, table.playerIds.length),
        status: "lobby",
        matchId: null,
        tournamentId,
        invitedUserIds: table.playerIds,
        createdAtMs: nowMs,
        startedAtMs: null,
        expiresAtMs: nowMs + 60 * 60 * 1000,
        settledAtMs: null,
      };
      await this.deps.rooms.createRoom(room);
      let seat = 1;
      for (const userId of table.playerIds) {
        const rec: SeatRecord = {
          roomId, userId, seat: seat++, displayName: (await this.deps.displayNameFor(userId)).slice(0, 40) || "Player",
          ready: false, connected: false, forfeited: false, entryPosted: false, lastHeartbeatMs: nowMs,
          sessionTokenHash: null, sessionExpiresMs: null, joinedAtMs: nowMs, leftAtMs: null,
        };
        await this.deps.rooms.insertSeat(rec);
      }
      await this.deps.store.insertTable({
        id: this.id(), tournamentId, roundNumber, tableNumber: table.tableNumber, playerIds: table.playerIds,
        advancingCount: table.advancingCount, roomId, arenaMatchId: null, status: "pending", advancedUserIds: [], isFinal: plan.isFinal,
      });
    }
    return plan.tables.length;
  }

  /** Called from processDue: auto-start ready tables, apply no-show rules, advance finished rounds. */
  async tick(): Promise<{ started: number; walkovers: number; advanced: number; completed: number }> {
    let started = 0, walkovers = 0, advanced = 0, completed = 0;
    for (const t of await this.deps.store.listLiveTournaments()) {
      const tables = (await this.deps.store.listTables(t.id)).filter((x) => x.roundNumber === t.currentRound);
      for (const table of tables) {
        if (table.status === "completed" || !table.roomId) continue;
        const room = await this.deps.rooms.getRoom(table.roomId);
        if (!room) continue;
        if (room.status === "lobby") {
          const seats = await this.deps.rooms.listSeats(room.id);
          const allReady = seats.length >= 2 && seats.every((s) => s.ready);
          const graceOver = this.now() - room.createdAtMs >= NO_SHOW_GRACE_MS;
          if (!allReady && graceOver) {
            const present = seats.filter((s) => s.ready);
            for (const s of seats.filter((x) => !x.ready)) {
              await this.deps.rooms.updateSeat(room.id, s.userId, { leftAtMs: this.now() });
            }
            if (present.length < 2) {
              await this.deps.rooms.updateRoom(room.id, { status: "cancelled" });
              await this.deps.store.updateTable(table.id, { status: "completed", advancedUserIds: present.map((s) => s.userId) });
              walkovers += 1;
              continue;
            }
          }
          if (allReady || graceOver) {
            const live = await this.deps.rooms.listSeats(room.id);
            const host = live.find((s) => s.userId === room.hostUserId)?.userId ?? live[0]?.userId;
            if (host) {
              if (host !== room.hostUserId) await this.deps.rooms.updateRoom(room.id, { hostUserId: host });
              const res = await this.deps.tycoon.startRoom(host, room.id);
              if (res.ok) {
                started += 1;
                await this.deps.store.updateTable(table.id, { status: "live", arenaMatchId: res.matchId });
              }
            }
          }
        } else if (room.status === "in_progress" || room.status === "completed") {
          const record = room.matchId ? await this.deps.arena.getMatchRecord(room.matchId) : null;
          if (record?.engine.gameType === "property_tycoon" && record.engine.state.status === "COMPLETED" && record.engine.state.result) {
            const ranked = record.engine.state.result.standings.map((s) => s.playerId);
            const adv = pickAdvancers(ranked, table.advancingCount);
            await this.deps.store.updateTable(table.id, { status: "completed", advancedUserIds: adv });
          }
        }
      }
      const fresh = (await this.deps.store.listTables(t.id)).filter((x) => x.roundNumber === t.currentRound);
      if (fresh.length > 0 && fresh.every((x) => x.status === "completed")) {
        const result = await this.advance(t, fresh);
        advanced += result.advanced ? 1 : 0;
        completed += result.completed ? 1 : 0;
      }
    }
    return { started, walkovers, advanced, completed };
  }

  private async advance(t: TycoonTournament, tables: TournamentTableRecord[]): Promise<{ advanced: boolean; completed: boolean }> {
    const winners = tables.flatMap((x) => x.advancedUserIds);
    const isFinalRound = tables.length === 1 && tables[0].playerIds.length <= PLAYERS_PER_TABLE;
    const entries = await this.deps.store.listEntries(t.id);
    for (const e of entries) {
      if (!winners.includes(e.userId) && e.status === "active") {
        await this.deps.store.updateEntry(t.id, e.userId, { status: "eliminated" });
      }
    }
    if (isFinalRound || winners.length <= 1) {
      // The final table's full ranking decides placings (and the 55/30/15 shares via tournamentPrizeShares).
      const finalTable = tables[0];
      const room = finalTable.roomId ? await this.deps.rooms.getRoom(finalTable.roomId) : null;
      const record = room?.matchId ? await this.deps.arena.getMatchRecord(room.matchId) : null;
      const ranking =
        record?.engine.gameType === "property_tycoon" && record.engine.state.result
          ? record.engine.state.result.standings.map((s) => s.playerId)
          : winners;
      await this.deps.store.updateTournament(t.id, { status: "completed", finalRanking: ranking });
      if (ranking[0]) await this.deps.store.updateEntry(t.id, ranking[0], { status: "winner" });
      return { advanced: false, completed: true };
    }
    const seeded = entries.filter((e) => winners.includes(e.userId)).sort((a, b) => a.seed - b.seed).map((e) => e.userId);
    const next = t.currentRound + 1;
    await this.deps.store.updateTournament(t.id, { currentRound: next });
    await this.openRound(t.id, seeded, next);
    return { advanced: true, completed: false };
  }

  prizeShares(t: TycoonTournament) {
    return t.finalRanking ? tournamentPrizeShares(t.finalRanking) : [];
  }
}

/* ───────────────────────────── in-memory store ───────────────────────────── */

export class InMemoryTournamentStore implements TournamentStore {
  tournaments = new Map<string, TycoonTournament>();
  entries: TournamentEntry[] = [];
  tables = new Map<string, TournamentTableRecord>();
  async createTournament(t: TycoonTournament) { this.tournaments.set(t.id, { ...t }); return { ...t }; }
  async getTournament(id: string) { const t = this.tournaments.get(id); return t ? { ...t } : null; }
  async updateTournament(id: string, patch: Partial<TycoonTournament>) {
    const cur = this.tournaments.get(id); if (!cur) throw new Error("not found");
    const next = { ...cur, ...patch }; this.tournaments.set(id, next); return { ...next };
  }
  async listEntries(id: string) { return this.entries.filter((e) => e.tournamentId === id).map((e) => ({ ...e })); }
  async addEntry(e: TournamentEntry) { this.entries.push({ ...e }); return e; }
  async updateEntry(tid: string, uid: string, patch: Partial<TournamentEntry>) {
    const e = this.entries.find((x) => x.tournamentId === tid && x.userId === uid); if (e) Object.assign(e, patch);
  }
  async listTables(id: string) { return [...this.tables.values()].filter((t) => t.tournamentId === id).map((t) => structuredClone(t)); }
  async insertTable(t: TournamentTableRecord) { this.tables.set(t.id, structuredClone(t)); return t; }
  async updateTable(id: string, patch: Partial<TournamentTableRecord>) {
    const cur = this.tables.get(id); if (cur) Object.assign(cur, structuredClone(patch));
  }
  async listLiveTournaments() { return [...this.tournaments.values()].filter((t) => t.status === "live").map((t) => ({ ...t })); }
}
