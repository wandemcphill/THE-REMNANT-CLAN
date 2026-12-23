import { randomUUID } from "node:crypto";
import { deriveDeterministicInt } from "@/lib/games/rng";
import { chooseMove } from "@/lib/games/ludo/ai";
import { colorsForPlayerCount } from "@/lib/games/ludo/board";
import {
  activeColor,
  applyAction,
  createMatch as createEngineMatch,
  forfeitSeat,
  legalMovesFor,
  runComputerTurns,
  type LudoAction,
} from "@/lib/games/ludo/match";
import { hashStringToSeed, newMatchSeed, seededRandom } from "@/lib/games/ludo/rng";
import { HOME_FINISH_PROGRESS, type Difficulty, type LudoColor, type LudoEvent, type LudoState, type PlayerConfig, type RulesetId } from "@/lib/games/ludo/types";
import { issueBridgeNonce, issueSeatToken, verifySeatToken } from "./session-token";
import { rulesetConfigFor, rulesetVersionFor } from "./settings";
import {
  fail,
  type LudoSettings,
  type LudoStore,
  type MatchEventInput,
  type MatchKind,
  type MatchPlayerRecord,
  type MatchRecord,
  type MatchStatus,
  type PlayerCount,
  type ServiceResult,
} from "./types";

export interface Participant {
  userId: string | null;
  displayName: string;
  /** Optional pre-resolved canonical TRC photo URL. MatchService re-resolves from profiles for safety. */
  profilePhotoUrl?: string | null;
  isAi?: boolean;
  aiDifficulty?: Difficulty;
}

export interface MatchHooks {
  /** Called (idempotently) once a match has ended: completed, cancelled or abandoned. */
  onCompleted?: (match: MatchRecord) => Promise<void>;
  /** Read-only access for non-seated viewers (e.g. members of the same tournament). */
  canSpectate?: (match: MatchRecord, userId: string) => Promise<boolean>;
}

export interface MatchServiceDeps {
  store: LudoStore;
  now?: () => number;
  /** Settings cache TTL in ms (0 disables caching; tests use 0). */
  settingsTtlMs?: number;
}

const CLIENT_ACTION_ID = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_ACTION_RETRIES = 4;
const MAX_MISSED_TURNS = 3;
const MAX_REPLAY_EVENTS = 120;
const TERMINAL: MatchStatus[] = ["completed", "cancelled", "abandoned"];

export type ClientAction =
  | { type: "roll" }
  | { type: "move"; tokenIndex: number; dieIndex: number }
  | { type: "resign" };

export interface MatchSnapshot {
  matchId: string;
  kind: MatchKind;
  rulesetId: RulesetId;
  rulesetVersion: string;
  status: MatchStatus;
  stateVersion: number;
  state: LudoState;
  players: Array<{
    seat: number;
    color: number;
    userId: string | null;
    displayName: string;
    username?: string | null;
    profilePhotoUrl: string | null;
    isAi: boolean;
    connected: boolean;
    forfeited: boolean;
  }>;
  yourSeat: number | null;
  yourColor: number | null;
  yourTurn: boolean;
  legalMoves: ReturnType<typeof legalMovesFor>;
  turnDeadlineAtMs: number | null;
  serverTimeMs: number;
  roomId: string | null;
  tournamentId: string | null;
  winnerUserId: string | null;
  result: Record<string, unknown> | null;
}

export class LudoMatchService {
  readonly store: LudoStore;
  hooks: MatchHooks = {};
  private readonly usernameCache = new Map<string, { username: string | null; at: number }>();
  private readonly nowFn: () => number;
  private readonly settingsTtl: number;
  private settingsCache: { at: number; value: LudoSettings } | null = null;

  constructor(deps: MatchServiceDeps) {
    this.store = deps.store;
    this.nowFn = deps.now ?? (() => Date.now());
    this.settingsTtl = deps.settingsTtlMs ?? 5_000;
  }

  now(): number {
    return this.nowFn();
  }

