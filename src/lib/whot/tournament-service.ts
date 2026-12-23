/**
 * Real-player tournaments (4-36). Entry stakes are escrowed at registration; every table is a real, server
 * authoritative Whot match (no AI, no simulation); rounds advance only from verified table results; the pot is paid
 * (10% commission first) to the final standings when the champion is crowned. Cancelled / under-subscribed
 * tournaments refund every entry.
 */
import { randomInt } from "node:crypto";
import {
  PRIZE_PRESETS,
  calculatePrizePool,
  validatePrizeFormula,
  type PrizeDistributionFormula,
  type PrizePoolBreakdown,
} from "@/lib/games/whot/marketplace/finance";
import { buildTournamentState } from "@/lib/games/whot/tournament/bracket";
import { advanceTournamentRound, type TournamentState } from "@/lib/games/whot/tournament/tournamentEngine";
import type { WhotRuleset } from "@/lib/games/whot/rulesets/types";
import { openEntry, refundEntry, settlePot, type LedgerDeps } from "./ledger";
import { fitFormula, type WhotMatchService } from "./match-service";
import { resolveRuleset, type ProfileLookup } from "./matchmaking";
import { isCardThemeId, isTableTheme } from "./profile-service";
import type { NotifyFn } from "./room-service";
import { isSuspended, loadSettings, paidPlayGate, validateStake, whotRealValueEnv } from "./settings";
import { StoreConflictError, fail, ok, type MatchRow, type ServiceResult, type TournamentEntryRow, type TournamentRow, type TournamentTableRow, type WhotStore } from "./types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MIN_LEAD_MS = 5 * 60_000;
const MAX_LEAD_MS = 60 * 86_400_000;
const makeCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");

export interface TournamentDeps {
  store: WhotStore;
  matches: WhotMatchService;
  ledger: LedgerDeps;
  profile: ProfileLookup;
  nameOf?: (userId: string) => Promise<string | null>;
  notify?: NotifyFn;
  realValue?: () => boolean;
  now?: () => number;
}

export interface CreateTournamentInput {
  name: string;
  description?: string;
  rulesetId?: string;
  size?: number;
  minPlayers?: number;
  stake?: number;
  prizePreset?: keyof typeof PRIZE_PRESETS | "custom";
  prizeFormula?: PrizeDistributionFormula;
  startsAt: number;
  regClosesAt?: number;
  visibility?: "public" | "private";
  spectatorsAllowed?: boolean;
  tableSize?: number;
  qualifiersPerTable?: number;
  finalTableSize?: number;
  /** @deprecated Legacy clients may still send this; new tournaments always use finish-out. */
  victoryMode?: "finish_out" | "deck_exhaustion_lowest_points";
}

export interface TournamentListing {
  id: string;
  code: string | null;
  name: string;
  description: string;
  status: TournamentRow["status"];
  organiserUserId: string;
  organiserName: string;
  rulesetName: string;
  size: number;
  minPlayers: number;
  registered: number;
  stakeTrc: number;
  prize: PrizePoolBreakdown | null;
  prizeFormula: PrizeDistributionFormula;
  spectatorsAllowed: boolean;
  visibility: TournamentRow["visibility"];
  startsAt: number;
  regClosesAt: number | null;
  currentRound: number;
  championUserId: string | null;
  createdAt: number;
  progression: { tableSize: number; qualifiersPerTable: number; finalTableSize: number };
  victoryMode: "finish_out" | "deck_exhaustion_lowest_points";
}

export class WhotTournamentService {
  constructor(private readonly deps: TournamentDeps) {}
  private get store() {
    return this.deps.store;
  }
  private now() {
    return (this.deps.now ?? Date.now)();
  }
  private gate() {
    return { store: this.store, realValue: this.deps.realValue ?? whotRealValueEnv, now: this.deps.now };
  }

  // ── create / read ───────────────────────────────────────────────────────────

