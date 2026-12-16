/**
 * Lagos Property Tycoon — pure, deterministic, server-authoritative rules engine.
 *
 * Contract:
 *  - No I/O, no wall clock, no `Math.random`. Time is injected (`nowMs`); randomness is derived from a
 *    secret per-match seed through `deriveDeterministicInt`.
 *  - `applyTycoonIntent` accepts only player intents from an authenticated actor id.
 *  - `tickTycoon` is the only path for time-driven transitions (timeouts, season windows, match end).
 *  - Every cash movement goes through `transfer()`, which emits an auditable `CASH_MOVED` record.
 */

import { deriveDeterministicInt } from "@/lib/games/rng";
import {
  AGBERO_CHECKPOINTS,
  BOARD_TILES,
  CAPITALIST_TOPUP_PACKS,
  DEFAULT_DURATION_SEC,
  DEVELOPMENT_TIERS,
  EVENTS,
  EVENT_BY_ID,
  MAX_LEVEL,
  MAX_PLAYERS,
  MIN_PLAYERS,
  POLICE_CHECKPOINTS,
  PRISONS,
  PRISON_BY_ID,
  PRISON_RULES,
  PROPERTY_BY_ID,
  SAMPLE_PLAYERS,
  SEASONAL_EVENT_IDS,
  SEASONAL_ROTATION,
  START_STIPEND,
  TILE_COUNT,
  TRAFFIC_ZONES,
  TRAFFIC_ZONE_BY_ID,
  UTILITY_BY_ID,
  VEHICLE_BY_ID,
  platformFeeForMode,
  startingCashForMode,
  type CatalogueChoice,
  type CatalogueEvent,
} from "./catalogue";
import {
  calculateRent,
  computePrizeShares,
  computeStandings,
  developmentCost,
  mortgageValue,
  ownedPropertyIds,
  sellBuildingValue,
  unmortgageCost,
} from "./economy";
import {
  TYCOON_INTENT_TYPES,
  type ActiveEvent,
  type EventChoiceView,
  type IntentResult,
  type PrisonId,
  type RejectCode,
  type TickResult,
  type TradeOffer,
  type TycoonConfig,
  type TycoonEventOut,
  type TycoonIntent,
  type TycoonPlayer,
  type TycoonSeat,
  type TycoonState,
} from "./types";

/* ───────────────────────────── Tunables ───────────────────────────── */

export const TURN_TIMER_DEFAULT_SEC = 60;
export const SEASON_INTERVAL_DEFAULT_SEC = 120;
export const MAX_TICK_GAP_MS = 120_000;
export const PAUSE_REQUEST_TTL_MS = 30_000;
export const PAUSES_PER_PLAYER = 2;
export const TRADE_TTL_MS = 120_000;
export const MAX_TRADES_TOTAL = 6;
export const MAX_TRADES_PER_PLAYER = 2;
export const MAX_TRADE_ITEMS = 5;
export const FORFEIT_AFTER_TIMEOUTS = 3;
export const OMO_ONILE_CHANCE_PCT = 55;
export const AGBERO_AMBUSH_PCT = 12;
export const TRAFFIC_SPAWN_PCT = 30;
export const TRAFFIC_DURATION_ROUNDS = 2;
export const MAX_ACTIVE_TRAFFIC_ZONES = 2;
const PROCESSED_ACTION_WINDOW = 256;
const RECENT_EVENT_WINDOW = 40;
const MAX_MONEY = 1_000_000_000;

/* ───────────────────────────── Context ───────────────────────────── */

interface Ctx {
  s: TycoonState;
  out: TycoonEventOut[];
  nowMs: number;
}

class RuleError extends Error {
  constructor(
    public readonly code: RejectCode,
    message: string,
  ) {
    super(message);
  }
}

function fail(code: RejectCode, message: string): never {
  throw new RuleError(code, message);
}

function emit(
  ctx: Ctx,
  kind: string,
  payload: Record<string, unknown>,
  o: { visibility?: TycoonEventOut["visibility"]; playerId?: string; recipientIds?: string[] } = {},
): void {
  const visibility = o.visibility ?? "public";
  ctx.out.push({
    kind,
    visibility,
    ...(o.playerId ? { playerId: o.playerId } : {}),
    ...(o.recipientIds ? { recipientIds: o.recipientIds } : {}),
    payload,
  });
  if (visibility === "public") {
    const s = ctx.s;
    s.eventCounter += 1;
    s.recent.push({
      n: s.eventCounter,
      kind,
      ...(o.playerId ? { playerId: o.playerId } : {}),
      payload,
      atPlayMs: s.playClockMs,
    });
    if (s.recent.length > RECENT_EVENT_WINDOW) s.recent.shift();
  }
}

function rand(ctx: Ctx, scope: string, max: number): number {
  const s = ctx.s;
  const v = deriveDeterministicInt(s.rngSeed, `ptt:${s.matchId}:${scope}`, s.rngCounter, max);
  s.rngCounter += 1;
  return v;
}

function player(s: TycoonState, id: string): TycoonPlayer {
  const p = s.players.find((x) => x.id === id);
  if (!p) fail("NOT_FOUND", "Unknown player");
  return p;
}

function current(s: TycoonState): TycoonPlayer {
  return player(s, s.currentPlayerId);
}

function activePlayers(s: TycoonState): TycoonPlayer[] {
  return s.players.filter((p) => !p.isBankrupt);
}

function tileDef(i: number) {
  return BOARD_TILES[((i % TILE_COUNT) + TILE_COUNT) % TILE_COUNT];
}

function fmt(n: number): string {
  return `₦${Math.round(n).toLocaleString("en-NG")}`;
}

/* ───────────────────────────── Money ───────────────────────────── */

/**
 * The single choke point for cash. `from`/`to` of `null` is the bank. In closed-pot (real-value) modes
 * the bank can only pay what it has received, so no cash is ever created.
 */
function transfer(
  ctx: Ctx,
  from: string | null,
  to: string | null,
  amount: number,
  reason: string,
): number {
  const s = ctx.s;
  let moved = Math.floor(amount);
  if (!Number.isFinite(moved) || moved <= 0) return 0;
  if (moved > MAX_MONEY) fail("BAD_PAYLOAD", "Amount out of range");
  if (from === null) {
    if (s.config.closedPot) moved = Math.min(moved, Math.max(0, s.bank));
  } else {
    const src = player(s, from);
    if (src.cash < moved) throw new Error(`transfer invariant: ${from} cash ${src.cash} < ${moved}`);
  }
  if (moved <= 0) return 0;
  if (from === null) s.bank -= moved;
  else player(s, from).cash -= moved;
  if (to === null) s.bank += moved;
  else player(s, to).cash += moved;
  emit(ctx, "CASH_MOVED", { from, to, amount: moved, requested: Math.floor(amount), reason }, { visibility: "host_only" });
  return moved;
}

/** Charge a player. Returns true if paid in full; otherwise opens a pending debt and halts the turn. */
function charge(
  ctx: Ctx,
  playerId: string,
  creditorId: string | null,
  amount: number,
  reason: string,
  resumePhase: "AWAITING_ROLL" | "AWAITING_ACTION",
): boolean {
  const amt = Math.floor(amount);
  if (amt <= 0) return true;
  const p = player(ctx.s, playerId);
  if (p.cash >= amt) {
    transfer(ctx, playerId, creditorId, amt, reason);
    return true;
  }
  p.pendingDebt = { creditorId, amount: amt, reason, resumePhase };
  ctx.s.turnPhase = "AWAITING_DEBT";
  ctx.s.turnDeadlinePlayMs = ctx.s.playClockMs + ctx.s.config.turnTimerSec * 1000;
  ctx.s.banner = `${p.name} owes ${fmt(amt)} (${reason}). Raise funds, trade, or go bankrupt.`;
  emit(ctx, "DEBT_INCURRED", { amount: amt, creditorId, reason }, { playerId: p.id });
  return false;
}

/* ───────────────────────────── Setup ───────────────────────────── */

export interface CreateTycoonInput {
  matchId: string;
  seats: TycoonSeat[];
  rngSeed: string;
  nowMs: number;
  config?: Partial<TycoonConfig>;
}

export function defaultConfig(partial: Partial<TycoonConfig> = {}): TycoonConfig {
  const mode = partial.mode ?? "FRIENDLY";
  const objective = partial.objective ?? "TIMED_CHAMPIONSHIP";
  return {
    mode,
    objective,
    prizeStructure: partial.prizeStructure ?? "WINNER_TAKES_ALL",
    durationSec:
      objective === "BANKRUPTCY_CHAMPIONSHIP" ? 0 : Math.max(60, partial.durationSec ?? DEFAULT_DURATION_SEC),
    turnTimerSec: Math.min(300, Math.max(10, partial.turnTimerSec ?? TURN_TIMER_DEFAULT_SEC)),
    seasonIntervalSec: Math.max(5, partial.seasonIntervalSec ?? SEASON_INTERVAL_DEFAULT_SEC),
    platformFeePct: partial.platformFeePct ?? platformFeeForMode(mode),
    closedPot: mode !== "FRIENDLY",
  };
}