  async settings(): Promise<LudoSettings> {
    const t = this.now();
    if (this.settingsTtl > 0 && this.settingsCache && t - this.settingsCache.at < this.settingsTtl) return this.settingsCache.value;
    const value = await this.store.getSettings();
    this.settingsCache = { at: t, value };
    return value;
  }

  invalidateSettings(): void {
    this.settingsCache = null;
  }

  /* ───────────────────────────── creation ───────────────────────────── */

  async createMatch(input: {
    kind: MatchKind;
    rulesetId: RulesetId;
    participants: Participant[];
    roomId?: string | null;
    tournamentId?: string | null;
    tournamentTableId?: string | null;
    matchId?: string;
  }): Promise<MatchRecord> {
    const n = input.participants.length;
    if (n < 2 || n > 4) throw new Error("A Ludo match needs 2-4 players");
    const settings = await this.settings();
    const matchId = input.matchId ?? randomUUID();
    const seed = newMatchSeed();
    const colors = colorsForPlayerCount(n as PlayerCount);
    // Resolve photos via the canonical profiles table; never trust client-supplied URLs.
    const participants = await Promise.all(input.participants.map(async (participant) => {
      if (participant.isAi || !participant.userId) return { ...participant, profilePhotoUrl: null };
      const profile = await this.store.getUser(participant.userId);
      return { ...participant, profilePhotoUrl: profile?.avatarUrl ?? null };
    }));
    const enginePlayers: PlayerConfig[] = participants.map((p, i) => ({
      color: colors[i],
      name: p.displayName,
      userId: p.userId,
      isAi: Boolean(p.isAi),
      aiDifficulty: p.aiDifficulty ?? "normal",
    }));
    for (const p of participants) {
      if (!p.isAi && !p.userId) throw new Error("Human participants need a user id");
    }
    const startIdx = deriveDeterministicInt(seed, `ludo:start:${matchId}`, 0, n);
    const state = createEngineMatch({
      matchId,
      ruleset: rulesetConfigFor(settings, input.rulesetId),
      players: enginePlayers,
      startingPlayerIdx: startIdx,
      tournamentPlacementMode: Boolean(input.tournamentId),
    });
    const now = this.now();
    const record: MatchRecord = {
      id: matchId,
      kind: input.kind,
      rulesetId: input.rulesetId,
      rulesetVersion: rulesetVersionFor(input.rulesetId),
      playerCount: n,
      status: "live",
      state,
      stateVersion: 0,
      diceSeed: seed,
      roomId: input.roomId ?? null,
      tournamentId: input.tournamentId ?? null,
      tournamentTableId: input.tournamentTableId ?? null,
      winnerUserId: null,
      winnerColor: null,
      result: null,
      turnDeadlineAtMs: null,
      createdAtMs: now,
      startedAtMs: now,
      completedAtMs: null,
      updatedAtMs: now,
    };
    const players: MatchPlayerRecord[] = participants.map((p, i) => ({
      matchId,
      seat: i,
      color: colors[i],
      userId: p.isAi ? null : p.userId,
      displayName: p.displayName,
      profilePhotoUrl: p.profilePhotoUrl ?? null,
      isAi: Boolean(p.isAi),
      aiDifficulty: p.isAi ? (p.aiDifficulty ?? "normal") : null,
      sessionTokenHash: null,
      sessionExpiresAtMs: null,
      connected: false,
      lastSeenAtMs: p.isAi ? null : now,
      forfeited: false,
      missedTurns: 0,
    }));
    record.turnDeadlineAtMs = this.deadlineFor(state, settings, "live");
    await this.store.insertMatch(record, players);
    // If a computer seat opens the match, play it out to the first human decision.
    if (state.phase !== "game_over" && enginePlayers[state.currentPlayerIdx].isAi) {
      const fresh = (await this.store.getMatch(matchId))!;
      await this.progress({ match: fresh, players, state: fresh.state, humanEvents: [], humanRow: null, settings });
    }
    const created = await this.store.getMatch(matchId);
    return created!;
  }

