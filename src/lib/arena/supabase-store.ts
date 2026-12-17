import {
  dedupeAndOrderEvents,
  type ArenaEventEnvelope,
  type ArenaEventType,
  type CompetitionGameType,
  type EventVisibility,
  type VisualHints,
} from "@/lib/arena/events";
import type { OrchestratedEngineState } from "@/lib/arena/match-orchestrator";
import type {
  ArenaMatchLifecycleStatus,
  ArenaMatchRecord,
  ArenaMatchSummary,
  ArenaStaleMatchCandidate,
  ArenaStoreAdapter,
} from "@/lib/arena/server-service";
import {
  reserveBacksAdvertisedPrize,
  type PrizeFundingRecord,
} from "@/lib/monetization/prize-funding";

/**
 * Minimal query builder surface required from a Postgres/Supabase client (`createServiceRoleClient`)
 * or an in-memory unit-test double. Keeping this structural prevents tight coupling to PostgREST generics.
 */
export interface SupabaseArenaQueryBuilder {
  select: (columns: string) => SupabaseArenaFilterBuilder;
  upsert: (
    values: Record<string, unknown> | Array<Record<string, unknown>>,
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ) => PromiseLike<{ data?: unknown; error: { message: string } | null }>;
}

export interface SupabaseArenaFilterBuilder
  extends PromiseLike<{ data: unknown; error: { message: string } | null }> {
  eq: (column: string, value: unknown) => SupabaseArenaFilterBuilder;
  neq?: (column: string, value: unknown) => SupabaseArenaFilterBuilder;
  lt?: (column: string, value: unknown) => SupabaseArenaFilterBuilder;
  in?: (column: string, values: readonly unknown[]) => SupabaseArenaFilterBuilder;
  order: (
    column: string,
    options?: { ascending?: boolean }
  ) => SupabaseArenaFilterBuilder;
  limit?: (count: number) => SupabaseArenaFilterBuilder;
  range?: (from: number, to: number) => SupabaseArenaFilterBuilder;
  maybeSingle: () => PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
}

export interface SupabaseArenaDbClient {
  from: (table: string) => SupabaseArenaQueryBuilder;
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data?: unknown; error: { message: string } | null }>;
}

interface StoredAuthoritativeEnvelope {
  engine: OrchestratedEngineState;
  processedActions: Record<string, { seq: number }>;
  prizeFunding?: PrizeFundingRecord | null;
}

interface ArenaMatchRow {
  id: string;
  tournament_id: string | null;
  game_type: CompetitionGameType;
  status: ArenaMatchLifecycleStatus;
  broadcast_delay_ms: number;
  current_seq: number;
  authoritative_state: StoredAuthoritativeEnvelope | null;
}

interface ArenaEventRow {
  id?: string;
  match_id: string;
  tournament_id: string | null;
  game_type: CompetitionGameType;
  event_type: ArenaEventType;
  seq: number;
  occurred_at: string;
  visible_at: string;
  visibility: EventVisibility;
  idempotency_key: string;
  public_payload: Record<string, unknown> | null;
  visual_hints: VisualHints | null;
}

function extractMatchSnapshotMeta(engine: OrchestratedEngineState): {
  round: number;
  winnerUserId: string | null;
} {
  switch (engine.gameType) {
    case "quiz_arena":
      return {
        round: engine.state.roundIndex + 1,
        winnerUserId: engine.state.winnerId,
      };
    case "quiz_game_show":
      return {
        round: engine.state.round,
        winnerUserId: engine.state.winnerId,
      };
    case "penalty_clash":
      if (engine.format === "shootout") {
        const { state } = engine;
        return {
          round: state.attempts.length + 1,
          winnerUserId: state.winner ? state.seats[state.winner].userId : null,
        };
      }
      return {
        round: engine.state.round,
        winnerUserId: engine.winnerId ?? null,
      };
    case "dice_race":
      return {
        round: engine.state.turnCount,
        winnerUserId: engine.state.winnerId,
      };
    case "drop_zone":
      return {
        round: engine.state.turnNumber,
        winnerUserId:
          engine.state.ranked && engine.state.winnerId && !engine.state.winnerId.startsWith("drop-zone-")
            ? engine.state.winnerId
            : null,
      };
    case "roll_and_drop":
      return {
        round: engine.state.rollCount,
        winnerUserId: engine.state.winnerId ?? null,
      };
    case "chase":
      return {
        round: engine.state.stageNumber,
        winnerUserId: engine.state.winnerId ?? null,
      };
    case "property_tycoon":
      return {
        round: engine.state.round,
        winnerUserId: engine.state.result?.winnerId ?? null,
      };
  }
}