export function createTycoonMatch(input: CreateTycoonInput): TycoonState {
  const n = input.seats.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) {
    throw new Error(`Property Tycoon needs ${MIN_PLAYERS}-${MAX_PLAYERS} players, got ${n}`);
  }
  if (new Set(input.seats.map((x) => x.userId)).size !== n) throw new Error("Duplicate player seat");
  if (!input.rngSeed.trim()) throw new Error("rngSeed is required");
  const config = defaultConfig(input.config);

  const players: TycoonPlayer[] = input.seats.map((seat, i) => {
    const look = SAMPLE_PLAYERS[i % SAMPLE_PLAYERS.length];
    return {
      id: seat.userId,
      seat: seat.seat,
      name: seat.displayName,
      archetype: look?.role_archetype ?? "Lagos Investor",
      colorHex: look?.color_hex ?? "#F5C542",
      cash: seat.startingCash,
      startingCash: seat.startingCash,
      tileIndex: 0,
      prison: null,
      prisonVisits: 0,
      skipTurns: 0,
      isBankrupt: false,
      eliminatedOrder: null,
      connected: true,
      consecutiveTimeouts: 0,
      pauseQuotaUsed: 0,
      topUpCash: 0,
      seasonDue: [],
      seasonSettled: [],
      pendingDebt: null,
      pendingMove: null,
    };
  });

  const properties: TycoonState["properties"] = {};
  for (const id of Object.keys(PROPERTY_BY_ID)) {
    properties[id] = { ownerId: null, level: 0, utilities: [], mortgaged: false };
  }

  const state: TycoonState = {
    schemaVersion: 1,
    matchId: input.matchId,
    config,
    rngSeed: input.rngSeed,
    rngCounter: 0,
    version: 1,
    eventCounter: 0,
    status: "ACTIVE",
    turnPhase: "AWAITING_ROLL",
    round: 1,
    turnOrder: [],
    currentPlayerId: players[0].id,
    players,
    properties,
    bank: 0,
    playClockMs: 0,
    lastTickMs: input.nowMs,
    startedAtMs: input.nowMs,
    turnDeadlinePlayMs: null,
    lastDice: null,
    lastPath: [],
    activeEvent: null,
    prisonTransit: null,
    traffic: [],
    trades: [],
    pause: {
      status: "ACTIVE",
      requestedBy: null,
      requestExpiresPlayMs: null,
      approvals: {},
      ready: {},
      pausedAtMs: null,
      totalPauses: 0,
    },
    season: { current: null, opened: 0 },
    banner: "Match started.",
    recent: [],
    processedActionIds: [],
    tradeCounter: 0,
    instanceCounter: 0,
    result: null,
  };

  const ctx: Ctx = { s: state, out: [], nowMs: input.nowMs };
  // Seeded Fisher-Yates over seats decides turn order.
  const order = players.map((p) => p.id);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = rand(ctx, "turn-order", i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  state.turnOrder = order;
  state.currentPlayerId = order[0];
  emit(ctx, "MATCH_STARTED", { mode: config.mode, objective: config.objective, turnOrder: order });
  beginTurn(ctx);
  return state;
}

export function startingCashFor(mode: TycoonConfig["mode"], tierCash?: number): number {
  if (mode === "CAPITALIST" && typeof tierCash === "number") return tierCash;
  return startingCashForMode(mode);
}

/* ─────────────────────────── Turn lifecycle ─────────────────────────── */

function setDeadline(ctx: Ctx): void {
  ctx.s.turnDeadlinePlayMs = ctx.s.playClockMs + ctx.s.config.turnTimerSec * 1000;
}

function nextPlayerId(s: TycoonState): { id: string; wrapped: boolean } {
  const order = s.turnOrder;
  let idx = order.indexOf(s.currentPlayerId);
  let wrapped = false;
  for (let i = 0; i < order.length; i += 1) {
    idx += 1;
    if (idx >= order.length) {
      idx = 0;
      wrapped = true;
    }
    const p = player(s, order[idx]);
    if (!p.isBankrupt) return { id: p.id, wrapped };
  }
  return { id: s.currentPlayerId, wrapped };
}

function startRound(ctx: Ctx): void {
  const s = ctx.s;
  s.round += 1;
  // Expire traffic zones whose window has passed and release trapped players.
  const remaining: typeof s.traffic = [];
  for (const z of s.traffic) {
    if (s.round > z.untilRound) {
      const meta = TRAFFIC_ZONE_BY_ID[z.zoneId];
      for (const pid of z.trappedPlayerIds) {
        const p = s.players.find((x) => x.id === pid);
        if (p && !p.isBankrupt) p.skipTurns = Math.max(0, p.skipTurns - (meta?.turn_delay ?? 1));
      }
      emit(ctx, "TRAFFIC_CLEARED", { zoneId: z.zoneId });
    } else remaining.push(z);
  }
  s.traffic = remaining;
  if (s.traffic.length < MAX_ACTIVE_TRAFFIC_ZONES && rand(ctx, "traffic:spawn", 100) < TRAFFIC_SPAWN_PCT) {
    const idle = TRAFFIC_ZONES.filter((z) => !s.traffic.some((t) => t.zoneId === z.zone_id));
    if (idle.length > 0) {
      const z = idle[rand(ctx, "traffic:zone", idle.length)];
      s.traffic.push({
        zoneId: z.zone_id,
        startedRound: s.round,
        untilRound: s.round + TRAFFIC_DURATION_ROUNDS,
        trappedPlayerIds: [],
      });
      emit(ctx, "TRAFFIC_ACTIVATED", {
        zoneId: z.zone_id,
        title: z.title,
        districtId: z.district_id,
        untilRound: s.round + TRAFFIC_DURATION_ROUNDS,
      });
    }
  }
  emit(ctx, "ROUND_STARTED", { round: s.round });
}

function advanceToNextPlayer(ctx: Ctx): void {
  const s = ctx.s;
  const nxt = nextPlayerId(s);
  s.currentPlayerId = nxt.id;
  if (nxt.wrapped) startRound(ctx);
}

/** Begin the current player's turn, consuming skipped turns, resuming interrupted moves, season levies. */
function beginTurn(ctx: Ctx): void {
  const s = ctx.s;
  for (let guard = 0; guard < 200; guard += 1) {
    if (checkCompletion(ctx)) return;
    const p = current(s);
    s.turnPhase = "AWAITING_ROLL";
    s.activeEvent = null;
    setDeadline(ctx);
    if (p.skipTurns > 0) {
      p.skipTurns -= 1;
      emit(ctx, "TURN_SKIPPED", { reason: p.pendingMove ? "TRAFFIC" : "DELAY" }, { playerId: p.id });
      advanceToNextPlayer(ctx);
      continue;
    }
    emit(ctx, "TURN_STARTED", { round: s.round }, { playerId: p.id });
    s.banner = `Round ${s.round} — ${p.name}'s turn.`;
    if (p.pendingMove) {
      const pm = p.pendingMove;
      p.pendingMove = null;
      const path: number[] = [];
      const res = walk(ctx, p, pm.remainingSteps, pm.destinationTile, path);
      s.lastPath = path;
      if (res === "ARRIVED") land(ctx, p, p.tileIndex);
      return;
    }
    const due = p.seasonDue.find((w) => !p.seasonSettled.includes(w));
    if (due !== undefined) {
      openSeasonEvent(ctx, p, due, "AWAITING_ROLL");
      return;
    }
    return;
  }
}

function endTurn(ctx: Ctx): void {
  const s = ctx.s;
  s.activeEvent = null;
  const p = current(s);
  if (p.pendingDebt) throw new Error("endTurn with unresolved debt");
  advanceToNextPlayer(ctx);
  beginTurn(ctx);
}

function checkCompletion(ctx: Ctx): boolean {
  const s = ctx.s;
  if (s.status === "COMPLETED") return true;
  if (activePlayers(s).length <= 1) {
    finishMatch(ctx, "LAST_SURVIVOR");
    return true;
  }
  if (
    s.config.objective === "TIMED_CHAMPIONSHIP" &&
    s.config.durationSec > 0 &&
    s.playClockMs >= s.config.durationSec * 1000
  ) {
    finishMatch(ctx, "TIMER_EXPIRED");
    return true;
  }
  return false;
}

function finishMatch(ctx: Ctx, reason: "TIMER_EXPIRED" | "LAST_SURVIVOR" | "ABANDONED"): void {
  const s = ctx.s;
  if (s.status === "COMPLETED") return;
  const standings = computeStandings(s);
  const ranked = standings.map((r) => r.playerId);
  // Bankruptcy championship: only the survivor wins unless the structure pays top three.
  const shares = computePrizeShares(s.config.prizeStructure, ranked);
  s.status = "COMPLETED";
  s.turnPhase = "COMPLETED";
  s.activeEvent = null;
  s.turnDeadlinePlayMs = null;
  s.trades = [];
  s.pause = { ...s.pause, status: "ACTIVE", requestedBy: null, approvals: {}, ready: {}, requestExpiresPlayMs: null };
  s.result = {
    reason,
    winnerId: reason === "ABANDONED" ? null : (standings[0]?.playerId ?? null),
    standings,
    prizeShares: reason === "ABANDONED" ? [] : shares,
    completedAtPlayMs: s.playClockMs,
  };
  s.banner = `MATCH COMPLETE — ${standings[0]?.name ?? "No winner"}`;
  emit(ctx, "MATCH_COMPLETED", {
    reason,
    winnerId: s.result.winnerId,
    standings: standings.map((r) => ({ playerId: r.playerId, rank: r.rank, netWorth: r.netWorth })),
  });
}

/* ───────────────────────────── Movement ───────────────────────────── */

function zoneEntering(s: TycoonState, prev: number, next: number) {
  for (const z of s.traffic) {
    const meta = TRAFFIC_ZONE_BY_ID[z.zoneId];
    if (!meta) continue;
    if (meta.affected_tile_indices.includes(next) && !meta.affected_tile_indices.includes(prev)) return z;
  }
  return null;
}

