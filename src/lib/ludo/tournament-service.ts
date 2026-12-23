import { randomUUID } from "node:crypto";
import type { RulesetId } from "@/lib/games/ludo/types";
import { planBracket, planBracketForEntrants, seededShuffle } from "./bracket";
import { holdHostFee, isLedgerEnabled, refundHeldFee, settleHeldFee, type LudoLedgerDeps } from "./ledger";
import type { LudoMatchService } from "./match-service";
import { rulesetEnabled, rulesetVersionFor, tournamentFeeFor } from "./settings";
import {
  DuplicateKeyError,
  fail,
  type FeeState,
  type LudoStore,
  type MatchRecord,
  type ServiceResult,
  type TournamentEntryRecord,
  type TournamentRecord,
  type TournamentSize,
  type TournamentTableRecord,
} from "./types";

const NAME_RE = /^[\p{L}\p{N} _.\-!']{1,80}$/u;
const MIN_LEAD_MS = 60_000;
const MAX_LEAD_MS = 30 * 24 * 3_600_000;
const SETTLED_ENTRY: TournamentEntryRecord["status"][] = ["eliminated", "champion", "no_show", "withdrawn", "declined"];

export interface TournamentView {
  tournament: TournamentRecord;
  entries: Array<TournamentEntryRecord & { displayName: string }>;
  tables: Array<TournamentTableRecord & { players: Array<{ userId: string; displayName: string }> }>;
  yourEntry: TournamentEntryRecord | null;
  yourTableId: string | null;
  isOrganiser: boolean;
  serverTimeMs: number;
  countdownMs: number;
  feeNote: string;
}

export class LudoTournamentService {
  constructor(
    private readonly deps: { store: LudoStore; matches: LudoMatchService; ledger?: LudoLedgerDeps | null; now?: () => number }
  ) {}

  private now(): number {
    return (this.deps.now ?? (() => Date.now()))();
  }
  private get store(): LudoStore {
    return this.deps.store;
  }

  /** Wire the match hooks so tournaments advance only from verified, completed matches and can be spectated by members. */
  attach(): void {
    const prior = this.deps.matches.hooks;
    this.deps.matches.hooks = {
      ...prior,
      onCompleted: async (m) => {
        await prior.onCompleted?.(m);
        await this.onMatchEnded(m);
      },
      canSpectate: async (m, userId) => {
        if ((await prior.canSpectate?.(m, userId)) === true) return true;
        if (!m.tournamentId) return false;
        const t = await this.store.getTournament(m.tournamentId);
        if (!t) return false;
        if (t.organiserUserId === userId) return true;
        const e = await this.store.getEntry(t.id, userId);
        return Boolean(e && !["invited", "declined", "withdrawn"].includes(e.status));
      },
    };
  }

  private async nameOf(userId: string): Promise<string> {
    return (await this.store.getUser(userId))?.displayName ?? "Player";
  }

  /* ───────────────────────────── create / invite ───────────────────────────── */

  async create(
    organiserId: string,
    input: { name: string; rulesetId: RulesetId; size: number; startsAtMs: number; tableSize?: number; qualifiersPerTable?: number; finalTableSize?: number }
  ): Promise<ServiceResult<{ view: TournamentView }>> {
    const settings = await this.deps.matches.settings();
    const name = String(input.name ?? "").trim();
    if (!NAME_RE.test(name)) return fail(400, "BAD_NAME", "Tournament name must be 1-80 letters, numbers or simple punctuation");
    if (input.rulesetId !== "classic" && input.rulesetId !== "naija") return fail(400, "BAD_RULESET", "Unknown ruleset");
    if (![8, 16, 32, 36].includes(input.size) || !settings.tournamentSizes.includes(input.size)) {
      return fail(400, "BAD_SIZE", "Tournament size must be 8, 16, 32 or 36 players");
    }
    const tableSize = input.tableSize ?? 4;
    const qualifiersPerTable = input.qualifiersPerTable ?? 1;
    const finalTableSize = input.finalTableSize ?? (input.size === 16 ? 4 : input.size === 36 ? 3 : 2);
    if (![2, 3, 4].includes(tableSize)) return fail(400, "BAD_TABLE_SIZE", "Ludo tables must seat 2, 3 or 4 players");
    if (!Number.isInteger(qualifiersPerTable) || qualifiersPerTable < 1 || qualifiersPerTable >= tableSize) {
      return fail(400, "BAD_QUALIFIERS", "Qualifiers per table must be at least 1 and fewer than the table size");
    }
    if (![2, 3, 4].includes(finalTableSize)) return fail(400, "BAD_FINAL_SIZE", "The final table must seat 2, 3 or 4 players");
    try {
      planBracket(input.size as TournamentSize, tableSize, qualifiersPerTable, finalTableSize);
    } catch (error) {
      return fail(400, "INVALID_BRACKET", error instanceof Error ? error.message : "These tournament settings cannot produce a valid bracket");
    }
    if (!rulesetEnabled(settings, input.rulesetId)) return fail(403, "RULESET_DISABLED", "This ruleset is currently unavailable");
    if (await this.store.getSuspension(organiserId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");
    const now = this.now();
    if (!Number.isFinite(input.startsAtMs) || input.startsAtMs < now + MIN_LEAD_MS || input.startsAtMs > now + MAX_LEAD_MS) {
      return fail(400, "BAD_START", "Start time must be between 1 minute and 30 days from now");
    }
    const paid = isLedgerEnabled(this.deps.ledger);
    const feeTrc = paid ? tournamentFeeFor(settings, input.size) : 0;
    const t: TournamentRecord = {
      id: randomUUID(),
      organiserUserId: organiserId,
      name,
      rulesetId: input.rulesetId,
      rulesetVersion: rulesetVersionFor(input.rulesetId),
      size: input.size as TournamentSize,
      tableSize: tableSize as 2 | 3 | 4,
      qualifiersPerTable,
      finalTableSize: finalTableSize as 2 | 3 | 4,
      progressionVersion: 1,
      status: "registration",
      startsAtMs: input.startsAtMs,
      feeTrc,
      feeState: "none",
      currentRound: 0,
      championUserId: null,
      createdAtMs: now,
      launchedAtMs: null,
      completedAtMs: null,
    };
    await this.store.insertTournament(t);
    if (feeTrc > 0) {
      const held = await holdHostFee(this.deps.ledger!, { scope: "tournament", scopeId: t.id, userId: organiserId, amountTrc: feeTrc });
      if (!held.ok) {
        await this.store.updateTournament(t.id, { status: "cancelled", completedAtMs: this.now() });
        return fail(held.code === "INSUFFICIENT_FUNDS_OR_REJECTED" ? 402 : 503, held.code, held.reason);
      }
      await this.store.updateTournament(t.id, { feeState: "held" });
    }
    return this.view(t.id, organiserId);
  }

  async invite(
    organiserId: string,
    tournamentId: string,
    identifiers: string[]
  ): Promise<ServiceResult<{ invited: string[]; unknown: string[]; skipped: string[] }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    if (t.organiserUserId !== organiserId) return fail(403, "NOT_ORGANISER", "Only the organiser can invite players");
    if (t.status !== "registration") return fail(409, "NOT_OPEN", "Registration is closed");
    const ids = (Array.isArray(identifiers) ? identifiers : [])
      .filter((s) => typeof s === "string")
      .map((s) => s.trim().replace(/^@/, ""))
      .filter(Boolean)
      .slice(0, 40);
    if (ids.length === 0) return fail(400, "NO_INVITEES", "Enter at least one TRC ID");
    const users = await this.store.resolveUsers(ids);
    const found = new Set(users.flatMap((u) => [u.id, u.username.toLowerCase()]));
    const unknown = ids.filter((i) => !found.has(i.toLowerCase()));
    const entries = await this.store.listEntries(tournamentId);
    const open = (e: TournamentEntryRecord) => !["declined", "withdrawn"].includes(e.status);
    let used = entries.filter(open).length;
    const invited: string[] = [];
    const skipped: string[] = [];
    for (const u of users) {
      const existing = entries.find((e) => e.userId === u.id);
      if ((existing && open(existing)) || used >= t.size || (await this.store.getSuspension(u.id))) {
        skipped.push(u.username);
        continue;
      }
      const now = this.now();
      await this.store.upsertEntry({
        tournamentId,
        userId: u.id,
        // The organiser entering themselves needs no separate acceptance.
        status: u.id === organiserId ? "registered" : "invited",
        slot: null,
        invitedBy: organiserId,
        invitedAtMs: now,
        registeredAtMs: u.id === organiserId ? now : null,
        readyAtMs: null,
        eliminatedRound: null,
      });
      used += 1;
      invited.push(u.username);
    }
    return { ok: true, invited, unknown, skipped };
  }

  async respond(userId: string, tournamentId: string, accept: boolean): Promise<ServiceResult<{ view?: TournamentView; declined?: boolean }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    const entry = await this.store.getEntry(tournamentId, userId);
    if (!entry || entry.status !== "invited") return fail(403, "NO_INVITE", "You do not have an open invitation to this tournament");
    if (!accept) {
      await this.store.updateEntry(tournamentId, userId, { status: "declined" });
      return { ok: true, declined: true };
    }
    if (t.status !== "registration") return fail(409, "NOT_OPEN", "Registration is closed");
    if (await this.store.getSuspension(userId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");
    await this.store.updateEntry(tournamentId, userId, { status: "registered", registeredAtMs: this.now() });
    return this.view(tournamentId, userId);
  }

  async withdraw(userId: string, tournamentId: string): Promise<ServiceResult<{ withdrawn: boolean }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    const entry = await this.store.getEntry(tournamentId, userId);
    if (!entry || !["invited", "registered", "ready"].includes(entry.status)) return fail(404, "NOT_ENTERED", "You are not registered");
    if (t.status !== "registration") return fail(409, "ALREADY_STARTED", "The tournament has started; you can forfeit by not playing");
    await this.store.updateEntry(tournamentId, userId, { status: "withdrawn", readyAtMs: null });
    return { ok: true, withdrawn: true };
  }

  /** Marks the caller ready for their (current or first) table; a table whose players are all ready starts immediately. */
  async ready(userId: string, tournamentId: string): Promise<ServiceResult<{ view: TournamentView }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    const entry = await this.store.getEntry(tournamentId, userId);
    if (!entry || !["registered", "ready", "active"].includes(entry.status)) return fail(403, "NOT_ENTERED", "You are not an active entrant");
    if (t.status === "registration") {
      await this.store.updateEntry(tournamentId, userId, { status: "ready", readyAtMs: this.now() });
      return this.view(tournamentId, userId);
    }
    if (t.status !== "live") return fail(409, "NOT_OPEN", "This tournament is not running");
    const tables = await this.store.listTables(tournamentId);
    const table = tables.find((x) => x.status === "ready" && x.playerIds.includes(userId));
    if (!table) return fail(409, "NO_TABLE", "You have no table waiting for you right now");
    await this.store.updateEntry(tournamentId, userId, { readyAtMs: this.now() });
    const entries = await this.store.listEntries(tournamentId);
    const allReady = table.playerIds.every((id) => entries.find((e) => e.userId === id)?.readyAtMs);
    if (allReady) await this.startTable(table.id, false);
    return this.view(tournamentId, userId);
  }

  /* ───────────────────────────── launch / cancel ───────────────────────────── */

  async launch(organiserId: string, tournamentId: string): Promise<ServiceResult<{ view: TournamentView }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    if (t.organiserUserId !== organiserId) return fail(403, "NOT_ORGANISER", "Only the organiser can start the tournament");
    if (t.status !== "registration") return fail(409, "NOT_OPEN", "This tournament has already started or ended");
    const res = await this.launchInternal(t);
    if (!res.ok) return res;
    return this.view(tournamentId, organiserId);
  }

  private async launchInternal(t: TournamentRecord): Promise<ServiceResult<object>> {
    const entries = await this.store.listEntries(t.id);
    const registered = entries.filter((e) => ["registered", "ready"].includes(e.status));
    if (registered.length !== t.size) {
      return fail(409, "NOT_FULL", `${registered.length} of ${t.size} players are registered`);
    }
    if (!(await this.store.claimTournamentStatus(t.id, "registration", "live"))) return fail(409, "NOT_OPEN", "Already started");
    const now = this.now();
    const settings = await this.deps.matches.settings();
    const order = seededShuffle(
      registered.map((e) => e.userId).sort(),
      `ludo-tournament:${t.id}`
    );
    for (let i = 0; i < order.length; i += 1) {
      const prev = entries.find((e) => e.userId === order[i])!;
      await this.store.upsertEntry({ ...prev, status: "active", slot: i + 1 });
    }
    const plan = planBracket(t.size, t.tableSize, t.qualifiersPerTable, t.finalTableSize);
    const deadline = now + settings.tournamentReadyGraceSeconds * 1000;
    const initialPlan = t.progressionVersion === 1 ? plan.filter((p) => p.roundNumber === 1) : plan;
    const tables: TournamentTableRecord[] = initialPlan.map((p) => {
      const first = p.roundNumber === 1;
      const start = plan.filter((x) => x.roundNumber === 1).slice(0, p.tableNumber - 1).reduce((sum, x) => sum + x.seatsExpected, 0);
      return {
        id: randomUUID(),
        tournamentId: t.id,
        roundNumber: p.roundNumber,
        tableNumber: p.tableNumber,
        label: p.label,
        isFinal: p.isFinal,
        playerIds: first ? order.slice(start, start + p.seatsExpected) : [],
        seatsExpected: p.seatsExpected,
        matchId: null,
        status: first && p.seatsExpected === 1 ? "completed" : first ? "ready" : "pending",
        winnerUserId: first && p.seatsExpected === 1 ? order[start] ?? null : null,
        qualifierUserIds: first && p.seatsExpected === 1 && order[start] ? [order[start]] : [],
        readyDeadlineAtMs: first && p.seatsExpected > 1 ? deadline : null,
        createdAtMs: now,
      };
    });
    await this.store.insertTables(tables);
    await this.store.updateTournament(t.id, { currentRound: 1, launchedAtMs: now });
    // Tables whose players all readied up during registration start immediately.
    for (const table of tables.filter((x) => x.status === "ready")) await this.startTable(table.id, false);
    if (tables.some((x) => x.roundNumber === 1 && x.seatsExpected === 1)) await this.advance(t.id);
    return { ok: true };
  }

  async cancel(organiserId: string, tournamentId: string): Promise<ServiceResult<{ refunded: string }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    if (t.organiserUserId !== organiserId) return fail(403, "NOT_ORGANISER", "Only the organiser can cancel");
    if (t.status !== "registration") return fail(409, "ALREADY_STARTED", "A running tournament cannot be cancelled");
    const settings = await this.deps.matches.settings();
    return this.closeUnstarted(t, settings.cancelRefundBps);
  }

  /** Staff intervention: cancel a tournament that has not started. Refunds the organiser per the cancel policy. */
  async adminCancel(tournamentId: string): Promise<ServiceResult<{ refunded: string }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    if (t.status !== "registration") return fail(409, "ALREADY_STARTED", "A running tournament cannot be cancelled");
    const settings = await this.deps.matches.settings();
    return this.closeUnstarted(t, settings.cancelRefundBps);
  }
  private async closeUnstarted(t: TournamentRecord, refundBps: number): Promise<ServiceResult<{ refunded: string }>> {
    if (!(await this.store.claimTournamentStatus(t.id, "registration", "cancelled"))) return fail(409, "ALREADY_CLOSED", "Already closed");
    for (const e of await this.store.listEntries(t.id)) {
      if (!SETTLED_ENTRY.includes(e.status)) await this.store.updateEntry(t.id, e.userId, { status: "withdrawn", readyAtMs: null });
    }
    const out = await this.closeFee(t, refundBps);
    await this.store.updateTournament(t.id, { completedAtMs: this.now(), feeState: out.feeState });
    return { ok: true, refunded: out.refundedTrc };
  }

  private async closeFee(t: TournamentRecord, refundBps: number): Promise<{ feeState: FeeState; refundedTrc: string }> {
    if (t.feeTrc <= 0 || !this.deps.ledger) return { feeState: t.feeState, refundedTrc: "0" };
    const settings = await this.deps.matches.settings();
    const res = await refundHeldFee(this.deps.ledger, { scope: "tournament", scopeId: t.id, refundBps, settings });
    if (!res.ok) {
      if (res.code !== "NOTHING_TO_SETTLE") console.error("[ludo] tournament refund failed; sweeper retries", t.id, res.reason);
      return { feeState: t.feeState, refundedTrc: "0" };
    }
    const feeState: FeeState = refundBps >= 10_000 ? "refunded" : refundBps > 0 ? "partial_refund" : "settled";
    return { feeState, refundedTrc: res.refundedTrc };
  }

  /* ───────────────────────────── tables / matches ───────────────────────────── */

  /**
   * Starts a table. With `force` (ready deadline passed) only the players who readied up play; the rest are
   * no-shows. One ready player wins by walkover; none means the table yields no winner. Exactly one caller wins
   * the ready->live claim, so the match is created once.
   */
  async startTable(tableId: string, force: boolean): Promise<void> {
    const table = await this.store.getTable(tableId);
    if (!table || table.status !== "ready") return;
    const t = await this.store.getTournament(table.tournamentId);
    if (!t || t.status !== "live") return;
    const entries = await this.store.listEntries(t.id);
    const readyIds = table.playerIds.filter((id) => entries.find((e) => e.userId === id)?.readyAtMs);
    if (!force && readyIds.length < table.playerIds.length) return;
    if (!(await this.store.claimTableStatus(tableId, "ready", "live"))) return;
    for (const id of table.playerIds.filter((x) => !readyIds.includes(x))) {
      await this.store.updateEntry(t.id, id, { status: "no_show", eliminatedRound: table.roundNumber });
    }
    if (readyIds.length < 2) {
      await this.completeTable(table, readyIds.length ? [readyIds[0]] : [], null);
      return;
    }
    try {
      const participants = await Promise.all(readyIds.map(async (id) => ({ userId: id, displayName: await this.nameOf(id) })));
      const match = await this.deps.matches.createMatch({
        kind: "tournament",
        rulesetId: t.rulesetId,
        participants,
        tournamentId: t.id,
        tournamentTableId: table.id,
      });
      await this.store.updateTable(tableId, { matchId: match.id, playerIds: readyIds });
    } catch (err) {
      console.error("[ludo] tournament table match failed; will retry", err);
      await this.store.claimTableStatus(tableId, "live", "ready");
    }
  }

  /** Completion hook for every ended match; only tournament matches do anything, and only once. */
  async onMatchEnded(hint: MatchRecord): Promise<void> {
    if (!hint.tournamentId || !hint.tournamentTableId) return;
    // Never trust the caller's copy: re-read the stored match so only a verified, persisted result can advance a bracket.
    const match = await this.store.getMatch(hint.id);
    if (!match || !["completed", "cancelled", "abandoned"].includes(match.status)) return;
    if (match.tournamentId !== hint.tournamentId || match.tournamentTableId !== hint.tournamentTableId) return;
    const table = await this.store.getTable(match.tournamentTableId!);
    if (!table || table.status !== "live" || table.matchId !== match.id) return;
    if (match.status === "completed") {
      // Placements are read from persisted engine state and mapped through this match's persisted seats.
      // Client hints, unseated users, AI seats, and forfeited players can never qualify.
      const players = await this.store.getPlayers(match.id);
      const finishOrder = Array.isArray(match.state.finishOrder) ? match.state.finishOrder : [];
      const forfeited = new Set(match.state.forfeited ?? []);
      const placements: string[] = [];
      for (const color of finishOrder) {
        const player = players.find((p) => p.color === color);
        if (!player?.userId || player.forfeited || forfeited.has(color) || !table.playerIds.includes(player.userId)) continue;
        if (!placements.includes(player.userId)) placements.push(player.userId);
      }
      const winner = placements[0];
      const verifiedWinner = players.find((p) => p.userId && p.userId === match.winnerUserId && table.playerIds.includes(p.userId));
      const isConsistent = Boolean(winner && verifiedWinner && verifiedWinner.userId === winner);
      const tournament = await this.store.getTournament(table.tournamentId);
      const qualifierLimit = Math.min(tournament?.qualifiersPerTable ?? 1, Math.max(1, table.playerIds.length - 1));
      await this.completeTable(table, isConsistent ? placements.slice(0, qualifierLimit) : [], match.id);
    } else {
      await this.completeTable(table, [], match.id); // cancelled / abandoned: no verified placements
    }
  }

  private async completeTable(table: TournamentTableRecord, qualifierUserIds: string[], matchId: string | null): Promise<void> {
    const qualifiers = [...new Set(qualifierUserIds)].filter((id) => table.playerIds.includes(id));
    const winnerUserId = qualifiers[0] ?? null;
    const completed = await this.store.completeTableIfLive(table.id, {
      winnerUserId,
      qualifierUserIds: qualifiers,
      ...(matchId ? { matchId } : {}),
    });
    if (!completed) return;
    for (const id of table.playerIds) {
      if (qualifiers.includes(id)) continue;
      const e = await this.store.getEntry(table.tournamentId, id);
      if (e && e.status !== "no_show") await this.store.updateEntry(table.tournamentId, id, { status: "eliminated", eliminatedRound: table.roundNumber });
    }
    await this.advance(table.tournamentId);
  }

  /** Dispatch legacy pre-generated brackets separately from new round-by-round tournaments. */
  private async advance(tournamentId: string): Promise<void> {
    const tournament = await this.store.getTournament(tournamentId);
    if (!tournament || tournament.status !== "live") return;
    if (tournament.progressionVersion === 0) return this.advanceLegacy(tournamentId);
    return this.advanceDynamic(tournament);
  }

  /** Build the next round from actual verified qualifiers, not the planned full-field count. */
  private async advanceDynamic(tournament: TournamentRecord): Promise<void> {
    const tables = await this.store.listTables(tournament.id);
    const currentRound = tables.filter((table) => table.roundNumber === tournament.currentRound);
    if (currentRound.length === 0 || currentRound.some((table) => table.status !== "completed")) return;

    const finalTable = currentRound.find((table) => table.isFinal);
    if (finalTable) {
      return this.finish(tournament, finalTable.qualifierUserIds?.[0] ?? finalTable.winnerUserId);
    }

    const qualified = currentRound.flatMap((table) =>
      (table.qualifierUserIds ?? []).filter((id) => table.playerIds.includes(id))
    );
    const entrants = [...new Set(qualified)];
    if (entrants.length === 0) return this.finish(tournament, null);
    if (entrants.length === 1) return this.finish(tournament, entrants[0]);

    const settings = await this.deps.matches.settings();
    const now = this.now();
    const nextRound = tournament.currentRound + 1;
    const deadline = now + settings.tournamentReadyGraceSeconds * 1000;
    const shuffled = seededShuffle(entrants, "ludo-tournament-round:" + tournament.id + ":" + nextRound);
    const nextTables: TournamentTableRecord[] = [];

    if (entrants.length <= tournament.finalTableSize) {
      nextTables.push({
        id: randomUUID(),
        tournamentId: tournament.id,
        roundNumber: nextRound,
        tableNumber: 1,
        label: "Final",
        isFinal: true,
        playerIds: shuffled,
        seatsExpected: shuffled.length,
        matchId: null,
        status: "ready",
        winnerUserId: null,
        qualifierUserIds: [],
        readyDeadlineAtMs: deadline,
        createdAtMs: now,
      });
    } else {
      const plan = planBracketForEntrants(entrants.length, tournament.tableSize, tournament.qualifiersPerTable, tournament.finalTableSize);
      const firstStage = plan.filter((table) => table.roundNumber === 1 && !table.isFinal);
      let cursor = 0;
      for (const planned of firstStage) {
        const assigned = shuffled.slice(cursor, cursor + planned.seatsExpected);
        cursor += planned.seatsExpected;
        if (assigned.length === 0) continue;
        const isBye = assigned.length === 1;
        const tableNumber = nextTables.length + 1;
        nextTables.push({
          id: randomUUID(),
          tournamentId: tournament.id,
          roundNumber: nextRound,
          tableNumber,
          label: isBye ? "Round " + nextRound + " · Bye " + tableNumber : "Round " + nextRound + " · Table " + tableNumber,
          isFinal: false,
          playerIds: assigned,
          seatsExpected: assigned.length,
          matchId: null,
          status: isBye ? "completed" : "ready",
          winnerUserId: isBye ? assigned[0] : null,
          qualifierUserIds: isBye ? assigned : [],
          readyDeadlineAtMs: isBye ? null : deadline,
          createdAtMs: now,
        });
      }
    }

    if (nextTables.length === 0) return this.finish(tournament, null);
    // Clear readiness before publishing the next round. Repeating this after a crash is safe.
    for (const id of entrants) {
      await this.store.updateEntry(tournament.id, id, { readyAtMs: null, status: "active" });
    }
    try {
      await this.store.insertTables(nextTables);
    } catch (error) {
      // Concurrent completion hooks or a crash after insert may leave the deterministic round already present.
      if (!(error instanceof DuplicateKeyError)) throw error;
      const persisted = await this.store.listTables(tournament.id);
      if (!persisted.some((table) => table.roundNumber === nextRound)) throw error;
    }
    await this.store.updateTournament(tournament.id, { currentRound: nextRound });
  }
  /** Compatibility path for tournaments launched before round-by-round bracket generation. */
  private async advanceLegacy(tournamentId: string): Promise<void> {
    const t = await this.store.getTournament(tournamentId);
    if (!t || t.status !== "live") return;
    const plan = planBracket(t.size, t.tableSize, t.qualifiersPerTable, t.finalTableSize);
    const settings = await this.deps.matches.settings();
    const now = this.now();
    const rounds = [...new Set(plan.map((p) => p.roundNumber))].sort((a, b) => a - b);

    for (const roundNumber of rounds) {
      const roundPlan = plan.filter((p) => p.roundNumber === roundNumber).sort((a, b) => a.tableNumber - b.tableNumber);
      const feederNumbers = roundPlan[0]?.feeders ?? [];
      if (feederNumbers.length === 0) continue;

      const current = await this.store.listTables(tournamentId);
      const roundRows = roundPlan.map((p) => current.find((x) => x.roundNumber === roundNumber && x.tableNumber === p.tableNumber));
      if (roundRows.every((row) => !row || row.status !== "pending")) continue;
      const feeders = current
        .filter((x) => x.roundNumber === roundNumber - 1 && feederNumbers.includes(x.tableNumber))
        .sort((a, b) => a.tableNumber - b.tableNumber);
      if (feeders.length !== feederNumbers.length || feeders.some((f) => f.status !== "completed")) continue;

      const qualifiedIds = feeders.flatMap((feeder) =>
        (feeder.qualifierUserIds ?? []).filter((id) => feeder.playerIds.includes(id))
      );
      const uniqueIds = [...new Set(qualifiedIds)];
      const expectedEntrants = roundPlan.reduce((sum, p) => sum + p.seatsExpected, 0);
      if (uniqueIds.length > expectedEntrants) {
        console.error("[ludo] tournament advancement rejected: qualifiers exceed planned seats", tournamentId, roundNumber);
        return;
      }
      // Rebalance if no-shows or cancellations reduced the number of verified qualifiers.
      // Keep entrants evenly distributed and never create more tables than the planned round contains.
      const activeTableCount = uniqueIds.length === 0
        ? 0
        : Math.min(roundPlan.length, Math.ceil(uniqueIds.length / t.tableSize));
      const baseSeats = activeTableCount > 0 ? Math.floor(uniqueIds.length / activeTableCount) : 0;
      const extraSeats = activeTableCount > 0 ? uniqueIds.length % activeTableCount : 0;
      const groupSizes = Array.from(
        { length: activeTableCount },
        (_, index) => baseSeats + (index < extraSeats ? 1 : 0)
      );
      const shuffled = seededShuffle(uniqueIds, "ludo-tournament-round:" + tournamentId + ":" + roundNumber);
      let cursor = 0;
      for (let index = 0; index < roundPlan.length; index += 1) {
        const p = roundPlan[index];
        const row = roundRows[index];
        const groupSize = groupSizes[index] ?? 0;
        const assigned = shuffled.slice(cursor, cursor + groupSize);
        cursor += groupSize;
        if (!row || row.status !== "pending") continue;

        if (assigned.length === 0) {
          await this.store.populatePendingTable(row.id, {
            playerIds: [],
            seatsExpected: p.seatsExpected,
            winnerUserId: null,
            qualifierUserIds: [],
            status: "completed",
            readyDeadlineAtMs: null,
          });
          continue;
        }
        if (assigned.length === 1) {
          const populated = await this.store.populatePendingTable(row.id, {
            playerIds: assigned,
            seatsExpected: 1,
            winnerUserId: assigned[0],
            qualifierUserIds: assigned,
            status: "completed",
            readyDeadlineAtMs: null,
          });
          if (populated) await this.store.updateEntry(tournamentId, assigned[0], { readyAtMs: null, status: "active" });
          continue;
        }

        const populated = await this.store.populatePendingTable(row.id, {
          playerIds: assigned,
          seatsExpected: assigned.length,
          winnerUserId: null,
          qualifierUserIds: [],
          status: "ready",
          readyDeadlineAtMs: now + settings.tournamentReadyGraceSeconds * 1000,
        });
        if (populated) {
          for (const id of assigned) await this.store.updateEntry(tournamentId, id, { readyAtMs: null, status: "active" });
        }
      }
      await this.store.updateTournament(tournamentId, { currentRound: roundNumber });
    }

    const fresh = await this.store.listTables(tournamentId);
    const finalTable = fresh.find((x) => x.isFinal);
    if (finalTable && finalTable.status === "completed") {
      await this.finish(t, finalTable.qualifierUserIds?.[0] ?? finalTable.winnerUserId);
    }
  }
  private async finish(t: TournamentRecord, champion: string | null): Promise<void> {
    if (!(await this.store.claimTournamentStatus(t.id, "live", "completed"))) return;
    const settings = await this.deps.matches.settings();
    let feeState: FeeState = t.feeState;
    if (champion) {
      for (const entry of await this.store.listEntries(t.id)) {
        if (entry.userId !== champion && entry.status === "active") {
          await this.store.updateEntry(t.id, entry.userId, { status: "eliminated" });
        }
      }
      await this.store.updateEntry(t.id, champion, { status: "champion" });
      if (t.feeTrc > 0 && this.deps.ledger) {
        const res = await settleHeldFee(this.deps.ledger, { scope: "tournament", scopeId: t.id, settings });
        if (res.ok) feeState = "settled";
        else if (res.code !== "NOTHING_TO_SETTLE") console.error("[ludo] tournament settle failed; sweeper retries", t.id, res.reason);
      }
    } else {
      feeState = (await this.closeFee(t, settings.abandonedRefundBps)).feeState;
    }
    await this.store.updateTournament(t.id, { championUserId: champion, completedAtMs: this.now(), feeState });
    // Bookkeeping: every entrant who actually played counts toward tournament stats.
    for (const e of await this.store.listEntries(t.id)) {
      if (["eliminated", "champion"].includes(e.status)) await this.store.bumpTournamentStats(e.userId, e.userId === champion);
    }
  }

  /* ───────────────────────────── views ───────────────────────────── */

  async view(tournamentId: string, userId: string, isStaff = false): Promise<ServiceResult<{ view: TournamentView }>> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) return fail(404, "TOURNAMENT_NOT_FOUND", "Tournament not found");
    const entries = await this.store.listEntries(tournamentId);
    const mine = entries.find((e) => e.userId === userId) ?? null;
    const isOrganiser = t.organiserUserId === userId;
    if (!mine && !isOrganiser && !isStaff) return fail(403, "NOT_IN_TOURNAMENT", "You are not part of this tournament");
    const names = new Map<string, string>();
    const nameFor = async (id: string) => {
      if (!names.has(id)) names.set(id, await this.nameOf(id));
      return names.get(id)!;
    };
    const tables = await this.store.listTables(tournamentId);
    const now = this.now();
    return {
      ok: true,
      view: {
        tournament: t,
        entries: await Promise.all(entries.map(async (e) => ({ ...e, displayName: await nameFor(e.userId) }))),
        tables: await Promise.all(
          tables.map(async (x) => ({
            ...x,
            players: await Promise.all(x.playerIds.map(async (id) => ({ userId: id, displayName: await nameFor(id) }))),
          }))
        ),
        yourEntry: mine,
        yourTableId: tables.find((x) => x.status !== "completed" && x.playerIds.includes(userId))?.id ?? null,
        isOrganiser,
        serverTimeMs: now,
        countdownMs: Math.max(0, t.startsAtMs - now),
        feeNote:
          t.feeTrc > 0
            ? `The organiser paid the ${t.feeTrc} TRC hosting fee. Invited players enter free.`
            : "No hosting fee (paid features are off or this size is free).",
      },
    };
  }

  async listMine(userId: string): Promise<ServiceResult<{ tournaments: TournamentRecord[] }>> {
    return { ok: true, tournaments: await this.store.listTournaments({ userId, limit: 30 }) };
  }

  async listInvites(userId: string): Promise<ServiceResult<{ invites: Array<{ tournament: TournamentRecord; organiserName: string }> }>> {
    const entries = (await this.store.listEntriesForUser(userId)).filter((e) => e.status === "invited");
    const out: Array<{ tournament: TournamentRecord; organiserName: string }> = [];
    for (const e of entries) {
      const t = await this.store.getTournament(e.tournamentId);
      if (t && t.status === "registration") out.push({ tournament: t, organiserName: await this.nameOf(t.organiserUserId) });
    }
    return { ok: true, invites: out };
  }

  /* ───────────────────────────── sweeper ───────────────────────────── */

  async sweep(): Promise<{ launched: number; cancelled: number; tablesStarted: number; reconciled: number }> {
    const now = this.now();
    const settings = await this.deps.matches.settings();
    let launched = 0;
    let cancelled = 0;
    let tablesStarted = 0;
    let reconciled = 0;

    for (const t of await this.store.listTournaments({ status: "registration", limit: 100 })) {
      if (t.startsAtMs > now) continue;
      const res = await this.launchInternal(t);
      if (res.ok) launched += 1;
      else if (res.code === "NOT_FULL") {
        const c = await this.closeUnstarted(t, settings.expiryRefundBps);
        if (c.ok) cancelled += 1;
      }
    }

    for (const t of await this.store.listTournaments({ status: "live", limit: 100 })) {
      const tables = await this.store.listTables(t.id);
      for (const table of tables) {
        if (table.status === "ready" && table.readyDeadlineAtMs !== null && table.readyDeadlineAtMs <= now) {
          await this.startTable(table.id, true);
          tablesStarted += 1;
        } else if (table.status === "live" && table.matchId) {
          const m = await this.store.getMatch(table.matchId);
          if (m && ["completed", "cancelled", "abandoned"].includes(m.status)) {
            await this.onMatchEnded(m);
            reconciled += 1;
          }
        } else if (table.status === "live" && !table.matchId && (table.readyDeadlineAtMs ?? 0) + 60_000 < now) {
          // A crash between the ready->live claim and match creation: put it back so it restarts.
          await this.store.claimTableStatus(table.id, "live", "ready");
        }
      }
      await this.advance(t.id);
    }

    for (const t of await this.store.listTournaments({ status: "completed", limit: 30 })) {
      if (t.feeTrc > 0 && t.feeState !== "settled" && t.feeState !== "refunded" && t.championUserId && this.deps.ledger) {
        const res = await settleHeldFee(this.deps.ledger, { scope: "tournament", scopeId: t.id, settings });
        if (res.ok) await this.store.updateTournament(t.id, { feeState: "settled" });
      }
    }
    return { launched, cancelled, tablesStarted, reconciled };
  }
}
