import { randomBytes, randomUUID } from "node:crypto";
import { calculatePrizePool, validatePrizeFormula, WINNER_TAKES_ALL, type PrizeFormula } from "./finance";
import { openEntry, refundEntry, settleMatch, type LedgerDeps } from "./ledger";
import type { BoardGameService } from "./service";
import type { BoardStore } from "./memory-store";
import type {
  BoardTournamentEntryRow,
  BoardTournamentMatchRow,
  BoardTournamentRow,
  EntryRow,
  RoomVisibility,
} from "./model";
import { MAX_CHECKERS_TOURNAMENT_ENTRANTS, planCheckersTournamentBracket, tournamentPrizePlacements } from "./tournament";

type TournamentStep<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code: string; message: string };

const fail = (status: number, code: string, message: string): TournamentStep<never> => ({
  ok: false,
  status,
  code,
  message,
});

export interface CreateBoardTournamentInput {
  name: string;
  visibility?: RoomVisibility;
  ruleset: string;
  entryFee?: number;
  maxEntrants?: number;
  prizeFormula?: PrizeFormula;
}

export interface BoardTournamentCard {
  id: string;
  name: string;
  visibility: RoomVisibility;
  ruleset: string;
  entryFee: number;
  maxEntrants: number;
  entrants: number;
  status: BoardTournamentRow["status"];
  currentRound: number;
  organiserUserId: string;
  organiserName: string;
  viewerRegistered: boolean;
  viewerOrganiser: boolean;
  championUserId: string | null;
  settlementStatus: BoardTournamentRow["settlementStatus"];
  createdAt: number;
}

export interface BoardTournamentView {
  tournament: BoardTournamentRow;
  entrants: Array<Omit<BoardTournamentEntryRow, "entryId"> & { displayName: string; username: string }>;
  matches: Array<BoardTournamentMatchRow & {
    slotOneName: string | null;
    slotTwoName: string | null;
    winnerName: string | null;
    loserName: string | null;
  }>;
  viewerRegistered: boolean;
  isOrganiser: boolean;
  accessCode: string | null;
  serverTime: number;
}

const REGISTERED_STATUSES = new Set(["registered", "active", "eliminated", "champion"]);

export class BoardTournamentService {
  constructor(
    private readonly deps: {
      store: BoardStore;
      games: BoardGameService;
      realValue: () => boolean;
      now?: () => number;
    },
  ) {}

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private ledger(): LedgerDeps {
    return {
      store: this.deps.store,
      poster: this.deps.store.poster,
      realValue: this.deps.realValue,
      now: () => this.now(),
    };
  }

  async create(
    organiserId: string,
    input: CreateBoardTournamentInput,
  ): Promise<TournamentStep<{ view: BoardTournamentView }>> {
    const name = String(input.name ?? "").trim().slice(0, 80);
    if (name.length < 3) return fail(400, "BAD_NAME", "Tournament name must be at least 3 characters.");
    const settings = await this.deps.store.settings("checkers");
    if (!settings.enabled) return fail(403, "GAME_DISABLED", "Checkers is currently switched off.");
    if (!settings.rulesets.includes(input.ruleset)) return fail(400, "RULESET", "That Checkers ruleset is not available.");
    const maxEntrants = Math.floor(input.maxEntrants ?? 16);
    if (maxEntrants < 2 || maxEntrants > MAX_CHECKERS_TOURNAMENT_ENTRANTS) {
      return fail(400, "BAD_CAPACITY", `Tournament capacity must be between 2 and ${MAX_CHECKERS_TOURNAMENT_ENTRANTS} entrants.`);
    }
    const entryFee = Math.floor(input.entryFee ?? 0);
    if (!Number.isInteger(entryFee) || entryFee < 0) return fail(400, "BAD_BUY_IN", "Entry fee cannot be negative.");
    if (entryFee > 0) {
      if (!settings.wageringEnabled || !this.deps.realValue() || !this.deps.store.poster) {
        return fail(403, "WAGERING_DISABLED", "Paid tournaments are not enabled on this deployment.");
      }
      if (entryFee < settings.minBuyIn || entryFee > settings.maxBuyIn) {
        return fail(400, "BAD_BUY_IN", `Tournament entry must be between ${settings.minBuyIn} and ${settings.maxBuyIn} TRC.`);
      }
    }
    const prizeFormula = input.prizeFormula ?? WINNER_TAKES_ALL;
    const validation = validatePrizeFormula(prizeFormula, maxEntrants);
    if (!validation.valid) return fail(400, "BAD_PRIZE_SPLIT", validation.errors.join(" "));
    const visibility: RoomVisibility = input.visibility === "private" ? "private" : "public";
    const tournament: BoardTournamentRow = {
      id: randomUUID(),
      organiserUserId: organiserId,
      name,
      visibility,
      accessCode: visibility === "private" ? randomBytes(3).toString("hex").toUpperCase() : null,
      ruleset: input.ruleset,
      entryFee,
      maxEntrants,
      prizeFormula,
      status: "registration",
      currentRound: 0,
      championUserId: null,
      settlementStatus: "none",
      createdAt: this.now(),
      startedAt: null,
      completedAt: null,
    };
    try {
      await this.deps.store.insertTournament(tournament);
    } catch {
      return fail(409, "TOURNAMENT_CREATE", "Could not create the tournament. Please try again.");
    }
    return this.view(organiserId, tournament.id);
  }

