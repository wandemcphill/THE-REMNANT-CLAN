import { createServiceRoleClient } from "@/lib/automation-auth";
import type { RulesetId } from "@/lib/games/ludo/types";
import {
  DuplicateKeyError,
  SeatConflictError,
  type CommitInput,
  type CommitResult,
  type DirectoryUser,
  type HistoryRecord,
  type LedgerRef,
  type LudoSettings,
  type LudoStore,
  type MatchListFilter,
  type MatchPlayerRecord,
  type MatchRecord,
  type OwnershipRecord,
  type PurchaseRecord,
  type QueueTicket,
  type RoomInviteRecord,
  type RoomRecord,
  type RoomSeatRecord,
  type RoomStatus,
  type StatsRecord,
  type Suspension,
  type ThemeRecord,
  type TournamentEntryRecord,
  type TournamentRecord,
  type TournamentStatus,
  type TournamentTableRecord,
} from "./types";

type Row = Record<string, unknown>;
type DbError = { message: string; code?: string } | null;

function client() {
  const c = createServiceRoleClient();
  if (!c) throw new Error("Supabase service-role configuration is missing for Ludo.");
  return c;
}

/* ───────────── generic camelCase <-> snake_case mapping (top-level keys only; JSON values are opaque) ───────────── */

const NUMERIC_KEYS = new Set(["fee_trc", "price_trc", "rental_price_trc"]);
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function toRow(obj: object): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(obj as Row)) {
    if (v === undefined) continue;
    if (k.endsWith("AtMs")) out[snake(k.slice(0, -2))] = v === null ? null : new Date(v as number).toISOString();
    else out[snake(k)] = v;
  }
  return out;
}

function fromRow<T>(row: Row): T {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.endsWith("_at")) out[`${camel(k)}Ms`] = typeof v === "string" ? Date.parse(v) : null;
    else if (NUMERIC_KEYS.has(k)) out[camel(k)] = v === null || v === undefined ? null : Number(v);
    else out[camel(k)] = v;
  }
  return out as T;
}

const rows = <T>(data: unknown): T[] => ((data ?? []) as Row[]).map((r) => fromRow<T>(r));