function walk(
  ctx: Ctx,
  p: TycoonPlayer,
  steps: number,
  destination: number,
  pathAcc: number[],
): "ARRIVED" | "STOPPED" {
  const s = ctx.s;
  for (let i = 0; i < steps; i += 1) {
    const prev = p.tileIndex;
    const next = (prev + 1) % TILE_COUNT;
    p.tileIndex = next;
    pathAcc.push(next);
    if (next === 0) {
      const paid = transfer(ctx, null, p.id, START_STIPEND, "START_STIPEND");
      emit(ctx, "PASSED_START", { amount: paid }, { playerId: p.id });
    }
    const zone = zoneEntering(s, prev, next);
    if (zone) {
      p.pendingMove = { remainingSteps: steps - i - 1, destinationTile: destination, zoneId: zone.zoneId };
      openTrafficStop(ctx, p, zone.zoneId, next);
      return "STOPPED";
    }
  }
  p.pendingMove = null;
  return "ARRIVED";
}

function doMove(ctx: Ctx, p: TycoonPlayer, steps: number): void {
  const from = p.tileIndex;
  const destination = (from + steps) % TILE_COUNT;
  const path: number[] = [];
  const res = walk(ctx, p, steps, destination, path);
  ctx.s.lastPath = path;
  emit(ctx, "PLAYER_MOVED", { from, to: p.tileIndex, path, stopped: res === "STOPPED" }, { playerId: p.id });
  if (res === "ARRIVED") land(ctx, p, p.tileIndex);
}

function rollDice(ctx: Ctx, scope: string): [number, number] {
  return [rand(ctx, `${scope}:d1`, 6) + 1, rand(ctx, `${scope}:d2`, 6) + 1];
}

/* ───────────────────────────── Landing ───────────────────────────── */

function land(ctx: Ctx, p: TycoonPlayer, tileIndex: number): void {
  const s = ctx.s;
  const tile = tileDef(tileIndex);
  s.turnPhase = "AWAITING_ACTION";
  setDeadline(ctx);
  switch (tile.type) {
    case "PROPERTY": {
      const id = tile.property_id as string;
      const meta = PROPERTY_BY_ID[id];
      const prop = s.properties[id];
      if (!meta || !prop) break;
      if (prop.ownerId === null) {
        s.banner = `${p.name} arrived at ${meta.name} (${fmt(meta.purchase_value)}). Buy or pass.`;
      } else if (prop.ownerId === p.id) {
        s.banner = `${p.name} visited their own ${meta.name}.`;
      } else {
        const rent = calculateRent(id, prop);
        const owner = player(s, prop.ownerId);
        emit(ctx, "RENT_DUE", { propertyId: id, rent, ownerId: owner.id }, { playerId: p.id });
        const paid = rent === 0 ? true : charge(ctx, p.id, owner.id, rent, `Rent at ${meta.name}`, "AWAITING_ACTION");
        if (paid) {
          s.banner = rent === 0 ? `${meta.name} is mortgaged — no rent due.` : `${p.name} paid ${fmt(rent)} rent to ${owner.name}.`;
          emit(ctx, "RENT_PAID", { propertyId: id, rent, ownerId: owner.id }, { playerId: p.id });
        } else {
          return; // debt flow owns the turn now
        }
      }
      if (ownedPropertyIds(s, p.id).length > 0 && rand(ctx, "agbero:ambush", 100) < AGBERO_AMBUSH_PCT) {
        const pool = EVENTS.filter((e) => e.category === "AGBERO");
        if (pool.length) openCatalogueEvent(ctx, p, pool[rand(ctx, "agbero:pick", pool.length)], { resume: "AWAITING_ACTION", tile, propertyId: id });
      }
      return;
    }
    case "PRISON_KIRIKIRI": {
      const offence = p.prisonVisits >= 2 ? "HIGH_VALUE_DISPUTE" : "REGULATORY_AUDIT";
      assignPrison(ctx, p, offence);
      return;
    }
    case "PRISON_IKOYI":
      assignPrison(ctx, p, "ISLAND_COMPLIANCE");
      return;
    case "AGBERO_CHECKPOINT":
      openCheckpoint(ctx, p, "AGBERO", tile.checkpoint_id as string, tileIndex);
      return;
    case "POLICE_CHECKPOINT":
      openCheckpoint(ctx, p, "POLICE", tile.checkpoint_id as string, tileIndex);
      return;
    case "TRAFFIC_GRIDLOCK": {
      const zoneId = tile.traffic_zone_id as string;
      const existing = s.traffic.find((z) => z.zoneId === zoneId);
      if (existing) {
        s.banner = `${p.name} crawls through the ${TRAFFIC_ZONE_BY_ID[zoneId]?.title ?? "gridlock"}.`;
        return;
      }
      const meta = TRAFFIC_ZONE_BY_ID[zoneId];
      s.traffic.push({ zoneId, startedRound: s.round, untilRound: s.round + TRAFFIC_DURATION_ROUNDS, trappedPlayerIds: [] });
      emit(ctx, "TRAFFIC_ACTIVATED", { zoneId, title: meta?.title, districtId: meta?.district_id, untilRound: s.round + TRAFFIC_DURATION_ROUNDS });
      openTrafficStop(ctx, p, zoneId, tileIndex);
      return;
    }
    case "THEATRICAL_EVENT": {
      const pool = eventPool(tile.event_pool);
      if (pool.length === 0) break;
      openCatalogueEvent(ctx, p, pool[rand(ctx, `deck:${tile.event_pool}`, pool.length)], { resume: "AWAITING_ACTION", tile });
      return;
    }
    case "SEASONAL_EVENT": {
      const due = p.seasonDue.find((w) => !p.seasonSettled.includes(w));
      if (due !== undefined) {
        openSeasonEvent(ctx, p, due, "AWAITING_ACTION");
        return;
      }
      s.banner = s.season.current
        ? `${p.name} enjoys the ${s.season.current.label} — nothing owed this season.`
        : `${p.name} visits the Owambe Pavilion. No season is active yet.`;
      return;
    }
    case "START":
    default:
      s.banner = `${p.name} is at ${tile.name}.`;
  }
}

function eventPool(pool?: string): CatalogueEvent[] {
  const base = EVENTS.filter((e) => !SEASONAL_EVENT_IDS.has(e.id) && !e.category.startsWith("FAMILY_"));
  switch (pool) {
    case "omo_onile":
      return base.filter((e) => e.category === "OMO_ONILE");
    case "lagos_lifestyle":
      return base.filter((e) => e.category === "LAGOS_BABE_TAX" || e.category === "OWAMBE");
    case "utility_wahala":
      return base.filter((e) => e.category === "UTILITY_WAHALA" || e.category === "CITY_OPPORTUNITY");
    default:
      return base;
  }
}

/* ───────────────────────────── Events ───────────────────────────── */

function playerHasUtility(s: TycoonState, p: TycoonPlayer, utilityId: string): boolean {
  return ownedPropertyIds(s, p.id).some((id) => s.properties[id].utilities.includes(utilityId));
}

function toView(c: CatalogueChoice): EventChoiceView {
  return {
    id: c.id,
    label: c.label,
    cashDelta: c.cash_delta,
    turnDelay: c.turn_delay ?? 0,
    outcomeText: c.outcome_text,
  };
}

function newInstanceId(s: TycoonState, prefix: string): string {
  s.instanceCounter += 1;
  return `${prefix}_${s.instanceCounter}`;
}

function setActiveEvent(ctx: Ctx, ev: ActiveEvent): void {
  const s = ctx.s;
  s.activeEvent = ev;
  s.turnPhase = "AWAITING_EVENT";
  setDeadline(ctx);
  s.banner = `${ev.title} — ${ev.subtitle}`;
  emit(
    ctx,
    "EVENT_OPENED",
    {
      instanceId: ev.instanceId,
      eventId: ev.eventId,
      category: ev.category,
      title: ev.title,
      subtitle: ev.subtitle,
      tileIndex: ev.tileIndex,
      isSeasonal: ev.isSeasonal,
      checkpoint: ev.checkpoint,
      traffic: ev.traffic,
    },
    { playerId: ev.targetPlayerId },
  );
}

function openCatalogueEvent(
  ctx: Ctx,
  p: TycoonPlayer,
  def: CatalogueEvent,
  o: {
    resume: "AWAITING_ROLL" | "AWAITING_ACTION";
    tile?: { index: number; district_id: string };
    propertyId?: string;
    seasonWindow?: number;
  },
): void {
  const choices = def.choices
    .filter((c) => !c.requires_utility || playerHasUtility(ctx.s, p, c.requires_utility))
    .map(toView);
  if (choices.length === 0) {
    ctx.s.turnPhase = o.resume;
    return;
  }
  setActiveEvent(ctx, {
    instanceId: newInstanceId(ctx.s, "ev"),
    eventId: def.id,
    category: def.category,
    title: def.title,
    subtitle: def.subtitle,
    dialogue: def.dialogue,
    sceneRef: def.scene_ref,
    targetPlayerId: p.id,
    tileIndex: o.tile?.index ?? null,
    districtId: o.tile?.district_id ?? null,
    propertyId: o.propertyId ?? null,
    isSeasonal: o.seasonWindow !== undefined,
    seasonWindow: o.seasonWindow ?? null,
    choices,
    resumePhase: o.resume,
    checkpoint: null,
    traffic: null,
    openedAtPlayMs: ctx.s.playClockMs,
  });
}