  async list(userId: string): Promise<TournamentStep<{ tournaments: BoardTournamentCard[] }>> {
    const rows = await this.deps.store.listTournaments();
    const tournaments: BoardTournamentCard[] = [];
    for (const tournament of rows) {
      const entry = await this.deps.store.tournamentEntry(tournament.id, userId);
      if (tournament.visibility === "private" && tournament.organiserUserId !== userId && !entry) continue;
      const [entries, organiser] = await Promise.all([
        this.deps.store.tournamentEntries(tournament.id),
        this.deps.store.profile(tournament.organiserUserId),
      ]);
      tournaments.push({
        id: tournament.id,
        name: tournament.name,
        visibility: tournament.visibility,
        ruleset: tournament.ruleset,
        entryFee: tournament.entryFee,
        maxEntrants: tournament.maxEntrants,
        entrants: entries.filter((row) => row.status !== "withdrawn").length,
        status: tournament.status,
        currentRound: tournament.currentRound,
        organiserUserId: tournament.organiserUserId,
        organiserName: organiser.displayName,
        viewerRegistered: Boolean(entry && REGISTERED_STATUSES.has(entry.status)),
        viewerOrganiser: tournament.organiserUserId === userId,
        championUserId: tournament.championUserId,
        settlementStatus: tournament.settlementStatus,
        createdAt: tournament.createdAt,
      });
    }
    return { ok: true, tournaments };
  }

  async view(
    userId: string,
    tournamentId: string,
    accessCode?: string | null,
  ): Promise<TournamentStep<{ view: BoardTournamentView }>> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found.");
    if (tournament.status === "settling") await this.settleTournament(tournament.id);
    const current = (await this.deps.store.tournament(tournament.id)) ?? tournament;
    const yourEntry = await this.deps.store.tournamentEntry(tournamentId, userId);
    const isOrganiser = current.organiserUserId === userId;
    const hasEntry = Boolean(yourEntry && REGISTERED_STATUSES.has(yourEntry.status));
    const codeValid = current.visibility === "private" && accessCode?.toUpperCase() === current.accessCode;
    if (current.visibility === "private" && !isOrganiser && !hasEntry && !codeValid) {
      return fail(403, "PRIVATE_TOURNAMENT", "This tournament is private. Enter its access code to view and register.");
    }

