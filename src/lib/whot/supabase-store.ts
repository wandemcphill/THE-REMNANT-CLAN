/**
 * Supabase (service role) WhotStore. A thin, generic adapter: camelCase <-> snake_case on top-level columns only
 * (jsonb contents are never touched), epoch-ms <-> timestamptz for `*At` columns, and RPC wrappers for the
 * atomic operations defined in 20261360_trc_whot_arena.sql. All money posts go through trc_whot_post.
 */
import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";
import {
  StoreConflictError,
  type CoinPostInput,
  type CoinPostResult,
  type CoinPoster,
  type CommitInput,
  type CommitResult,
  type LeaderboardRow,
  type QueueClaim,
  type ResultRow,
  type SeatTakeResult,
  type SelectOptions,
  type TableName,
  type TableRows,
  type Where,
  type WhotStore,
} from "./types";

const DB_TABLE: Record<TableName, string> = {
  settings: "trc_whot_settings",
  suspensions: "trc_whot_suspensions",
  paidEligibility: "trc_whot_paid_eligibility",
  rooms: "trc_whot_rooms",
  roomSeats: "trc_whot_room_seats",
  waitlist: "trc_whot_room_waitlist",
  tournaments: "trc_whot_tournaments",
  tournamentEntries: "trc_whot_tournament_entries",
  tournamentTables: "trc_whot_tournament_tables",
  matches: "trc_whot_matches",
  matchPlayers: "trc_whot_match_players",
  matchEvents: "trc_whot_match_events",
  spectators: "trc_whot_spectators",
  entries: "trc_whot_entries",
  ledgerRefs: "trc_whot_ledger_refs",
  queueTickets: "trc_whot_queue_tickets",
  matchHistory: "trc_whot_match_history",
  playerStats: "trc_whot_player_stats",
  preferences: "trc_whot_preferences",
  savedRulesets: "trc_whot_saved_rulesets",
  socialEvents: "trc_whot_social_events",
  disputes: "trc_whot_disputes",
};

/** Numeric columns PostgREST may return as strings. */
const NUMERIC = new Set(["stakeTrc", "dailyBonusStakeTrc", "referralStakeTrc", "amountTrc", "prizeTrc", "minStakeTrc", "maxStakeTrc"]);

const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toCamel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

function toDbValue(key: string, value: unknown): unknown {
  if (key.endsWith("At") && typeof value === "number") return new Date(value).toISOString();
  return value;
}

function fromDbRow<R>(raw: Record<string, unknown>): R {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = toCamel(k);
    if (key.endsWith("At") && typeof v === "string") out[key] = Date.parse(v);
    else if (NUMERIC.has(key) && typeof v === "string") out[key] = Number(v);
    else out[key] = v;
  }
  return out as R;
}

function toDbRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined) continue;
    out[toSnake(k)] = toDbValue(k, v);
  }
  return out;
}