function rowToArenaEvent(row: ArenaEventRow): ArenaEventEnvelope {
  const occurredAtMs = Date.parse(row.occurred_at);
  const visibleAtMs = Date.parse(row.visible_at);
  return {
    eventId: row.id || `${row.match_id}:${row.seq}`,
    matchId: row.match_id,
    tournamentId: row.tournament_id ?? undefined,
    gameType: row.game_type,
    type: row.event_type,
    seq: Number(row.seq),
    occurredAtMs: Number.isFinite(occurredAtMs) ? occurredAtMs : 0,
    visibleAtMs: Number.isFinite(visibleAtMs) ? visibleAtMs : 0,
    visibility: row.visibility,
    idempotencyKey: row.idempotency_key,
    payload: row.public_payload ?? {},
    visualHints: row.visual_hints ?? undefined,
  };
}

/**
 * Durable Supabase adapter implementing `ArenaStoreAdapter` against
 * `public.trc_arena_matches` and `public.trc_arena_events`
 * (`docs/expansion/001_trc_expansion_schema_draft.sql`).
 *
 * Must be instantiated with a trusted server/service-role client so
 * `authoritative_state` never relies on public table read grants.
 */
export class SupabaseArenaStore implements ArenaStoreAdapter {
  constructor(private readonly db: SupabaseArenaDbClient) {}

  async listMatches(opts?: {
    status?: ArenaMatchLifecycleStatus;
    limit?: number;
  }): Promise<ArenaMatchSummary[]> {
    const limit = Math.max(1, Math.min(50, opts?.limit ?? 20));
    let query = this.db
      .from("trc_arena_matches")
      .select(
        "id, tournament_id, game_type, status, broadcast_delay_ms, current_seq, round, completed_at, winner_user_id"
      );
    if (opts?.status) {
      query = query.eq("status", opts.status);
    }
    // trc_arena_matches has no updated_at column; created_at is indexed with status/game_type.
    query = query.order("created_at", { ascending: false });
    if (query.limit) {
      query = query.limit(limit);
    }
    const { data, error } = await query;
    if (error) {
      throw new Error(`Failed to list arena matches: ${error.message}`);
    }
    const rows = Array.isArray(data)
      ? (data as Array<{
          id: string;
          tournament_id: string | null;
          game_type: CompetitionGameType;
          status: ArenaMatchLifecycleStatus;
          broadcast_delay_ms: number;
          current_seq: number;
          round: number;
          completed_at: string | null;
          winner_user_id: string | null;
        }>)
      : [];
    const nowMs = Date.now();
    const visible = rows.slice(0, limit);
    const matchIds = visible.map((row) => row.id);
    const verified = await this.verifiedPrizeMatchIds(matchIds);
    const participantsByMatch = new Map<string, string[]>();
    if (matchIds.length > 0) {
      let partQuery = this.db
        .from("trc_arena_participants")
        .select("match_id, user_id, seat_order");
      if (partQuery.in) {
        partQuery = partQuery.in("match_id", matchIds);
        const partRes = await partQuery;
        if (!partRes.error && Array.isArray(partRes.data)) {
          const sorted = [
            ...(partRes.data as Array<{
              match_id: string;
              user_id: string;
              seat_order?: number;
            }>),
          ].sort((a, b) => (a.seat_order ?? 0) - (b.seat_order ?? 0));
          for (const p of sorted) {
            const list = participantsByMatch.get(p.match_id) ?? [];
            if (!list.includes(p.user_id)) list.push(p.user_id);
            participantsByMatch.set(p.match_id, list);
          }
        }
      }
    }
    return visible.map((row) => {
      const delayMs = Number(row.broadcast_delay_ms ?? 0);
      const completedAtMs = row.completed_at ? Date.parse(row.completed_at) : Number.NaN;
      const held =
        row.status === "completed" &&
        delayMs > 0 &&
        Number.isFinite(completedAtMs) &&
        completedAtMs + delayMs > nowMs;
      return {
        matchId: row.id,
        tournamentId: row.tournament_id ?? undefined,
        gameType: row.game_type,
        status: held ? "live" : row.status,
        broadcastDelayMs: delayMs,
        currentSeq: held ? 0 : Number(row.current_seq ?? 0),
        round: held ? 0 : Number(row.round ?? 1),
        prizeVerified: verified.has(row.id),
        // Hide winner during broadcast delay (held as live) and before completion.
        winnerId: held || row.status !== "completed" ? null : row.winner_user_id ?? null,
        participantIds: participantsByMatch.get(row.id) ?? [],
      };
    });
  }