  async create(organiserId: string, input: CreateTournamentInput): Promise<ServiceResult<{ tournament: TournamentListing }>> {
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    if (!settings.enabled) return fail(503, "DISABLED", "TRC Whot Arena is switched off");
    if (await isSuspended(this.store, organiserId, now)) return fail(403, "SUSPENDED", "Your account is suspended from TRC Whot Arena.");
    const name = (input.name ?? "").trim();
    if (name.length < 1 || name.length > 80) return fail(400, "INVALID_NAME", "Name must be 1-80 characters");
    const stake = Number(input.stake ?? 0);
    const sc = validateStake(settings, stake);
    if (!sc.ok) return sc;
    const paid = stake > 0;
    const baseRuleset = resolveRuleset(input.rulesetId ?? "TRC_WHOT_STANDARD_V1", paid);
    if (!baseRuleset) return fail(400, "RULESET_NOT_ALLOWED", paid ? "Only approved rulesets can be played for TRC Coin" : "Unknown ruleset");
    // Every newly created WHOT tournament is a finish-out event: the first player to
    // clear their hand wins each table. Ignore the legacy points-based mode field so
    // older clients cannot create new tournaments that decide winners by counting cards.
    // Existing tournaments keep their already-saved ruleset and are not rewritten here.
    const ruleset: WhotRuleset = {
      ...baseRuleset,
      totalRounds: 1,
      marketExhaustionPolicy: "reshuffle_discard",
    };
    const size = Number(input.size ?? 8);
    const minPlayers = Number(input.minPlayers ?? Math.min(size, 4));
    const progression = { tableSize: Number(input.tableSize ?? 4), qualifiersPerTable: Number(input.qualifiersPerTable ?? 2), finalTableSize: Number(input.finalTableSize ?? 4) };
    if (![2, 3, 4, 5, 6].includes(progression.tableSize) || ![2, 3, 4, 5, 6].includes(progression.finalTableSize) || !Number.isInteger(progression.qualifiersPerTable) || progression.qualifiersPerTable < 1 || progression.qualifiersPerTable >= progression.tableSize) return fail(400, "INVALID_PROGRESSION", "Choose valid table size, qualifiers per table and final table size.");
    if (!Number.isInteger(size) || size < 4 || size > 36) return fail(400, "INVALID_SIZE", "A tournament has 4 to 36 players");
    if (!Number.isInteger(minPlayers) || minPlayers < 4 || minPlayers > size) return fail(400, "INVALID_SIZE", "minPlayers must be between 4 and the size");
    const startsAt = Number(input.startsAt);
    if (!Number.isFinite(startsAt) || startsAt < now + MIN_LEAD_MS || startsAt > now + MAX_LEAD_MS) return fail(400, "INVALID_START", "Start time must be between 5 minutes and 60 days from now");
    const regClosesAt = input.regClosesAt != null ? Number(input.regClosesAt) : startsAt;
    if (!Number.isFinite(regClosesAt) || regClosesAt <= now || regClosesAt > startsAt) return fail(400, "INVALID_WINDOW", "Registration must close before the start time");
    const formula = input.prizePreset && input.prizePreset !== "custom" ? PRIZE_PRESETS[input.prizePreset] : (input.prizeFormula ?? PRIZE_PRESETS.top_three_70_20_10);
    if (!formula) return fail(400, "INVALID_PRIZE", "Unknown prize preset");
    const fv = validatePrizeFormula(formula, minPlayers);
    if (paid && !fv.valid) return fail(400, "INVALID_PRIZE", fv.errors.join(" "));
    if (paid) {
      const g = await paidPlayGate(this.gate(), settings, organiserId);
      if (!g.ok) return g;
    }
    const open = await this.store.count("tournaments", { organiserUserId: organiserId, status: { in: ["registration", "live"] } });
    if (open >= settings.maxActiveRoomsPerHost) return fail(409, "LIMIT", `You can run up to ${settings.maxActiveRoomsPerHost} tournaments at a time`);

    let row: TournamentRow | null = null;
    for (let i = 0; i < 6 && !row; i++) {
      try {
        row = await this.store.insert("tournaments", {
          organiserUserId: organiserId,
          name,
          description: (input.description ?? "").trim().slice(0, 400),
          status: "registration",
          rulesetId: ruleset.id,
          rulesetVersion: ruleset.version,
          ruleset,
          size,
          minPlayers,
          stakeTrc: stake,
          prizeFormula: formula,
          spectatorsAllowed: input.spectatorsAllowed !== false,
          visibility: input.visibility === "private" ? "private" : "public",
          code: makeCode(),
          seed: randomInt(1, 2 ** 31),
          state: { progression },
          currentRound: 0,
          championUserId: null,
          startsAt,
          regClosesAt,
          version: 0,
          createdAt: now,
          launchedAt: null,
          completedAt: null,
        });
      } catch (err) {
        if (!(err instanceof StoreConflictError)) throw err;
      }
    }
    if (!row) return fail(503, "CODE_EXHAUSTED", "Could not allocate a tournament code; try again");
    return ok({ tournament: (await this.listing(row, organiserId))! });
  }