function check<T>(res: { data: T; error: DbError }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const isUnique = (e: DbError) => Boolean(e && (e.code === "23505" || /duplicate key|unique/i.test(e.message)));
const iso = (ms: number) => new Date(ms).toISOString();
const SAFE_IDENT = /^[A-Za-z0-9_.-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function matchFromRow(r: Row): MatchRecord {
  return fromRow<MatchRecord>(r);
}

async function updateOne(table: string, filter: Record<string, unknown>, patch: Row): Promise<void> {
  let q = client().from(table).update(patch);
  for (const [k, v] of Object.entries(filter)) q = q.eq(k, v as string);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

async function claimStatus(table: string, id: string, from: string, to: string): Promise<boolean> {
  const { data, error } = await client().from(table).update({ status: to }).eq("id", id).eq("status", from).select("id");
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length === 1;
}

export const supabaseLudoStore: LudoStore = {
  /* settings ------------------------------------------------------------------ */
  async getSettings() {
    const data = check(await client().from("trc_ludo_settings").select("*").eq("id", 1).single());
    const { id: _id, ...rest } = fromRow<LudoSettings & { id?: number }>(data as Row);
    void _id;
    return rest as LudoSettings;
  },
  async updateSettings(patch, updatedBy) {
    const row = toRow(patch);
    delete row.id;
    delete row.updated_at;
    row.updated_by = updatedBy;
    check(await client().from("trc_ludo_settings").update(row).eq("id", 1).select("id").single());
    return supabaseLudoStore.getSettings();
  },
  async listSettingsAudit(limit) {
    const data = check(await client().from("trc_ludo_settings_audit").select("*").order("id", { ascending: false }).limit(limit));
    return ((data ?? []) as Row[]).map((r) => ({
      id: r.id as number,
      changedBy: (r.changed_by as string | null) ?? null,
      changedAtMs: Date.parse(r.changed_at as string),
      before: r.before_state,
      after: r.after_state,
    }));
  },

  /* identity ------------------------------------------------------------------ */
  async resolveUsers(identifiers) {
    const found = new Map<string, DirectoryUser>();
    const c = client();
    const toUser = (r: Row): DirectoryUser => ({
      id: r.id as string,
      username: (r.username as string) ?? "",
      displayName: (r.display_name as string) || (r.username as string) || "Player",
      avatarUrl: r.profile_photo_flagged === true ? null : (typeof r.avatar_url === "string" && r.avatar_url.startsWith("https://") ? r.avatar_url : null),
    });
    const uuids = identifiers.filter((i) => UUID.test(i)).map((i) => i.toLowerCase());
    if (uuids.length) {
      const data = check(await c.from("profiles").select("id, username, display_name, avatar_url, profile_photo_flagged").in("id", uuids));
      for (const r of (data ?? []) as Row[]) found.set(r.id as string, toUser(r));
    }
    for (const ident of identifiers) {
      if (UUID.test(ident) || !SAFE_IDENT.test(ident)) continue;
      const escaped = ident.replace(/[\\%_]/g, "\\$&");
      const data = check(await c.from("profiles").select("id, username, display_name, avatar_url, profile_photo_flagged").ilike("username", escaped).limit(1));
      const r = ((data ?? []) as Row[])[0];
      if (r) found.set(r.id as string, toUser(r));
    }
    return [...found.values()];
  },
  async getUser(id) {
    const data = check(await client().from("profiles").select("id, username, display_name, avatar_url, profile_photo_flagged").eq("id", id).maybeSingle());
    const r = data as Row | null;
    return r
      ? {
          id: r.id as string,
          username: (r.username as string) ?? "",
          displayName: (r.display_name as string) || (r.username as string) || "Player",
          avatarUrl: r.profile_photo_flagged === true ? null : (typeof r.avatar_url === "string" && r.avatar_url.startsWith("https://") ? r.avatar_url : null),
        }
      : null;
  },
  async getSuspension(userId) {
    const data = check(await client().from("trc_ludo_suspensions").select("*").eq("user_id", userId).maybeSingle());
    if (!data) return null;
    const s = fromRow<Suspension>(data as Row);
    if (s.untilAtMs !== null && s.untilAtMs <= Date.now()) return null;
    return s;
  },
  async setSuspension(s) {
    check(await client().from("trc_ludo_suspensions").upsert(toRow(s), { onConflict: "user_id" }));
  },
  async clearSuspension(userId) {
    check(await client().from("trc_ludo_suspensions").delete().eq("user_id", userId));
  },

  /* matches ------------------------------------------------------------------- */
  async insertMatch(match, players) {
    const c = client();
    const { error } = await c.from("trc_ludo_matches").insert(toRow(match));
    if (error) throw new Error(error.message);
    const res = await c.from("trc_ludo_match_players").insert(players.map((p) => toRow(p)));
    if (res.error) {
      await c.from("trc_ludo_matches").delete().eq("id", match.id);
      throw new Error(res.error.message);
    }
  },
  async getMatch(id) {
    const data = check(await client().from("trc_ludo_matches").select("*").eq("id", id).maybeSingle());
    return data ? matchFromRow(data as Row) : null;
  },
  async getPlayers(matchId) {
    const data = check(await client().from("trc_ludo_match_players").select("*").eq("match_id", matchId).order("seat"));
    return rows<MatchPlayerRecord>(data);
  },
  async updatePlayer(matchId, seat, patch) {
    await updateOne("trc_ludo_match_players", { match_id: matchId, seat }, toRow(patch));
  },
  async commitMatch(input: CommitInput): Promise<CommitResult> {
    const patch: Row = {};
    if (input.turnDeadlineAtMs !== null) patch.turn_deadline_at = iso(input.turnDeadlineAtMs);
    if (input.winnerUserId) patch.winner_user_id = input.winnerUserId;
    if (input.winnerColor !== undefined && input.winnerColor !== null) patch.winner_color = input.winnerColor;
    if (input.result) patch.result = input.result;
    const { data, error } = await client().rpc("trc_ludo_commit_match", {
      p_match_id: input.matchId,
      p_expected_version: input.expectedVersion,
      p_new_state: input.state,
      p_status: input.status,
      p_events: input.events.map((e) => ({
        seq: e.seq,
        type: e.type,
        actor_user_id: e.actorUserId ?? "",
        client_action_id: e.clientActionId ?? "",
        payload: e.payload ?? {},
      })),
      p_patch: patch,
    });
    if (error) throw new Error(error.message);
    const r = data as { ok: boolean; version?: number; reason?: string };
    if (r.ok) return { ok: true, version: r.version as number };
    return { ok: false, reason: r.reason as "version_conflict" | "duplicate_action" | "not_found" | "terminal" };
  },
  async listMatches(f: MatchListFilter) {
    const c = client();
    let q = c.from("trc_ludo_matches").select("*");
    if (f.status) q = Array.isArray(f.status) ? q.in("status", f.status) : q.eq("status", f.status);
    if (f.roomId) q = q.eq("room_id", f.roomId);
    if (f.tournamentId) q = q.eq("tournament_id", f.tournamentId);
    if (f.kind) q = q.eq("kind", f.kind);
    if (f.userId) {
      const mine = check(await c.from("trc_ludo_match_players").select("match_id").eq("user_id", f.userId).limit(500));
      const ids = ((mine ?? []) as Row[]).map((r) => r.match_id as string);
      if (ids.length === 0) return [];
      q = q.in("id", ids);
    }
    const data = check(await q.order("updated_at", { ascending: false }).limit(f.limit ?? 50));
    return ((data ?? []) as Row[]).map(matchFromRow);
  },
  async listDueMatches(nowMs, limit) {
    const data = check(
      await client().from("trc_ludo_matches").select("*").eq("status", "live").lte("turn_deadline_at", iso(nowMs)).limit(limit)
    );
    return ((data ?? []) as Row[]).map(matchFromRow);
  },
  async findActiveMatchForUser(userId) {
    const c = client();
    const mine = check(await c.from("trc_ludo_match_players").select("match_id").eq("user_id", userId).eq("forfeited", false).limit(200));
    const ids = ((mine ?? []) as Row[]).map((r) => r.match_id as string);
    if (ids.length === 0) return null;
    const data = check(await c.from("trc_ludo_matches").select("*").in("id", ids).in("status", ["waiting", "live"]).limit(1));
    const r = ((data ?? []) as Row[])[0];
    return r ? matchFromRow(r) : null;
  },
  async listEvents(matchId) {
    const data = check(
      await client().from("trc_ludo_match_events").select("seq, type, actor_user_id, payload, created_at").eq("match_id", matchId).order("seq")
    );
    return ((data ?? []) as Row[]).map((r) => ({
      seq: r.seq as number,
      type: r.type as string,
      actorUserId: (r.actor_user_id as string | null) ?? null,
      payload: (r.payload as Record<string, unknown>) ?? {},
      createdAtMs: Date.parse(r.created_at as string),
    }));
  },

  /* queue --------------------------------------------------------------------- */
  async insertTicket(t) {
    const c = client();
    const { data, error } = await c.from("trc_ludo_queue_tickets").insert(toRow(t)).select("*").single();
    if (!error) return { ticket: fromRow<QueueTicket>(data as Row), inserted: true };
    if (!isUnique(error)) throw new Error(error.message);
    const existing = await supabaseLudoStore.getActiveTicket(t.userId);
    if (!existing) throw new Error(error.message);
    return { ticket: existing, inserted: false };
  },
  async getActiveTicket(userId) {
    const data = check(await client().from("trc_ludo_queue_tickets").select("*").eq("user_id", userId).eq("status", "queued").maybeSingle());
    return data ? fromRow<QueueTicket>(data as Row) : null;
  },
  async getTicket(id) {
    const data = check(await client().from("trc_ludo_queue_tickets").select("*").eq("id", id).maybeSingle());
    return data ? fromRow<QueueTicket>(data as Row) : null;
  },
  async updateTicket(id, patch) {
    await updateOne("trc_ludo_queue_tickets", { id }, toRow(patch));
  },
  async expireTickets(nowMs) {
    const { data, error } = await client()
      .from("trc_ludo_queue_tickets")
      .update({ status: "expired" })
      .eq("status", "queued")
      .lte("expires_at", iso(nowMs))
      .select("id");
    if (error) throw new Error(error.message);
    return (data ?? []).length;
  },
  async claimQueue(rulesetId: RulesetId, version, count, matchId) {
    const { data, error } = await client().rpc("trc_ludo_claim_queue", {
      p_ruleset: rulesetId,
      p_version: version,
      p_count: count,
      p_match_id: matchId,
    });
    if (error) throw new Error(error.message);
    return ((data ?? []) as string[]).slice();
  },
  async countQueue() {
    const data = check(
      await client().from("trc_ludo_queue_tickets").select("ruleset_id, ruleset_version, player_count").eq("status", "queued").limit(2000)
    );
    const buckets = new Map<string, { rulesetId: string; rulesetVersion: string; playerCount: number; queued: number }>();
    for (const r of (data ?? []) as Row[]) {
      const k = `${r.ruleset_id}|${r.ruleset_version}|${r.player_count}`;
      const b = buckets.get(k) ?? {
        rulesetId: r.ruleset_id as string,
        rulesetVersion: r.ruleset_version as string,
        playerCount: r.player_count as number,
        queued: 0,
      };
      b.queued += 1;
      buckets.set(k, b);
    }
    return [...buckets.values()];
  },

  /* rooms --------------------------------------------------------------------- */
  async insertRoom(r) {
    const { error } = await client().from("trc_ludo_rooms").insert(toRow(r));
    if (error) {
      if (isUnique(error)) throw new DuplicateKeyError(error.message);
      throw new Error(error.message);
    }
  },
  async getRoom(id) {
    const data = check(await client().from("trc_ludo_rooms").select("*").eq("id", id).maybeSingle());
    return data ? fromRow<RoomRecord>(data as Row) : null;
  },
  async getRoomByCode(code) {
    const data = check(await client().from("trc_ludo_rooms").select("*").eq("code", code).maybeSingle());
    return data ? fromRow<RoomRecord>(data as Row) : null;
  },
  async updateRoom(id, patch) {
    const data = check(await client().from("trc_ludo_rooms").update(toRow(patch)).eq("id", id).select("*").single());
    return fromRow<RoomRecord>(data as Row);
  },
  async claimRoomStatus(id, from: RoomStatus, to: RoomStatus) {
    return claimStatus("trc_ludo_rooms", id, from, to);
  },
  async listRooms(f) {
    const c = client();
    let q = c.from("trc_ludo_rooms").select("*");
    if (f.status) q = q.eq("status", f.status);
    if (f.expiredBeforeMs) q = q.lte("expires_at", iso(f.expiredBeforeMs));
    if (f.userId) {
      const seats = check(await c.from("trc_ludo_room_seats").select("room_id").eq("user_id", f.userId).is("left_at", null).limit(200));
      const ids = ((seats ?? []) as Row[]).map((r) => r.room_id as string);
      q = ids.length ? q.or(`host_user_id.eq.${f.userId},id.in.(${ids.join(",")})`) : q.eq("host_user_id", f.userId);
    }
    const data = check(await q.order("created_at", { ascending: false }).limit(f.limit ?? 50));
    return rows<RoomRecord>(data);
  },
  async listSeats(roomId) {
    const data = check(await client().from("trc_ludo_room_seats").select("*").eq("room_id", roomId).is("left_at", null).order("seat"));
    return rows<RoomSeatRecord>(data);
  },
  async getSeat(roomId, userId) {
    const data = check(await client().from("trc_ludo_room_seats").select("*").eq("room_id", roomId).eq("user_id", userId).maybeSingle());
    return data ? fromRow<RoomSeatRecord>(data as Row) : null;
  },
  async insertSeat(s) {
    const c = client();
    const { error } = await c.from("trc_ludo_room_seats").insert(toRow(s));
    if (!error) return;
    if (!isUnique(error)) throw new Error(error.message);
    const existing = await supabaseLudoStore.getSeat(s.roomId, s.userId);
    if (existing && existing.leftAtMs !== null) {
      // Re-joining after leaving: reuse the row.
      const res = await c
        .from("trc_ludo_room_seats")
        .update({ ...toRow(s), left_at: null })
        .eq("room_id", s.roomId)
        .eq("user_id", s.userId)
        .not("left_at", "is", null);
      if (!res.error) return;
      if (isUnique(res.error)) throw new SeatConflictError("seat taken");
      throw new Error(res.error.message);
    }
    throw new SeatConflictError("seat taken");
  },
  async updateSeat(roomId, userId, patch) {
    await updateOne("trc_ludo_room_seats", { room_id: roomId, user_id: userId }, toRow(patch));
  },
  async findActiveSeatForUser(userId) {
    const c = client();
    const seats = check(await c.from("trc_ludo_room_seats").select("*").eq("user_id", userId).is("left_at", null));
    for (const s of (seats ?? []) as Row[]) {
      const room = check(await c.from("trc_ludo_rooms").select("status").eq("id", s.room_id as string).maybeSingle()) as { status: string } | null;
      if (room && (room.status === "lobby" || room.status === "in_progress")) return fromRow<RoomSeatRecord>(s);
    }
    return null;
  },
  async upsertInvite(i) {
    const c = client();
    const existing = check(await c.from("trc_ludo_room_invites").select("*").eq("room_id", i.roomId).eq("invited_user_id", i.invitedUserId).maybeSingle());
    if (existing) {
      const r = existing as Row;
      const data = check(
        await c
          .from("trc_ludo_room_invites")
          .update({ status: i.status, invited_by: i.invitedBy, created_at: iso(i.createdAtMs), responded_at: null })
          .eq("id", r.id as string)
          .select("*")
          .single()
      );
      return fromRow<RoomInviteRecord>(data as Row);
    }
    const data = check(await c.from("trc_ludo_room_invites").insert(toRow(i)).select("*").single());
    return fromRow<RoomInviteRecord>(data as Row);
  },
  async getInvite(roomId, invitedUserId) {
    const data = check(
      await client().from("trc_ludo_room_invites").select("*").eq("room_id", roomId).eq("invited_user_id", invitedUserId).maybeSingle()
    );
    return data ? fromRow<RoomInviteRecord>(data as Row) : null;
  },
  async listInvites(roomId) {
    return rows<RoomInviteRecord>(check(await client().from("trc_ludo_room_invites").select("*").eq("room_id", roomId)));
  },
  async listInvitesForUser(userId) {
    return rows<RoomInviteRecord>(
      check(await client().from("trc_ludo_room_invites").select("*").eq("invited_user_id", userId).eq("status", "pending").limit(50))
    );
  },
  async updateInvite(id, patch) {
    await updateOne("trc_ludo_room_invites", { id }, toRow(patch));
  },

  /* tournaments --------------------------------------------------------------- */
  async insertTournament(t) {
    check(await client().from("trc_ludo_tournaments").insert(toRow(t)));
  },
  async getTournament(id) {
    const data = check(await client().from("trc_ludo_tournaments").select("*").eq("id", id).maybeSingle());
    return data ? fromRow<TournamentRecord>(data as Row) : null;
  },
  async updateTournament(id, patch) {
    const data = check(await client().from("trc_ludo_tournaments").update(toRow(patch)).eq("id", id).select("*").single());
    return fromRow<TournamentRecord>(data as Row);
  },
  async claimTournamentStatus(id, from: TournamentStatus, to: TournamentStatus) {
    return claimStatus("trc_ludo_tournaments", id, from, to);
  },
  async listTournaments(f) {
    const c = client();
    let q = c.from("trc_ludo_tournaments").select("*");
    if (f.status) q = q.eq("status", f.status);
    if (f.userId) {
      const mine = check(
        await c
          .from("trc_ludo_tournament_entries")
          .select("tournament_id")
          .eq("user_id", f.userId)
          .not("status", "in", "(declined,withdrawn)")
          .limit(200)
      );
      const ids = ((mine ?? []) as Row[]).map((r) => r.tournament_id as string);
      q = ids.length ? q.or(`organiser_user_id.eq.${f.userId},id.in.(${ids.join(",")})`) : q.eq("organiser_user_id", f.userId);
    }
    const data = check(await q.order("created_at", { ascending: false }).limit(f.limit ?? 50));
    return rows<TournamentRecord>(data);
  },
  async upsertEntry(e) {
    const { error } = await client().from("trc_ludo_tournament_entries").upsert(toRow(e), { onConflict: "tournament_id,user_id" });
    if (error) {
      if (isUnique(error)) throw new SeatConflictError(error.message);
      throw new Error(error.message);
    }
  },
  async getEntry(tournamentId, userId) {
    const data = check(
      await client().from("trc_ludo_tournament_entries").select("*").eq("tournament_id", tournamentId).eq("user_id", userId).maybeSingle()
    );
    return data ? fromRow<TournamentEntryRecord>(data as Row) : null;
  },
  async listEntries(tournamentId) {
    return rows<TournamentEntryRecord>(check(await client().from("trc_ludo_tournament_entries").select("*").eq("tournament_id", tournamentId)));
  },
  async listEntriesForUser(userId) {
    return rows<TournamentEntryRecord>(check(await client().from("trc_ludo_tournament_entries").select("*").eq("user_id", userId).limit(200)));
  },
  async updateEntry(tournamentId, userId, patch) {
    await updateOne("trc_ludo_tournament_entries", { tournament_id: tournamentId, user_id: userId }, toRow(patch));
  },
  async insertTables(tables) {
    const { error } = await client().from("trc_ludo_tournament_tables").insert(tables.map((t) => toRow(t)));
    if (error) {
      if (isUnique(error)) throw new DuplicateKeyError(error.message);
      throw new Error(error.message);
    }
  },
  async listTables(tournamentId) {
    const data = check(
      await client().from("trc_ludo_tournament_tables").select("*").eq("tournament_id", tournamentId).order("round_number").order("table_number")
    );
    return rows<TournamentTableRecord>(data);
  },
  async getTable(id) {
    const data = check(await client().from("trc_ludo_tournament_tables").select("*").eq("id", id).maybeSingle());
    return data ? fromRow<TournamentTableRecord>(data as Row) : null;
  },
  async getTableByMatch(matchId) {
    const data = check(await client().from("trc_ludo_tournament_tables").select("*").eq("match_id", matchId).maybeSingle());
    return data ? fromRow<TournamentTableRecord>(data as Row) : null;
  },
  async updateTable(id, patch) {
    await updateOne("trc_ludo_tournament_tables", { id }, toRow(patch));
  },
  async completeTableIfLive(id, patch) {
    const { data, error } = await client()
      .from("trc_ludo_tournament_tables")
      .update({ ...toRow(patch), status: "completed" })
      .eq("id", id)
      .eq("status", "live")
      .select("id");
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data.length === 1;
  },
  async populatePendingTable(id, patch) {
    const { data, error } = await client()
      .from("trc_ludo_tournament_tables")
      .update(toRow(patch))
      .eq("id", id)
      .eq("status", "pending")
      .select("id");
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data.length === 1;
  },
  async claimTableStatus(id, from, to) {
    return claimStatus("trc_ludo_tournament_tables", id, from, to);
  },

  /* ledger -------------------------------------------------------------------- */
  async insertRefIfAbsent(ref) {
    const c = client();
    const read = async () =>
      check(await c.from("trc_ludo_ledger_refs").select("*").eq("idempotency_key", ref.idempotencyKey).maybeSingle()) as Row | null;
    const existing = await read();
    if (existing) return { ref: refFromRow(existing), inserted: false };
    const { data, error } = await c
      .from("trc_ludo_ledger_refs")
      .insert({
        scope_type: ref.scopeType,
        scope_id: ref.scopeId,
        user_id: ref.userId,
        kind: ref.kind,
        amount_trc: ref.amountTrc,
        idempotency_key: ref.idempotencyKey,
        status: "pending",
        allocation: ref.allocation,
      })
      .select("*")
      .single();
    if (error) {
      const winner = await read(); // lost a race on the unique idempotency key
      if (winner) return { ref: refFromRow(winner), inserted: false };
      throw new Error(error.message);
    }
    return { ref: refFromRow(data as Row), inserted: true };
  },
  async markRefPosted(key, txnId) {
    await updateOne("trc_ludo_ledger_refs", { idempotency_key: key }, { status: "posted", txn_id: txnId, error: null, updated_at: new Date().toISOString() });
  },
  async markRefFailed(key, error) {
    const { error: e } = await client()
      .from("trc_ludo_ledger_refs")
      .update({ status: "failed", error: error.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("idempotency_key", key)
      .neq("status", "posted");
    if (e) throw new Error(e.message);
  },
  async listRefs(scopeType, scopeId) {
    const data = check(
      await client().from("trc_ludo_ledger_refs").select("*").eq("scope_type", scopeType).eq("scope_id", scopeId).order("created_at")
    );
    return ((data ?? []) as Row[]).map(refFromRow);
  },
  async listRecentRefs(limit) {
    const data = check(await client().from("trc_ludo_ledger_refs").select("*").order("created_at", { ascending: false }).limit(limit));
    return ((data ?? []) as Row[]).map(refFromRow);
  },

  /* themes -------------------------------------------------------------------- */
  async listThemes(activeOnly) {
    let q = client().from("trc_ludo_themes").select("*");
    if (activeOnly) q = q.eq("is_active", true);
    return rows<ThemeRecord>(check(await q.order("sort_order")));
  },
  async getTheme(id) {
    const data = check(await client().from("trc_ludo_themes").select("*").eq("id", id).maybeSingle());
    return data ? fromRow<ThemeRecord>(data as Row) : null;
  },
  async upsertTheme(t) {
    check(await client().from("trc_ludo_themes").upsert({ ...toRow(t), updated_at: new Date().toISOString() }, { onConflict: "id" }));
  },
  async listOwnership(userId) {
    return rows<OwnershipRecord>(check(await client().from("trc_ludo_theme_ownership").select("*").eq("user_id", userId)));
  },
  async upsertOwnership(o) {
    check(await client().from("trc_ludo_theme_ownership").upsert(toRow(o), { onConflict: "user_id,theme_id" }));
  },
  async deleteOwnership(userId, themeId) {
    check(await client().from("trc_ludo_theme_ownership").delete().eq("user_id", userId).eq("theme_id", themeId));
  },
  async insertPurchaseIfAbsent(p) {
    const c = client();
    const read = async () =>
      check(await c.from("trc_ludo_theme_purchases").select("*").eq("idempotency_key", p.idempotencyKey).maybeSingle()) as Row | null;
    const existing = await read();
    if (existing) return { purchase: purchaseFromRow(existing), inserted: false };
    const { data, error } = await c.from("trc_ludo_theme_purchases").insert(toRow(p)).select("*").single();
    if (error) {
      const winner = await read();
      if (winner) return { purchase: purchaseFromRow(winner), inserted: false };
      throw new Error(error.message);
    }
    return { purchase: purchaseFromRow(data as Row), inserted: true };
  },
  async updatePurchase(id, patch) {
    await updateOne("trc_ludo_theme_purchases", { id }, toRow(patch));
  },
  async listPurchases(f) {
    let q = client().from("trc_ludo_theme_purchases").select("*");
    if (f.userId) q = q.eq("user_id", f.userId);
    return ((check(await q.order("created_at", { ascending: false }).limit(f.limit ?? 100)) ?? []) as Row[]).map(purchaseFromRow);
  },
  async getEquipped(userId) {
    const data = check(await client().from("trc_ludo_equipped").select("slots").eq("user_id", userId).maybeSingle());
    return ((data as { slots?: Record<string, string> } | null)?.slots ?? {}) as Record<string, string>;
  },
  async setEquipped(userId, slots) {
    check(await client().from("trc_ludo_equipped").upsert({ user_id: userId, slots, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
  },

  /* stats --------------------------------------------------------------------- */
  async bumpStats(i) {
    const { error } = await client().rpc("trc_ludo_bump_stats", {
      p_user: i.userId,
      p_ruleset: i.rulesetId,
      p_won: i.won,
      p_forfeit: i.forfeit,
      p_captures: i.captures,
      p_tokens_home: i.tokensHome,
    });
    if (error) throw new Error(error.message);
  },
  async bumpTournamentStats(userId, won) {
    const { error } = await client().rpc("trc_ludo_bump_tournament_stats", { p_user: userId, p_won: won });
    if (error) throw new Error(error.message);
  },
  async getStats(userId) {
    const data = check(await client().from("trc_ludo_player_stats").select("*").eq("user_id", userId).maybeSingle());
    if (data) return fromRow<StatsRecord>(data as Row);
    return {
      userId, gamesPlayed: 0, wins: 0, losses: 0, forfeits: 0, classicPlayed: 0, classicWins: 0,
      naijaPlayed: 0, naijaWins: 0, captures: 0, tokensHome: 0, tournamentsPlayed: 0, tournamentsWon: 0,
    };
  },
  async insertHistoryIfAbsent(h: HistoryRecord) {
    const { error } = await client().from("trc_ludo_match_history").insert(toRow(h));
    if (!error) return true;
    if (isUnique(error)) return false;
    throw new Error(error.message);
  },
  async listHistory(userId, limit) {
    const data = check(
      await client().from("trc_ludo_match_history").select("*").eq("user_id", userId).order("finished_at", { ascending: false }).limit(limit)
    );
    return rows<HistoryRecord>(data);
  },
};

function refFromRow(r: Row): LedgerRef {
  return {
    scopeType: r.scope_type as LedgerRef["scopeType"],
    scopeId: r.scope_id as string,
    userId: (r.user_id as string | null) ?? null,
    kind: r.kind as LedgerRef["kind"],
    amountTrc: String(r.amount_trc).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""),
    idempotencyKey: r.idempotency_key as string,
    status: r.status as LedgerRef["status"],
    txnId: (r.txn_id as string | null) ?? null,
    allocation: (r.allocation as Record<string, string> | null) ?? null,
    error: (r.error as string | null) ?? null,
    createdAtMs: typeof r.created_at === "string" ? Date.parse(r.created_at) : undefined,
  };
}

function purchaseFromRow(r: Row): PurchaseRecord {
  const p = fromRow<PurchaseRecord & { priceTrc: number }>(r);
  return { ...p, priceTrc: Number(r.price_trc) };
}
