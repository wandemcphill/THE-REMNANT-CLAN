/**
 * Server-side Live Arena Orchestration & Low-Data Snapshot Service.
 *
 * Bridges stateless Next.js API Route Handlers and Postgres/Supabase storage (`ArenaStoreAdapter`)
 * to TRC's unified `ArenaMatchCoordinator`, Reconciled Prize-Funding guard (`canAdvertisePrizePool`),
 * fair replay bundler, and <5 KB Low-Data spectator snapshots.
 */

import {
  createArenaEvent,
  dedupeAndOrderEvents,
  type ArenaEventEnvelope,
  type CompetitionGameType,
} from "./events";
import {
  ArenaMatchCoordinator,
  buildFairReplayBundle,
  type ArenaCommandAction,
  type ArenaDispatchResult,
  type FairReplayBundle,
  type OrchestratedEngineState,
  type ReconnectSyncResponse,
} from "./match-orchestrator";
import type { SpectatorViewMode, ViewerRole } from "./projection";
import {
  canAdvertisePrizePool,
  type PrizeFundingRecord,
} from "@/lib/monetization/prize-funding";
import {
  extractArenaWinnerUserId,
  settleArenaPrizeOnComplete,
  unwindArenaPrizeOnCancel,
  type ArenaPrizeLedgerPort,
} from "@/lib/monetization/arena-prize-ledger";
import { measureSerializedBytes } from "./payload-size";
import { notifyArenaStateChanged } from "@/lib/arena/notify-state";
import { recordVerifiedMatchOutcome } from "@/lib/progression/progression-service";
import { dueDropZoneMaintenance } from "@/lib/games/coin-pusher/match";
import { tickTycoon } from "@/lib/games/property-tycoon/engine";
import { isRatedMatch, scoresByUser } from "@/lib/penalty-clash/shootout";

/** Persist the Property Tycoon play clock at least this often while a match is live. */
const TYCOON_CLOCK_PERSIST_MS = 15_000;

export type ArenaMatchLifecycleStatus = "scheduled" | "live" | "completed" | "cancelled";

export interface ArenaCancelMatchResult {
  matchId: string;
  status: ArenaMatchLifecycleStatus;
  /** True when the match was already completed or cancelled before this call. */
  alreadyTerminal: boolean;
  /** True when this call moved the match from scheduled/live to cancelled. */
  cancelledNow: boolean;
  highestSeq: number;
}

export interface ArenaStartMatchResult {
  matchId: string;
  status: ArenaMatchLifecycleStatus;
  alreadyLive: boolean;
  startedNow: boolean;
  highestSeq: number;
}

export interface ArenaStaleMatchCandidate {
  matchId: string;
  status: ArenaMatchLifecycleStatus;
  gameType: CompetitionGameType;
}

export interface ArenaSweepResult {
  scanned: number;
  completedByTimeout: number;
  cancelled: number;
  skipped: number;
  errors: Array<{ matchId: string; error: string }>;
}

export interface ArenaMatchRecord {
  matchId: string;
  tournamentId?: string;
  gameType: CompetitionGameType;
  status: ArenaMatchLifecycleStatus;
  broadcastDelayMs: number;
  engine: OrchestratedEngineState;
  events: ArenaEventEnvelope[];
  /** Idempotency index only. The authoritative engine lives on `engine`, so retries do not copy it. */
  processedActions: Record<string, { seq: number }>;
  prizeFunding?: PrizeFundingRecord | null;
  createdAtMs?: number;
}

export interface ArenaMatchSummary {
  matchId: string;
  tournamentId?: string;
  gameType: CompetitionGameType;
  status: ArenaMatchLifecycleStatus;
  broadcastDelayMs: number;
  currentSeq: number;
  round: number;
  prizeVerified: boolean;
  /** Public lobby scoreboard hint; null while live / delayed / unknown. */
  winnerId: string | null;
  /** Participant user IDs for public lobby discovery (display names resolved client-side). */
  participantIds?: string[];
}

export interface ArenaStoreAdapter {
  getMatch(matchId: string): Promise<ArenaMatchRecord | null>;
  listMatches?(opts?: { status?: ArenaMatchLifecycleStatus; limit?: number }): Promise<ArenaMatchSummary[]>;
  listStaleOpenMatches?(opts: {
    liveOlderThanIso: string;
    scheduledOlderThanIso: string;
    limit?: number;
  }): Promise<ArenaStaleMatchCandidate[]>;
  saveMatch(record: ArenaMatchRecord): Promise<void>;
  appendEvents(matchId: string, events: readonly ArenaEventEnvelope[]): Promise<void>;
  /** Atomically persists authoritative state and its event batch when the adapter supports transactions. */
  commitMatch?(record: ArenaMatchRecord, events: readonly ArenaEventEnvelope[], expectedCurrentSeq: number | null): Promise<void>;
  listEvents(matchId: string): Promise<ArenaEventEnvelope[]>;
}

/** In-memory adapter used in unit tests and single-node local rehearsal. */
export class InMemoryArenaStore implements ArenaStoreAdapter {
  private readonly matches = new Map<string, ArenaMatchRecord>();
  private readonly eventStreams = new Map<string, ArenaEventEnvelope[]>();
  private readonly createdAtByMatch = new Map<string, number>();

  async getMatch(matchId: string): Promise<ArenaMatchRecord | null> {
    const rec = this.matches.get(matchId);
    if (!rec) return null;
    return {
      ...rec,
      events: [...rec.events],
      processedActions: { ...rec.processedActions },
      createdAtMs: this.createdAtByMatch.get(matchId) ?? rec.createdAtMs,
    };
  }