  /* ───────────────────────────── reads ───────────────────────────── */

  async snapshot(matchId: string, userId: string, isStaff = false): Promise<ServiceResult<{ snapshot: MatchSnapshot }>> {
    const match = await this.store.getMatch(matchId);
    if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    const players = await this.store.getPlayers(matchId);
    const me = players.find((p) => p.userId === userId) ?? null;
    if (!me && !isStaff && !(await this.hooks.canSpectate?.(match, userId))) {
      return fail(403, "NOT_A_PLAYER", "You are not seated in this match");
    }
    return { ok: true, snapshot: await this.toSnapshot(match, players, me) };
  }

  /**
   * Engine events committed after `sinceSeq`, in order, so a client can animate what happened since its last view.
   * `resync` is true when the client should simply redraw from the snapshot (unknown/ahead cursor, or too many to replay).
   * Contains no hidden information: events are exactly what the snapshot's state transitions already reveal.
   */
  async eventsSince(matchId: string, sinceSeq: number | null | undefined, currentSeq: number): Promise<{ events: LudoEvent[]; resync: boolean }> {
    if (typeof sinceSeq !== "number" || !Number.isInteger(sinceSeq) || sinceSeq < 0 || sinceSeq > currentSeq) {
      return { events: [], resync: true };
    }
    if (sinceSeq === currentSeq) return { events: [], resync: false };
    const rows = (await this.store.listEvents(matchId)).filter((r) => r.seq > sinceSeq && r.seq <= currentSeq);
    rows.sort((a, b) => a.seq - b.seq);
    const events: LudoEvent[] = [];
    for (const r of rows) {
      const list = (r.payload as { events?: LudoEvent[] }).events;
      if (Array.isArray(list)) events.push(...list);
    }
    if (events.length > MAX_REPLAY_EVENTS) return { events: [], resync: true };
    return { events, resync: false };
  }

  private async usernameFor(userId: string | null): Promise<string | null> {
    if (!userId) return null;
    const now = this.now();
    const cached = this.usernameCache.get(userId);
    if (cached && now - cached.at < 30_000) return cached.username;
    const profile = await this.store.getUser(userId);
    const username = profile?.username?.trim().replace(/^@/, "") || null;
    if (this.usernameCache.size > 2000) this.usernameCache.clear();
    this.usernameCache.set(userId, { username, at: now });
    return username;
  }

  private async toSnapshot(match: MatchRecord, players: MatchPlayerRecord[], me: MatchPlayerRecord | null): Promise<MatchSnapshot> {
    const live = match.status === "live" && match.state.phase !== "game_over";
    const active = live ? activeColor(match.state) : null;
    const yourTurn = Boolean(me && !me.forfeited && active === me.color);
    const usernames = await Promise.all(players.map(async (player) => [player.userId, player.isAi ? null : await this.usernameFor(player.userId)] as const));
    const usernameByUserId = new Map(usernames);
    const displayState: LudoState = {
      ...match.state,
      players: match.state.players.map((player) => {
        const username = player.userId ? usernameByUserId.get(player.userId) : null;
        return username ? { ...player, name: `@${username}` } : player;
      }),
    };
    return {
      matchId: match.id,
      kind: match.kind,
      rulesetId: match.rulesetId,
      rulesetVersion: match.rulesetVersion,
      status: match.status,
      stateVersion: match.stateVersion,
      state: displayState,
      players: players.map((p) => ({
        seat: p.seat,
        color: p.color,
        userId: p.userId,
        displayName: usernameByUserId.get(p.userId) ? `@${usernameByUserId.get(p.userId)}` : p.displayName,
        username: usernameByUserId.get(p.userId) ?? null,
        profilePhotoUrl: p.isAi ? null : p.profilePhotoUrl,
        isAi: p.isAi,
        connected: p.isAi ? true : p.connected,
        forfeited: p.forfeited,
      })),
      yourSeat: me?.seat ?? null,
      yourColor: me?.color ?? null,
      yourTurn,
      legalMoves: yourTurn && match.state.phase === "select_move" ? legalMovesFor(match.state) : [],
      turnDeadlineAtMs: match.turnDeadlineAtMs,
      serverTimeMs: this.now(),
      roomId: match.roomId,
      tournamentId: match.tournamentId,
      winnerUserId: match.winnerUserId,
      // The dice seed is only ever revealed inside `result` once the match is over (audit).
      result: TERMINAL.includes(match.status) ? match.result : null,
    };
  }