function openCheckpoint(
  ctx: Ctx,
  p: TycoonPlayer,
  type: "POLICE" | "AGBERO",
  checkpointId: string,
  tileIndex: number,
): void {
  const list = type === "POLICE" ? POLICE_CHECKPOINTS : AGBERO_CHECKPOINTS;
  const cp = list.find((c) => c.checkpoint_id === checkpointId) ?? list[0];
  const tile = tileDef(tileIndex);
  setActiveEvent(ctx, {
    instanceId: newInstanceId(ctx.s, "cp"),
    eventId: cp.checkpoint_id,
    category: type === "POLICE" ? "POLICE_CHECKPOINT" : "AGBERO",
    title: cp.title,
    subtitle: type === "POLICE" ? `Red & blue beacons — ${tile.name}` : `Union toll gate — ${tile.name}`,
    dialogue: cp.dialogue,
    sceneRef: type === "POLICE" ? "res://scenes/checkpoints/PoliceCheckpoint.tscn" : "res://scenes/checkpoints/AgberoTollGate.tscn",
    targetPlayerId: p.id,
    tileIndex,
    districtId: tile.district_id,
    propertyId: null,
    isSeasonal: false,
    seasonWindow: null,
    choices: cp.choices.map((c) => ({
      id: c.id,
      label: c.label,
      cashDelta: c.cash_delta,
      turnDelay: c.turn_delay ?? 0,
      outcomeText: c.outcome_text,
    })),
    resumePhase: "AWAITING_ACTION",
    checkpoint: { type, checkpointId: cp.checkpoint_id },
    traffic: null,
    openedAtPlayMs: ctx.s.playClockMs,
  });
  emit(ctx, "CHECKPOINT_OPENED", { type, checkpointId: cp.checkpoint_id, tileIndex });
}

function openTrafficStop(ctx: Ctx, p: TycoonPlayer, zoneId: string, tileIndex: number): void {
  const meta = TRAFFIC_ZONE_BY_ID[zoneId];
  const tile = tileDef(tileIndex);
  setActiveEvent(ctx, {
    instanceId: newInstanceId(ctx.s, "tr"),
    eventId: zoneId,
    category: "TRAFFIC_GRIDLOCK",
    title: meta?.title ?? "LAGOS TRAFFIC WAHALA!",
    subtitle: `Gridlock — ${meta?.district_id ?? tile.district_id}`,
    dialogue: meta?.message ?? "You are stuck in Lagos traffic.",
    sceneRef: "res://scenes/traffic/TrafficGridlockOverlay.tscn",
    targetPlayerId: p.id,
    tileIndex,
    districtId: meta?.district_id ?? tile.district_id,
    propertyId: null,
    isSeasonal: false,
    seasonWindow: null,
    choices: [
      {
        id: "wait_gridlock",
        label: `Wait in gridlock (${meta?.turn_delay ?? 1} turn delay)`,
        cashDelta: 0,
        turnDelay: meta?.turn_delay ?? 1,
        outcomeText: "Engines idle while danfos inch along.",
      },
      {
        id: "pay_alt_route",
        label: `Take the alternative route (-${fmt(meta?.alternative_route_cost ?? 0)})`,
        cashDelta: -(meta?.alternative_route_cost ?? 0),
        turnDelay: 0,
        outcomeText: "A ferry and link-road shortcut bypasses the jam.",
      },
    ],
    resumePhase: "AWAITING_ACTION",
    checkpoint: null,
    traffic: { zoneId },
    openedAtPlayMs: ctx.s.playClockMs,
  });
  emit(ctx, "TRAFFIC_STOPPED", { zoneId, tileIndex }, { playerId: p.id });
}

function settleSeason(p: TycoonPlayer, w: number): void {
  p.seasonDue = p.seasonDue.filter((x) => x !== w);
  if (!p.seasonSettled.includes(w)) p.seasonSettled.push(w);
}

function openSeasonEvent(ctx: Ctx, p: TycoonPlayer, w: number, resume: "AWAITING_ROLL" | "AWAITING_ACTION"): void {
  const slot = SEASONAL_ROTATION[(w - 1) % SEASONAL_ROTATION.length];
  const def = EVENT_BY_ID[slot.event_id];
  if (!def || p.seasonSettled.includes(w)) {
    settleSeason(p, w);
    ctx.s.turnPhase = resume;
    return;
  }
  openCatalogueEvent(ctx, p, def, { resume, seasonWindow: w, tile: tileDef(16) });
}

function maybeOmoOnile(ctx: Ctx, p: TycoonPlayer, propertyId: string, newLevel: number, resume: "AWAITING_ROLL" | "AWAITING_ACTION"): void {
  const meta = PROPERTY_BY_ID[propertyId];
  const candidates = (meta?.applicable_events ?? []).filter((id) => EVENT_BY_ID[id]?.category === "OMO_ONILE");
  if (candidates.length === 0) return;
  if (rand(ctx, "omo:trigger", 100) >= OMO_ONILE_CHANCE_PCT) return;
  const evId = candidates[(newLevel + rand(ctx, "omo:pick", candidates.length)) % candidates.length];
  const prop = ctx.s.properties[propertyId];
  const averted = prop.utilities.some((u) => UTILITY_BY_ID[u]?.event_mitigation.includes(evId));
  if (averted) {
    emit(ctx, "OMO_ONILE_AVERTED", { propertyId, eventId: evId }, { playerId: p.id });
    return;
  }
  openCatalogueEvent(ctx, p, EVENT_BY_ID[evId], { resume, propertyId, tile: tileDef(p.tileIndex) });
}

function resolveEventChoice(ctx: Ctx, p: TycoonPlayer, choiceId: string): void {
  const s = ctx.s;
  const ev = s.activeEvent;
  if (!ev || ev.targetPlayerId !== p.id) fail("WRONG_PHASE", "No event to resolve");
  const choice = ev.choices.find((c) => c.id === choiceId);
  if (!choice) fail("BAD_PAYLOAD", "Choice is not offered");

  if (ev.traffic) {
    resolveTrafficChoice(ctx, p, ev, choice);
    return;
  }

  s.activeEvent = null;
  if (choice.turnDelay > 0) p.skipTurns += choice.turnDelay;
  if (ev.seasonWindow !== null) settleSeason(p, ev.seasonWindow);
  s.turnPhase = ev.resumePhase;
  setDeadline(ctx);
  emit(
    ctx,
    "EVENT_RESOLVED",
    { instanceId: ev.instanceId, eventId: ev.eventId, choiceId, outcomeText: choice.outcomeText, cashDelta: choice.cashDelta, turnDelay: choice.turnDelay },
    { playerId: p.id },
  );
  s.banner = `${ev.title}: ${choice.outcomeText}`;
  let paid = true;
  if (choice.cashDelta < 0) {
    paid = charge(ctx, p.id, null, -choice.cashDelta, ev.title, ev.resumePhase);
  } else if (choice.cashDelta > 0) {
    transfer(ctx, null, p.id, choice.cashDelta, ev.title);
  }
  if (paid && ev.seasonWindow !== null && ev.resumePhase === "AWAITING_ROLL") {
    const more = p.seasonDue.find((w) => !p.seasonSettled.includes(w));
    if (more !== undefined) openSeasonEvent(ctx, p, more, "AWAITING_ROLL");
  }
}

function resolveTrafficChoice(ctx: Ctx, p: TycoonPlayer, ev: ActiveEvent, choice: EventChoiceView): void {
  const s = ctx.s;
  const zone = s.traffic.find((z) => z.zoneId === ev.traffic!.zoneId);
  const meta = TRAFFIC_ZONE_BY_ID[ev.traffic!.zoneId];
  if (choice.id === "pay_alt_route") {
    const cost = meta?.alternative_route_cost ?? 0;
    if (p.cash < cost) fail("INSUFFICIENT_FUNDS", `Alternative route costs ${fmt(cost)}`);
    transfer(ctx, p.id, null, cost, "Traffic alternative route");
    if (zone) zone.trappedPlayerIds = zone.trappedPlayerIds.filter((x) => x !== p.id);
    s.activeEvent = null;
    emit(ctx, "EVENT_RESOLVED", { instanceId: ev.instanceId, eventId: ev.eventId, choiceId: choice.id, outcomeText: choice.outcomeText, cashDelta: -cost }, { playerId: p.id });
    s.banner = `${p.name} paid ${fmt(cost)} to bypass the gridlock.`;
    if (p.pendingMove) {
      const pm = p.pendingMove;
      p.pendingMove = null;
      const path: number[] = [];
      const res = walk(ctx, p, pm.remainingSteps, pm.destinationTile, path);
      s.lastPath = [...s.lastPath, ...path];
      if (res === "ARRIVED") land(ctx, p, p.tileIndex);
    } else {
      s.turnPhase = "AWAITING_ACTION";
      setDeadline(ctx);
    }
    return;
  }
  // wait_gridlock
  s.activeEvent = null;
  p.skipTurns += meta?.turn_delay ?? 1;
  if (zone && !zone.trappedPlayerIds.includes(p.id)) zone.trappedPlayerIds.push(p.id);
  s.turnPhase = "AWAITING_ACTION";
  setDeadline(ctx);
  emit(ctx, "EVENT_RESOLVED", { instanceId: ev.instanceId, eventId: ev.eventId, choiceId: choice.id, outcomeText: choice.outcomeText, cashDelta: 0, turnDelay: meta?.turn_delay ?? 1 }, { playerId: p.id });
  s.banner = `${p.name} is stuck in traffic for ${meta?.turn_delay ?? 1} turn(s).`;
}

/* ───────────────────────────── Prison ───────────────────────────── */