  async listStaleOpenMatches(opts: {
    liveOlderThanIso: string;
    scheduledOlderThanIso: string;
    limit?: number;
  }): Promise<ArenaStaleMatchCandidate[]> {
    const limit = Math.max(1, Math.min(100, opts.limit ?? 50));
    const candidates: ArenaStaleMatchCandidate[] = [];

    const loadBucket = async (status: "live" | "scheduled", cutoffIso: string, maxRows: number) => {
      if (maxRows <= 0) return;
      let query = this.db
        .from("trc_arena_matches")
        .select("id, status, game_type, created_at, started_at")
        .eq("status", status)
        .order("created_at", { ascending: true });
      if (query.lt) {
        query = query.lt("created_at", cutoffIso);
      }
      if (query.limit) {
        query = query.limit(maxRows);
      }
      const { data, error } = await query;
      if (error) {
        throw new Error(`Failed to list stale ${status} arena matches: ${error.message}`);
      }
      const rows = Array.isArray(data)
        ? (data as Array<{
            id: string;
            status: ArenaMatchLifecycleStatus;
            game_type: CompetitionGameType;
            created_at?: string | null;
            started_at?: string | null;
          }>)
        : [];
      const cutoffMs = Date.parse(cutoffIso);
      for (const row of rows) {
        const refTime = Date.parse(row.started_at || row.created_at || "");
        if (Number.isFinite(refTime) && refTime > cutoffMs) continue;
        candidates.push({
          matchId: row.id,
          status: row.status,
          gameType: row.game_type,
        });
      }
    };

    await loadBucket("live", opts.liveOlderThanIso, limit);
    await loadBucket("scheduled", opts.scheduledOlderThanIso, limit - candidates.length);
    return candidates.slice(0, limit);
  }