  /* ───────────────────────────── sessions ───────────────────────────── */

  async issueSession(matchId: string, userId: string): Promise<
    ServiceResult<{ token: string; expiresAtMs: number; seat: number; color: number; bridgeNonce: string }>
  > {
    const match = await this.store.getMatch(matchId);
    if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    if (TERMINAL.includes(match.status)) return fail(409, "MATCH_OVER", "This match has ended");
    const players = await this.store.getPlayers(matchId);
    const me = players.find((p) => p.userId === userId);
    if (!me) return fail(403, "NOT_A_PLAYER", "You are not seated in this match");
    if (me.forfeited) return fail(409, "FORFEITED", "You have left this match");
    const now = this.now();
    const issued = issueSeatToken({ matchId, userId, nowMs: now });
    await this.store.updatePlayer(matchId, me.seat, {
      sessionTokenHash: issued.tokenHash,
      sessionExpiresAtMs: issued.expiresAtMs,
      connected: true,
      lastSeenAtMs: now,
      missedTurns: 0,
    });
    return { ok: true, token: issued.token, expiresAtMs: issued.expiresAtMs, seat: me.seat, color: me.color, bridgeNonce: issueBridgeNonce() };
  }

  async heartbeat(matchId: string, userId: string): Promise<ServiceResult<{ serverTimeMs: number }>> {
    const players = await this.store.getPlayers(matchId);
    const me = players.find((p) => p.userId === userId);
    if (!me) return fail(403, "NOT_A_PLAYER", "You are not seated in this match");
    await this.store.updatePlayer(matchId, me.seat, { connected: true, lastSeenAtMs: this.now() });
    return { ok: true, serverTimeMs: this.now() };
  }

  async disconnect(matchId: string, userId: string): Promise<void> {
    const players = await this.store.getPlayers(matchId);
    const me = players.find((p) => p.userId === userId);
    if (me) await this.store.updatePlayer(matchId, me.seat, { connected: false, lastSeenAtMs: this.now() });
  }

  /* ───────────────────────────── actions ───────────────────────────── */