  async listMatches(opts?: {
    status?: ArenaMatchLifecycleStatus;
    limit?: number;
  }): Promise<ArenaMatchSummary[]> {
    const limit = Math.max(1, Math.min(50, opts?.limit ?? 20));
    const all = Array.from(this.matches.values());
    const filtered = opts?.status
      ? all.filter((m) => m.status === opts.status)
      : all;
    return filtered.slice(0, limit).map((rec) => ({
      matchId: rec.matchId,
      tournamentId: rec.tournamentId,
      gameType: rec.gameType,
      status: rec.status,
      broadcastDelayMs: rec.broadcastDelayMs,
      currentSeq: rec.events.reduce((max, e) => Math.max(max, e.seq), 0),
      round:
        rec.engine.gameType === "quiz_arena"
          ? rec.engine.state.roundIndex + 1
          : rec.engine.gameType === "penalty_clash" && rec.engine.format === "shootout"
            ? rec.engine.state.attempts.length + 1
          : rec.engine.gameType === "quiz_game_show" || rec.engine.gameType === "penalty_clash"
            ? rec.engine.state.round
            : rec.engine.gameType === "dice_race"
              ? rec.engine.state.turnCount
              : rec.engine.gameType === "drop_zone"
                ? rec.engine.state.turnNumber
                : rec.engine.gameType === "chase"
                  ? rec.engine.state.stageNumber
                  : rec.engine.gameType === "property_tycoon"
                    ? rec.engine.state.round
                    : rec.engine.state.rollCount,
      prizeVerified: Boolean(rec.prizeFunding && canAdvertisePrizePool(rec.prizeFunding)),
      winnerId:
        rec.status === "completed" ? extractArenaWinnerUserId(rec.engine) : null,
      participantIds:
        rec.engine.gameType === "quiz_arena"
          ? [...rec.engine.state.participantIds]
          : rec.engine.gameType === "chase"
            ? [...rec.engine.state.participantIds]
            : rec.engine.gameType === "penalty_clash"
              ? rec.engine.format === "shootout"
                ? [rec.engine.state.seats.home.userId, rec.engine.state.seats.away.userId].filter(
                    (id): id is string => typeof id === "string",
                  )
                : [rec.engine.state.shooterId, rec.engine.state.keeperId]
              : rec.engine.gameType === "quiz_game_show"
                ? rec.engine.state.contestants.map((c) => c.userId)
                : rec.engine.gameType === "dice_race"
                  ? [...rec.engine.state.playerIds]
                  : rec.engine.gameType === "drop_zone"
                    ? Object.keys(rec.engine.state.scores)
                    : rec.engine.gameType === "property_tycoon"
                      ? rec.engine.state.players.map((p) => p.id)
                      : Object.keys(rec.engine.state.deck.scores),
    }));
  }

