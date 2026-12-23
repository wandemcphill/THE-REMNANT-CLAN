/**
 * Server-authoritative TRC Whot match lifecycle: creation, per-viewer snapshots, validated actions (CAS commit,
 * idempotent client action ids), turn timers, disconnect/abandon policy, completion, settlement and result recording.
 *
 * The full state (all hands, market order, 128-bit shuffle entropy) lives only here and in the database. Clients
 * receive `toPlayerView` / `toSpectatorView` projections, never the state itself.
 */
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import {
  applyPlayerAction,
  createWhotMatch,
  getLegalMoves,
  type LegalMovesResult,
  type PlayerAction,
  type WhotMatchState,
} from "@/lib/games/whot/engine/whotEngine";
import { toPlayerView, toSpectatorView } from "@/lib/games/whot/engine/view";
import { calculatePrizePool, PRIZE_PRESETS, type PrizeDistributionFormula, type PrizePoolBreakdown } from "@/lib/games/whot/marketplace/finance";
import type { WhotRuleset } from "@/lib/games/whot/rulesets/types";
import type { PlayableShape } from "@/lib/games/whot/cards/catalogue";
import { allocatePayouts, refundEntry, settlePot, type LedgerDeps, type RankedPlayer } from "./ledger";
import { hashToken, issueSeatToken, verifySeatToken } from "./session-token";
import { loadSettings } from "./settings";
import {
  fail,
  ok,
  type EntryRow,
  type MatchKind,
  type MatchPlayerRow,
  type MatchResult,
  type MatchRow,
  type MatchStatus,
  type ResultRow,
  type ServiceResult,
  type WhotStore,
} from "./types";

export const ROUND_BREAK_MS = 8_000;
export const CONNECTED_WINDOW_MS = 20_000;
export const MAX_MATCH_MS = 3 * 60 * 60 * 1000;
const LATE_ACTION_SLACK_MS = 3_000;
const MAX_STORED_ACTION_IDS = 50;
const ACTION_ID_RE = /^[A-Za-z0-9_\-:.]{8,64}$/;

export interface SeatInit {
  userId: string;
  displayName: string;
  avatarId: string;
  entryId: string | null;
}

export interface CreateMatchInput {
  id?: string;
  kind: MatchKind;
  ranked: boolean;
  title?: string;
  ruleset: WhotRuleset;
  stake: number;
  seats: SeatInit[];
  roomId?: string | null;
  tournamentId?: string | null;
  tournamentTableId?: string | null;
  cardTheme?: string;
  tableTheme?: string;
  spectatorsAllowed?: boolean;
  formula?: PrizeDistributionFormula;
}

export interface PublicPlayer {
  seat: number;
  userId: string;
  displayName: string;
  username?: string | null;
  profilePhotoUrl?: string | null;
  avatarId: string;
  connected: boolean;
  forfeited: boolean;
  missedTurns: number;
  finalPosition: number | null;
}

export interface PublicMatch {
  id: string;
  kind: MatchKind;
  status: MatchStatus;
  ranked: boolean;
  title: string;
  rulesetId: string;
  rulesetName: string;
  playerCount: number;
  stakeTrc: number;
  prize: PrizePoolBreakdown | null;
  roomId: string | null;
  tournamentId: string | null;
  cardTheme: string;
  tableTheme: string;
  spectatorsAllowed: boolean;
  version: number;
  turnDeadlineAt: number | null;
  settlementStatus: MatchRow["settlementStatus"];
  result: MatchResult | null;
  players: PublicPlayer[];
  createdAt: number;
  startedAt: number | null;
  completedAt: number | null;
}

export interface MatchSnapshot {
  serverTime: number;
  role: "player" | "spectator";
  youUserId: string;
  match: PublicMatch;
  state: WhotMatchState;
  legal: LegalMovesResult | null;
  spectatorCount: number;
}

export type ClientAction =
  | { type: "play_card"; cardId: string; declaredShape?: PlayableShape; clientActionId: string }
  | { type: "declare_whot_shape"; shape: PlayableShape; clientActionId: string }
  | { type: "draw_card"; clientActionId: string }
  | { type: "announce_last_card"; clientActionId: string }
  | { type: "start_next_round"; clientActionId: string }
  | { type: "resign"; clientActionId: string };