function assignPrison(ctx: Ctx, p: TycoonPlayer, offenceCode: string): void {
  const s = ctx.s;
  const rule =
    PRISON_RULES.find(
      (r) =>
        r.offence_code === offenceCode &&
        p.prisonVisits >= r.min_repeat_visit_count &&
        p.prisonVisits <= r.max_repeat_visit_count,
    ) ?? PRISON_RULES[0];
  const prisonId = rule.assigned_prison_id as PrisonId;
  const prison = PRISON_BY_ID[prisonId] ?? PRISONS[0];
  const vehicle = VEHICLE_BY_ID[prison.transport_vehicle_id];
  const fromTile = p.tileIndex;
  p.prisonVisits += 1;
  p.tileIndex = prison.board_tile_index;
  p.pendingMove = null;
  const assignmentId = newInstanceId(s, "prison");
  p.prison = {
    assignmentId,
    prisonId,
    vehicleId: prison.transport_vehicle_id,
    turnsRemaining: prison.max_turns_restricted,
    bailAmount: prison.bail_amount_demo,
    offenceCode,
    ruleId: rule.rule_id,
  };
  s.prisonTransit = {
    assignmentId,
    playerId: p.id,
    prisonId,
    vehicleId: prison.transport_vehicle_id,
    fromTile: fromTile,
    toTile: prison.board_tile_index,
    startedPlayMs: s.playClockMs,
    durationMs: Math.round((vehicle?.transit_duration_sec ?? 3.4) * 1000) + 5000,
  };
  s.banner = `${prison.banner_text} (${vehicle?.name ?? "Transport"} dispatched)`;
  emit(
    ctx,
    "PRISON_ASSIGNED",
    {
      assignmentId,
      prisonId,
      vehicleId: prison.transport_vehicle_id,
      vehicleName: vehicle?.name,
      offenceCode,
      ruleId: rule.rule_id,
      fromTile,
      toTile: prison.board_tile_index,
      bailAmount: prison.bail_amount_demo,
      turns: prison.max_turns_restricted,
    },
    { playerId: p.id },
  );
}

function releasePlayer(ctx: Ctx, p: TycoonPlayer, how: string): void {
  if (!p.prison) return;
  const prisonId = p.prison.prisonId;
  p.prison = null;
  if (ctx.s.prisonTransit?.playerId === p.id) ctx.s.prisonTransit = null;
  emit(ctx, "PRISON_RELEASED", { prisonId, how }, { playerId: p.id });
  ctx.s.banner = `${p.name} released from ${PRISON_BY_ID[prisonId]?.display_name ?? "prison"} (${how}).`;
}

/* ───────────────────────────── Bankruptcy ───────────────────────────── */

function bankrupt(ctx: Ctx, p: TycoonPlayer, creditorId: string | null, reason: string): void {
  const s = ctx.s;
  if (p.isBankrupt) return;
  const wasCurrent = s.currentPlayerId === p.id;
  const creditor = creditorId ? s.players.find((x) => x.id === creditorId && !x.isBankrupt) : undefined;
  if (p.cash > 0) transfer(ctx, p.id, creditor ? creditor.id : null, p.cash, `Bankruptcy settlement: ${reason}`);
  for (const id of ownedPropertyIds(s, p.id)) {
    const prop = s.properties[id];
    if (creditor) {
      prop.ownerId = creditor.id;
    } else {
      prop.ownerId = null;
      prop.level = 0;
      prop.utilities = [];
      prop.mortgaged = false;
    }
  }
  p.pendingDebt = null;
  p.pendingMove = null;
  p.skipTurns = 0;
  p.prison = null;
  if (s.prisonTransit?.playerId === p.id) s.prisonTransit = null;
  p.isBankrupt = true;
  p.eliminatedOrder = s.players.filter((x) => x.isBankrupt).length;
  s.trades = s.trades.filter((t) => t.fromId !== p.id && t.toId !== p.id);
  for (const z of s.traffic) z.trappedPlayerIds = z.trappedPlayerIds.filter((x) => x !== p.id);
  delete s.pause.approvals[p.id];
  delete s.pause.ready[p.id];
  if (s.activeEvent?.targetPlayerId === p.id) s.activeEvent = null;
  s.banner = `${p.name} is bankrupt (${reason}).`;
  emit(ctx, "PLAYER_BANKRUPT", { reason, creditorId: creditor?.id ?? null }, { playerId: p.id });
  if (checkCompletion(ctx)) return;
  if (wasCurrent) endTurn(ctx);
}

function liquidationOptions(s: TycoonState, p: TycoonPlayer): { kind: "SELL" | "MORTGAGE"; propertyId: string; value: number }[] {
  const opts: { kind: "SELL" | "MORTGAGE"; propertyId: string; value: number }[] = [];
  for (const id of ownedPropertyIds(s, p.id)) {
    const prop = s.properties[id];
    for (let lvl = prop.level; lvl > 0; lvl -= 1) opts.push({ kind: "SELL", propertyId: id, value: sellBuildingValue(id, lvl) });
    if (!prop.mortgaged) opts.push({ kind: "MORTGAGE", propertyId: id, value: mortgageValue(id) });
  }
  return opts.sort((a, b) => b.value - a.value);
}

function autoLiquidate(ctx: Ctx, p: TycoonPlayer): void {
  const s = ctx.s;
  const debt = p.pendingDebt;
  if (!debt) return;
  for (let guard = 0; guard < 100 && p.cash < debt.amount; guard += 1) {
    const prop = ownedPropertyIds(s, p.id)
      .map((id) => ({ id, level: s.properties[id].level }))
      .sort((a, b) => b.level - a.level)[0];
    if (prop && prop.level > 0) {
      const v = sellBuildingValue(prop.id, prop.level);
      if (s.config.closedPot && s.bank < v) break;
      transfer(ctx, null, p.id, v, "Auto-liquidation: building sold");
      s.properties[prop.id].level -= 1;
      continue;
    }
    const m = ownedPropertyIds(s, p.id).find((id) => !s.properties[id].mortgaged);
    if (!m) break;
    const v = mortgageValue(m);
    if (s.config.closedPot && s.bank < v) break;
    transfer(ctx, null, p.id, v, "Auto-liquidation: mortgage");
    s.properties[m].mortgaged = true;
  }
  if (p.cash >= debt.amount) {
    settleDebt(ctx, p);
  } else {
    bankrupt(ctx, p, debt.creditorId, debt.reason);
  }
}

function settleDebt(ctx: Ctx, p: TycoonPlayer): void {
  const debt = p.pendingDebt;
  if (!debt) fail("WRONG_PHASE", "No debt to pay");
  if (p.cash < debt.amount) fail("INSUFFICIENT_FUNDS", `You still owe ${fmt(debt.amount - p.cash)}`);
  transfer(ctx, p.id, debt.creditorId, debt.amount, debt.reason);
  p.pendingDebt = null;
  ctx.s.turnPhase = debt.resumePhase;
  setDeadline(ctx);
  emit(ctx, "DEBT_PAID", { amount: debt.amount, creditorId: debt.creditorId }, { playerId: p.id });
  ctx.s.banner = `${p.name} cleared a ${fmt(debt.amount)} debt.`;
}

/* ───────────────────────────── Seasons ───────────────────────────── */

function maybeOpenSeasonWindows(ctx: Ctx): boolean {
  const s = ctx.s;
  const intervalMs = s.config.seasonIntervalSec * 1000;
  const target = Math.floor(s.playClockMs / intervalMs);
  let changed = false;
  while (s.season.opened < target) {
    const w = s.season.opened + 1;
    const slot = SEASONAL_ROTATION[(w - 1) % SEASONAL_ROTATION.length];
    s.season.opened = w;
    s.season.current = {
      windowIndex: w,
      scheduleId: slot.schedule_id,
      eventId: slot.event_id,
      label: slot.label,
      openedAtPlayMs: w * intervalMs,
    };
    for (const p of activePlayers(s)) {
      if (!p.seasonSettled.includes(w) && !p.seasonDue.includes(w)) p.seasonDue.push(w);
    }
    emit(ctx, "SEASON_OPENED", { windowIndex: w, scheduleId: slot.schedule_id, label: slot.label });
    changed = true;
  }
  return changed;
}

/* ───────────────────────────── Timeouts ───────────────────────────── */

function handleTurnTimeout(ctx: Ctx): void {
  const s = ctx.s;
  const p = current(s);
  p.consecutiveTimeouts += 1;
  emit(ctx, "TURN_TIMEOUT", { phase: s.turnPhase, streak: p.consecutiveTimeouts }, { playerId: p.id });
  if (p.consecutiveTimeouts >= FORFEIT_AFTER_TIMEOUTS) {
    bankrupt(ctx, p, null, "Forfeited after repeated timeouts");
    return;
  }
  switch (s.turnPhase) {
    case "AWAITING_ROLL": {
      if (p.prison) serveTurn(ctx, p);
      else doRoll(ctx, p);
      return;
    }
    case "AWAITING_ACTION":
      endTurn(ctx);
      return;
    case "AWAITING_EVENT": {
      const ev = s.activeEvent;
      if (!ev) {
        endTurn(ctx);
        return;
      }
      const sorted = [...ev.choices].sort((a, b) => b.cashDelta - a.cashDelta || a.turnDelay - b.turnDelay);
      const affordable = sorted.find((c) => c.cashDelta >= 0 || p.cash >= -c.cashDelta) ?? sorted[sorted.length - 1];
      // Traffic "pay" requires cash; fall back to waiting.
      const pick = ev.traffic && affordable.id === "pay_alt_route" && p.cash < -affordable.cashDelta ? ev.choices[0] : affordable;
      resolveEventChoice(ctx, p, pick.id);
      return;
    }
    case "AWAITING_DEBT":
      autoLiquidate(ctx, p);
      return;
    default:
      return;
  }
}