  async listStaleOpenMatches(opts: {
    liveOlderThanIso: string;
    scheduledOlderThanIso: string;
    limit?: number;
  }): Promise<ArenaStaleMatchCandidate[]> {
    const limit = Math.max(1, Math.min(100, opts.limit ?? 50));
    const liveCutoff = Date.parse(opts.liveOlderThanIso);
    const schedCutoff = Date.parse(opts.scheduledOlderThanIso);
    const out: ArenaStaleMatchCandidate[] = [];
    for (const rec of this.matches.values()) {
      if (rec.status !== "live" && rec.status !== "scheduled") continue;
      const lastActivity = rec.events.reduce(
        (max, evt) => Math.max(max, evt.occurredAtMs),
        this.createdAtByMatch.get(rec.matchId) ?? rec.createdAtMs ?? 0
      );
      const cutoff = rec.status === "live" ? liveCutoff : schedCutoff;
      if (lastActivity <= cutoff) {
        out.push({ matchId: rec.matchId, status: rec.status, gameType: rec.gameType });
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  async saveMatch(record: ArenaMatchRecord): Promise<void> {
    if (!this.createdAtByMatch.has(record.matchId)) {
      const eventMin = record.events.reduce(
        (min, evt) => Math.min(min, evt.occurredAtMs),
        Number.POSITIVE_INFINITY
      );
      this.createdAtByMatch.set(
        record.matchId,
        record.createdAtMs ?? (Number.isFinite(eventMin) ? eventMin : Date.now())
      );
    }
    this.matches.set(record.matchId, {
      ...record,
      events: [...record.events],
      processedActions: { ...record.processedActions },
    });
    if (!this.eventStreams.has(record.matchId)) {
      this.eventStreams.set(record.matchId, [...record.events]);
    }
  }

  async appendEvents(matchId: string, events: readonly ArenaEventEnvelope[]): Promise<void> {
    if (events.length === 0) return;
    const cur = this.eventStreams.get(matchId) ?? [];
    const ordered = dedupeAndOrderEvents([...cur, ...events], 0);
    this.eventStreams.set(matchId, ordered.events);
  }

  async listEvents(matchId: string): Promise<ArenaEventEnvelope[]> {
    return [...(this.eventStreams.get(matchId) ?? [])];
  }
}

export { measureSerializedBytes };

export interface ArenaServiceHooks {
  /**
   * Best-effort, idempotent callback fired once a match reaches `completed` (after the outcome is
   * committed). Product modules (Penalty Clash stats, tournaments, trophies) use it so the generic
   * Arena stays free of product-specific persistence.
   */
  onMatchCompleted?: (record: ArenaMatchRecord) => Promise<void>;
}

export class ArenaServerService {
  constructor(
    private readonly store: ArenaStoreAdapter,
    private readonly prizeLedger: ArenaPrizeLedgerPort | null = null,
    private readonly hooks: ArenaServiceHooks = {}
  ) {}

  /** Read the authoritative match record for trusted server-side policy decisions. */
  async getMatchRecord(matchId: string): Promise<ArenaMatchRecord | null> {
    return this.store.getMatch(matchId);
  }

  /** List public match summaries (never returns authoritative_state or hidden answers). */
  async listMatches(opts?: {
    status?: ArenaMatchLifecycleStatus;
    limit?: number;
  }): Promise<ArenaMatchSummary[]> {
    if (!this.store.listMatches) return [];
    return this.store.listMatches(opts);
  }

  async registerMatch(input: {
    matchId: string;
    tournamentId?: string;
    status?: ArenaMatchLifecycleStatus;
    broadcastDelayMs?: number;
    initialEngine: OrchestratedEngineState;
    initialEvents?: readonly ArenaEventEnvelope[];
    prizeFunding?: PrizeFundingRecord | null;
  }): Promise<ArenaMatchRecord> {
    if (input.prizeFunding && !canAdvertisePrizePool(input.prizeFunding)) {
      throw new Error(
        `Prize pool for match ${input.matchId} cannot be guaranteed from unreconciled status "${input.prizeFunding.status}"`
      );
    }

    const ordered = dedupeAndOrderEvents(input.initialEvents ?? [], 0);
    const record: ArenaMatchRecord = {
      matchId: input.matchId,
      tournamentId: input.tournamentId,
      gameType: input.initialEngine.gameType,
      status: input.status ?? "live",
      broadcastDelayMs: Math.max(0, input.broadcastDelayMs ?? 0),
      engine: input.initialEngine,
      events: ordered.events,
      processedActions: {},
      prizeFunding: input.prizeFunding ?? null,
    };
    if (this.store.commitMatch) {
      await this.store.commitMatch(record, ordered.events, null);
    } else {
      await this.store.saveMatch(record);
      await this.store.appendEvents(record.matchId, ordered.events);
    }
    return record;
  }

  /**
   * Transition a scheduled match into `live`, refreshing any stale quiz timer window
   * and emitting a public `match.started` event. Idempotent when already `live`.
   */
  async startMatch(input: {
    matchId: string;
    clientActionId?: string;
    occurredAtMs?: number;
  }): Promise<ArenaStartMatchResult> {
    const record = await this.store.getMatch(input.matchId);
    if (!record) {
      throw new Error(`Arena match ${input.matchId} not found`);
    }
    const highestSeq = record.events.reduce((max, event) => Math.max(max, event.seq), 0);
    if (record.status === "completed" || record.status === "cancelled") {
      throw new Error(`Cannot start Arena match ${input.matchId}: already ${record.status}`);
    }
    if (record.status === "live") {
      return {
        matchId: record.matchId,
        status: "live",
        alreadyLive: true,
        startedNow: false,
        highestSeq,
      };
    }

    const occurredAtMs =
      typeof input.occurredAtMs === "number" && Number.isFinite(input.occurredAtMs)
        ? Math.max(0, input.occurredAtMs)
        : Date.now();
    const clientActionId = input.clientActionId?.trim() || `start:${record.matchId}`;

    let nextEngine = record.engine;
    if (
      nextEngine.gameType === "quiz_arena" &&
      nextEngine.state.phase === "round_open"
    ) {
      const durationMs = Math.max(
        1000,
        nextEngine.state.roundClosesAtMs - nextEngine.state.roundOpenedAtMs ||
          nextEngine.state.config.questionDurationMs
      );
      nextEngine = {
        gameType: "quiz_arena",
        state: {
          ...nextEngine.state,
          roundOpenedAtMs: occurredAtMs,
          roundClosesAtMs: occurredAtMs + durationMs,
        },
      };
    }

    const nextSeq = highestSeq + 1;
    const startEvent = createArenaEvent({
      matchId: record.matchId,
      tournamentId: record.tournamentId,
      gameType: record.gameType,
      type: "match.started",
      seq: nextSeq,
      occurredAtMs,
      broadcastDelayMs: record.broadcastDelayMs,
      visibility: "public",
      idempotencyKey: clientActionId,
      payload: { previousStatus: record.status, startedAtMs: occurredAtMs },
    });

    const combinedEvents = dedupeAndOrderEvents([...record.events, startEvent], 0);
    const updated: ArenaMatchRecord = {
      ...record,
      status: "live",
      engine: nextEngine,
      events: combinedEvents.events,
      processedActions: {
        ...record.processedActions,
        [clientActionId]: { seq: combinedEvents.highestSeq },
      },
    };

    if (this.store.commitMatch) {
      await this.store.commitMatch(updated, [startEvent], highestSeq);
    } else {
      await this.store.saveMatch(updated);
      await this.store.appendEvents(record.matchId, [startEvent]);
    }

    return {
      matchId: record.matchId,
      status: "live",
      alreadyLive: false,
      startedNow: true,
      highestSeq: combinedEvents.highestSeq,
    };
  }

  /**
   * Sweep stale `live` / `scheduled` matches: first attempts natural quiz timeout
   * completion so overdue matches record truthful winners, then cancels remaining
   * stuck matches so queue holds release and unused prize reserves unwind.
   */
  async sweepStaleMatches(input?: {
    nowMs?: number;
    maxLiveAgeMs?: number;
    maxScheduledAgeMs?: number;
    limit?: number;
  }): Promise<ArenaSweepResult> {
    if (!this.store.listStaleOpenMatches) {
      return { scanned: 0, completedByTimeout: 0, cancelled: 0, skipped: 0, errors: [] };
    }
    const nowMs = input?.nowMs ?? Date.now();
    const maxLiveAgeMs = Math.max(60_000, input?.maxLiveAgeMs ?? 30 * 60_000);
    const maxScheduledAgeMs = Math.max(60_000, input?.maxScheduledAgeMs ?? 24 * 60 * 60_000);
    const candidates = await this.store.listStaleOpenMatches({
      liveOlderThanIso: new Date(nowMs - maxLiveAgeMs).toISOString(),
      scheduledOlderThanIso: new Date(nowMs - maxScheduledAgeMs).toISOString(),
      limit: input?.limit ?? 50,
    });

    let completedByTimeout = 0;
    let cancelled = 0;
    let skipped = 0;
    const errors: Array<{ matchId: string; error: string }> = [];

    for (const candidate of candidates) {
      try {
        let record = await this.store.getMatch(candidate.matchId);
        if (!record || record.status === "completed" || record.status === "cancelled") {
          skipped += 1;
          continue;
        }
        if (record.status === "live" && record.engine.gameType === "quiz_arena") {
          record = await this.applyDueQuizTimeout(record, nowMs);
          if (record.status === "completed") {
            completedByTimeout += 1;
            continue;
          }
          if (record.status === "cancelled") {
            skipped += 1;
            continue;
          }
        }
        if (record.status === "live" && record.engine.gameType === "property_tycoon") {
          record = await this.applyDueTycoonTick(record, nowMs);
          if (record.status === "completed") {
            completedByTimeout += 1;
            continue;
          }
          // Property Tycoon owns its lifecycle (turn timeouts, forfeits, wall-clock duration,
          // room TTL + ledger refunds). The generic stale-match cancel must never kill a long
          // championship or strand real-value escrow, so a still-live tycoon match is skipped.
          if (record.status === "live") {
            skipped += 1;
            continue;
          }
        }
        // Penalty Clash shootouts are deliberately NOT auto-completed here: a match that has seen no
        // activity for the stale window means both seats are gone, so it is cancelled (no rating).
        if (record.status === "live" && record.engine.gameType === "chase") {
          record = await this.applyDueChaseTimeout(record, nowMs);
          if (record.status === "completed") {
            completedByTimeout += 1;
            continue;
          }
          if (record.status === "cancelled") {
            skipped += 1;
            continue;
          }
        }
        const cancelRes = await this.cancelMatch({
          matchId: candidate.matchId,
          reason:
            record.status === "scheduled"
              ? "sweeper_scheduled_expired"
              : "sweeper_stale_live_timeout",
          clientActionId: `sweep:cancel:${candidate.matchId}`,
          occurredAtMs: nowMs,
        });
        if (cancelRes.cancelledNow) {
          cancelled += 1;
        } else {
          skipped += 1;
        }
      } catch (err) {
        errors.push({
          matchId: candidate.matchId,
          error: err instanceof Error ? err.message : "Sweep failed",
        });
      }
    }

    return {
      scanned: candidates.length,
      completedByTimeout,
      cancelled,
      skipped,
      errors,
    };
  }

  /**
   * Authoritative abandon/cancel for matches that will not finish.
   * Moves scheduled/live → cancelled (idempotent if already terminal).
   * Persisting cancelled fires `trc_arena_matches_release_queue` so queue assignments release once.
   */
  async cancelMatch(input: {
    matchId: string;
    reason: string;
    clientActionId?: string;
    occurredAtMs?: number;
  }): Promise<ArenaCancelMatchResult> {
    const record = await this.store.getMatch(input.matchId);
    if (!record) {
      throw new Error(`Arena match ${input.matchId} not found`);
    }

    const highestSeq = record.events.reduce((max, event) => Math.max(max, event.seq), 0);
    const clientActionId = input.clientActionId?.trim() || `cancel:${input.matchId}`;

    if (record.status === "completed" || record.status === "cancelled") {
      return {
        matchId: record.matchId,
        status: record.status,
        alreadyTerminal: true,
        cancelledNow: false,
        highestSeq,
      };
    }

    const prior = record.processedActions[clientActionId];
    if (prior) {
      // Same cancel key already applied on a still-open match: finish the status flip
      // without emitting a second cancel event (avoids double-release side effects).
      let prizeFunding = record.prizeFunding ?? null;
      if (prizeFunding && prizeFunding.status !== "cancelled_refunded") {
        prizeFunding = await unwindArenaPrizeOnCancel({
          matchId: record.matchId,
          prizeFunding,
          ledger: this.prizeLedger,
        });
      }
      const repaired: ArenaMatchRecord = {
        ...record,
        status: "cancelled",
        prizeFunding,
      };
      if (this.store.commitMatch) {
        await this.store.commitMatch(repaired, [], highestSeq);
      } else {
        await this.store.saveMatch(repaired);
      }
      return {
        matchId: record.matchId,
        status: "cancelled",
        alreadyTerminal: false,
        cancelledNow: true,
        highestSeq: prior.seq,
      };
    }

    const reason = input.reason.trim() || "abandoned";
    const occurredAtMs =
      typeof input.occurredAtMs === "number" && Number.isFinite(input.occurredAtMs)
        ? Math.max(0, input.occurredAtMs)
        : Date.now();

    let prizeFunding = record.prizeFunding ?? null;
    if (!prizeFunding && this.prizeLedger?.getActiveMatchReserve) {
      prizeFunding = await this.prizeLedger.getActiveMatchReserve(record.matchId);
    }
    if (prizeFunding) {
      prizeFunding = await unwindArenaPrizeOnCancel({
        matchId: record.matchId,
        prizeFunding,
        ledger: this.prizeLedger,
      });
    }

    const nextSeq = highestSeq + 1;
    const cancelEvent = createArenaEvent({
      matchId: record.matchId,
      tournamentId: record.tournamentId,
      gameType: record.gameType,
      type: "match.cancelled",
      seq: nextSeq,
      occurredAtMs,
      broadcastDelayMs: record.broadcastDelayMs,
      visibility: "public",
      idempotencyKey: clientActionId,
      payload: { reason, previousStatus: record.status },
    });

    const combinedEvents = dedupeAndOrderEvents([...record.events, cancelEvent], 0);
    const updated: ArenaMatchRecord = {
      ...record,
      status: "cancelled",
      events: combinedEvents.events,
      prizeFunding,
      processedActions: {
        ...record.processedActions,
        [clientActionId]: { seq: combinedEvents.highestSeq },
      },
    };

    if (this.store.commitMatch) {
      await this.store.commitMatch(updated, [cancelEvent], highestSeq);
    } else {
      await this.store.saveMatch(updated);
      await this.store.appendEvents(input.matchId, [cancelEvent]);
    }

    return {
      matchId: record.matchId,
      status: "cancelled",
      alreadyTerminal: false,
      cancelledNow: true,
      highestSeq: combinedEvents.highestSeq,
    };
  }

  async dispatchCommand(input: {
    matchId: string;
    clientActionId: string;
    occurredAtMs: number;
    action: ArenaCommandAction;
    lowDataMode?: boolean;
  }): Promise<ArenaDispatchResult & { highestSeq: number; status: ArenaMatchLifecycleStatus }> {
    let record = await this.store.getMatch(input.matchId);
    if (!record) {
      throw new Error(`Arena match ${input.matchId} not found`);
    }
    if (record.status === "cancelled" || record.status === "completed") {
      throw new Error(`Arena match ${input.matchId} is ${record.status}`);
    }
    if (record.status === "scheduled") {
      throw new Error(`Arena match ${input.matchId} is scheduled and has not started yet`);
    }

    // Expire open quiz or chase turns before applying a contestant action so a late
    // submit cannot keep the match `live` after the question window closed.
    const isQuizTimeout =
      input.action.gameType === "quiz_arena" && input.action.type === "force_timeout";
    const isChaseTimeout =
      input.action.gameType === "chase" && input.action.type === "force_timeout";
    if (!isQuizTimeout) {
      record = await this.applyDueQuizTimeout(record, input.occurredAtMs);
      if (record.status === "cancelled" || record.status === "completed") {
        throw new Error(`Arena match ${input.matchId} is ${record.status}`);
      }
    }
    if (!isChaseTimeout) {
      record = await this.applyDueChaseTimeout(record, input.occurredAtMs);
      if (record.status === "cancelled" || record.status === "completed") {
        throw new Error(`Arena match ${input.matchId} is ${record.status}`);
      }
    }
    const isShootoutTimeout =
      input.action.gameType === "penalty_clash" && input.action.type === "force_timeout";
    if (!isShootoutTimeout) {
      record = await this.applyDueShootoutTimeout(record, input.occurredAtMs);
      if (record.status === "cancelled" || record.status === "completed") {
        throw new Error(`Arena match ${input.matchId} is ${record.status}`);
      }
    }
    if (!input.clientActionId.startsWith("dz-stall:")) {
      record = await this.applyDueDropZoneStall(record, input.occurredAtMs);
      if (record.status === "cancelled" || record.status === "completed") {
        throw new Error(`Arena match ${input.matchId} is ${record.status}`);
      }
    }

    const prior = record.processedActions[input.clientActionId];
    if (prior) {
      return {
        deduplicated: true,
        nextEngine: record.engine,
        emittedEvents: [],
        highestSeq: prior.seq,
        status: record.status,
      };
    }

    const coord = new ArenaMatchCoordinator(
      record.engine,
      record.events,
      record.broadcastDelayMs,
      record.status
    );
    const result = coord.dispatch({
      clientActionId: input.clientActionId,
      occurredAtMs: input.occurredAtMs,
      action: input.action,
      lowDataMode: input.lowDataMode,
    });

    const combinedEvents = dedupeAndOrderEvents([...record.events, ...result.emittedEvents], 0);
    const nextStatus = this.deriveMatchStatus(record.status, result.nextEngine);

    let prizeFunding = record.prizeFunding ?? null;
    if (nextStatus === "completed" && !prizeFunding && this.prizeLedger?.getActiveMatchReserve) {
      prizeFunding = await this.prizeLedger.getActiveMatchReserve(record.matchId);
    }

    const updated: ArenaMatchRecord = {
      ...record,
      status: nextStatus,
      engine: result.nextEngine,
      events: combinedEvents.events,
      processedActions: {
        ...record.processedActions,
        [input.clientActionId]: {
          seq: combinedEvents.highestSeq,
        },
      },
      prizeFunding,
    };
    const expectedCurrentSeq = record.events.reduce((max, event) => Math.max(max, event.seq), 0);
    if (this.store.commitMatch) {
      await this.store.commitMatch(updated, result.emittedEvents, expectedCurrentSeq);
    } else {
      await this.store.saveMatch(updated);
      await this.store.appendEvents(input.matchId, result.emittedEvents);
    }

    // Migration 20261292 requires trc_arena_matches.status = 'completed' in Postgres
    // before trc_arena_post_winner_payouts can settle the reserve.
    if (nextStatus === "completed" && prizeFunding) {
      const settledFunding = await settleArenaPrizeOnComplete({
        matchId: record.matchId,
        prizeFunding,
        engine: result.nextEngine,
        ledger: this.prizeLedger,
      });
      if (settledFunding !== prizeFunding) {
        const withPayout: ArenaMatchRecord = {
          ...updated,
          prizeFunding: settledFunding,
        };
        if (this.store.commitMatch) {
          await this.store.commitMatch(withPayout, [], combinedEvents.highestSeq);
        } else {
          await this.store.saveMatch(withPayout);
        }
      }
    }

    notifyArenaStateChanged(input.matchId);

    if (nextStatus === "completed") {
      await this.recordCompletionProgression(updated, input.occurredAtMs);
      if (this.hooks.onMatchCompleted) {
        try {
          await this.hooks.onMatchCompleted(updated);
        } catch {
          // Product hooks are idempotent and best-effort; the committed outcome is never rolled back.
        }
      }
    }

    return {
      ...result,
      highestSeq: combinedEvents.highestSeq,
      status: nextStatus,
    };
  }

  async getViewerSnapshot(input: {
    matchId: string;
    lastAckSeq?: number;
    nowMs: number;
    mode: SpectatorViewMode;
    viewerRole: ViewerRole;
    viewerUserId?: string;
  }): Promise<ReconnectSyncResponse & { payloadBytes: number; broadcastDelayMs: number }> {
    let record = await this.store.getMatch(input.matchId);
    if (!record) {
      throw new Error(`Arena match ${input.matchId} not found`);
    }
    // Snapshot polls are the regular heartbeat; use them to close timed-out quiz/chase
    // rounds so multi-account matches can reach `completed` and release the queue.
    record = await this.applyDueQuizTimeout(record, input.nowMs);
    record = await this.applyDueChaseTimeout(record, input.nowMs);
    record = await this.applyDueShootoutTimeout(record, input.nowMs);
    record = await this.applyDueTycoonTick(record, input.nowMs);
    record = await this.applyDueDropZoneStall(record, input.nowMs);

    const events = record.events;
    const coord = new ArenaMatchCoordinator(
      record.engine,
      events,
      record.broadcastDelayMs,
      record.status
    );
    const sync = coord.reconnectFromSeq({
      lastAckSeq: input.lastAckSeq ?? 0,
      nowMs: input.nowMs,
      mode: input.mode,
      viewerRole: input.viewerRole,
      viewerUserId: input.viewerUserId,
    });

    const spectatorView = input.viewerRole === "spectator" || input.viewerRole === "commentator";
    const hasPendingPublicEvent =
      spectatorView &&
      events.some((event) =>
        event.visibility === "public" &&
        Math.max(event.visibleAtMs, event.occurredAtMs + record.broadcastDelayMs) > input.nowMs
      );

    // Drop Zone spectators watch the fall. The cabinet holds the new score until that
    // animation finishes, so a delay must not replace the table with an empty pending card.
    if (hasPendingPublicEvent && record.engine.gameType !== "drop_zone") {
      // The event stream is delayed, but the stored engine is already authoritative/latest.
      // Never return that newer engine projection to a spectator during the delay window.
      const safeSnapshot = {
        ...sync.snapshot,
        status: "live" as const,
        seq: sync.highestSeq,
        round: 0,
        scores: {},
        eliminatedUserIds: [],
        activeQuestion: null,
        submissions: {},
        penaltyRound: null,
        penaltyShootout: undefined,
        winnerId: null,
        upcomingQuestionCount: 0,
        broadcastPending: true,
        recentAnimationHistory: undefined,
        tournamentBracketSpoiler: undefined,
        chaseView: undefined,
        gameShowMeta: undefined,
        gameShowView: undefined,
        diceRaceState: undefined,
        dropZoneState: undefined,
        rollAndDropState: undefined,
        lastRoundReveal: undefined,
      };
      const safeResponse = {
        ...sync,
        snapshot: safeSnapshot,
        broadcastDelayMs: record.broadcastDelayMs,
      };
      return {
        ...safeResponse,
        payloadBytes: measureSerializedBytes(safeResponse),
      };
    }

    return {
      ...sync,
      broadcastDelayMs: record.broadcastDelayMs,
      payloadBytes: measureSerializedBytes(sync),
    };
  }

  async getFairReplay(input: {
    matchId: string;
    mode: SpectatorViewMode;
    tournamentStillActive: boolean;
    nowMs: number;
  }): Promise<FairReplayBundle> {
    const record = await this.store.getMatch(input.matchId);
    if (!record) {
      throw new Error(`Arena match ${input.matchId} not found`);
    }
    const events = record.events;
    return buildFairReplayBundle({
      matchId: record.matchId,
      matchStatus: record.status,
      events,
      mode: input.mode,
      tournamentStillActive: input.tournamentStillActive,
      broadcastDelayMs: record.broadcastDelayMs,
      nowMs: input.nowMs,
    });
  }

  private deriveMatchStatus(
    current: ArenaMatchLifecycleStatus,
    engine: OrchestratedEngineState
  ): ArenaMatchLifecycleStatus {
    if (current === "cancelled") return "cancelled";
    if (engine.gameType === "quiz_arena" && engine.state.phase === "completed") return "completed";
    if (engine.gameType === "quiz_game_show" && engine.state.phase === "completed") {
      return "completed";
    }
    if (engine.gameType === "penalty_clash") {
      if (engine.format === "shootout") {
        return engine.state.status === "completed" ? "completed" : "live";
      }
      if (engine.status === "completed") return "completed";
    }
    if (engine.gameType === "dice_race" && engine.state.status === "completed") return "completed";
    if (engine.gameType === "drop_zone" && engine.state.status === "completed") return "completed";
    if (engine.gameType === "roll_and_drop" && engine.state.status === "completed") {
      return "completed";
    }
    if (engine.gameType === "chase" && engine.state.phase === "completed") {
      return "completed";
    }
    if (engine.gameType === "property_tycoon" && engine.state.status === "COMPLETED") {
      return "completed";
    }
    return "live";
  }

  private async recordCompletionProgression(
    record: ArenaMatchRecord,
    completedAtMs: number
  ): Promise<void> {
    try {
      const engine = record.engine;
      let scoresMap: Record<string, number> = {};
      let isRanked = true;

      if (engine.gameType === "chase") {
        isRanked = engine.state.isRanked;
        scoresMap = engine.state.cumulativeScores;
      } else if (engine.gameType === "quiz_arena") {
        isRanked =
          engine.state.config.mode !== "solo" &&
          engine.state.participantIds.length >= 2;
        scoresMap = engine.state.scores;
      } else if (engine.gameType === "quiz_game_show") {
        scoresMap = Object.fromEntries(
          engine.state.contestants.map((c) => [c.userId, c.score])
        );
        isRanked = engine.state.contestants.length >= 2;
      } else if (engine.gameType === "penalty_clash" && engine.format === "shootout") {
        // Only decided human-vs-human ranked shootouts feed ratings; AI, career, practice, drills,
        // forfeits and unranked friend rooms never touch Glicko.
        scoresMap = scoresByUser(engine.state);
        isRanked = isRatedMatch(engine.state);
      } else if (engine.gameType === "penalty_clash") {
        scoresMap = engine.scores;
        isRanked = Object.keys(engine.scores).length >= 2;
      } else if (engine.gameType === "dice_race") {
        scoresMap = engine.state.positions;
        isRanked = engine.state.playerIds.length >= 2;
      } else if (engine.gameType === "drop_zone") {
        scoresMap = engine.state.scores;
        isRanked = engine.state.ranked && engine.state.seats.every((seat) => !seat.isComputer);
      } else if (engine.gameType === "property_tycoon") {
        const standings = engine.state.result?.standings ?? [];
        scoresMap = Object.fromEntries(standings.map((s) => [s.playerId, s.netWorth]));
        isRanked = standings.length >= 2;
      } else {
        scoresMap = engine.state.deck.scores;
        isRanked = engine.state.playerIds.length >= 2;
      }

      if (!isRanked) return;
      const winnerId = extractArenaWinnerUserId(engine);
      const entries = Object.entries(scoresMap);
      if (entries.length < 2) return;

      entries.sort((a, b) => {
        if (winnerId && a[0] === winnerId && b[0] !== winnerId) return -1;
        if (winnerId && b[0] === winnerId && a[0] !== winnerId) return 1;
        return b[1] - a[1] || a[0].localeCompare(b[0]);
      });

      const participants = entries.map(([userId, score], idx) => ({
        userId,
        placement: idx + 1,
        performanceScore: Number(score) || 0,
      }));

      await recordVerifiedMatchOutcome({
        matchId: record.matchId,
        gameType: engine.gameType,
        isRanked: true,
        participants,
        completedAtMs,
      });
    } catch {
      // Progression updates are best-effort and never roll back committed match outcomes.
    }
  }

  /**
   * Drive the Property Tycoon play clock (turn timers, seasons, pauses, traffic) from the
   * server. Previews the tick locally and only commits when something is actually due or
   * the persisted clock is more than TYCOON_CLOCK_PERSIST_MS stale. The clientActionId is
   * deterministic per (version, bucket) so concurrent workers dedupe.
   */
  private async applyDueTycoonTick(
    record: ArenaMatchRecord,
    nowMs: number
  ): Promise<ArenaMatchRecord> {
    if (record.status !== "live" || record.engine.gameType !== "property_tycoon") {
      return record;
    }
    const state = record.engine.state;
    if (state.status === "COMPLETED") return record;
    const preview = tickTycoon(state, nowMs, {});
    const stale = nowMs - state.lastTickMs >= TYCOON_CLOCK_PERSIST_MS;
    if (preview.events.length === 0 && !stale) return record;
    const bucket = Math.floor(nowMs / TYCOON_CLOCK_PERSIST_MS);
    try {
      await this.dispatchCommand({
        matchId: record.matchId,
        clientActionId: `tycoon-tick:${record.matchId}:v${state.version}:c${state.rngCounter}:b${bucket}`,
        occurredAtMs: nowMs,
        action: { gameType: "property_tycoon", type: "tick" },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (
        !/TRC_ARENA_STALE_STATE|changed concurrently|stale state|is completed|is cancelled/i.test(
          message
        )
      ) {
        throw err;
      }
    }
    return (await this.store.getMatch(record.matchId)) ?? record;
  }

  /**
   * Penalty Clash shootouts: when an attempt's lock deadline has passed, the server auto-selects
   * the missing hidden choices (seeded, never client-influenced) so an AFK seat cannot freeze a
   * match. Each overdue attempt is closed at its own deadline so a long absence replays in order.
   * The clientActionId is deterministic per (attempt, deadline) so concurrent workers dedupe.
   */
  private async applyDueShootoutTimeout(
    record: ArenaMatchRecord,
    nowMs: number
  ): Promise<ArenaMatchRecord> {
    let current = record;
    for (let step = 0; step < 12; step += 1) {
      if (current.status !== "live") return current;
      const engine = current.engine;
      if (engine.gameType !== "penalty_clash" || engine.format !== "shootout") return current;
      const state = engine.state;
      if (state.status !== "live" || state.deadlineMs === null || nowMs < state.deadlineMs) {
        return current;
      }
      const actorId = state.seats.home.userId ?? state.seats.away.userId;
      if (!actorId) return current;
      const attemptNo = state.attempts.length + 1;
      const clientActionId = `pc-timeout:${current.matchId}:a${attemptNo}:${state.deadlineMs}`;
      if (current.processedActions[clientActionId]) {
        const fresh = await this.store.getMatch(current.matchId);
        if (!fresh) return current;
        if (
          fresh.engine.gameType === "penalty_clash" &&
          fresh.engine.format === "shootout" &&
          fresh.engine.state.attempts.length + 1 === attemptNo
        ) {
          return fresh;
        }
        current = fresh;
        continue;
      }
      try {
        await this.dispatchCommand({
          matchId: current.matchId,
          clientActionId,
          occurredAtMs: Math.max(state.deadlineMs, 0),
          action: { gameType: "penalty_clash", type: "force_timeout", userId: actorId },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (!/TRC_ARENA_STALE_STATE|changed concurrently|stale state|is completed|is cancelled|not passed/i.test(message)) {
          throw err;
        }
      }
      const fresh = await this.store.getMatch(current.matchId);
      if (!fresh) return current;
      if (
        fresh.engine.gameType === "penalty_clash" &&
        fresh.engine.format === "shootout" &&
        fresh.engine.state.attempts.length + 1 === attemptNo &&
        fresh.engine.state.status === "live"
      ) {
        return fresh;
      }
      current = fresh;
    }
    return current;
  }

  private async applyDueDropZoneStall(
    record: ArenaMatchRecord,
    nowMs: number
  ): Promise<ArenaMatchRecord> {
    let current = record;
    for (let step = 0; step < 4; step += 1) {
      if (current.status !== "live" || current.engine.gameType !== "drop_zone") return current;
      const action = dueDropZoneMaintenance(current.engine.state, nowMs);
      if (!action) return current;
      const marker =
        action.type === "ack_simulation"
          ? action.simulationId
          : `${current.engine.state.turnId}:${current.engine.state.quizQuestionIndex ?? -1}:${current.engine.state.activePlayerIndex}:${current.engine.state.dropsUsedThisTurn}`;
      const clientActionId = `dz-stall:${current.matchId}:${action.type}:${marker}`;
      if (current.processedActions[clientActionId]) return current;
      try {
        await this.dispatchCommand({
          matchId: current.matchId,
          clientActionId,
          occurredAtMs: nowMs,
          action: { gameType: "drop_zone", ...action },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (!/TRC_ARENA_STALE_STATE|changed concurrently|stale state|is completed|is cancelled/i.test(message)) {
          throw err;
        }
      }
      const fresh = await this.store.getMatch(current.matchId);
      if (!fresh) return current;
      current = fresh;
    }
    return current;
  }

  private async applyDueChaseTimeout(
    record: ArenaMatchRecord,
    nowMs: number
  ): Promise<ArenaMatchRecord> {
    let current = record;
    for (let step = 0; step < 8; step += 1) {
      if (current.status !== "live") return current;
      if (current.engine.gameType !== "chase") return current;
      const state = current.engine.state;
      const turn = state.currentTurn;
      if (!turn || state.phase === "completed") return current;

      let dueAtMs: number | null = null;
      let actionPrefix = "chase-timeout";
      if (state.phase === "hot_seat_turn" || state.phase === "chasers_turn") {
        dueAtMs = turn.turnClosesAtMs;
      } else if (state.phase === "question_revealed") {
        dueAtMs = turn.revealAutoAdvanceAtMs;
        actionPrefix = "chase-advance";
      }

      if (dueAtMs === null || nowMs < dueAtMs) return current;

      const actorId = turn.hotSeatUserId || state.participantIds[0];
      if (!actorId) return current;

      const clientActionId = `${actionPrefix}:${current.matchId}:t${turn.turnNumber}:${state.phase}:${dueAtMs}`;
      if (current.processedActions[clientActionId]) {
        const fresh = await this.store.getMatch(current.matchId);
        if (!fresh || fresh.engine.gameType !== "chase") return fresh ?? current;
        if (
          fresh.engine.state.currentTurn?.turnNumber === turn.turnNumber &&
          fresh.engine.state.phase === state.phase
        ) {
          return fresh;
        }
        current = fresh;
        continue;
      }

      try {
        await this.dispatchCommand({
          matchId: current.matchId,
          clientActionId,
          occurredAtMs: Math.max(nowMs, dueAtMs),
          action: {
            gameType: "chase",
            type: "force_timeout",
            userId: actorId,
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (!/TRC_ARENA_STALE_STATE|changed concurrently|stale state|is completed|is cancelled|not expired/i.test(message)) {
          throw err;
        }
      }

      const fresh = await this.store.getMatch(current.matchId);
      if (!fresh) return current;
      if (
        fresh.engine.gameType === "chase" &&
        fresh.engine.state.currentTurn?.turnNumber === turn.turnNumber &&
        fresh.engine.state.phase === state.phase
      ) {
        return fresh;
      }
      current = fresh;
    }
    return current;
  }

  /**
   * When a live quiz round is still open past `roundClosesAtMs`, force the reveal (and
   * auto-advance) once per overdue round. Idempotent via a deterministic clientActionId
   * and resilient to concurrent snapshot CAS races.
   */
  private async applyDueQuizTimeout(
    record: ArenaMatchRecord,
    nowMs: number
  ): Promise<ArenaMatchRecord> {
    let current = record;
    const maxSteps =
      current.engine.gameType === "quiz_arena"
        ? Math.max(1, current.engine.state.questions.length + 1)
        : 1;

    for (let step = 0; step < maxSteps; step += 1) {
      if (current.status !== "live") return current;
      if (current.engine.gameType !== "quiz_arena") return current;
      const state = current.engine.state;
      if (state.phase !== "round_open") return current;
      if (nowMs < state.roundClosesAtMs) return current;

      const actorId = state.participantIds[0];
      if (!actorId) return current;

      const clientActionId = `quiz-timeout:${current.matchId}:r${state.roundIndex}:${state.roundClosesAtMs}`;
      if (current.processedActions[clientActionId]) {
        const fresh = await this.store.getMatch(current.matchId);
        if (!fresh || fresh.engine.gameType !== "quiz_arena") return fresh ?? current;
        if (fresh.engine.state.roundIndex === state.roundIndex) return fresh;
        current = fresh;
        continue;
      }

      try {
        await this.dispatchCommand({
          matchId: current.matchId,
          clientActionId,
          occurredAtMs: Math.max(nowMs, state.roundClosesAtMs),
          action: {
            gameType: "quiz_arena",
            type: "force_timeout",
            userId: actorId,
          },
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (!/TRC_ARENA_STALE_STATE|changed concurrently|stale state|is completed|is cancelled/i.test(message)) {
          throw err;
        }
      }

      const fresh = await this.store.getMatch(current.matchId);
      if (!fresh) return current;
      if (
        fresh.engine.gameType === "quiz_arena" &&
        fresh.engine.state.roundIndex === state.roundIndex &&
        fresh.engine.state.phase === state.phase
      ) {
        return fresh;
      }
      current = fresh;
    }

    return current;
  }
}