  /** Public list only. Returns match ids whose reserve and settlement both clear the prize gate. */
  private async verifiedPrizeMatchIds(matchIds: string[]): Promise<Set<string>> {
    const verified = new Set<string>();
    if (matchIds.length === 0) return verified;
    let reserveQuery = this.db
      .from("trc_prize_funding_reserves")
      .select("arena_match_id, funding_status, reserved_trc, required_prize_trc, settlement_id");
    if (!reserveQuery.in) return verified;
    reserveQuery = reserveQuery.in("arena_match_id", matchIds);
    const reserves = await reserveQuery;
    if (reserves.error) {
      throw new Error(`Failed to read prize reserves: ${reserves.error.message}`);
    }
    const reserveRows = (Array.isArray(reserves.data) ? reserves.data : []) as Array<{
      arena_match_id: string | null;
      funding_status: string;
      reserved_trc: number | string;
      required_prize_trc: number | string;
      settlement_id: string | null;
    }>;
    const settlementIds = [
      ...new Set(reserveRows.map((row) => row.settlement_id).filter((id): id is string => Boolean(id))),
    ];
    const settlements = new Map<
      string,
      { status: string; reconciled_ngn: number | string; external_reference: string | null }
    >();
    if (settlementIds.length > 0) {
      let settlementQuery = this.db
        .from("trc_ad_revenue_settlements")
        .select("id, status, reconciled_ngn, external_reference");
      if (!settlementQuery.in) return verified;
      settlementQuery = settlementQuery.in("id", settlementIds);
      const loaded = await settlementQuery;
      if (loaded.error) {
        throw new Error(`Failed to read prize settlements: ${loaded.error.message}`);
      }
      for (const row of Array.isArray(loaded.data) ? loaded.data : []) {
        const settlement = row as {
          id: string;
          status: string;
          reconciled_ngn: number | string;
          external_reference: string | null;
        };
        settlements.set(settlement.id, settlement);
      }
    }
    for (const row of reserveRows) {
      if (!row.arena_match_id || !row.settlement_id) continue;
      const settlement = settlements.get(row.settlement_id);
      if (!settlement) continue;
      if (
        reserveBacksAdvertisedPrize({
          fundingStatus: row.funding_status,
          reservedTrc: Number(row.reserved_trc),
          requiredPrizeTrc: Number(row.required_prize_trc),
          settlementStatus: settlement.status,
          reconciledNgn: Number(settlement.reconciled_ngn),
          externalReference: settlement.external_reference,
        })
      ) {
        verified.add(row.arena_match_id);
      }
    }
    return verified;
  }