export interface MatchHooks {
  /** Match finished AND settled (idempotent). */
  onCompleted?: (match: MatchRow) => Promise<void>;
  /** Match cancelled / abandoned and refunded (idempotent). */
  onTerminated?: (match: MatchRow) => Promise<void>;
}

export interface MatchServiceDeps {
  store: WhotStore;
  ledger: LedgerDeps;
  now?: () => number;
  /** Realtime hint (broadcast ping). Best effort; polling is the guaranteed path. */
  notify?: (matchId: string, version: number) => void;
  /** Extra access check for spectators (private rooms). */
  canSpectate?: (match: MatchRow, userId: string, ctx: { code?: string }) => Promise<boolean>;
  /** For tournament table matches: is this the final table / a first-round table? (drives champion + played flags). */
  tournamentInfo?: (match: MatchRow) => Promise<{ isFinal: boolean; firstRound: boolean }>;
}

/** Positions: engine standings are userId-keyed (player ids ARE user ids in server matches). */
export function fitFormula(formula: PrizeDistributionFormula, participants: number): PrizeDistributionFormula {
  if (participants >= 3 || !formula.thirdPlaceEnabled) return formula;
  // Not enough players for a third place: the share rolls into second.
  return {
    ...formula,
    presetId: "custom",
    secondPlacePercent: formula.secondPlacePercent + formula.thirdPlacePercent,
    thirdPlaceEnabled: false,
    thirdPlacePercent: 0,
  };
}

export function rankPointsFor(ranked: boolean, position: number, forfeited: boolean, players: number): number {
  if (!ranked) return 0;
  if (forfeited) return -20;
  if (position === 1) return 20 + 5 * (players - 2);
  if (players >= 3 && position === 2) return 5;
  return -10;
}

