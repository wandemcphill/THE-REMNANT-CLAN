/**
 * Supabase (service role) ConnectionsStore. Generic camelCase <-> snake_case adapter on top-level columns only
 * (jsonb contents are never touched), epoch-ms <-> timestamptz for timestamp columns, and RPC wrappers for the
 * atomic operations defined in migrations 20261370-20261372. Money only ever goes through trc_connections_post.
 */
import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";
import {
  StoreConflictError,
  type CoinPostInput,
  type CoinPostResult,
  type CoinPoster,
  type ConnectionsStore,
  type DecisionResult,
  type ReactionResult,
  type SelectOptions,
  type ThreadMessage,
  type TableName,
  type TableRows,
} from "./store";
import type { JobRow } from "./types";

export const DB_TABLE: Record<TableName, string> = {
  settings: "connections_settings",
  accounts: "profiles",
  profiles: "connections_profiles",
  dobs: "connections_private_dob",
  sensitive: "connections_profile_sensitive",
  contacts: "connections_private_contact",
  geoPlaces: "connections_geo_places",
  questions: "connections_question_bank",
  answers: "connections_answers",
  media: "connections_media",
  photoPermissions: "connections_photo_permissions",
  verifications: "connections_verification_records",
  webhookEvents: "connections_webhook_events",
  savedSearches: "connections_saved_searches",
  audit: "connections_audit_logs",
  reactions: "connections_reactions",
  savedProfiles: "connections_saved_profiles",
  profileViews: "connections_profile_views",
  matches: "connections_matches",
  chatWhatsapp: "connections_chat_whatsapp",
  chatChallenges: "connections_chat_challenges",
  requests: "connections_requests",
  interests: "connections_request_interests",
  introductions: "connections_introductions",
  waliLinks: "connections_wali_links",
  waliAudit: "connections_wali_audit",
  activities: "connections_activities",
  activityRsvps: "connections_activity_rsvps",
  reports: "connections_reports",
  rateEvents: "connections_rate_events",
  blocks: "trc_dm_blocks",
  products: "connections_products",
  entitlements: "connections_entitlements",
  purchases: "connections_purchases",
  blueprints: "connections_blueprints",
  blueprintCandidates: "connections_blueprint_candidates",
  deliveries: "connections_blueprint_deliveries",
  jobs: "connections_jobs",
};

/** Tables the service must never write (existing TRC identity). */
const READ_ONLY = new Set<TableName>(["accounts"]);

/** Numeric columns PostgREST may return as strings. */
const NUMERIC = new Set(["latCell", "lngCell", "priceTrc", "durationSeconds", "lat", "lng", "minValue", "maxValue", "amountTrc", "fitAtAlert", "weight"]);
/** Timestamp columns that do not end in `At`. */
const TS_EXTRA = new Set(["runAfter", "snoozedUntil", "promotedUntil"]);

const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toCamel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const isTsKey = (k: string) => k.endsWith("At") || TS_EXTRA.has(k);

function toDbValue(key: string, value: unknown): unknown {
  if (isTsKey(key) && typeof value === "number") return new Date(value).toISOString();
  return value;
}

function fromDbRow<R>(raw: Record<string, unknown>): R {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = toCamel(k);
    if (isTsKey(key) && typeof v === "string") out[key] = Date.parse(v);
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
  if (!c) throw new TrcFinanceError("SUPABASE_SERVICE_ROLE_KEY is not configured for TRC Connections");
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
      if ("ne" in c) out = c.ne === null || c.ne === undefined ? out.not(col, "is", null) : out.neq(col, toDbValue(k, c.ne));
      if ("lt" in c) out = out.lt(col, toDbValue(k, c.lt));
      if ("lte" in c) out = out.lte(col, toDbValue(k, c.lte));
      if ("gt" in c) out = out.gt(col, toDbValue(k, c.gt));
      if ("gte" in c) out = out.gte(col, toDbValue(k, c.gte));
      if ("isNull" in c) out = c.isNull ? out.is(col, null) : out.not(col, "is", null);
      if ("overlaps" in c) out = out.overlaps(col, c.overlaps);
      if ("contains" in c) out = out.contains(col, c.contains);
    } else if (cond === null || cond === undefined) {
      out = out.is(col, null);
    } else {
      out = out.eq(col, toDbValue(k, cond));
    }
  }
  return out;
}

const isConflict = (err: { code?: string } | null) => err?.code === "23505";

function guardWrite(table: TableName) {
  if (READ_ONLY.has(table)) throw new Error(`${table} is a read-only view of the existing TRC account`);
}

export const supabaseConnectionsPoster: CoinPoster = {
  async post(input: CoinPostInput): Promise<CoinPostResult> {
    const { data, error } = await client().rpc("trc_connections_post", { p_payload: input });
    if (error) throw new TrcFinanceError(error.message);
    return data as CoinPostResult;
  },
};

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await client().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

const asDecision = (d: Record<string, unknown>): DecisionResult => ({
  status: String(d.status),
  matchId: (d.match_id as string | null) ?? null,
  idempotent: Boolean(d.idempotent),
});