/* ───────────────────────────── Player actions ───────────────────────────── */

function doRoll(ctx: Ctx, p: TycoonPlayer): void {
  const s = ctx.s;
  const dice = rollDice(ctx, `roll:${s.round}:${p.id}`);
  s.lastDice = dice;
  emit(ctx, "DICE_ROLLED", { dice, total: dice[0] + dice[1] }, { playerId: p.id });
  doMove(ctx, p, dice[0] + dice[1]);
}

function serveTurn(ctx: Ctx, p: TycoonPlayer): void {
  if (!p.prison) return;
  p.prison.turnsRemaining -= 1;
  if (p.prison.turnsRemaining <= 0) releasePlayer(ctx, p, "SENTENCE_SERVED");
  else ctx.s.banner = `${p.name} serves a turn (${p.prison.turnsRemaining} left).`;
  endTurn(ctx);
}

function requireCurrent(s: TycoonState, p: TycoonPlayer): void {
  if (s.currentPlayerId !== p.id) fail("NOT_YOUR_TURN", "It is not your turn");
}

function str(payload: Record<string, unknown> | undefined, key: string): string {
  const v = payload?.[key];
  if (typeof v !== "string" || v.length === 0 || v.length > 80) fail("BAD_PAYLOAD", `Missing or invalid ${key}`);
  return v;
}

function money(payload: Record<string, unknown> | undefined, key: string): number {
  const v = payload?.[key] ?? 0;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > MAX_MONEY) fail("BAD_PAYLOAD", `Invalid ${key}`);
  return v;
}

function idList(payload: Record<string, unknown> | undefined, key: string): string[] {
  const v = payload?.[key] ?? [];
  if (!Array.isArray(v) || v.length > MAX_TRADE_ITEMS || v.some((x) => typeof x !== "string")) fail("BAD_PAYLOAD", `Invalid ${key}`);
  const list = v as string[];
  if (new Set(list).size !== list.length) fail("BAD_PAYLOAD", `Duplicate entries in ${key}`);
  return list;
}

function manageGuard(s: TycoonState, p: TycoonPlayer, allowDebt: boolean): void {
  requireCurrent(s, p);
  const ok = s.turnPhase === "AWAITING_ROLL" || s.turnPhase === "AWAITING_ACTION" || (allowDebt && s.turnPhase === "AWAITING_DEBT");
  if (!ok) fail("WRONG_PHASE", "Finish the current decision first");
}

function proposeTrade(ctx: Ctx, p: TycoonPlayer, payload: Record<string, unknown> | undefined): void {
  const s = ctx.s;
  const toId = str(payload, "toId");
  const other = s.players.find((x) => x.id === toId);
  if (!other || other.isBankrupt || other.id === p.id) fail("BAD_PAYLOAD", "Invalid trade partner");
  const offerProps = idList(payload, "offerPropertyIds");
  const requestProps = idList(payload, "requestPropertyIds");
  const offerCash = money(payload, "offerCash");
  const requestCash = money(payload, "requestCash");
  if (offerProps.length + requestProps.length + offerCash + requestCash === 0) fail("BAD_PAYLOAD", "Empty trade");
  if (offerProps.length + offerCash === 0 && requestProps.length + requestCash === 0) fail("BAD_PAYLOAD", "Empty trade");
  for (const id of offerProps) if (s.properties[id]?.ownerId !== p.id) fail("NOT_OWNER", "You do not own an offered property");
  for (const id of requestProps) if (s.properties[id]?.ownerId !== other.id) fail("NOT_OWNER", "Partner does not own a requested property");
  if (offerCash > p.cash) fail("INSUFFICIENT_FUNDS", "You cannot offer more cash than you hold");
  if (requestCash > other.cash) fail("INSUFFICIENT_FUNDS", "Partner cannot cover the requested cash");
  if (s.trades.length >= MAX_TRADES_TOTAL) fail("RULE_VIOLATION", "Too many pending trades");
  if (s.trades.filter((t) => t.fromId === p.id).length >= MAX_TRADES_PER_PLAYER) fail("RULE_VIOLATION", "You already have pending trades");
  s.tradeCounter += 1;
  const trade: TradeOffer = {
    id: `trade_${s.tradeCounter}`,
    fromId: p.id,
    toId: other.id,
    offerPropertyIds: offerProps,
    requestPropertyIds: requestProps,
    offerCash,
    requestCash,
    createdPlayMs: s.playClockMs,
    expiresPlayMs: s.playClockMs + TRADE_TTL_MS,
  };
  s.trades.push(trade);
  emit(ctx, "TRADE_PROPOSED", { tradeId: trade.id }, { visibility: "player_only", recipientIds: [p.id, other.id], playerId: p.id });
}

function respondTrade(ctx: Ctx, p: TycoonPlayer, payload: Record<string, unknown> | undefined): void {
  const s = ctx.s;
  const tradeId = str(payload, "tradeId");
  const decision = str(payload, "decision");
  const trade = s.trades.find((t) => t.id === tradeId);
  if (!trade) fail("NOT_FOUND", "Trade not found or expired");
  if (trade.toId !== p.id) fail("NOT_YOUR_TURN", "Only the recipient can respond");
  const parties = [trade.fromId, trade.toId];
  s.trades = s.trades.filter((t) => t.id !== tradeId);
  if (decision !== "ACCEPT") {
    emit(ctx, "TRADE_REJECTED", { tradeId }, { visibility: "player_only", recipientIds: parties, playerId: p.id });
    return;
  }
  const from = player(s, trade.fromId);
  if (from.isBankrupt) fail("RULE_VIOLATION", "Proposer is no longer in the match");
  for (const id of trade.offerPropertyIds) if (s.properties[id]?.ownerId !== from.id) fail("NOT_OWNER", "Offered property changed hands");
  for (const id of trade.requestPropertyIds) if (s.properties[id]?.ownerId !== p.id) fail("NOT_OWNER", "Requested property changed hands");
  if (from.cash < trade.offerCash) fail("INSUFFICIENT_FUNDS", "Proposer no longer has the offered cash");
  if (p.cash < trade.requestCash) fail("INSUFFICIENT_FUNDS", "You no longer have the requested cash");
  for (const id of trade.offerPropertyIds) s.properties[id].ownerId = p.id;
  for (const id of trade.requestPropertyIds) s.properties[id].ownerId = from.id;
  if (trade.offerCash > 0) transfer(ctx, from.id, p.id, trade.offerCash, `Trade ${tradeId}`);
  if (trade.requestCash > 0) transfer(ctx, p.id, from.id, trade.requestCash, `Trade ${tradeId}`);
  // A completed trade may invalidate other pending offers touching the moved assets.
  s.trades = s.trades.filter(
    (t) =>
      t.offerPropertyIds.every((id) => s.properties[id].ownerId === t.fromId) &&
      t.requestPropertyIds.every((id) => s.properties[id].ownerId === t.toId),
  );
  emit(ctx, "TRADE_COMPLETED", { tradeId }, { visibility: "player_only", recipientIds: parties, playerId: p.id });
  s.banner = `${from.name} and ${p.name} closed a trade.`;
}

function requestPause(ctx: Ctx, p: TycoonPlayer): void {
  const s = ctx.s;
  if (s.pause.status !== "ACTIVE") fail("RULE_VIOLATION", "A pause is already in progress");
  if (p.pauseQuotaUsed >= PAUSES_PER_PLAYER) fail("RULE_VIOLATION", "You have used all your pauses");
  p.pauseQuotaUsed += 1;
  s.pause.status = "PAUSE_REQUESTED";
  s.pause.requestedBy = p.id;
  s.pause.requestExpiresPlayMs = s.playClockMs + PAUSE_REQUEST_TTL_MS;
  s.pause.approvals = { [p.id]: true };
  emit(ctx, "PAUSE_REQUESTED", { requestedBy: p.id });
  evaluatePause(ctx);
}

function requiredApprovers(s: TycoonState): string[] {
  return activePlayers(s).filter((x) => x.connected).map((x) => x.id);
}

function evaluatePause(ctx: Ctx): void {
  const s = ctx.s;
  if (s.pause.status !== "PAUSE_REQUESTED") return;
  const needed = requiredApprovers(s);
  if (needed.every((id) => s.pause.approvals[id])) {
    s.status = "PAUSED";
    s.pause.status = "PAUSED";
    s.pause.ready = {};
    s.pause.pausedAtMs = ctx.nowMs;
    s.pause.totalPauses += 1;
    s.pause.requestExpiresPlayMs = null;
    s.banner = "MATCH PAUSED — all players approved.";
    emit(ctx, "MATCH_PAUSED", { requestedBy: s.pause.requestedBy });
  }
}

function evaluateResume(ctx: Ctx): void {
  const s = ctx.s;
  if (s.status !== "PAUSED") return;
  const everyone = activePlayers(s);
  if (everyone.every((x) => x.connected && s.pause.ready[x.id])) {
    s.status = "ACTIVE";
    s.pause = { ...s.pause, status: "ACTIVE", requestedBy: null, approvals: {}, ready: {}, pausedAtMs: null, requestExpiresPlayMs: null };
    s.banner = "MATCH RESUMED.";
    emit(ctx, "MATCH_RESUMED", {});
  }
}

/* ───────────────────── Public API: clock & timers ───────────────────── */