  /**
   * The ONLY path by which a human changes match state. Identity comes from the authenticated session
   * (never the body); the seat token, turn ownership, phase, action id and optional expected sequence are
   * all re-checked on the server, and the write is a compare-and-set on the match version.
   */
  async act(input: {
    matchId: string;
    userId: string;
    token: string | null | undefined;
    clientActionId: string;
    action: ClientAction;
    expectedSeq?: number | null;
  }): Promise<ServiceResult<{ snapshot: MatchSnapshot; replayed: boolean }>> {
    if (!CLIENT_ACTION_ID.test(input.clientActionId ?? "")) {
      return fail(400, "BAD_ACTION_ID", "clientActionId must be 8-64 URL-safe characters");
    }
    const a = input.action;
    if (!a || (a.type !== "roll" && a.type !== "move" && a.type !== "resign")) {
      return fail(400, "BAD_ACTION", "Unknown action");
    }
    if (a.type === "move" && (!Number.isInteger(a.tokenIndex) || !Number.isInteger(a.dieIndex))) {
      return fail(400, "BAD_ACTION", "move needs integer tokenIndex and dieIndex");
    }

    for (let attempt = 0; attempt < MAX_ACTION_RETRIES; attempt += 1) {
      const match = await this.store.getMatch(input.matchId);
      if (!match) return fail(404, "MATCH_NOT_FOUND", "Match not found");
      const players = await this.store.getPlayers(input.matchId);
      const me = players.find((p) => p.userId === input.userId);
      if (!me) return fail(403, "NOT_A_PLAYER", "You are not seated in this match");

      const now = this.now();
      const tokenCheck = verifySeatToken(input.token, {
        matchId: input.matchId,
        userId: input.userId,
        storedHash: me.sessionTokenHash,
        storedExpiresMs: me.sessionExpiresAtMs,
        nowMs: now,
      });
      if (!tokenCheck.ok) return fail(401, "BAD_SESSION", `Seat session rejected (${tokenCheck.reason}); reconnect to the match`);

      // Taking a turn is presence. A move must refresh lastSeen, or the disconnect sweep can
      // forfeit a player who is still playing while the opponent's turn timer expires.
      await this.store.updatePlayer(input.matchId, me.seat, { connected: true, lastSeenAtMs: now });

      // Replay of an action we already applied: answer with the current state, apply nothing.
      const prior = await this.store.listEvents(input.matchId);
      if (prior.some((e) => (e.payload as { clientActionId?: string }).clientActionId === input.clientActionId)) {
        return { ok: true, snapshot: await this.toSnapshot(match, players, me), replayed: true };
      }

      if (match.status !== "live" || match.state.phase === "game_over") return fail(409, "MATCH_OVER", "This match has ended");
      if (me.forfeited) return fail(409, "FORFEITED", "You have left this match");
      if (typeof input.expectedSeq === "number" && input.expectedSeq !== match.state.actionSeq) {
        return fail(409, "STALE_STATE", "Your view is out of date; refresh and try again");
      }
      const settings = await this.settings();

      if (a.type === "resign") {
        const out = forfeitSeat(match.state, me.color as LudoColor, "resigned");
        const res = await this.progress({
          match,
          players,
          state: out.state,
          humanEvents: out.events,
          humanRow: { type: "resign", actorUserId: input.userId, clientActionId: input.clientActionId },
          settings,
          forfeitSeats: [me.seat],
        });
        if (res === "conflict") continue;
        return this.afterCommit(input.matchId, input.userId);
      }

      if (activeColor(match.state) !== me.color) return fail(409, "NOT_YOUR_TURN", "It is not your turn");
      const result = applyAction(match.state, a as LudoAction, match.diceSeed);
      if (!result.ok) return fail(422, "ILLEGAL_ACTION", `Action rejected by the rules engine (${result.error})`);

      const res = await this.progress({
        match,
        players,
        state: result.state,
        humanEvents: result.events,
        humanRow: { type: a.type, actorUserId: input.userId, clientActionId: input.clientActionId },
        settings,
        resetMissedSeat: me.seat,
      });
      if (res === "conflict") continue;
      return this.afterCommit(input.matchId, input.userId);
    }
    return fail(409, "CONFLICT", "The match changed while applying your action; please retry");
  }

  private async afterCommit(matchId: string, userId: string): Promise<ServiceResult<{ snapshot: MatchSnapshot; replayed: boolean }>> {
    await this.finalize(matchId);
    const match = (await this.store.getMatch(matchId))!;
    const players = await this.store.getPlayers(matchId);
    return { ok: true, snapshot: await this.toSnapshot(match, players, players.find((p) => p.userId === userId) ?? null), replayed: false };
  }