export const supabaseConnectionsStore: ConnectionsStore = {
  poster: supabaseConnectionsPoster,

  async select(table, where, opts) {
    let q: Q = client().from(DB_TABLE[table]).select("*");
    q = applyWhere(q, where as Record<string, unknown> | undefined);
    const o = opts as SelectOptions<TableRows[typeof table]> | undefined;
    if (o?.order) q = q.order(toSnake(o.order[0]), { ascending: o.order[1] === "asc" });
    if (o?.offset != null) q = q.range(o.offset, o.offset + (o.limit ?? 1000) - 1);
    else if (o?.limit != null) q = q.limit(o.limit);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []).map((r: Record<string, unknown>) => fromDbRow(r)) as TableRows[typeof table][];
  },

  async one(table, where) {
    return (await this.select(table, where, { limit: 1 } as SelectOptions<TableRows[typeof table]>))[0] ?? null;
  },

  async count(table, where) {
    const q = applyWhere(client().from(DB_TABLE[table]).select("*", { count: "exact", head: true }), where as Record<string, unknown> | undefined);
    const { count, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    return count ?? 0;
  },

  async insert(table, row) {
    guardWrite(table);
    const { data, error } = await client().from(DB_TABLE[table]).insert(toDbRow(row as Record<string, unknown>)).select("*").single();
    if (error) {
      if (isConflict(error)) throw new StoreConflictError(error.message);
      throw new Error(`${table}: ${error.message}`);
    }
    return fromDbRow(data as Record<string, unknown>);
  },

  async update(table, where, patch) {
    guardWrite(table);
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
    guardWrite(table);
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
    guardWrite(table);
    let q: Q = client().from(DB_TABLE[table]).delete();
    q = applyWhere(q, where as Record<string, unknown>);
    const { data, error } = await q.select("*");
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []).length;
  },

  async recordReaction(actor, target, pillar, kind): Promise<ReactionResult> {
    const d = await rpc<Record<string, unknown>>("connections_record_reaction", { p_actor: actor, p_target: target, p_pillar: pillar, p_kind: kind });
    return { matched: Boolean(d.matched), matchId: (d.match_id as string | null) ?? null };
  },

  async decideInterest(interestId, ownerId, decision) {
    return asDecision(await rpc<Record<string, unknown>>("connections_decide_interest", { p_interest: interestId, p_owner: ownerId, p_decision: decision }));
  },

  async respondIntroduction(introId, userId, accept) {
    return asDecision(await rpc<Record<string, unknown>>("connections_respond_introduction", { p_intro: introId, p_user: userId, p_accept: accept }));
  },

  async ensureMatch(a, b, pillar, origin, ref) {
    return rpc<string>("connections_ensure_match", { p_a: a, p_b: b, p_pillar: pillar, p_origin_type: origin, p_origin_ref: ref });
  },

  async openThread(a, b) {
    return rpc<string>("trc_connections_open_thread", { p_user_a: a, p_user_b: b });
  },

  async postThreadMessage(threadId, senderId, body, metadata, kind = "text", stickerId = null) {
    const c = client();
    // Service-role inserts bypass RLS, so re-assert the same authorisation the DM policy applies.
    const { data: t, error: te } = await c.from("dm_threads").select("id, founder_id, counterpart_id, access_mode").eq("id", threadId).maybeSingle();
    if (te) throw new Error(te.message);
    if (!t) throw new Error("Thread not found");
    const th = t as { founder_id: string; counterpart_id: string; access_mode: string };
    if (senderId !== th.founder_id && senderId !== th.counterpart_id) throw new Error("Not a thread participant");
    if (th.access_mode === "connections") {
      const [ua, ub] = th.founder_id < th.counterpart_id ? [th.founder_id, th.counterpart_id] : [th.counterpart_id, th.founder_id];
      const { count, error: me } = await c.from("connections_matches").select("id", { count: "exact", head: true }).eq("user_a", ua).eq("user_b", ub).eq("status", "active");
      if (me) throw new Error(me.message);
      if (!count) throw new Error("Conversation is not authorised");
      const { count: blocked, error: be } = await c
        .from("trc_dm_blocks")
        .select("blocker_user_id", { count: "exact", head: true })
        .or(`and(blocker_user_id.eq.${ua},blocked_user_id.eq.${ub}),and(blocker_user_id.eq.${ub},blocked_user_id.eq.${ua})`);
      if (be) throw new Error(be.message);
      if (blocked) throw new Error("Blocked");
    }
    const { data, error } = await c
      .from("dm_messages")
      .insert({ thread_id: threadId, sender_id: senderId, body, message_kind: kind, sticker_id: stickerId, metadata })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return (data as { id: string }).id;
  },

  async listThreadMessages(threadId, limit, beforeMs): Promise<ThreadMessage[]> {
    let q: Q = client().from("dm_messages").select("id, sender_id, body, message_kind, sticker_id, metadata, created_at").eq("thread_id", threadId);
    if (beforeMs != null) q = q.lt("created_at", new Date(beforeMs).toISOString());
    const { data, error } = await q.order("created_at", { ascending: false }).limit(limit);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: r.id as string, senderId: r.sender_id as string, body: String(r.body ?? ""), kind: String(r.message_kind ?? "text"),
      metadata: (r.metadata as Record<string, unknown>) ?? {}, stickerId: (r.sticker_id as string | null) ?? null, createdAt: Date.parse(String(r.created_at)),
    }));
  },

  async blockUser(blocker, blocked, reason) {
    const { error } = await client()
      .from("trc_dm_blocks")
      .upsert({ blocker_user_id: blocker, blocked_user_id: blocked, reason }, { onConflict: "blocker_user_id,blocked_user_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  },

  async claimJobs(limit): Promise<JobRow[]> {
    const rows = await rpc<Record<string, unknown>[] | null>("connections_claim_jobs", { p_limit: limit, p_worker: null });
    return (rows ?? []).map((r) => fromDbRow<JobRow>(r));
  },
};