function client() {
  const c = createServiceRoleClient();
  if (!c) throw new TrcFinanceError("SUPABASE_SERVICE_ROLE_KEY is not configured for Whot Arena");
  return c;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Q = any;

function applyWhere(q: Q, where?: Record<string, unknown>): Q {
  if (!where) return q;
  let out = q;
  for (const [k, cond] of Object.entries(where)) {
    const col = toSnake(k);
    if (cond !== null && typeof cond === "object" && !Array.isArray(cond)) {
      const c = cond as Record<string, unknown>;
      if ("in" in c) out = out.in(col, (c.in as unknown[]).map((x) => toDbValue(k, x)));
      if ("ne" in c) out = c.ne === null ? out.not(col, "is", null) : out.neq(col, toDbValue(k, c.ne));
      if ("lt" in c) out = out.lt(col, toDbValue(k, c.lt));
      if ("lte" in c) out = out.lte(col, toDbValue(k, c.lte));
      if ("gt" in c) out = out.gt(col, toDbValue(k, c.gt));
      if ("gte" in c) out = out.gte(col, toDbValue(k, c.gte));
      if ("isNull" in c) out = c.isNull ? out.is(col, null) : out.not(col, "is", null);
    } else if (cond === null || cond === undefined) {
      out = out.is(col, null);
    } else {
      out = out.eq(col, toDbValue(k, cond));
    }
  }
  return out;
}

const isConflict = (err: { code?: string } | null) => err?.code === "23505";

export const supabaseWhotPoster: CoinPoster = {
  async post(input: CoinPostInput): Promise<CoinPostResult> {
    const { data, error } = await client().rpc("trc_whot_post", { p_payload: input });
    if (error) throw new TrcFinanceError(error.message);
    return data as CoinPostResult;
  },
};

export const supabaseWhotStore: WhotStore = {
  poster: supabaseWhotPoster,

  async dailyBonusWalletBalance(userId: string): Promise<number> {
    const { data: account } = await client().from("trc_coin_accounts").select("id").eq("code", `user:${userId}:trc_coin:daily_bonus`).maybeSingle();
    const accountId = (account as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: projection } = await client().from("trc_coin_balance_projections").select("balance").eq("account_id", accountId).maybeSingle();
    const amount = Number((projection as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(amount) ? Math.max(0, amount) : 0;
  },
  async referralWalletBalance(userId: string): Promise<number> {
    const { data: account } = await client().from("trc_coin_accounts").select("id").eq("code", `user:${userId}:trc_coin:referral`).maybeSingle();
    const accountId = (account as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: projection } = await client().from("trc_coin_balance_projections").select("balance").eq("account_id", accountId).maybeSingle();
    const amount = Number((projection as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(amount) ? Math.max(0, amount) : 0;
  },

  async select(table, where, opts) {
    let q: Q = client().from(DB_TABLE[table]).select("*");
    q = applyWhere(q, where as Record<string, unknown> | undefined);
    const o = opts as SelectOptions<typeof table> | undefined;
    if (o?.order) q = q.order(toSnake(o.order[0]), { ascending: o.order[1] === "asc" });
    if (o?.limit != null) q = q.limit(o.limit);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []).map((r: Record<string, unknown>) => fromDbRow(r)) as TableRows[typeof table][];
  },

  async one(table, where) {
    return (await this.select(table, where, { limit: 1 } as SelectOptions<typeof table>))[0] ?? null;
  },

  async count(table, where) {
    const q = applyWhere(client().from(DB_TABLE[table]).select("*", { count: "exact", head: true }), where as Record<string, unknown> | undefined);
    const { count, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return count ?? 0;
  },

  async insert(table, row) {
    const { data, error } = await client().from(DB_TABLE[table]).insert(toDbRow(row as Record<string, unknown>)).select("*").single();
    if (error) {
      if (isConflict(error)) throw new StoreConflictError(error.message);
      throw new Error(`${table}: ${error.message}`);
    }
    return fromDbRow(data as Record<string, unknown>);
  },

  async update(table, where, patch) {
    let q: Q = client().from(DB_TABLE[table]).update(toDbRow(patch as Record<string, unknown>));
    q = applyWhere(q, where as Record<string, unknown>);
    const { data, error } = await q.select("*");
    if (error) {
      if (isConflict(error)) throw new StoreConflictError(error.message);
      throw new Error(`${table}: ${error.message}`);
    }
    return (data ?? []).map((r: Record<string, unknown>) => fromDbRow(r)) as TableRows[typeof table][];
  },

  async upsert(table, row, conflict) {
    const { data, error } = await client()
      .from(DB_TABLE[table])
      .upsert(toDbRow(row as Record<string, unknown>), { onConflict: conflict.map((c) => toSnake(c)).join(",") })
      .select("*")
      .single();
    if (error) {
      if (isConflict(error)) throw new StoreConflictError(error.message);
      throw new Error(`${table}: ${error.message}`);
    }
    return fromDbRow(data as Record<string, unknown>);
  },

  async remove(table, where) {
    let q: Q = client().from(DB_TABLE[table]).delete();
    q = applyWhere(q, where as Record<string, unknown>);
    const { data, error } = await q.select("*");
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []).length;
  },

  async commitMatch(input: CommitInput): Promise<CommitResult> {
    const p = input.patch;
    // Only defined keys are sent: a JSON null would overwrite a stored jsonb column with the literal `null`.
    const patch: Record<string, unknown> = {};
    if (p.eventSeq != null) patch.event_seq = p.eventSeq;
    if (p.turnDeadlineAt != null) patch.turn_deadline_at = new Date(p.turnDeadlineAt).toISOString();
    if (p.winnerUserId) patch.winner_user_id = p.winnerUserId;
    if (p.result) patch.result = p.result;
    if (p.prize) patch.prize = p.prize;
    if (p.settlementStatus) patch.settlement_status = p.settlementStatus;
    const { data, error } = await client().rpc("trc_whot_commit_match", {
      p_match_id: input.matchId,
      p_expected_version: input.expectedVersion,
      p_new_state: input.state,
      p_status: input.status,
      p_events: input.events.map((e) => ({
        seq: e.seq,
        type: e.type,
        actor_user_id: e.actorUserId ?? "",
        client_action_id: e.clientActionId ?? "",
        payload: e.payload,
      })),
      p_patch: patch,
    });
    if (error) throw new Error(`commit: ${error.message}`);
    return data as CommitResult;
  },

  async claimQueue(bucketKey, count, matchId): Promise<QueueClaim[]> {
    const { data, error } = await client().rpc("trc_whot_claim_queue", { p_bucket: bucketKey, p_count: count, p_match_id: matchId });
    if (error) throw new Error(`claim: ${error.message}`);
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      ticketId: r.ticket_id as string,
      userId: r.user_id as string,
      entryId: (r.entry_id as string | null) ?? null,
      displayName: r.display_name as string,
      avatarId: r.avatar_id as string,
    }));
  },

  async takeRoomSeat(roomId, userId, entryId): Promise<SeatTakeResult> {
    const { data, error } = await client().rpc("trc_whot_take_room_seat", { p_room: roomId, p_user: userId, p_entry: entryId });
    if (error) throw new Error(`seat: ${error.message}`);
    return data as SeatTakeResult;
  },

  async takeTournamentSlot(tournamentId, userId, entryId): Promise<SeatTakeResult> {
    const { data, error } = await client().rpc("trc_whot_take_tournament_slot", { p_tournament: tournamentId, p_user: userId, p_entry: entryId });
    if (error) throw new Error(`slot: ${error.message}`);
    return data as SeatTakeResult;
  },

  async recordResult(matchId, rows: ResultRow[]) {
    const { data, error } = await client().rpc("trc_whot_record_result", {
      p_match: matchId,
      p_rows: rows.map((r) => ({
        user_id: r.userId,
        position: r.position,
        won: r.won,
        forfeited: r.forfeited,
        score: r.score,
        prize_trc: r.prizeTrc,
        tournament_champion: r.tournamentChampion,
        tournament_played: Boolean(r.tournamentPlayed),
        rank_points: r.rankPoints,
      })),
    });
    if (error) throw new Error(`record: ${error.message}`);
    return Number(data ?? 0);
  },

  async leaderboard(category, period, limit): Promise<LeaderboardRow[]> {
    const { data, error } = await client().rpc("trc_whot_leaderboard", { p_category: category, p_period: period, p_limit: limit });
    if (error) throw new Error(`leaderboard: ${error.message}`);
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      userId: r.user_id as string,
      displayName: r.display_name as string,
      username: (r.username as string | null) ?? null,
      rankValue: Number(r.rank_value),
      gamesPlayed: Number(r.games_played),
      wins: Number(r.wins),
      winRate: Number(r.win_rate ?? 0),
    }));
  },
};