    const entries = await this.deps.store.tournamentEntries(tournamentId);
    const matches = await this.deps.store.tournamentMatches(tournamentId);
    const profiles = new Map<string, { displayName: string; username: string }>();
    const nameOf = async (id: string | null) => {
      if (!id) return null;
      if (!profiles.has(id)) {
        const profile = await this.deps.store.profile(id);
        profiles.set(id, { displayName: profile.displayName, username: profile.username });
      }
      return profiles.get(id)!.displayName;
    };
    const hydratedEntries = [];
    for (const entry of entries) {
      const profile = await this.deps.store.profile(entry.userId);
      const publicEntry: Omit<BoardTournamentEntryRow, "entryId"> = {
        id: entry.id,
        tournamentId: entry.tournamentId,
        userId: entry.userId,
        seed: entry.seed,
        rating: entry.rating,
        status: entry.status,
        joinedAt: entry.joinedAt,
        finalPlace: entry.finalPlace,
      };
      hydratedEntries.push({ ...publicEntry, displayName: profile.displayName, username: profile.username });
    }
    const hydratedMatches = [];
    for (const match of matches) {
      hydratedMatches.push({
        ...match,
        // Private match codes are only disclosed to members who have passed the tournament gate.
        roomCode: current.visibility === "private" && (isOrganiser || hasEntry) ? match.roomCode : null,
        slotOneName: await nameOf(match.slotOneUserId),
        slotTwoName: await nameOf(match.slotTwoUserId),
        winnerName: await nameOf(match.winnerUserId),
        loserName: await nameOf(match.loserUserId),
      });
    }
    return {
      ok: true,
      view: {
        tournament: current,
        entrants: hydratedEntries,
        matches: hydratedMatches,
        viewerRegistered: hasEntry,
        isOrganiser,
        accessCode: current.visibility === "private" && (isOrganiser || hasEntry || codeValid) ? current.accessCode : null,
        serverTime: this.now(),
      },
    };
  }

  async register(
    userId: string,
    tournamentId: string,
    accessCode?: string | null,
  ): Promise<TournamentStep<{ view: BoardTournamentView }>> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found.");
    if (tournament.status !== "registration") return fail(409, "REGISTRATION_CLOSED", "Registration is closed.");
    if (tournament.visibility === "private" && accessCode?.toUpperCase() !== tournament.accessCode) {
      return fail(403, "PRIVATE_TOURNAMENT", "Enter the correct private tournament code.");
    }
    const existing = await this.deps.store.tournamentEntry(tournamentId, userId);
    if (existing) {
      if (REGISTERED_STATUSES.has(existing.status)) return this.view(userId, tournamentId, accessCode);
      return fail(409, "ALREADY_WITHDRAWN", "You have already withdrawn from this tournament.");
    }
    const settings = await this.deps.store.settings("checkers");
    const suspension = await this.deps.store.suspension(userId, "checkers");
    if (!settings.enabled) return fail(403, "GAME_DISABLED", "Checkers is currently switched off.");
    if (suspension && (suspension.untilAt == null || suspension.untilAt > this.now())) {
      return fail(403, "SUSPENDED", "You are suspended from Checkers.");
    }
    if (tournament.entryFee > 0 && (!settings.wageringEnabled || !this.deps.realValue() || !this.deps.store.poster)) {
      return fail(403, "WAGERING_DISABLED", "Paid tournament registration is not enabled.");
    }
    const opened = await openEntry(this.ledger(), {
      userId,
      sourceType: "tournament",
      sourceId: tournamentId,
      stake: tournament.entryFee,
    });
    if (!opened.ok) return fail(opened.status, opened.code, opened.message);

    const profile = await this.deps.store.profile(userId);
    const stats = await this.deps.store.stats(userId, "checkers", tournament.ruleset);
    const currentEntries = await this.deps.store.tournamentEntries(tournamentId);
    const row: BoardTournamentEntryRow = {
      id: randomUUID(),
      tournamentId,
      userId,
      entryId: opened.entry.id,
      seed: currentEntries.filter((entry) => entry.status !== "withdrawn").length + 1,
      rating: stats?.rating ?? profile.rating,
      status: "registered",
      joinedAt: this.now(),
      finalPlace: null,
    };
    const inserted = await this.deps.store.registerTournamentEntry(row, accessCode);
    if (!inserted.ok) {
      const concurrent = await this.deps.store.tournamentEntry(tournamentId, userId);
      if (inserted.reason === "duplicate" && concurrent?.entryId === opened.entry.id) {
        return this.view(userId, tournamentId, accessCode);
      }
      await refundEntry(this.ledger(), opened.entry.id);
      const errors = {
        closed: [409, "REGISTRATION_CLOSED", "Registration is closed."],
        full: [409, "TOURNAMENT_FULL", "This tournament has no remaining seats."],
        duplicate: [409, "ALREADY_REGISTERED", "You are already registered."],
        code: [403, "PRIVATE_TOURNAMENT", "Enter the correct private tournament code."],
      } as const;
      const [status, code, message] = errors[inserted.reason ?? "closed"];
      return fail(status, code, message);
    }
    return this.view(userId, tournamentId, accessCode);
  }

  async leave(userId: string, tournamentId: string): Promise<TournamentStep<{ view: BoardTournamentView }>> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found.");
    if (tournament.status !== "registration") return fail(409, "ALREADY_STARTED", "You cannot withdraw after the bracket starts.");
    const entry = await this.deps.store.tournamentEntry(tournamentId, userId);
    if (!entry || !REGISTERED_STATUSES.has(entry.status)) return fail(404, "ENTRY_NOT_FOUND", "You are not registered.");
    const boardEntry = await this.deps.store.entryById(entry.entryId);
    if (!boardEntry) return fail(404, "ENTRY_NOT_FOUND", "Tournament escrow entry was not found.");
    const refunded = await refundEntry(this.ledger(), boardEntry.id);
    if (!refunded.ok) return fail(refunded.status, refunded.code, refunded.message);
    await this.deps.store.saveTournamentEntry({ ...entry, status: "withdrawn" });
    return this.view(userId, tournamentId, tournament.accessCode);
  }

  async start(userId: string, tournamentId: string): Promise<TournamentStep<{ view: BoardTournamentView }>> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found.");
    if (tournament.organiserUserId !== userId) return fail(403, "NOT_ORGANISER", "Only the organiser can start this tournament.");
    if (tournament.status !== "registration") return fail(409, "NOT_REGISTRATION", "This tournament has already started or ended.");
    const entries = (await this.deps.store.tournamentEntries(tournamentId))
      .filter((entry) => entry.status === "registered")
      .sort((a, b) => b.rating - a.rating || a.seed - b.seed);
    if (entries.length < 2) return fail(409, "NOT_ENOUGH_ENTRANTS", "At least two players must register before the tournament can start.");
    const formula = validatePrizeFormula(tournament.prizeFormula, entries.length);
    if (!formula.valid) return fail(409, "PRIZE_SPLIT", formula.errors.join(" "));
    if (!(await this.deps.store.claimTournamentStatus(tournamentId, "registration", "live"))) {
      return fail(409, "ALREADY_STARTED", "Another request has already started this tournament.");
    }

    const now = this.now();
    const rankedEntries = entries.map((entry, index) => ({ ...entry, seed: index + 1, status: "active" as const }));
    for (const entry of rankedEntries) {
      await this.deps.store.saveTournamentEntry(entry);
      const ledgerEntry = await this.deps.store.entryById(entry.entryId);
      if (ledgerEntry) {
        ledgerEntry.status = "in_match";
        ledgerEntry.updatedAt = now;
        await this.deps.store.saveEntry(ledgerEntry);
      }
    }

    const thirdPlace = tournament.prizeFormula.thirdPlaceEnabled;
    const plan = planCheckersTournamentBracket(
      tournamentId,
      rankedEntries.map((entry) => entry.userId),
      thirdPlace,
      now,
    );
    await this.deps.store.insertTournamentMatches(plan);
    const current = { ...tournament, status: "live" as const, currentRound: 1, startedAt: now };
    await this.deps.store.saveTournament(current);

    for (const match of plan.filter((row) => row.status === "bye" && row.winnerUserId)) {
      await this.advanceByeMatch(match);
    }
    const currentRows = await this.deps.store.tournamentMatches(tournamentId);
    for (const match of currentRows) {
      await this.resolveMatchReadiness(match.id);
    }
    await this.syncCurrentRound(tournamentId);
    return this.view(userId, tournamentId, current.accessCode);
  }

  async processDue(): Promise<{ advancedMatches: number; settlementsRetried: number; refundsRetried: number }> {
    let advancedMatches = 0;
    let settlementsRetried = 0;
    let refundsRetried = 0;
    for (const tournament of await this.deps.store.listTournaments()) {
      if (tournament.status === "settling") {
        await this.settleTournament(tournament.id);
        settlementsRetried += 1;
      } else if (tournament.status === "cancelled" && tournament.settlementStatus === "pending") {
        await this.retryCancelledRefunds(tournament.id);
        refundsRetried += 1;
      } else if (tournament.status === "live") {
        const rows = await this.deps.store.tournamentMatches(tournament.id);
        for (const match of rows) {
          if (match.status === "creating" && match.createdAt + 30_000 <= this.now()) {
            await this.deps.store.claimTournamentMatchStatus(match.id, "creating", "ready");
          }
          const latest = await this.deps.store.tournamentMatch(match.id);
          if (latest?.status === "bye" && latest.winnerUserId && !latest.progressionAdvanced) {
            await this.advanceByeMatch(latest);
            advancedMatches += 1;
          } else if (latest?.status === "completed" && !latest.progressionAdvanced) {
            await this.advanceCompletedMatch(latest);
            advancedMatches += 1;
          } else if (latest?.status === "live" && latest.boardMatchId) {
            const boardMatch = await this.deps.store.match(latest.boardMatchId);
            if (boardMatch?.status === "completed") {
              // Recover if a committed board result outlived a failed hook call.
              await this.onMatchCompleted(boardMatch.id);
              advancedMatches += 1;
            }
          } else if (latest?.status === "ready" || latest?.status === "pending") {
            await this.resolveMatchReadiness(match.id);
            advancedMatches += 1;
          }
        }
        const refreshed = await this.deps.store.tournamentMatches(tournament.id);
        await this.syncCurrentRound(tournament.id);
        const final = refreshed.find((row) => row.label === "Final");
        const third = refreshed.find((row) => row.matchKey === "3P");
        if (final?.status === "completed" && (!third || ["completed", "cancelled", "bye"].includes(third.status))) {
          await this.settleTournament(tournament.id);
          settlementsRetried += 1;
        }
      }
    }
    return { advancedMatches, settlementsRetried, refundsRetried };
  }

  private async syncCurrentRound(tournamentId: string): Promise<void> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament || tournament.status !== "live") return;
    const matches = await this.deps.store.tournamentMatches(tournamentId);
    const activeRounds = matches
      .filter((match) => ["ready", "creating", "live"].includes(match.status))
      .map((match) => match.roundNumber);
    if (activeRounds.length === 0) return;
    const currentRound = Math.max(tournament.currentRound, ...activeRounds);
    if (currentRound !== tournament.currentRound) {
      await this.deps.store.saveTournament({ ...tournament, currentRound });
    }
  }

  private async retryCancelledRefunds(tournamentId: string): Promise<void> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament || tournament.status !== "cancelled" || tournament.settlementStatus !== "pending") return;
    let allRefunded = true;
    for (const entry of await this.deps.store.tournamentEntries(tournamentId)) {
      if (entry.status === "withdrawn") continue;
      const result = await refundEntry(this.ledger(), entry.entryId);
      if (!result.ok) {
        allRefunded = false;
        continue;
      }
      await this.deps.store.saveTournamentEntry({ ...entry, status: "withdrawn" });
    }
    const latest = await this.deps.store.tournament(tournamentId);
    if (latest && allRefunded) {
      await this.deps.store.saveTournament({ ...latest, settlementStatus: "settled" });
    }
  }

  async cancel(userId: string, tournamentId: string): Promise<TournamentStep<{ refunded: number }>> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found.");
    if (tournament.organiserUserId !== userId) return fail(403, "NOT_ORGANISER", "Only the organiser can cancel this tournament.");
    if (!(await this.deps.store.claimTournamentStatus(tournamentId, "registration", "cancelled"))) {
      return fail(409, "ALREADY_STARTED", "A tournament can only be cancelled before it starts.");
    }
    let refunded = 0;
    let allRefunded = true;
    for (const entry of await this.deps.store.tournamentEntries(tournamentId)) {
      if (!REGISTERED_STATUSES.has(entry.status)) continue;
      const res = await refundEntry(this.ledger(), entry.entryId);
      if (!res.ok) {
        allRefunded = false;
        continue;
      }
      refunded += res.entry.stake;
      await this.deps.store.saveTournamentEntry({ ...entry, status: "withdrawn" });
    }
    const latest = (await this.deps.store.tournament(tournamentId))!;
    await this.deps.store.saveTournament({
      ...latest,
      settlementStatus: allRefunded ? "settled" : "pending",
      completedAt: this.now(),
    });
    return { ok: true, refunded };
  }

  private async resolveMatchReadiness(matchId: string): Promise<void> {
    const match = await this.deps.store.tournamentMatch(matchId);
    if (!match || !match.slotOneReady || !match.slotTwoReady) return;
    if (match.status !== "pending" && match.status !== "ready") return;
    const players = [match.slotOneUserId, match.slotTwoUserId].filter((id): id is string => Boolean(id));
    if (players.length === 1) {
      if (match.status === "pending" && !(await this.deps.store.claimTournamentMatchStatus(match.id, "pending", "bye"))) return;
      const latest = await this.deps.store.tournamentMatch(match.id);
      if (!latest) return;
      await this.deps.store.saveTournamentMatch({
        ...latest,
        status: "bye",
        winnerUserId: players[0],
        completedAt: this.now(),
      });
      await this.advanceWinner(latest, players[0], null);
      return;
    }
    if (players.length === 0) {
      if (match.status === "pending") await this.deps.store.claimTournamentMatchStatus(match.id, "pending", "cancelled");
      return;
    }
    if (match.status === "pending" && !(await this.deps.store.claimTournamentMatchStatus(match.id, "pending", "ready"))) return;
    const current = await this.deps.store.tournamentMatch(match.id);
    if (current?.status === "ready") await this.createBoardMatch(current);
  }

  private async createBoardMatch(match: BoardTournamentMatchRow): Promise<void> {
    if (!(await this.deps.store.claimTournamentMatchStatus(match.id, "ready", "creating"))) return;
    const tournament = await this.deps.store.tournament(match.tournamentId);
    if (!tournament || !match.slotOneUserId || !match.slotTwoUserId) return;
    const settings = await this.deps.store.settings("checkers");
    const room = await this.deps.games.createRoom(match.slotOneUserId, {
      game: "checkers",
      name: `${tournament.name} · ${match.label}`,
      visibility: tournament.visibility,
      entryFee: 0,
      maxPlayers: 2,
      ruleset: tournament.ruleset,
      turnTimerSeconds: 45,
      matchDurationMinutes: Math.min(settings.maxMatchMinutes, Math.max(settings.minMatchMinutes, 60)),
      allowSpectators: settings.spectatorsEnabled,
      allowSpectatorChat: settings.spectatorsEnabled,
      spectatorDelaySeconds: 0,
      formula: WINNER_TAKES_ALL,
    });
    if (!room.ok) {
      await this.deps.store.claimTournamentMatchStatus(match.id, "creating", "ready");
      return;
    }
    const joined = await this.deps.games.joinRoom(
      match.slotTwoUserId,
      room.room.id,
      room.room.code ?? undefined,
      true,
    );
    if (!joined.ok || !joined.matchId) {
      await this.deps.games.cancelRoom(match.slotOneUserId, room.room.id);
      await this.deps.store.claimTournamentMatchStatus(match.id, "creating", "ready");
      return;
    }
    const latest = await this.deps.store.tournamentMatch(match.id);
    if (!latest || latest.status !== "creating") return;
    latest.status = "live";
    latest.boardRoomId = room.room.id;
    latest.boardMatchId = joined.matchId;
    latest.roomCode = tournament.visibility === "private" ? room.room.code : null;
    await this.deps.store.saveTournamentMatch(latest);
  }

  private async advanceWinner(match: BoardTournamentMatchRow, winnerId: string, loserId: string | null): Promise<void> {
    if (match.winnerNextMatchId && match.winnerNextSlot) {
      await this.deps.store.setTournamentMatchSlot(match.winnerNextMatchId, match.winnerNextSlot, winnerId);
      await this.resolveMatchReadiness(match.winnerNextMatchId);
    }
    if (loserId && match.loserNextMatchId && match.loserNextSlot) {
      await this.deps.store.setTournamentMatchSlot(match.loserNextMatchId, match.loserNextSlot, loserId);
      await this.resolveMatchReadiness(match.loserNextMatchId);
    }
  }

  async onMatchCompleted(boardMatchId: string): Promise<void> {
    const match = await this.deps.store.tournamentMatchByBoardMatch(boardMatchId);
    if (!match || match.status !== "live") return;
    const boardMatch = await this.deps.store.match(boardMatchId);
    if (!boardMatch || boardMatch.status !== "completed" || boardMatch.game !== "checkers") return;
    const state = boardMatch.state as { winnerId?: string | null; isDraw?: boolean; status?: string };
    const players = await this.deps.store.players(boardMatchId);
    const seatedIds = new Set(players.map((player) => player.userId));
    const valid = Boolean(
      match.slotOneUserId &&
      match.slotTwoUserId &&
      seatedIds.has(match.slotOneUserId) &&
      seatedIds.has(match.slotTwoUserId),
    );
    const winnerId = state.winnerId;
    if (!valid) return;
    if (state.isDraw || !winnerId || (winnerId !== match.slotOneUserId && winnerId !== match.slotTwoUserId)) {
      // A drawn Checkers game is replayed with the same two registered entrants.
      if (!(await this.deps.store.claimTournamentMatchStatus(match.id, "live", "ready"))) return;
      const latest = await this.deps.store.tournamentMatch(match.id);
      if (latest) {
        latest.boardMatchId = null;
        latest.boardRoomId = null;
        latest.roomCode = null;
        await this.deps.store.saveTournamentMatch(latest);
        await this.createBoardMatch(latest);
      }
      return;
    }

    const latest = await this.deps.store.completeTournamentMatchIfLive(
      match.id,
      winnerId,
      winnerId === match.slotOneUserId ? match.slotTwoUserId! : match.slotOneUserId!,
      this.now(),
    );
    if (!latest) return;
    await this.advanceCompletedMatch(latest);
  }

  /** Idempotently propagate automatic byes, then mark their bracket progression durable. */
  private async advanceByeMatch(match: BoardTournamentMatchRow): Promise<void> {
    if (match.status !== "bye" || !match.winnerUserId) return;
    if (!match.progressionAdvanced) {
      await this.advanceWinner(match, match.winnerUserId, null);
      const latest = await this.deps.store.tournamentMatch(match.id);
      if (latest?.status === "bye" && !latest.progressionAdvanced) {
        await this.deps.store.saveTournamentMatch({ ...latest, progressionAdvanced: true });
      }
    }
    await this.syncCurrentRound(match.tournamentId);
  }

  /** Idempotently advance both winner/loser feeders, then mark the progression durable. */
  private async advanceCompletedMatch(match: BoardTournamentMatchRow): Promise<void> {
    if (match.status !== "completed" || !match.winnerUserId || !match.loserUserId) return;
    if (!match.progressionAdvanced) {
      await this.advanceWinner(match, match.winnerUserId, match.loserUserId);
      const latest = await this.deps.store.tournamentMatch(match.id);
      if (latest?.status === "completed" && !latest.progressionAdvanced) {
        await this.deps.store.saveTournamentMatch({ ...latest, progressionAdvanced: true });
      }
    }
    await this.syncCurrentRound(match.tournamentId);

    const tournament = await this.deps.store.tournament(match.tournamentId);
    if (!tournament) return;
    const allMatches = await this.deps.store.tournamentMatches(tournament.id);
    const final = allMatches.find((row) => row.label === "Final");
    const thirdPlace = allMatches.find((row) => row.matchKey === "3P");
    if (final?.status === "completed" && (!thirdPlace || ["completed", "cancelled", "bye"].includes(thirdPlace.status))) {
      await this.settleTournament(tournament.id);
    }
  }

  private async settleTournament(tournamentId: string): Promise<void> {
    const tournament = await this.deps.store.tournament(tournamentId);
    if (!tournament || (tournament.status !== "settling" && tournament.status !== "live")) return;
    const matches = await this.deps.store.tournamentMatches(tournamentId);
    const final = matches.find((row) => row.label === "Final");
    if (!final?.winnerUserId) return;
    const thirdPlace = matches.find((row) => row.matchKey === "3P");
    if (thirdPlace && !["completed", "cancelled", "bye"].includes(thirdPlace.status)) return;

    if (tournament.status === "live") {
      if (!(await this.deps.store.claimTournamentStatus(tournamentId, "live", "settling"))) return;
    }
    const entries = (await this.deps.store.tournamentEntries(tournamentId)).filter((entry) => entry.status !== "withdrawn");
    const placements = tournamentPrizePlacements(matches, final.winnerUserId);
    const places = new Map<string, number>();
    for (const placement of placements) {
      places.set(placement.userId, Math.min(places.get(placement.userId) ?? placement.position, placement.position));
    }
    const maxPlaced = Math.max(0, ...places.values());
    const tiedAtLastPlace = [...places.values()].filter((place) => place === maxPlaced).length;
    let nextPlace = maxPlaced > 0 ? maxPlaced + tiedAtLastPlace : 1;
    const eliminationRounds = [...new Set(
      matches.filter((match) => match.status === "completed" && match.loserUserId).map((match) => match.roundNumber),
    )].sort((a, b) => b - a);
    for (const round of eliminationRounds) {
      const newlyPlaced = [...new Set(
        matches.filter((match) => match.status === "completed" && match.roundNumber === round && match.loserUserId)
          .map((match) => match.loserUserId!)
          .filter((userId) => !places.has(userId)),
      )];
      if (newlyPlaced.length === 0) continue;
      for (const userId of newlyPlaced) places.set(userId, nextPlace);
      nextPlace += newlyPlaced.length;
    }
    for (const entry of entries) {
      const place = places.get(entry.userId) ?? null;
      await this.deps.store.saveTournamentEntry({
        ...entry,
        status: place === 1 ? "champion" : "eliminated",
        finalPlace: place,
      });
    }
    const boardEntries: EntryRow[] = [];
    for (const entry of entries) {
      const row = await this.deps.store.entryById(entry.entryId);
      if (row) boardEntries.push(row);
    }

    if (tournament.entryFee === 0) {
      for (const entry of boardEntries) {
        entry.status = "settled";
        entry.updatedAt = this.now();
        await this.deps.store.saveEntry(entry);
      }
    } else {
      const prize = calculatePrizePool({
        buyInPerPlayer: tournament.entryFee,
        participantCount: entries.length,
        formula: tournament.prizeFormula,
        commissionBps: 1000,
      });
      const userIdsByPlace = new Map<number, string[]>();
      for (const placement of placements) {
        const group = userIdsByPlace.get(placement.position) ?? [];
        if (!group.includes(placement.userId)) group.push(placement.userId);
        userIdsByPlace.set(placement.position, group);
      }
      const tierAmounts = [prize.payouts.first, prize.payouts.second, prize.payouts.third];
      const explicitPayouts = new Map<string, number>();
      for (let place = 1; place <= 3; place += 1) {
        const ids = (userIdsByPlace.get(place) ?? []).sort();
        if (ids.length === 0) continue;
        const total = tierAmounts[place - 1] ?? 0;
        const each = Math.floor(total / ids.length);
        let remainder = total - each * ids.length;
        for (const id of ids) {
          const amount = each + (remainder > 0 ? 1 : 0);
          remainder = Math.max(0, remainder - 1);
          if (amount > 0) explicitPayouts.set(id, amount);
        }
      }
      const settled = await settleMatch(this.ledger(), {
        matchId: `tournament:${tournamentId}`,
        game: "checkers",
        prize,
        ranking: placements,
        entries: boardEntries,
        explicitPayouts,
      });
      if (!settled.ok) {
        const latest = await this.deps.store.tournament(tournamentId);
        if (latest) await this.deps.store.saveTournament({ ...latest, settlementStatus: "pending" });
        return;
      }
    }
    const latest = await this.deps.store.tournament(tournamentId);
    if (!latest) return;
    await this.deps.store.saveTournament({
      ...latest,
      status: "completed",
      currentRound: Math.max(latest.currentRound, ...matches.map((match) => match.roundNumber)),
      championUserId: final.winnerUserId,
      settlementStatus: "settled",
      completedAt: this.now(),
    });
  }
}