const shuffleCrypto = <T,>(items: readonly T[]): T[] => {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

function mostCommonShape(state: WhotMatchState, playerId: string): PlayableShape {
  const hand = state.players.find((p) => p.id === playerId)?.hand ?? [];
  const counts = new Map<PlayableShape, number>();
  for (const c of hand) if (!c.isWhot) counts.set(c.shape as PlayableShape, (counts.get(c.shape as PlayableShape) ?? 0) + 1);
  let best: PlayableShape = "ball";
  let n = -1;
  for (const [s, c] of counts) if (c > n) [best, n] = [s, c];
  return best;
}

/** What the server plays for a player who ran out of time. Never anything that needs a human choice beyond a shape. */
export function autoAction(state: WhotMatchState, playerId: string, actionId: string): PlayerAction | null {
  if (state.phase === "awaiting_whot_shape" && state.awaitingWhotPlayerId === playerId) {
    return { type: "declare_whot_shape", playerId, shape: mostCommonShape(state, playerId), actionId };
  }
  if (state.phase !== "playing") return null;
  const legal = getLegalMoves(state, playerId);
  const me = state.players.find((p) => p.id === playerId);
  if (state.ruleset.timeoutAction === "auto_play_first_legal" && legal.playableCardIds.length > 0 && !legal.mustResolvePenalty && me) {
    const card = me.hand.find((c) => c.id === legal.playableCardIds[0]);
    if (card) return { type: "play_card", playerId, cardId: card.id, declaredShape: card.isWhot ? mostCommonShape(state, playerId) : undefined, actionId };
  }
  if (legal.canDraw) return { type: "draw_card", playerId, actionId };
  if (legal.playableCardIds.length > 0 && me) {
    const card = me.hand.find((c) => c.id === legal.playableCardIds[0])!;
    return { type: "play_card", playerId, cardId: card.id, declaredShape: card.isWhot ? mostCommonShape(state, playerId) : undefined, actionId };
  }
  return null;
}

export class WhotMatchService {
  hooks: MatchHooks = {};
  constructor(private readonly deps: MatchServiceDeps) {}

  /** Late-bound collaborators (rooms and tournaments are built after the match service). */
  bind(extra: Pick<MatchServiceDeps, "canSpectate" | "tournamentInfo">): void {
    if (extra.canSpectate) this.deps.canSpectate = extra.canSpectate;
    if (extra.tournamentInfo) this.deps.tournamentInfo = extra.tournamentInfo;
  }

  private get store() {
    return this.deps.store;
  }
  private now() {
    return (this.deps.now ?? Date.now)();
  }

  // ── creation ───────────────────────────────────────────────────────────────

  async createMatch(input: CreateMatchInput): Promise<MatchRow> {
    if (input.seats.length < 2 || input.seats.length > 6) throw new Error("A match needs 2 to 6 players");
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    const id = input.id ?? randomUUID();
    const seats = shuffleCrypto(input.seats);
    const ruleset: WhotRuleset = { ...input.ruleset };
    const entropy = randomBytes(16).toString("hex");
    const state = createWhotMatch({
      matchId: id,
      seed: randomInt(1, 2 ** 31),
      entropy,
      ruleset,
      cardTheme: (input.cardTheme ?? "classic_nigerian") as never,
      seats: seats.map((s) => ({ id: s.userId, displayName: s.displayName, avatarId: s.avatarId, kind: "human" as const })),
    });
    const prize =
      input.stake > 0
        ? calculatePrizePool({
            buyInPerPlayer: input.stake,
            participantCount: seats.length,
            formula: fitFormula(input.formula ?? PRIZE_PRESETS.winner_takes_all, seats.length),
          })
        : null;
    const timer = this.timerMs(ruleset, settings.turnTimerSeconds);
    const row = await this.store.insert("matches", {
      id,
      kind: input.kind,
      ranked: input.ranked,
      title: input.title?.slice(0, 80) || "TRC Whot Arena",
      rulesetId: ruleset.id,
      rulesetVersion: ruleset.version,
      ruleset,
      playerCount: seats.length,
      stakeTrc: input.stake,
      status: "live",
      state,
      stateVersion: 0,
      eventSeq: state.events.length,
      roomId: input.roomId ?? null,
      tournamentId: input.tournamentId ?? null,
      tournamentTableId: input.tournamentTableId ?? null,
      cardTheme: input.cardTheme ?? "classic_nigerian",
      tableTheme: input.tableTheme ?? "obsidian_gold",
      spectatorsAllowed: input.spectatorsAllowed ?? true,
      prize,
      winnerUserId: null,
      result: null,
      settlementStatus: "none",
      turnDeadlineAt: now + timer,
      createdAt: now,
      startedAt: now,
      completedAt: null,
      updatedAt: now,
    });
    for (const [seat, s] of seats.entries()) {
      await this.store.insert("matchPlayers", {
        matchId: id,
        seat,
        userId: s.userId,
        displayName: s.displayName,
        avatarId: s.avatarId,
        entryId: s.entryId,
        sessionTokenHash: null,
        sessionExpiresAt: null,
        connected: false,
        lastSeenAt: null,
        forfeited: false,
        missedTurns: 0,
        finalPosition: null,
      });
      if (s.entryId) await this.store.update("entries", { id: s.entryId, status: { in: ["held", "free"] } }, { status: "in_match", matchId: id, updatedAt: now });
    }
    for (const e of state.events) {
      await this.store.insert("matchEvents", { matchId: id, seq: e.seq, type: e.type, actorUserId: null, clientActionId: null, payload: e.payload });
    }
    return row;
  }

  private timerMs(ruleset: WhotRuleset, fallbackSeconds: number): number {
    const s = ruleset.turnTimerSeconds > 0 ? ruleset.turnTimerSeconds : fallbackSeconds;
    return Math.max(10, Math.min(300, s)) * 1000;
  }

  // ── reads ──────────────────────────────────────────────────────────────────

  load(matchId: string): Promise<MatchRow | null> {
    return this.store.one("matches", { id: matchId });
  }

  players(matchId: string): Promise<MatchPlayerRow[]> {
    return this.store.select("matchPlayers", { matchId }, { order: ["seat", "asc"] });
  }

  /** The live match a user is currently seated in (one at a time), if any. */
  async activeMatchFor(userId: string): Promise<MatchRow | null> {
    const seats = await this.store.select("matchPlayers", { userId, forfeited: false });
    if (seats.length === 0) return null;
    const live = await this.store.select("matches", { id: { in: seats.map((s) => s.matchId) }, status: "live" }, { order: ["createdAt", "desc"], limit: 1 });
    return live[0] ?? null;
  }

  toPublic(match: MatchRow, players: MatchPlayerRow[]): PublicMatch {
    const now = this.now();
    return {
      id: match.id,
      kind: match.kind,
      status: match.status,
      ranked: match.ranked,
      title: match.title,
      rulesetId: match.rulesetId,
      rulesetName: match.ruleset.name,
      playerCount: match.playerCount,
      stakeTrc: match.stakeTrc,
      prize: match.prize,
      roomId: match.roomId,
      tournamentId: match.tournamentId,
      cardTheme: match.cardTheme,
      tableTheme: match.tableTheme,
      spectatorsAllowed: match.spectatorsAllowed,
      version: match.stateVersion,
      turnDeadlineAt: match.turnDeadlineAt,
      settlementStatus: match.settlementStatus,
      result: match.result,
      players: players.map((p) => ({
        seat: p.seat,
        userId: p.userId,
        displayName: p.displayName,
        avatarId: p.avatarId,
        connected: !p.forfeited && p.lastSeenAt != null && now - p.lastSeenAt < CONNECTED_WINDOW_MS,
        forfeited: p.forfeited,
        missedTurns: p.missedTurns,
        finalPosition: p.finalPosition,
      })),
      createdAt: match.createdAt,
      startedAt: match.startedAt,
      completedAt: match.completedAt,
    };
  }

  async snapshot(matchId: string, viewerId: string, ctx: { code?: string } = {}): Promise<ServiceResult<{ snapshot: MatchSnapshot }>> {
    let match = await this.load(matchId);
    if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    let players = await this.players(matchId);
    const seat = players.find((p) => p.userId === viewerId);
    const now = this.now();
    if (!seat) {
      if (!match.spectatorsAllowed) return fail(403, "SPECTATING_DISABLED", "This match does not allow spectators");
      if (this.deps.canSpectate && !(await this.deps.canSpectate(match, viewerId, ctx))) {
        return fail(403, "PRIVATE_MATCH", "This is a private table");
      }
    }
    // Lazy enforcement: whoever polls a stale match drives its timers forward.
    if (match.status === "live" && (this.isDue(match, now) || (await this.hasStalePlayers(match, players, now)))) {
      await this.processMatch(matchId);
      match = (await this.load(matchId)) ?? match;
      players = await this.players(matchId);
    }
    let spectatorCount = 0;
    if (seat) {
      if (match.status === "live" && (!seat.connected || seat.lastSeenAt == null || now - seat.lastSeenAt > 4_000)) {
        await this.store.update("matchPlayers", { matchId, seat: seat.seat }, { connected: true, lastSeenAt: now });
        players = players.map((p) => (p.seat === seat.seat ? { ...p, connected: true, lastSeenAt: now } : p));
      }
    } else {
      await this.store.upsert("spectators", { matchId, userId: viewerId, lastSeenAt: now }, ["matchId", "userId"]);
    }
    spectatorCount = await this.store.count("spectators", { matchId, lastSeenAt: { gte: now - 30_000 } });
    const view = seat ? toPlayerView(match.state, viewerId) : toSpectatorView(match.state);
    view.events = view.events.slice(-80);
    return ok({
      snapshot: {
        serverTime: now,
        role: seat ? "player" : "spectator",
        youUserId: viewerId,
        match: this.toPublic(match, players),
        state: view,
        legal: seat && match.status === "live" && !seat.forfeited ? getLegalMoves(match.state, viewerId) : null,
        spectatorCount,
      },
    });
  }

  async issueSession(matchId: string, userId: string): Promise<ServiceResult<{ token: string; expiresAt: number }>> {
    const match = await this.load(matchId);
    if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    const seat = (await this.players(matchId)).find((p) => p.userId === userId);
    if (!seat) return fail(403, "NOT_SEATED", "You are not seated in this match");
    if (seat.forfeited) return fail(409, "FORFEITED", "You have left this match");
    if (match.status !== "live") return fail(409, "MATCH_NOT_LIVE", "This match is not live");
    const now = this.now();
    const t = issueSeatToken({ matchId, userId, nowMs: now });
    await this.store.update("matchPlayers", { matchId, seat: seat.seat }, { sessionTokenHash: t.tokenHash, sessionExpiresAt: t.expiresAtMs, connected: true, lastSeenAt: now });
    return ok({ token: t.token, expiresAt: t.expiresAtMs });
  }

  // ── actions ────────────────────────────────────────────────────────────────

  private isDue(match: MatchRow, now: number): boolean {
    return match.status === "live" && match.turnDeadlineAt != null && now >= match.turnDeadlineAt;
  }

  private async graceMs(): Promise<number> {
    return (await loadSettings(this.store, this.now())).reconnectGraceSeconds * 1000;
  }

  private async hasStalePlayers(match: MatchRow, players: MatchPlayerRow[], now: number): Promise<boolean> {
    const grace = await this.graceMs();
    return players.some((p) => !p.forfeited && this.isStale(match, p, now, grace));
  }

  private isStale(match: MatchRow, p: MatchPlayerRow, now: number, grace: number): boolean {
    const ref = p.lastSeenAt ?? match.startedAt ?? match.createdAt;
    return now - ref > grace;
  }

  async act(input: { matchId: string; userId: string; token: string | null | undefined; action: ClientAction }): Promise<ServiceResult<{ snapshot: MatchSnapshot; replayed: boolean }>> {
    const { matchId, userId, action } = input;
    if (!action || typeof action.clientActionId !== "string" || !ACTION_ID_RE.test(action.clientActionId)) {
      return fail(400, "INVALID_ACTION_ID", "clientActionId must be 8-64 URL-safe characters");
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      let match = await this.load(matchId);
      if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
      const players = await this.players(matchId);
      const seat = players.find((p) => p.userId === userId);
      if (!seat) return fail(403, "NOT_SEATED", "You are not seated in this match");
      const now = this.now();
      let check;
      try {
        check = verifySeatToken(input.token, { matchId, userId, storedHash: seat.sessionTokenHash, storedExpiresMs: seat.sessionExpiresAt, nowMs: now });
      } catch {
        return fail(503, "SESSION_UNAVAILABLE", "Seat sessions are not configured on this deployment");
      }
      if (!check.ok) return fail(401, "BAD_SEAT_TOKEN", `Seat session invalid (${check.reason}); reconnect to the table`);
      if (seat.forfeited) return fail(409, "FORFEITED", "You have left this match");

      const prior = (await this.store.select("matchEvents", { matchId, clientActionId: action.clientActionId }, { limit: 1 }))[0];
      if (prior) {
        const snap = await this.snapshot(matchId, userId);
        return snap.ok ? ok({ snapshot: snap.snapshot, replayed: true }) : snap;
      }
      if (match.status !== "live") return fail(409, "MATCH_NOT_LIVE", "This match is no longer live");
      if (match.turnDeadlineAt != null && now > match.turnDeadlineAt + LATE_ACTION_SLACK_MS && action.type !== "resign") {
        await this.processMatch(matchId);
        match = await this.load(matchId);
        if (!match || match.status !== "live") return fail(409, "MATCH_NOT_LIVE", "This match is no longer live");
      }

      const engineAction = this.toEngineAction(match.state, userId, action);
      if ("error" in engineAction) return fail(409, "ILLEGAL_MOVE", engineAction.error);
      const next = applyPlayerAction(match.state, engineAction.action);
      if (next === match.state || next.events.length === match.state.events.length) {
        return fail(409, "ILLEGAL_MOVE", "That move is not allowed right now");
      }
      const committed = await this.commitTransition(match, next, userId, action.clientActionId);
      if (committed === "conflict") continue;
      if (committed === "duplicate") {
        const snap = await this.snapshot(matchId, userId);
        return snap.ok ? ok({ snapshot: snap.snapshot, replayed: true }) : snap;
      }
      await this.store.update("matchPlayers", { matchId, seat: seat.seat }, { missedTurns: 0, connected: true, lastSeenAt: now });
      const snap = await this.snapshot(matchId, userId);
      return snap.ok ? ok({ snapshot: snap.snapshot, replayed: false }) : snap;
    }
    return fail(409, "VERSION_CONFLICT", "The table moved on; please retry");
  }

  private toEngineAction(state: WhotMatchState, userId: string, a: ClientAction): { action: PlayerAction } | { error: string } {
    const actionId = a.clientActionId;
    switch (a.type) {
      case "play_card": {
        if (typeof a.cardId !== "string") return { error: "cardId required" };
        const legal = getLegalMoves(state, userId);
        if (!legal.playableCardIds.includes(a.cardId)) return { error: "That card cannot be played now" };
        return { action: { type: "play_card", playerId: userId, cardId: a.cardId, declaredShape: a.declaredShape, actionId } };
      }
      case "declare_whot_shape": {
        if (!getLegalMoves(state, userId).mustChooseWhotShape) return { error: "You do not need to choose a shape" };
        return { action: { type: "declare_whot_shape", playerId: userId, shape: a.shape, actionId } };
      }
      case "draw_card":
        if (!getLegalMoves(state, userId).canDraw) return { error: "You cannot go to market now" };
        return { action: { type: "draw_card", playerId: userId, actionId } };
      case "announce_last_card":
        if (!getLegalMoves(state, userId).canDeclareLastCard) return { error: "No last-card announcement is due" };
        return { action: { type: "announce_last_card", playerId: userId, actionId } };
      case "start_next_round":
        if (state.phase !== "round_over") return { error: "The round is still in play" };
        return { action: { type: "start_next_round", actionId } };
      case "resign":
        return { action: { type: "forfeit_player", playerId: userId, actionId } };
      default:
        return { error: "Unknown action" };
    }
  }

  /** CAS-commits `next` over `match`. Handles deadlines, event rows, completion. */
  private async commitTransition(match: MatchRow, next: WhotMatchState, actorUserId: string | null, clientActionId: string): Promise<"ok" | "conflict" | "duplicate"> {
    const now = this.now();
    const settings = await loadSettings(this.store, now);
    const prevLen = match.state.events.length;
    const fresh = next.events.slice(prevLen);
    next.processedActionIds = next.processedActionIds.slice(-MAX_STORED_ACTION_IDS);
    const over = next.phase === "match_over";
    const events = fresh.map((e, i) => ({
      seq: e.seq,
      type: e.type,
      actorUserId: e.actorId && e.actorId !== "" ? e.actorId : i === 0 ? actorUserId : null,
      clientActionId: i === 0 ? clientActionId : null,
      payload: e.payload,
    }));
    let deadline: number | null;
    if (over) deadline = null;
    else if (next.phase === "round_over") deadline = now + ROUND_BREAK_MS;
    else deadline = now + this.timerMs(match.ruleset, settings.turnTimerSeconds);
    const winner = over ? (next.matchWinnerId ?? null) : null;
    const result = over ? this.buildResult(match, next) : null;
    const res = await this.store.commitMatch({
      matchId: match.id,
      expectedVersion: match.stateVersion,
      state: next,
      status: over ? "completed" : "live",
      events,
      patch: {
        eventSeq: next.events.length,
        turnDeadlineAt: deadline,
        winnerUserId: winner,
        result,
        settlementStatus: over ? (match.stakeTrc > 0 ? "pending" : "none") : undefined,
      },
    });
    if (!res.ok) {
      if (res.reason === "version_conflict") return "conflict";
      if (res.reason === "duplicate_action") return "duplicate";
      return "conflict";
    }
    this.deps.notify?.(match.id, res.version);
    if (over) await this.finalize(match.id);
    return "ok";
  }

  private buildResult(match: MatchRow, state: WhotMatchState): MatchResult {
    const forfeited = new Set(state.forfeitedPlayerIds ?? []);
    const payouts = match.prize && match.stakeTrc > 0 ? this.previewPayouts(match.prize, state, forfeited) : new Map<string, number>();
    return {
      reason: forfeited.size > 0 ? "forfeit" : "completed",
      standings: state.finalStandings.map((s) => ({
        userId: s.playerId,
        position: s.position,
        score: s.score,
        cardsLeft: s.cardsLeft,
        forfeited: forfeited.has(s.playerId),
        prizeTrc: payouts.get(s.playerId) ?? 0,
      })),
      rounds: state.roundNumber,
      completedAt: this.now(),
    };
  }

  private previewPayouts(prize: PrizePoolBreakdown, state: WhotMatchState, forfeited: Set<string>): Map<string, number> {
    const ranking: RankedPlayer[] = state.finalStandings.map((s) => ({ userId: s.playerId, position: s.position, forfeited: forfeited.has(s.playerId) }));
    return allocatePayouts(prize, ranking);
  }

  // ── completion: settlement → verified result → hooks (each step idempotent / resumable) ─────────────

  async finalize(matchId: string): Promise<ServiceResult<{ settled: boolean }>> {
    const match = await this.load(matchId);
    if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    if (match.status !== "completed") return fail(409, "NOT_COMPLETED", "Match is not completed");
    const players = await this.players(matchId);
    if (match.stakeTrc > 0 && match.settlementStatus !== "settled") {
      const entries = await this.store.select("entries", { matchId });
      const state = match.state;
      const forfeited = new Set(state.forfeitedPlayerIds ?? []);
      const settled = await settlePot(this.deps.ledger, {
        scope: "match",
        scopeId: match.id,
        prize: match.prize!,
        ranking: state.finalStandings.map((s) => ({ userId: s.playerId, position: s.position, forfeited: forfeited.has(s.playerId) })),
        entries,
      });
      if (!settled.ok) {
        if (match.settlementStatus !== "pending") await this.store.update("matches", { id: matchId }, { settlementStatus: "pending", updatedAt: this.now() });
        return ok({ settled: false });
      }
      await this.store.update("matches", { id: matchId }, { settlementStatus: "settled", updatedAt: this.now() });
    }
    const fresh = (await this.load(matchId))!;
    await this.recordVerifiedResult(fresh, players);
    await this.hooks.onCompleted?.(fresh);
    return ok({ settled: true });
  }

  private async recordVerifiedResult(match: MatchRow, players: MatchPlayerRow[]): Promise<void> {
    const result = match.result;
    if (!result) return;
    const info = match.kind === "tournament" && this.deps.tournamentInfo ? await this.deps.tournamentInfo(match) : { isFinal: false, firstRound: false };
    const rows: ResultRow[] = result.standings.map((s) => ({
      userId: s.userId,
      position: s.position,
      won: s.position === 1,
      forfeited: s.forfeited,
      score: s.score,
      prizeTrc: s.prizeTrc,
      tournamentChampion: info.isFinal && s.position === 1,
      tournamentPlayed: info.firstRound,
      rankPoints: rankPointsFor(match.ranked, s.position, s.forfeited, match.playerCount),
    }));
    await this.store.recordResult(match.id, rows);
    for (const s of result.standings) {
      const p = players.find((x) => x.userId === s.userId);
      if (p && p.finalPosition !== s.position) await this.store.update("matchPlayers", { matchId: match.id, seat: p.seat }, { finalPosition: s.position });
    }
  }

  /** Cancel/abandon with full refunds. Idempotent and resumable. */
  async terminate(matchId: string, status: "cancelled" | "abandoned", reason: MatchResult["reason"]): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const match = await this.load(matchId);
      if (!match) return;
      if (match.status === "live" || match.status === "waiting") {
        const now = this.now();
        const state: WhotMatchState = { ...match.state, phase: "cancelled" };
        const res = await this.store.commitMatch({
          matchId,
          expectedVersion: match.stateVersion,
          state,
          status,
          events: [],
          patch: {
            turnDeadlineAt: null,
            settlementStatus: match.stakeTrc > 0 ? "pending" : "none",
            result: { reason, standings: [], rounds: match.state.roundNumber, completedAt: now },
          },
        });
        if (!res.ok && res.reason === "version_conflict") continue;
        if (res.ok) this.deps.notify?.(matchId, res.version);
      }
      break;
    }
    await this.finishTermination(matchId);
  }

  private async finishTermination(matchId: string): Promise<void> {
    const match = await this.load(matchId);
    if (!match || (match.status !== "cancelled" && match.status !== "abandoned")) return;
    if (match.stakeTrc > 0 && match.settlementStatus !== "refunded") {
      const entries = await this.store.select("entries", { matchId });
      let allOk = true;
      for (const e of entries) {
        if (e.status === "refunded") continue;
        const r = await refundEntry(this.deps.ledger, e.id);
        if (!r.ok) allOk = false;
      }
      if (!allOk) return; // stays `pending`; the sweeper retries (idempotent keys)
      await this.store.update("matches", { id: matchId }, { settlementStatus: "refunded", updatedAt: this.now() });
    } else {
      const entries = await this.store.select("entries", { matchId, status: "in_match" });
      for (const e of entries) await refundEntry(this.deps.ledger, e.id);
    }
    await this.hooks.onTerminated?.((await this.load(matchId))!);
  }

  // ── timers, disconnects, abandonment ───────────────────────────────────────────

  /** Advances one match through any due timeout / grace-expired disconnects. Safe to call from many workers. */
  async processMatch(matchId: string): Promise<void> {
    const grace = await this.graceMs();
    const settings = await loadSettings(this.store, this.now());
    for (let guard = 0; guard < 8; guard++) {
      const match = await this.load(matchId);
      if (!match || match.status !== "live") return;
      const players = await this.players(matchId);
      const now = this.now();
      const active = players.filter((p) => !p.forfeited);
      const stale = active.filter((p) => this.isStale(match, p, now, grace));
      // Hard ceiling so a stuck table can never hold stakes forever (tournament tables always resolve instead).
      if (match.kind !== "tournament" && match.startedAt != null && now - match.startedAt > MAX_MATCH_MS) {
        return this.terminate(matchId, "abandoned", "abandoned");
      }
      const humanActed = match.state.events.some((e) => e.type === "CardPlayed" || e.type === "CardsDrawn" || e.type === "WhotShapeDeclared");

      if (stale.length > 0) {
        if (match.kind !== "tournament") {
          if (stale.length === active.length) return this.terminate(matchId, "abandoned", "abandoned");
          if (!humanActed && stale.some((p) => p.lastSeenAt == null)) return this.terminate(matchId, "cancelled", "cancelled");
        }
        // Tournament tables must produce a result: forfeit stale players, but always leave one standing.
        const victims = stale.length === active.length ? stale.slice(1) : stale;
        const victim = victims[0];
        if (!victim) return this.terminate(matchId, "abandoned", "abandoned");
        await this.forfeitSeat(match, victim, `sys:forfeit:${victim.userId}:${match.stateVersion}`);
        continue;
      }

      if (!this.isDue(match, now)) return;
      const state = match.state;
      if (state.phase === "round_over") {
        const next = applyPlayerAction(state, { type: "start_next_round", actionId: `sys:round:${state.roundNumber}` });
        if (next === state) return;
        if ((await this.commitTransition(match, next, null, `sys:round:${state.roundNumber}:${match.stateVersion}`)) === "ok") continue;
        continue;
      }
      const actorId = state.phase === "awaiting_whot_shape" ? state.awaitingWhotPlayerId : (state.players[state.activePlayerIndex]?.id ?? null);
      const seat = players.find((p) => p.userId === actorId);
      if (!actorId || !seat) return;
      const missed = seat.missedTurns + 1;
      if (missed >= settings.maxMissedTurns) {
        await this.forfeitSeat(match, seat, `sys:forfeit:${seat.userId}:${match.stateVersion}`);
        continue;
      }
      const auto = autoAction(state, actorId, `sys:timeout:${match.stateVersion}`);
      const next = auto ? applyPlayerAction(state, auto) : state;
      if (next === state) {
        await this.forfeitSeat(match, seat, `sys:forfeit:${seat.userId}:${match.stateVersion}`);
        continue;
      }
      const res = await this.commitTransition(match, next, actorId, `sys:timeout:${match.stateVersion}`);
      if (res === "ok") await this.store.update("matchPlayers", { matchId, seat: seat.seat }, { missedTurns: missed });
    }
  }

  private async forfeitSeat(match: MatchRow, seat: MatchPlayerRow, clientActionId: string): Promise<void> {
    const next = applyPlayerAction(match.state, { type: "forfeit_player", playerId: seat.userId, actionId: clientActionId });
    if (next === match.state) return;
    await this.store.update("matchPlayers", { matchId: match.id, seat: seat.seat }, { forfeited: true, connected: false });
    await this.commitTransition(match, next, seat.userId, clientActionId);
  }

  /** Worker entry: every live match plus settlements/refunds that did not finish. */
  async processDue(limit = 200): Promise<{ advanced: number; settled: number }> {
    const now = this.now();
    const live = await this.store.select("matches", { status: "live" }, { order: ["updatedAt", "asc"], limit });
    let advanced = 0;
    for (const m of live) {
      const players = await this.players(m.id);
      if (this.isDue(m, now) || (await this.hasStalePlayers(m, players, now))) {
        await this.processMatch(m.id);
        advanced += 1;
      }
    }
    let settled = 0;
    const pending = await this.store.select("matches", { status: "completed", settlementStatus: { in: ["pending", "failed"] } }, { limit });
    for (const m of pending) {
      const r = await this.finalize(m.id);
      if (r.ok && r.settled) settled += 1;
    }
    const refunds = await this.store.select("matches", { status: { in: ["cancelled", "abandoned"] }, settlementStatus: "pending" }, { limit });
    for (const m of refunds) {
      await this.finishTermination(m.id);
      settled += 1;
    }
    return { advanced, settled };
  }

  /** Test/ops helper: the seat token issued for a player (never exposed by the API except to that player). */
  tokenHashFor(token: string): string {
    return hashToken(token);
  }
}

export type { EntryRow };