  /**
   * Runs computer seats, builds audit rows and commits atomically. Returns "conflict" on a lost CAS so the
   * caller re-reads and re-validates; "ok" otherwise.
   */
  private async progress(input: {
    match: MatchRecord;
    players: MatchPlayerRecord[];
    state: LudoState;
    humanEvents: LudoEvent[];
    humanRow: { type: string; actorUserId: string | null; clientActionId?: string } | null;
    settings: LudoSettings;
    forfeitSeats?: number[];
    resetMissedSeat?: number;
  }): Promise<"ok" | "conflict"> {
    const { match, players, settings } = input;
    let state = input.state;
    const rows: MatchEventInput[] = [];
    if (input.humanRow) {
      rows.push({
        seq: state.actionSeq,
        type: input.humanRow.type,
        actorUserId: input.humanRow.actorUserId,
        clientActionId: input.humanRow.clientActionId ?? null,
        payload: { events: input.humanEvents, clientActionId: input.humanRow.clientActionId ?? null },
      });
    }
    if (state.phase !== "game_over") {
      const rng = seededRandom(hashStringToSeed(`${match.id}:${state.actionSeq}`));
      const ai = runComputerTurns(state, match.diceSeed, rng);
      if (ai.steps > 0) {
        state = ai.state;
        rows.push({ seq: state.actionSeq, type: "computer", payload: { events: ai.events, steps: ai.steps } });
      }
    }
    const over = state.phase === "game_over";
    const status: MatchStatus = over ? "completed" : "live";
    const winnerPlayer = over && state.winnerColor !== null ? players.find((p) => p.color === state.winnerColor) : undefined;
    const result = over
      ? {
          winnerColor: state.winnerColor,
          winnerUserId: winnerPlayer?.userId ?? null,
          finishOrder: state.finishOrder,
          reason: lastGameOverReason(rows) ?? "completed",
          rulesetId: match.rulesetId,
          rulesetVersion: match.rulesetVersion,
          totalActions: state.actionSeq,
          diceSeed: match.diceSeed, // revealed for audit only after the match is over
        }
      : null;
    const commit = await this.store.commitMatch({
      matchId: match.id,
      expectedVersion: match.stateVersion,
      state,
      status,
      events: rows,
      turnDeadlineAtMs: this.deadlineFor(state, settings, status),
      winnerUserId: winnerPlayer?.userId ?? null,
      winnerColor: over ? state.winnerColor : null,
      result,
    });
    if (!commit.ok) {
      if (commit.reason === "version_conflict" || commit.reason === "duplicate_action") return "conflict";
      return "ok";
    }
    // Seat patches follow the committed state (idempotent; a crash here is repaired by the sweeper).
    for (const seat of input.forfeitSeats ?? []) await this.store.updatePlayer(match.id, seat, { forfeited: true, connected: false });
    if (input.resetMissedSeat !== undefined) await this.store.updatePlayer(match.id, input.resetMissedSeat, { missedTurns: 0 });
    return "ok";
  }

  private deadlineFor(state: LudoState, settings: LudoSettings, status: MatchStatus): number | null {
    if (status !== "live" || state.phase === "game_over") return null;
    const cur = state.players[state.currentPlayerIdx];
    if (cur.isAi) return null;
    return this.now() + settings.turnTimerSeconds * 1000;
  }

  /* ───────────────────────────── completion ───────────────────────────── */

  /**
   * Idempotent post-match bookkeeping: per-player history + statistics (guarded by the unique history key)
   * and the room/tournament completion hook. Safe to call any number of times.
   */
  async finalize(matchId: string): Promise<void> {
    const match = await this.store.getMatch(matchId);
    if (!match || !TERMINAL.includes(match.status)) return;
    if (match.status !== "completed") {
      await this.hooks.onCompleted?.(match);
      return;
    }
    const players = await this.store.getPlayers(matchId);
    const events = await this.store.listEvents(matchId);
    const captures: Record<number, number> = {};
    for (const e of events) {
      const list = ((e.payload as { events?: LudoEvent[] }).events ?? []) as LudoEvent[];
      for (const ev of list) {
        if (ev.type === "TOKEN_CAPTURED") captures[ev.capturerColor] = (captures[ev.capturerColor] ?? 0) + ev.captured.length;
      }
    }
    const finishedAtMs = match.completedAtMs ?? this.now();
    for (const p of players) {
      if (p.isAi || !p.userId) continue;
      const won = match.winnerUserId === p.userId;
      const tokensHome = (match.state.tokens[p.color] ?? []).filter((t) => t === HOME_FINISH_PROGRESS).length;
      const inserted = await this.store.insertHistoryIfAbsent({
        userId: p.userId,
        matchId,
        rulesetId: match.rulesetId,
        rulesetVersion: match.rulesetVersion,
        playerCount: match.playerCount,
        kind: match.kind,
        result: won ? "win" : p.forfeited ? "forfeit" : "loss",
        tokensHome,
        captures: captures[p.color] ?? 0,
        finishedAtMs,
      });
      if (inserted) {
        await this.store.bumpStats({
          userId: p.userId,
          rulesetId: match.rulesetId,
          won,
          forfeit: p.forfeited && !won,
          captures: captures[p.color] ?? 0,
          tokensHome,
        });
      }
    }
    await this.hooks.onCompleted?.(match);
  }