function advanceClock(ctx: Ctx, nowMs: number): void {
  const s = ctx.s;
  const dt = Math.max(0, nowMs - s.lastTickMs);
  s.lastTickMs = Math.max(s.lastTickMs, nowMs);
  if (s.status === "ACTIVE") s.playClockMs += Math.min(dt, MAX_TICK_GAP_MS);
}

function runDue(ctx: Ctx): boolean {
  const s = ctx.s;
  let changed = false;
  for (let guard = 0; guard < 30; guard += 1) {
    if (s.status === "COMPLETED" || s.status === "PAUSED") break;
    if (s.pause.status === "PAUSE_REQUESTED" && s.pause.requestExpiresPlayMs !== null && s.playClockMs >= s.pause.requestExpiresPlayMs) {
      s.pause = { ...s.pause, status: "ACTIVE", requestedBy: null, approvals: {}, requestExpiresPlayMs: null };
      emit(ctx, "PAUSE_EXPIRED", {});
      changed = true;
    }
    if (maybeOpenSeasonWindows(ctx)) changed = true;
    const before = s.trades.length;
    s.trades = s.trades.filter((t) => t.expiresPlayMs > s.playClockMs);
    if (s.trades.length !== before) changed = true;
    if (s.prisonTransit && s.playClockMs >= s.prisonTransit.startedPlayMs + s.prisonTransit.durationMs) {
      s.prisonTransit = null;
      changed = true;
    }
    if (checkCompletion(ctx)) return true;
    if (s.turnDeadlinePlayMs !== null && s.playClockMs >= s.turnDeadlinePlayMs) {
      handleTurnTimeout(ctx);
      changed = true;
      continue;
    }
    break;
  }
  return changed;
}

function finalize(ctx: Ctx): void {
  ctx.s.version += 1;
}

export interface TickOptions {
  /** Presence truth from the room layer; applied before timers run. */
  connected?: Record<string, boolean>;
}

/** Server-driven time progression. Never reachable from a client intent. */
export function tickTycoon(state: TycoonState, nowMs: number, opts: TickOptions = {}): TickResult {
  if (state.status === "COMPLETED") return { state, events: [], changed: false };
  const ctx: Ctx = { s: structuredClone(state), out: [], nowMs };
  let changed = false;
  if (opts.connected) {
    for (const p of ctx.s.players) {
      const c = opts.connected[p.id];
      if (typeof c === "boolean" && c !== p.connected) {
        p.connected = c;
        changed = true;
        emit(ctx, c ? "PLAYER_RECONNECTED" : "PLAYER_DISCONNECTED", {}, { playerId: p.id });
      }
    }
    if (ctx.s.pause.status === "PAUSE_REQUESTED") evaluatePause(ctx);
    if (ctx.s.status === "PAUSED") evaluateResume(ctx);
  }
  advanceClock(ctx, nowMs);
  if (runDue(ctx)) changed = true;
  if (!changed) {
    // Clock progress only: the caller may persist this state periodically, but the public version
    // does not move, so spectators and clients are not invalidated by every poll.
    return {
      state: { ...state, lastTickMs: ctx.s.lastTickMs, playClockMs: ctx.s.playClockMs },
      events: [],
      changed: false,
    };
  }
  finalize(ctx);
  return { state: ctx.s, events: ctx.out, changed: true };
}

/** Terminal system action used by sweeps (abandoned/stale matches). */
export function abandonTycoonMatch(state: TycoonState, nowMs: number): TickResult {
  if (state.status === "COMPLETED") return { state, events: [], changed: false };
  const ctx: Ctx = { s: structuredClone(state), out: [], nowMs };
  advanceClock(ctx, nowMs);
  finishMatch(ctx, "ABANDONED");
  finalize(ctx);
  return { state: ctx.s, events: ctx.out, changed: true };
}

/** Credit an authorised capital top-up. Called only by the server after the ledger confirms payment. */
export function applyAuthorisedTopUp(
  state: TycoonState,
  input: { playerId: string; packId: string; nowMs: number },
): IntentResult {
  const reject = (code: RejectCode, reason: string): IntentResult => ({ ok: false, code, reason, state, events: [] });
  if (state.config.mode !== "CAPITALIST") return reject("RULE_VIOLATION", "Top-ups are only available in Capitalist mode");
  if (state.status === "COMPLETED") return reject("MATCH_NOT_ACTIVE", "Match finished");
  const pack = CAPITALIST_TOPUP_PACKS.find((x) => x.pack_id === input.packId);
  if (!pack) return reject("BAD_PAYLOAD", "Unknown top-up pack");
  const idx = state.players.findIndex((p) => p.id === input.playerId && !p.isBankrupt);
  if (idx < 0) return reject("NOT_FOUND", "Player not active");
  const ctx: Ctx = { s: structuredClone(state), out: [], nowMs: input.nowMs };
  const p = ctx.s.players[idx];
  p.cash += pack.amount;
  p.topUpCash += pack.amount;
  emit(ctx, "CAPITAL_TOPUP", { packId: pack.pack_id, amount: pack.amount }, { visibility: "player_only", recipientIds: [p.id], playerId: p.id });
  emit(ctx, "CASH_MOVED", { from: "EXTERNAL", to: p.id, amount: pack.amount, requested: pack.amount, reason: `Capital top-up ${pack.pack_id}` }, { visibility: "host_only" });
  finalize(ctx);
  return { ok: true, deduplicated: false, state: ctx.s, events: ctx.out };
}

/* ───────────────────────── Public API: intents ───────────────────────── */