  async getMatch(matchId: string): Promise<ArenaMatchRecord | null> {
    if (!matchId.trim()) {
      throw new Error("matchId is required");
    }

    const { data, error } = await this.db
      .from("trc_arena_matches")
      .select("id, tournament_id, game_type, status, broadcast_delay_ms, current_seq, authoritative_state")
      .eq("id", matchId)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to load arena match ${matchId}: ${error.message}`);
    }
    if (!data) return null;

    const row = data as ArenaMatchRow;
    if (!row.authoritative_state?.engine) {
      throw new Error(`Arena match ${matchId} is missing authoritative_state.engine`);
    }

    const events = await this.listEvents(matchId);
    const eventSequence = events.reduce((max, event) => Math.max(max, event.seq), 0);
    if (eventSequence !== Number(row.current_seq ?? 0)) {
      // The match row and event stream are read in separate PostgREST requests. If a
      // concurrent commit lands between them, refuse to build a mixed-version engine.
      throw new Error(`Arena match ${matchId} changed concurrently while loading its snapshot; retry.`);
    }
    return {
      matchId: row.id,
      tournamentId: row.tournament_id ?? undefined,
      gameType: row.game_type,
      status: row.status,
      broadcastDelayMs: Number(row.broadcast_delay_ms ?? 0),
      engine: row.authoritative_state.engine,
      events,
      processedActions: row.authoritative_state.processedActions ?? {},
      prizeFunding: row.authoritative_state.prizeFunding ?? null,
    };
  }

  async commitMatch(
    record: ArenaMatchRecord,
    events: readonly ArenaEventEnvelope[],
    expectedCurrentSeq: number | null
  ): Promise<void> {
    const meta = extractMatchSnapshotMeta(record.engine);
    const currentSeq = record.events.reduce((max, evt) => Math.max(max, evt.seq), 0);
    const authoritativeState: StoredAuthoritativeEnvelope = {
      engine: record.engine,
      processedActions: record.processedActions,
      prizeFunding: record.prizeFunding ?? null,
    };
    const matchRow = {
      id: record.matchId,
      tournament_id: record.tournamentId ?? null,
      game_type: record.gameType,
      status: record.status,
      broadcast_delay_ms: Math.max(0, Math.round(record.broadcastDelayMs)),
      current_seq: currentSeq,
      round: meta.round,
      winner_user_id: meta.winnerUserId,
      authoritative_state: authoritativeState,
      completed_at: record.status === "completed" ? new Date().toISOString() : null,
    };
    const eventRows = events.map((evt) => ({
      match_id: record.matchId,
      tournament_id: evt.tournamentId ?? null,
      game_type: evt.gameType,
      event_type: evt.type,
      seq: evt.seq,
      occurred_at: new Date(evt.occurredAtMs).toISOString(),
      visible_at: new Date(evt.visibleAtMs).toISOString(),
      visibility: evt.visibility,
      idempotency_key: evt.idempotencyKey,
      public_payload: evt.payload ?? {},
      visual_hints: evt.visualHints ?? null,
    }));
    const { error } = await this.db.rpc("trc_arena_commit_match", {
      p_match_id: record.matchId,
      p_expected_seq: expectedCurrentSeq,
      p_match: matchRow,
      p_events: eventRows,
      p_create: expectedCurrentSeq === null,
    });
    if (error) {
      if (error.message.includes("TRC_ARENA_STALE_STATE")) {
        throw new Error("Arena match changed concurrently. Refresh the match snapshot and retry this action.");
      }
      throw new Error(`Failed to atomically commit arena match ${record.matchId}: ${error.message}`);
    }
  }

  async saveMatch(record: ArenaMatchRecord): Promise<void> {
    const meta = extractMatchSnapshotMeta(record.engine);
    const highestSeq = record.events.reduce(
      (max, evt) => (evt.seq > max ? evt.seq : max),
      0
    );

    const authoritativeState: StoredAuthoritativeEnvelope = {
      engine: record.engine,
      processedActions: record.processedActions,
      prizeFunding: record.prizeFunding ?? null,
    };

    const row = {
      id: record.matchId,
      tournament_id: record.tournamentId ?? null,
      game_type: record.gameType,
      status: record.status,
      broadcast_delay_ms: Math.max(0, Math.round(record.broadcastDelayMs)),
      low_data_supported: true,
      current_seq: highestSeq,
      round: meta.round,
      winner_user_id: meta.winnerUserId,
      authoritative_state: authoritativeState,
      completed_at:
        record.status === "completed" ? new Date().toISOString() : null,
    };

    const { error } = await this.db
      .from("trc_arena_matches")
      .upsert(row, { onConflict: "id" });

    if (error) {
      throw new Error(`Failed to save arena match ${record.matchId}: ${error.message}`);
    }
  }

  async appendEvents(
    matchId: string,
    events: readonly ArenaEventEnvelope[]
  ): Promise<void> {
    if (events.length === 0) return;

    const rows = events.map((evt) => ({
      match_id: matchId,
      tournament_id: evt.tournamentId ?? null,
      game_type: evt.gameType,
      event_type: evt.type,
      seq: evt.seq,
      occurred_at: new Date(evt.occurredAtMs).toISOString(),
      visible_at: new Date(evt.visibleAtMs).toISOString(),
      visibility: evt.visibility,
      idempotency_key: evt.idempotencyKey,
      public_payload: evt.payload ?? {},
      visual_hints: evt.visualHints ?? null,
    }));

    const { error } = await this.db
      .from("trc_arena_events")
      .upsert(rows, { onConflict: "idempotency_key", ignoreDuplicates: true });

    if (error) {
      throw new Error(`Failed to append events for match ${matchId}: ${error.message}`);
    }
  }

  async listEvents(matchId: string): Promise<ArenaEventEnvelope[]> {
    const pageSize = 1000;
    const mapped: ArenaEventEnvelope[] = [];
    for (let offset = 0; offset < 100_000; offset += pageSize) {
      let query = this.db
        .from("trc_arena_events")
        .select(
          "id, match_id, tournament_id, game_type, event_type, seq, occurred_at, visible_at, visibility, idempotency_key, public_payload, visual_hints"
        )
        .eq("match_id", matchId)
        .order("seq", { ascending: true });
      if (query.range) query = query.range(offset, offset + pageSize - 1);
      const { data, error } = await query;
      if (error) {
        throw new Error(`Failed to list events for match ${matchId}: ${error.message}`);
      }
      const page = (Array.isArray(data) ? data : []).map((row) =>
        rowToArenaEvent(row as ArenaEventRow)
      );
      mapped.push(...page);
      if (!query.range || page.length < pageSize) break;
    }
    return dedupeAndOrderEvents(mapped, 0).events;
  }
}