  /* ───────────────────────────── sweeper ───────────────────────────── */

  /**
   * Time-driven progress, safe to run from any number of workers:
   *  - turn timer expiry auto-plays the idle human's turn (three consecutive misses forfeits that seat);
   *  - a seat disconnected beyond the grace period forfeits;
   *  - completed matches whose bookkeeping did not finish are finalised again.
   */
  async processDue(): Promise<{ autoPlayed: number; forfeits: number; finalized: number }> {
    const settings = await this.settings();
    const now = this.now();
    let autoPlayed = 0;
    let forfeits = 0;
    let finalized = 0;

    const due = await this.store.listDueMatches(now, 100);
    for (const m of due) {
      const out = await this.settleTurn(m.id, settings, now);
      if (out === "auto") autoPlayed += 1;
      else if (out === "forfeit") forfeits += 1;
    }

    // Disconnect grace: a human who has not been seen for the grace period forfeits.
    const live = await this.store.listMatches({ status: "live", limit: 200 });
    for (const m of live) {
      const players = await this.store.getPlayers(m.id);
      const completedColors = new Set(m.state.finishOrder ?? []);
      const stale = players.filter(
        (p) =>
          !p.isAi &&
          !p.forfeited &&
          p.lastSeenAtMs !== null &&
          now - p.lastSeenAtMs > settings.reconnectGraceSeconds * 1000 &&
          !(m.state.tournamentPlacementMode && completedColors.has(p.color as LudoColor))
      );
      for (const p of stale) {
        for (let attempt = 0; attempt < MAX_ACTION_RETRIES; attempt += 1) {
          const match = await this.store.getMatch(m.id);
          if (!match || match.status !== "live" || match.state.phase === "game_over") break;
          const fresh = await this.store.getPlayers(m.id);
          const seat = fresh.find((x) => x.seat === p.seat);
          if (
            !seat ||
            seat.forfeited ||
            (match.state.tournamentPlacementMode && match.state.finishOrder.includes(seat.color as LudoColor))
          ) break;
          const out = forfeitSeat(match.state, seat.color as LudoColor, "disconnected");
          const r = await this.progress({
            match, players: fresh, state: out.state, humanEvents: out.events,
            humanRow: { type: "forfeit", actorUserId: null, clientActionId: `dc-${match.stateVersion}-${seat.seat}` },
            settings, forfeitSeats: [seat.seat],
          });
          if (r === "conflict") continue;
          forfeits += 1;
          await this.finalize(m.id);
          break;
        }
      }
    }

    const recent = await this.store.listMatches({ status: "completed", limit: 50 });
    for (const m of recent) {
      await this.finalize(m.id);
      finalized += 1;
    }
    return { autoPlayed, forfeits, finalized };
  }

  /**
   * Settles one match whose turn timer has expired (idempotent, compare-and-set). Called by the sweeper and,
   * opportunistically, when a client reads a live match, so a stalled opponent never waits for the next cron tick.
   */
  async settleDueMatch(matchId: string): Promise<"auto" | "forfeit" | null> {
    return this.settleTurn(matchId, await this.settings(), this.now());
  }