  async resolve(ref: string): Promise<TournamentRow | null> {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) return this.store.one("tournaments", { id: ref });
    return this.store.one("tournaments", { code: ref.trim().toUpperCase() });
  }

  private entries(id: string) {
    return this.store.select("tournamentEntries", { tournamentId: id, status: { ne: "withdrawn" } }, { order: ["slot", "asc"] });
  }

  async listing(t: TournamentRow, viewerId: string | null): Promise<TournamentListing | null> {
    const entries = await this.entries(t.id);
    const mine = viewerId != null && (t.organiserUserId === viewerId || entries.some((e) => e.userId === viewerId));
    const count = Math.max(entries.length, t.minPlayers);
    return {
      id: t.id,
      code: t.visibility === "public" || mine ? t.code : null,
      name: t.name,
      description: t.description,
      status: t.status,
      organiserUserId: t.organiserUserId,
      organiserName: (await this.deps.nameOf?.(t.organiserUserId)) ?? "Organiser",
      rulesetName: t.ruleset.name,
      size: t.size,
      minPlayers: t.minPlayers,
      registered: entries.length,
      stakeTrc: t.stakeTrc,
      prize: t.stakeTrc > 0 ? calculatePrizePool({ buyInPerPlayer: t.stakeTrc, participantCount: count, formula: fitFormula(t.prizeFormula, count) }) : null,
      prizeFormula: t.prizeFormula,
      spectatorsAllowed: t.spectatorsAllowed,
      visibility: t.visibility,
      startsAt: t.startsAt,
      regClosesAt: t.regClosesAt,
      currentRound: t.currentRound,
      championUserId: t.championUserId,
      createdAt: t.createdAt,
      progression: "progression" in t.state ? t.state.progression ?? { tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 } : { tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 },
      victoryMode: t.ruleset.marketExhaustionPolicy === "end_round_lowest_points" ? "deck_exhaustion_lowest_points" : "finish_out",
    };
  }

  async list(viewerId: string | null, filters: { status?: TournamentRow["status"]; paid?: boolean } = {}): Promise<TournamentListing[]> {
    const rows = await this.store.select(
      "tournaments",
      { visibility: "public", status: filters.status ?? { in: ["registration", "live"] } },
      { order: ["startsAt", "asc"], limit: 100 }
    );
    const out: TournamentListing[] = [];
    for (const t of rows) {
      if (filters.paid === true && t.stakeTrc <= 0) continue;
      if (filters.paid === false && t.stakeTrc > 0) continue;
      const l = await this.listing(t, viewerId);
      if (l) out.push(l);
    }
    return out;
  }

  async detail(ref: string, viewerId: string, code?: string): Promise<ServiceResult<{ tournament: TournamentListing; entrants: Pick<TournamentEntryRow, "slot" | "userId" | "displayName" | "avatarId" | "status" | "eliminatedRound">[]; tables: TournamentTableRow[]; state: TournamentState | null; you: { registered: boolean; isOrganiser: boolean } }>> {
    const t = await this.resolve(ref);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    const entries = await this.entries(t.id);
    const registered = entries.some((e) => e.userId === viewerId);
    if (t.visibility === "private" && !registered && t.organiserUserId !== viewerId && code?.toUpperCase() !== t.code) return fail(404, "NOT_FOUND", "Tournament not found");
    const tables = await this.store.select("tournamentTables", { tournamentId: t.id }, { order: ["roundNumber", "asc"] });
    const state = "rounds" in t.state ? (t.state as TournamentState) : null;
    return ok({
      tournament: (await this.listing(t, viewerId))!,
      entrants: entries.map((e) => ({ slot: e.slot, userId: e.userId, displayName: e.displayName, avatarId: e.avatarId, status: e.status, eliminatedRound: e.eliminatedRound })),
      tables,
      state,
      you: { registered, isOrganiser: t.organiserUserId === viewerId },
    });
  }

  // ── register / withdraw / cancel ─────────────────────────────────────────────

  async register(ref: string, userId: string, ctx: { code?: string; termsAccepted?: boolean } = {}): Promise<ServiceResult<{ slot: number }>> {
    const t = await this.resolve(ref);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    if (t.visibility === "private" && t.organiserUserId !== userId && ctx.code?.toUpperCase() !== t.code) return fail(404, "NOT_FOUND", "Tournament not found");
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    if (t.status !== "registration" || (t.regClosesAt != null && t.regClosesAt <= now)) return fail(409, "CLOSED", "Registration is closed");
    if (await isSuspended(this.store, userId, now)) return fail(403, "SUSPENDED", "Your account is suspended from TRC Whot Arena.");
    if (t.stakeTrc > 0) {
      if (ctx.termsAccepted !== true) return fail(400, "TERMS_REQUIRED", `Confirm the ${t.stakeTrc} TRC tournament entry, escrow terms and 10% platform commission before registering.`);
      const g = await paidPlayGate(this.gate(), settings, userId);
      if (!g.ok) return g;
    }
    const entry = await openEntry(this.deps.ledger, { userId, sourceType: "tournament", sourceId: t.id, stakeTrc: t.stakeTrc });
    if (!entry.ok) return entry;
    const taken = await this.store.takeTournamentSlot(t.id, userId, entry.entry.id);
    if (!taken.ok) {
      await refundEntry(this.deps.ledger, entry.entry.id);
      const map: Record<string, [number, string]> = { full: [409, "The tournament is full"], closed: [409, "Registration is closed"], already_registered: [409, "You are already registered"], not_found: [404, "Tournament not found"] };
      const [status, msg] = map[taken.reason] ?? [409, "Could not register"];
      return fail(status, taken.reason.toUpperCase(), msg);
    }
    const p = await this.deps.profile(userId);
    await this.store.update("tournamentEntries", { tournamentId: t.id, userId }, { displayName: p.displayName, avatarId: p.avatarId, entryId: entry.entry.id });
    return ok({ slot: taken.slot ?? 0 });
  }

  async withdraw(ref: string, userId: string): Promise<ServiceResult> {
    const t = await this.resolve(ref);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    if (t.status !== "registration") return fail(409, "STARTED", "The tournament has started");
    const [row] = await this.store.update("tournamentEntries", { tournamentId: t.id, userId, status: "registered" }, { status: "withdrawn" });
    if (!row) return fail(404, "NOT_REGISTERED", "You are not registered");
    if (row.entryId) await refundEntry(this.deps.ledger, row.entryId);
    return ok({});
  }

  async cancel(ref: string, userId: string, opts: { staff?: boolean } = {}): Promise<ServiceResult> {
    const t = await this.resolve(ref);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    if (t.organiserUserId !== userId && !opts.staff) return fail(403, "NOT_ORGANISER", "Only the organiser can cancel");
    if (t.status !== "registration") return fail(409, "STARTED", "The tournament has started");
    await this.cancelInternal(t, "cancelled by organiser");
    return ok({});
  }

  private async cancelInternal(t: TournamentRow, reason: string): Promise<void> {
    const now = this.now();
    const [claimed] = await this.store.update("tournaments", { id: t.id, status: "registration" }, { status: "cancelled", completedAt: now });
    if (!claimed) return;
    const entries = await this.entries(t.id);
    for (const e of entries) {
      if (e.entryId) {
        const r = await refundEntry(this.deps.ledger, e.entryId);
        if (!r.ok) console.error("[whot] tournament refund pending", r.message);
      }
    }
    await this.deps.notify?.(entries.map((e) => e.userId), { title: "Tournament cancelled", body: `${t.name} was cancelled (${reason}). Any entry stake was refunded.`, url: "/games/whot-arena" });
  }

  // ── launch / rounds ──────────────────────────────────────────────────────────

  async launch(ref: string, userId: string, opts: { staff?: boolean } = {}): Promise<ServiceResult> {
    const t = await this.resolve(ref);
    if (!t) return fail(404, "NOT_FOUND", "Tournament not found");
    if (t.organiserUserId !== userId && !opts.staff) return fail(403, "NOT_ORGANISER", "Only the organiser can start the tournament");
    const entries = await this.entries(t.id);
    if (this.now() < t.startsAt && entries.length < t.size && !opts.staff) return fail(409, "TOO_EARLY", "A tournament starts at its scheduled time (or when every slot is booked)");
    return this.launchInternal(t);
  }

  private async launchInternal(t: TournamentRow): Promise<ServiceResult> {
    const now = this.now();
    const entries = await this.entries(t.id);
    if (entries.length < t.minPlayers) {
      await this.cancelInternal(t, "not enough players registered");
      return fail(409, "NOT_ENOUGH_PLAYERS", "Not enough players: the tournament was cancelled and entries refunded");
    }
    const [claimed] = await this.store.update("tournaments", { id: t.id, status: "registration" }, { status: "live", launchedAt: now });
    if (!claimed) return fail(409, "ALREADY_LAUNCHED", "The tournament already started");
    for (const e of entries) {
      if (e.entryId) await this.store.update("entries", { id: e.entryId, status: { in: ["held", "free"] } }, { status: "in_match", updatedAt: now });
      await this.store.update("tournamentEntries", { tournamentId: t.id, userId: e.userId }, { status: "active" });
    }
    const state = buildTournamentState({
      tournamentId: t.id,
      name: t.name,
      seed: t.seed,
      ruleset: t.ruleset,
      entrants: entries.map((e) => ({ userId: e.userId, displayName: e.displayName, avatarId: e.avatarId, slot: e.slot })),
      entryFee: t.stakeTrc,
      formula: fitFormula(t.prizeFormula, entries.length),
      progression: "progression" in t.state ? t.state.progression : undefined,
    });
    await this.store.update("tournaments", { id: t.id }, { state, currentRound: 1, version: t.version + 1 });
    await this.openRound(t.id, state, 1);
    await this.deps.notify?.(entries.map((e) => e.userId), { title: "Your tournament has started", body: t.name, url: `/games/whot-arena/tournaments/${t.id}` });
    return ok({});
  }

  /** Creates the table rows and the real match for every table of `round` (idempotent per table). */
  private async openRound(tournamentId: string, state: TournamentState, round: number): Promise<void> {
    const t = (await this.store.one("tournaments", { id: tournamentId }))!;
    const r = state.rounds.find((x) => x.roundNumber === round)!;
    for (const table of r.tables) {
      let row = await this.store.one("tournamentTables", { tournamentId, roundNumber: round, tableNumber: table.tableNumber });
      if (!row) {
        try {
          row = await this.store.insert("tournamentTables", {
            tournamentId,
            roundNumber: round,
            tableNumber: table.tableNumber,
            tableKey: table.tableId,
            label: `${r.label} · Table ${table.tableNumber}`,
            playerIds: table.seatPlayerIds,
            qualifyingSlots: table.qualifyingSlots,
            matchId: null,
            status: "pending",
            standings: null,
            createdAt: this.now(),
          });
        } catch (err) {
          if (!(err instanceof StoreConflictError)) throw err;
          row = await this.store.one("tournamentTables", { tournamentId, roundNumber: round, tableNumber: table.tableNumber });
        }
      }
      if (row && !row.matchId) await this.createTableMatch(t, row, state);
    }
  }

  private async createTableMatch(t: TournamentRow, row: TournamentTableRow, state: TournamentState): Promise<void> {
    const entries = await this.entries(t.id);
    const seats = row.playerIds.map((uid) => entries.find((e) => e.userId === uid)!).filter(Boolean);
    if (seats.length < 2) return;
    const ruleset: WhotRuleset = { ...t.ruleset, totalRounds: 1, lockedForTournament: true };
    const match = await this.deps.matches.createMatch({
      kind: "tournament",
      ranked: true,
      title: `${t.name} · ${row.label}`,
      ruleset,
      stake: 0,
      seats: seats.map((e) => ({ userId: e.userId, displayName: e.displayName, avatarId: e.avatarId, entryId: null })),
      tournamentId: t.id,
      tournamentTableId: row.id,
      cardTheme: state.enforcedCardTheme,
      spectatorsAllowed: t.spectatorsAllowed,
    });
    await this.store.update("tournamentTables", { id: row.id, status: "pending" }, { matchId: match.id, status: "live" });
  }

  /** Match hook: a table finished. Idempotent. */
  onTableMatchEnded = async (match: MatchRow): Promise<void> => {
    if (!match.tournamentId || !match.tournamentTableId || !match.result) return;
    const [done] = await this.store.update(
      "tournamentTables",
      { id: match.tournamentTableId, status: { ne: "completed" } },
      { status: "completed", standings: match.result.standings.map((s) => ({ playerId: s.userId, position: s.position, score: s.score })) }
    );
    if (!done) {
      // Already recorded: still make sure the round advanced (crash-safe).
      await this.advanceIfReady(match.tournamentId);
      return;
    }
    await this.advanceIfReady(match.tournamentId);
  };

  async advanceIfReady(tournamentId: string): Promise<void> {
    const t = await this.store.one("tournaments", { id: tournamentId });
    if (!t || t.status !== "live" || !("rounds" in t.state)) return;
    const state = structuredClone(t.state as TournamentState);
    if (state.status === "completed") return;
    const round = state.rounds[state.rounds.length - 1];
    const rows = await this.store.select("tournamentTables", { tournamentId, roundNumber: round.roundNumber });
    if (rows.length < round.tables.length || rows.some((r) => r.status !== "completed" || !r.standings)) return;
    if (state.currentRound !== round.roundNumber) return;
    for (const table of round.tables) {
      const row = rows.find((r) => r.tableNumber === table.tableNumber)!;
      table.standings = row.standings!;
      table.status = "completed";
    }
    const next = advanceTournamentRound(state, { allowSimulation: false });
    // Compare-and-set on `version` so two workers cannot advance the same round twice.
    const [saved] = await this.store.update("tournaments", { id: tournamentId, version: t.version }, { state: next, currentRound: next.currentRound, version: t.version + 1 });
    if (!saved) return;
    const eliminated = new Set(next.participants.filter((p) => p.eliminatedInRound != null).map((p) => p.playerId));
    for (const p of next.participants) {
      if (eliminated.has(p.playerId)) await this.store.update("tournamentEntries", { tournamentId, userId: p.playerId, status: "active" }, { status: "eliminated", eliminatedRound: p.eliminatedInRound });
    }
    if (next.status === "completed") {
      await this.complete(saved, next);
      return;
    }
    await this.openRound(tournamentId, next, next.currentRound);
    const alive = next.participants.filter((p) => !eliminated.has(p.playerId)).map((p) => p.playerId);
    await this.deps.notify?.(alive, { title: "Next round is ready", body: `${t.name}: ${next.rounds[next.rounds.length - 1].label}`, url: `/games/whot-arena/tournaments/${t.id}` });
  }

  private async complete(t: TournamentRow, state: TournamentState): Promise<void> {
    const now = this.now();
    const champion = state.championId;
    if (champion) await this.store.update("tournamentEntries", { tournamentId: t.id, userId: champion }, { status: "champion" });
    if (t.stakeTrc > 0) {
      const entries = await this.store.select("entries", { sourceType: "tournament", sourceId: t.id, status: { in: ["in_match", "settled"] } });
      const prize = calculatePrizePool({ buyInPerPlayer: t.stakeTrc, participantCount: entries.length, formula: fitFormula(t.prizeFormula, entries.length) });
      const settled = await settlePot(this.deps.ledger, {
        scope: "tournament",
        scopeId: t.id,
        prize,
        ranking: state.finalStandings.map((s) => ({ userId: s.playerId, position: s.position, forfeited: false })),
        entries,
      });
      if (!settled.ok) {
        console.error("[whot] tournament settlement pending", settled.message);
        return; // stays `live` with state completed; the sweeper retries completion
      }
    }
    await this.store.update("tournaments", { id: t.id }, { status: "completed", championUserId: champion, completedAt: now });
    const names = state.participants.map((p) => p.playerId);
    await this.deps.notify?.(names, { title: "Tournament finished", body: `${t.name} has a champion.`, url: `/games/whot-arena/tournaments/${t.id}` });
  }

  /** For the match service: final-table + first-round flags used by verified results. */
  tournamentInfo = async (match: MatchRow): Promise<{ isFinal: boolean; firstRound: boolean }> => {
    if (!match.tournamentTableId || !match.tournamentId) return { isFinal: false, firstRound: false };
    const row = await this.store.one("tournamentTables", { id: match.tournamentTableId });
    if (!row) return { isFinal: false, firstRound: false };
    const siblings = await this.store.count("tournamentTables", { tournamentId: match.tournamentId, roundNumber: row.roundNumber });
    const t = await this.store.one("tournaments", { id: match.tournamentId });
    const total = t && "rounds" in t.state ? (t.state as TournamentState).rounds.find((r) => r.roundNumber === row.roundNumber)?.tables.length : siblings;
    return { isFinal: (total ?? siblings) === 1, firstRound: row.roundNumber === 1 };
  };

  // ── sweeper ─────────────────────────────────────────────────────────────────────

  async sweep(): Promise<{ launched: number; cancelled: number; advanced: number }> {
    const now = this.now();
    let launched = 0;
    let cancelled = 0;
    let advanced = 0;
    for (const t of await this.store.select("tournaments", { status: "registration", startsAt: { lte: now } })) {
      const r = await this.launchInternal(t);
      if (r.ok) launched += 1;
      else if (r.code === "NOT_ENOUGH_PLAYERS") cancelled += 1;
    }
    for (const t of await this.store.select("tournaments", { status: "live" })) {
      const state = "rounds" in t.state ? (t.state as TournamentState) : null;
      if (!state) continue;
      if (state.status === "completed") {
        await this.complete(t, state);
        advanced += 1;
        continue;
      }
      const tables = await this.store.select("tournamentTables", { tournamentId: t.id, roundNumber: state.currentRound });
      if (tables.length < (state.rounds[state.rounds.length - 1]?.tables.length ?? 0)) {
        await this.openRound(t.id, state, state.currentRound);
        advanced += 1;
      }
      for (const row of tables) {
        if (row.status === "pending" && !row.matchId) {
          await this.createTableMatch(t, row, state);
          advanced += 1;
        } else if (row.status === "live" && row.matchId) {
          const m = await this.store.one("matches", { id: row.matchId });
          if (m && m.status === "completed" && (m.stakeTrc === 0 || m.settlementStatus === "settled")) {
            await this.onTableMatchEnded(m);
            advanced += 1;
          } else if (m && (m.status === "cancelled" || m.status === "abandoned")) {
            // A cancelled table match cannot decide a round: replay the table with a fresh match.
            await this.store.update("tournamentTables", { id: row.id }, { matchId: null, status: "pending" });
            await this.createTableMatch(t, { ...row, matchId: null, status: "pending" }, state);
            advanced += 1;
          }
        }
      }
      await this.advanceIfReady(t.id);
    }
    return { launched, cancelled, advanced };
  }
}