export function applyTycoonIntent(state: TycoonState, intent: TycoonIntent): IntentResult {
  if (state.processedActionIds.includes(intent.clientActionId)) {
    return { ok: true, deduplicated: true, state, events: [] };
  }
  if (!TYCOON_INTENT_TYPES.includes(intent.type)) {
    return { ok: false, code: "UNKNOWN_INTENT", reason: "Unknown intent", state, events: [] };
  }
  if (typeof intent.clientActionId !== "string" || intent.clientActionId.length === 0 || intent.clientActionId.length > 120) {
    return { ok: false, code: "BAD_PAYLOAD", reason: "clientActionId is required", state, events: [] };
  }

  const ctx: Ctx = { s: structuredClone(state), out: [], nowMs: intent.nowMs };
  advanceClock(ctx, intent.nowMs);
  const dueChanged = runDue(ctx);
  // Time-driven transitions that already happened must survive a rejected intent, but a rejected
  // intent must never leave partial mutations behind. Freeze the post-timer state first.
  let ticked: { state: TycoonState; events: TycoonEventOut[] } | null = null;
  if (dueChanged) {
    const frozen = structuredClone(ctx.s);
    frozen.version += 1;
    ticked = { state: frozen, events: [...ctx.out] };
  } else if (ctx.s.playClockMs !== state.playClockMs) {
    ticked = { state: { ...state, lastTickMs: ctx.s.lastTickMs, playClockMs: ctx.s.playClockMs }, events: [] };
  }
  const reject = (code: RejectCode, reason: string): IntentResult => ({
    ok: false,
    code,
    reason,
    state: ticked?.state ?? state,
    events: ticked?.events ?? [],
  });

  const s = ctx.s;
  if (s.status === "COMPLETED") return reject("MATCH_NOT_ACTIVE", "The match is over");
  const actor = s.players.find((p) => p.id === intent.actorId);
  if (!actor) return reject("NOT_FOUND", "You are not seated in this match");
  if (actor.isBankrupt) return reject("ELIMINATED", "You have been eliminated");
  if (typeof intent.expectedVersion === "number" && intent.expectedVersion !== state.version) {
    return reject("STALE_STATE", "Your view of the match is out of date");
  }

  try {
    const pausedOnly = s.status === "PAUSED";
    if (pausedOnly && intent.type !== "MARK_READY_TO_RESUME") {
      throw new RuleError("PAUSED", "The match is paused");
    }
    const payload = intent.payload;
    if (intent.type !== "MARK_READY_TO_RESUME" && intent.type !== "REQUEST_PAUSE" && intent.type !== "APPROVE_PAUSE" && intent.type !== "DENY_PAUSE" && intent.type !== "FORFEIT_MATCH") {
      actor.consecutiveTimeouts = 0;
    }

    switch (intent.type) {
      case "ROLL_DICE": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_ROLL") fail("WRONG_PHASE", "You cannot roll right now");
        if (actor.prison) fail("RULE_VIOLATION", "You are in prison: pay bail, attempt an escape roll, or serve your turn");
        doRoll(ctx, actor);
        break;
      }
      case "BUY_PROPERTY": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_ACTION") fail("WRONG_PHASE", "You cannot buy right now");
        const tile = tileDef(actor.tileIndex);
        if (tile.type !== "PROPERTY" || !tile.property_id) fail("RULE_VIOLATION", "Not standing on a property");
        const id = tile.property_id;
        const prop = s.properties[id];
        if (prop.ownerId !== null) fail("RULE_VIOLATION", "Already owned");
        const price = PROPERTY_BY_ID[id].purchase_value;
        if (actor.cash < price) fail("INSUFFICIENT_FUNDS", `You need ${fmt(price)}`);
        transfer(ctx, actor.id, null, price, `Purchase ${id}`);
        prop.ownerId = actor.id;
        emit(ctx, "PROPERTY_PURCHASED", { propertyId: id, price, tileIndex: tile.index }, { playerId: actor.id });
        s.banner = `${actor.name} acquired ${PROPERTY_BY_ID[id].name}.`;
        break;
      }
      case "DECLINE_PROPERTY": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_ACTION") fail("WRONG_PHASE", "Nothing to decline");
        const tile = tileDef(actor.tileIndex);
        if (tile.type !== "PROPERTY" || !tile.property_id || s.properties[tile.property_id].ownerId !== null) fail("RULE_VIOLATION", "No property on offer");
        emit(ctx, "PROPERTY_DECLINED", { propertyId: tile.property_id }, { playerId: actor.id });
        endTurn(ctx);
        break;
      }
      case "UPGRADE_PROPERTY": {
        manageGuard(s, actor, false);
        const id = str(payload, "propertyId");
        const prop = s.properties[id];
        if (!prop) fail("NOT_FOUND", "Unknown property");
        if (prop.ownerId !== actor.id) fail("NOT_OWNER", "You do not own this property");
        if (prop.mortgaged) fail("RULE_VIOLATION", "Unmortgage the property first");
        if (prop.level >= MAX_LEVEL) fail("RULE_VIOLATION", "Already a landmark tower");
        const cost = developmentCost(id, prop.level);
        if (actor.cash < cost) fail("INSUFFICIENT_FUNDS", `Construction costs ${fmt(cost)}`);
        transfer(ctx, actor.id, null, cost, `Develop ${id}`);
        prop.level += 1;
        const tier = DEVELOPMENT_TIERS[prop.level];
        emit(ctx, "PROPERTY_DEVELOPED", { propertyId: id, level: prop.level, tier: tier?.code, constructionSec: tier?.construction_duration_sec ?? 0, cost }, { playerId: actor.id });
        s.banner = `${PROPERTY_BY_ID[id].name} upgraded to ${tier?.label}.`;
        maybeOmoOnile(ctx, actor, id, prop.level, s.turnPhase === "AWAITING_ROLL" ? "AWAITING_ROLL" : "AWAITING_ACTION");
        break;
      }
      case "SELL_BUILDING": {
        manageGuard(s, actor, true);
        const id = str(payload, "propertyId");
        const prop = s.properties[id];
        if (!prop) fail("NOT_FOUND", "Unknown property");
        if (prop.ownerId !== actor.id) fail("NOT_OWNER", "You do not own this property");
        if (prop.level <= 0) fail("RULE_VIOLATION", "No building to sell");
        const v = sellBuildingValue(id, prop.level);
        if (s.config.closedPot && s.bank < v) fail("RULE_VIOLATION", "The bank cannot fund this sale right now");
        transfer(ctx, null, actor.id, v, `Sell building ${id}`);
        prop.level -= 1;
        emit(ctx, "BUILDING_SOLD", { propertyId: id, level: prop.level, value: v }, { playerId: actor.id });
        break;
      }
      case "INSTALL_UTILITY": {
        manageGuard(s, actor, false);
        const id = str(payload, "propertyId");
        const uid = str(payload, "utilityId");
        const prop = s.properties[id];
        const util = UTILITY_BY_ID[uid];
        if (!prop || !util) fail("NOT_FOUND", "Unknown property or utility");
        if (prop.ownerId !== actor.id) fail("NOT_OWNER", "You do not own this property");
        if (prop.mortgaged) fail("RULE_VIOLATION", "Unmortgage the property first");
        if (prop.utilities.includes(uid)) fail("RULE_VIOLATION", "Utility already installed");
        if (actor.cash < util.cost) fail("INSUFFICIENT_FUNDS", `Installation costs ${fmt(util.cost)}`);
        transfer(ctx, actor.id, null, util.cost, `Utility ${uid}`);
        prop.utilities.push(uid);
        emit(ctx, "UTILITY_INSTALLED", { propertyId: id, utilityId: uid }, { playerId: actor.id });
        s.banner = `${util.name} installed at ${PROPERTY_BY_ID[id].name}.`;
        break;
      }
      case "TOGGLE_MORTGAGE": {
        manageGuard(s, actor, true);
        const id = str(payload, "propertyId");
        const prop = s.properties[id];
        if (!prop) fail("NOT_FOUND", "Unknown property");
        if (prop.ownerId !== actor.id) fail("NOT_OWNER", "You do not own this property");
        if (prop.mortgaged) {
          const cost = unmortgageCost(id);
          if (actor.cash < cost) fail("INSUFFICIENT_FUNDS", `Redemption costs ${fmt(cost)}`);
          transfer(ctx, actor.id, null, cost, `Unmortgage ${id}`);
          prop.mortgaged = false;
        } else {
          if (prop.level > 0) fail("RULE_VIOLATION", "Sell the buildings before mortgaging");
          const v = mortgageValue(id);
          if (s.config.closedPot && s.bank < v) fail("RULE_VIOLATION", "The bank cannot fund this mortgage right now");
          transfer(ctx, null, actor.id, v, `Mortgage ${id}`);
          prop.mortgaged = true;
        }
        emit(ctx, "MORTGAGE_CHANGED", { propertyId: id, mortgaged: prop.mortgaged }, { playerId: actor.id });
        break;
      }
      case "RESOLVE_EVENT_CHOICE": {
        if (s.turnPhase !== "AWAITING_EVENT") fail("WRONG_PHASE", "No decision is pending");
        requireCurrent(s, actor);
        resolveEventChoice(ctx, actor, str(payload, "choiceId"));
        break;
      }
      case "PAY_PRISON_BAIL": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_ROLL" || !actor.prison) fail("WRONG_PHASE", "You are not awaiting release");
        const bail = actor.prison.bailAmount;
        if (actor.cash < bail) fail("INSUFFICIENT_FUNDS", `Bail is ${fmt(bail)}`);
        transfer(ctx, actor.id, null, bail, "Prison bail");
        releasePlayer(ctx, actor, "BAIL");
        setDeadline(ctx);
        break;
      }
      case "ROLL_PRISON_ESCAPE": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_ROLL" || !actor.prison) fail("WRONG_PHASE", "You are not in prison");
        const dice = rollDice(ctx, `escape:${s.round}:${actor.id}`);
        s.lastDice = dice;
        emit(ctx, "DICE_ROLLED", { dice, total: dice[0] + dice[1], escapeAttempt: true }, { playerId: actor.id });
        if (dice[0] === dice[1]) {
          releasePlayer(ctx, actor, "ESCAPE_ROLL");
          doMove(ctx, actor, dice[0] + dice[1]);
        } else {
          serveTurn(ctx, actor);
        }
        break;
      }
      case "SERVE_PRISON_TURN": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_ROLL" || !actor.prison) fail("WRONG_PHASE", "You are not in prison");
        serveTurn(ctx, actor);
        break;
      }
      case "PROPOSE_TRADE":
        proposeTrade(ctx, actor, payload);
        break;
      case "RESPOND_TRADE":
        respondTrade(ctx, actor, payload);
        break;
      case "CANCEL_TRADE": {
        const tradeId = str(payload, "tradeId");
        const t = s.trades.find((x) => x.id === tradeId);
        if (!t || t.fromId !== actor.id) fail("NOT_FOUND", "Trade not found");
        s.trades = s.trades.filter((x) => x.id !== tradeId);
        emit(ctx, "TRADE_REJECTED", { tradeId, cancelled: true }, { visibility: "player_only", recipientIds: [t.fromId, t.toId], playerId: actor.id });
        break;
      }
      case "PAY_DEBT": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_DEBT") fail("WRONG_PHASE", "You owe nothing");
        settleDebt(ctx, actor);
        break;
      }
      case "DECLARE_BANKRUPTCY": {
        requireCurrent(s, actor);
        if (s.turnPhase !== "AWAITING_DEBT" || !actor.pendingDebt) fail("WRONG_PHASE", "You can only declare bankruptcy while in debt");
        bankrupt(ctx, actor, actor.pendingDebt.creditorId, actor.pendingDebt.reason);
        break;
      }
      case "END_TURN": {
        requireCurrent(s, actor);
        if (s.turnPhase === "AWAITING_ROLL") fail("RULE_VIOLATION", "Roll the dice or resolve your prison status first");
        if (s.turnPhase !== "AWAITING_ACTION") fail("WRONG_PHASE", "Resolve the pending decision first");
        endTurn(ctx);
        break;
      }
      case "REQUEST_PAUSE":
        requestPause(ctx, actor);
        break;
      case "APPROVE_PAUSE": {
        if (s.pause.status !== "PAUSE_REQUESTED") fail("WRONG_PHASE", "No pause requested");
        s.pause.approvals[actor.id] = true;
        evaluatePause(ctx);
        break;
      }
      case "DENY_PAUSE": {
        if (s.pause.status !== "PAUSE_REQUESTED") fail("WRONG_PHASE", "No pause requested");
        s.pause = { ...s.pause, status: "ACTIVE", requestedBy: null, approvals: {}, requestExpiresPlayMs: null };
        emit(ctx, "PAUSE_DENIED", { by: actor.id });
        break;
      }
      case "MARK_READY_TO_RESUME": {
        if (s.status !== "PAUSED") fail("WRONG_PHASE", "The match is not paused");
        s.pause.ready[actor.id] = true;
        s.pause.status = "RESUME_WAITING";
        emit(ctx, "RESUME_READY", { playerId: actor.id });
        evaluateResume(ctx);
        break;
      }
      case "FORFEIT_MATCH": {
        bankrupt(ctx, actor, null, "Forfeited");
        break;
      }
      default:
        fail("UNKNOWN_INTENT", "Unhandled intent");
    }
  } catch (err) {
    if (err instanceof RuleError) {
      return reject(err.code, err.message);
    }
    throw err;
  }

  s.processedActionIds.push(intent.clientActionId);
  if (s.processedActionIds.length > PROCESSED_ACTION_WINDOW) s.processedActionIds.shift();
  checkCompletion(ctx);
  finalize(ctx);
  return { ok: true, deduplicated: false, state: s, events: ctx.out };
}