  private async settleTurn(matchId: string, settings: LudoSettings, now: number): Promise<"auto" | "forfeit" | null> {
    for (let attempt = 0; attempt < MAX_ACTION_RETRIES; attempt += 1) {
      const match = await this.store.getMatch(matchId);
      if (!match || match.status !== "live" || match.state.phase === "game_over") return null;
      if (match.turnDeadlineAtMs === null || match.turnDeadlineAtMs > now) return null;
      const players = await this.store.getPlayers(matchId);
      const color = activeColor(match.state);
      const seat = players.find((p) => p.color === color);
      if (!seat || seat.isAi) return null;
      const missed = seat.missedTurns + 1;
      let result: "auto" | "forfeit";
      if (missed >= MAX_MISSED_TURNS) {
        const out = forfeitSeat(match.state, seat.color as LudoColor, "missed_turns");
        const r = await this.progress({
          match, players, state: out.state, humanEvents: out.events,
          humanRow: { type: "forfeit", actorUserId: null, clientActionId: `sweep-${match.stateVersion}-${seat.seat}` },
          settings, forfeitSeats: [seat.seat],
        });
        if (r === "conflict") continue;
        result = "forfeit";
      } else {
        const auto = this.autoPlayTurn(match);
        if (!auto) return null;
        const r = await this.progress({
          match, players, state: auto.state, humanEvents: auto.events,
          humanRow: { type: "timeout", actorUserId: null, clientActionId: `sweep-${match.stateVersion}-${seat.seat}` },
          settings,
        });
        if (r === "conflict") continue;
        await this.store.updatePlayer(matchId, seat.seat, { missedTurns: missed });
        result = "auto";
      }
      await this.finalize(matchId);
      return result;
    }
    return null;
  }
  /** One automatic turn for an idle human (deterministic, Easy-level; never more than the rules allow). */
  private autoPlayTurn(match: MatchRecord): { state: LudoState; events: LudoEvent[] } | null {
    let state = match.state;
    const events: LudoEvent[] = [];
    if (state.phase === "waiting_roll") {
      const r = applyAction(state, { type: "roll" }, match.diceSeed);
      if (!r.ok) return null;
      state = r.state;
      events.push(...r.events);
    }
    if (state.phase === "select_move") {
      const rng = seededRandom(hashStringToSeed(`${match.id}:auto:${state.actionSeq}`));
      const mv = chooseMove(state, "easy", rng);
      if (!mv) return null;
      const r = applyAction(state, { type: "move", tokenIndex: mv.tokenIndex, dieIndex: mv.dieIndex }, match.diceSeed);
      if (!r.ok) return null;
      state = r.state;
      events.push(...r.events);
    }
    return { state, events };
  }

  /** Cancels a not-yet-completed match (room cancelled, tournament void). Idempotent. */
  async cancelMatch(matchId: string, status: "cancelled" | "abandoned" = "cancelled"): Promise<void> {
    for (let attempt = 0; attempt < MAX_ACTION_RETRIES; attempt += 1) {
      const match = await this.store.getMatch(matchId);
      if (!match || TERMINAL.includes(match.status)) return;
      const res = await this.store.commitMatch({
        matchId,
        expectedVersion: match.stateVersion,
        state: match.state,
        status,
        events: [{ seq: match.state.actionSeq + 1000, type: status, payload: {} }],
        turnDeadlineAtMs: null,
        result: { reason: status },
      });
      if (res.ok) {
        await this.finalize(matchId);
        return;
      }
      if (res.reason !== "version_conflict" && res.reason !== "duplicate_action") return;
    }
  }
}

function lastGameOverReason(rows: MatchEventInput[]): string | null {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const list = ((rows[i].payload as { events?: LudoEvent[] } | undefined)?.events ?? []) as LudoEvent[];
    for (let j = list.length - 1; j >= 0; j -= 1) {
      const ev = list[j];
      if (ev.type === "GAME_OVER") return ev.reason ?? "completed";
    }
  }
  return null;
}
