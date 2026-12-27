import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";
import type { TrcCoinPostTransactionInput } from "@/lib/finance/types";
import type {
  BoardTournamentEntryRow,
  BoardTournamentMatchRow,
  BoardTournamentRow,
  DisputeRow,
  EntryRow,
  EventRow,
  GameId,
  GameSettings,
  HistoryRow,
  InviteRow,
  LedgerRefRow,
  MatchRow,
  PlayerRow,
  ProfileCard,
  RoomFilters,
  RoomRow,
  SeatRow,
  SocialRow,
  SpectatorRow,
  StatsRow,
  SuspensionRow,
  TicketRow,
} from "./model";
import { defaultSettings } from "./model";
import { StoreConflictError, type BoardStore, type CoinPoster, type CommitResult } from "./memory-store";

const toSnake = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const toCamel = (key: string) => key.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());

const STRING_COLS = new Set([
  "code",
  "accessCode",
  "name",
  "roomName",
  "body",
  "note",
  "resolutionNote",
  "reason",
  "displayName",
  "senderName",
  "suspiciousFlag",
]);

function toDb(row: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) continue;
    out[toSnake(key)] = typeof value === "number" && key.endsWith("At") ? new Date(value).toISOString() : value;
  }
  return out;
}

function fromDb<T>(raw: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const camel = toCamel(key);
    if (camel.endsWith("At") && typeof value === "string") out[camel] = Date.parse(value);
    else if (typeof value === "string" && /^-?\d+$/.test(value) && !STRING_COLS.has(camel)) out[camel] = Number(value);
    else out[camel] = value;
  }
  return out as T;
}

function db() {
  const client = createServiceRoleClient();
  if (!client) throw new TrcFinanceError("SUPABASE_SERVICE_ROLE_KEY is not configured");
  return client;
}

const conflict = (error: { code?: string } | null) => error?.code === "23505";
const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export const supabaseBoardPoster: CoinPoster = {
  async post(input: TrcCoinPostTransactionInput) {
    const { data, error } = await db().rpc("trc_board_post", { p_payload: input });
    if (error) {
      const message = error.message ?? "ledger error";
      const definitive = /insufficient|not permitted|balance|required/i.test(message);
      return { ok: false as const, definitive, message };
    }
    const row = data as { transaction_id?: string; replayed?: boolean };
    return { ok: true as const, id: row.transaction_id ?? "posted", replayed: Boolean(row.replayed) };
  },
};

export class SupabaseBoardStore implements BoardStore {
  poster: CoinPoster | null;

  constructor(poster: CoinPoster | null = supabaseBoardPoster) {
    this.poster = poster;
  }

  async walletBalance(userId: string): Promise<number> {
    if (!isUuid(userId)) return 0;
    const { data: acc } = await db()
      .from("trc_coin_accounts")
      .select("id")
      .eq("code", `user:${userId}:trc_coin`)
      .maybeSingle();
    const accountId = (acc as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: proj } = await db()
      .from("trc_coin_balance_projections")
      .select("balance")
      .eq("account_id", accountId)
      .maybeSingle();
    const raw = Number((proj as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
  }

  async dailyBonusWalletBalance(userId: string): Promise<number> {
    if (!isUuid(userId)) return 0;
    const { data: account } = await db().from("trc_coin_accounts").select("id")
      .eq("code", `user:${userId}:trc_coin:daily_bonus`).maybeSingle();
    const accountId = (account as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: projection } = await db().from("trc_coin_balance_projections").select("balance")
      .eq("account_id", accountId).maybeSingle();
    const balance = Number((projection as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(balance) ? Math.max(0, Math.floor(balance)) : 0;
  }

  async referralWalletBalance(userId: string): Promise<number> {
    if (!isUuid(userId)) return 0;
    const { data: account } = await db().from("trc_coin_accounts").select("id")
      .eq("code", `user:${userId}:trc_coin:referral`).maybeSingle();
    const accountId = (account as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: projection } = await db().from("trc_coin_balance_projections").select("balance")
      .eq("account_id", accountId).maybeSingle();
    const balance = Number((projection as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(balance) ? Math.max(0, Math.floor(balance)) : 0;
  }

  async profile(userId: string): Promise<ProfileCard> {
    if (!isUuid(userId)) {
      return { userId, username: "guest", displayName: "Guest", avatarUrl: null, rating: 1500 };
    }
    const { data } = await db().from("profiles").select("display_name, username, avatar_url").eq("id", userId).maybeSingle();
    const row = data as { display_name?: string | null; username?: string | null; avatar_url?: string | null } | null;
    return {
      userId,
      username: row?.username ?? `member_${userId.slice(0, 6)}`,
      displayName: row?.display_name || (row?.username ? `@${row.username}` : "Player"),
      avatarUrl: row?.avatar_url ?? null,
      rating: 1500,
    };
  }

  async findUserByHandle(handleOrId: string): Promise<ProfileCard | null> {
    const clean = handleOrId.trim().replace(/^@/, "");
    if (!clean) return null;
    if (isUuid(clean)) {
      const { data } = await db().from("profiles").select("id, display_name, username, avatar_url").eq("id", clean).maybeSingle();
      if (!data) return null;
      const row = data as { id: string; display_name?: string | null; username?: string | null; avatar_url?: string | null };
      return {
        userId: row.id,
        username: row.username ?? `member_${row.id.slice(0, 6)}`,
        displayName: row.display_name || (row.username ? `@${row.username}` : "Player"),
        avatarUrl: row.avatar_url ?? null,
        rating: 1500,
      };
    }
    if (!/^[A-Za-z0-9_.-]{2,40}$/.test(clean)) return null;
    const { data } = await db().from("profiles").select("id, display_name, username, avatar_url").ilike("username", clean).maybeSingle();
    if (!data) return null;
    const row = data as { id: string; display_name?: string | null; username?: string | null; avatar_url?: string | null };
    return {
      userId: row.id,
      username: row.username ?? clean,
      displayName: row.display_name || `@${row.username ?? clean}`,
      avatarUrl: row.avatar_url ?? null,
      rating: 1500,
    };
  }

  async friendIds(userId: string): Promise<string[]> {
    if (!isUuid(userId)) return [];
    const mine = await db().from("trc_page_follows").select("target_id").eq("follower_user_id", userId).eq("target_type", "member").limit(500);
    const targets = ((mine.data ?? []) as Array<{ target_id: string }>).map((row) => row.target_id);
    if (targets.length === 0) return [];
    const back = await db().from("trc_page_follows").select("follower_user_id").eq("target_type", "member").eq("target_id", userId).in("follower_user_id", targets);
    return ((back.data ?? []) as Array<{ follower_user_id: string }>).map((row) => row.follower_user_id);
  }

  async settings(game: GameId): Promise<GameSettings> {
    const { data } = await db().from("trc_board_settings").select("*").eq("game", game).maybeSingle();
    if (!data) return defaultSettings(game);
    return fromDb<GameSettings>(data as Record<string, unknown>);
  }

  async saveSettings(row: GameSettings): Promise<void> {
    const { error } = await db().from("trc_board_settings").upsert(toDb(row));
    if (error) throw new TrcFinanceError(error.message);
  }

  async insertRoom(room: RoomRow): Promise<void> {
    const { error } = await db().from("trc_board_rooms").insert(toDb(room));
    if (error) throw new TrcFinanceError(error.message);
  }

  async room(id: string): Promise<RoomRow | null> {
    if (isUuid(id)) {
      const byId = await db().from("trc_board_rooms").select("*").eq("id", id).maybeSingle();
      if (byId.data) return fromDb(byId.data as Record<string, unknown>);
    }
    const byCode = await db().from("trc_board_rooms").select("*").eq("code", id.toUpperCase()).maybeSingle();
    return byCode.data ? fromDb(byCode.data as Record<string, unknown>) : null;
  }

  async roomByCode(code: string): Promise<RoomRow | null> {
    const { data } = await db().from("trc_board_rooms").select("*").eq("code", code.toUpperCase()).maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async saveRoom(room: RoomRow): Promise<void> {
    const { error } = await db().from("trc_board_rooms").upsert(toDb(room));
    if (error) throw new TrcFinanceError(error.message);
  }

  async listRooms(filters: RoomFilters): Promise<RoomRow[]> {
    const wantedStatus = filters.status ?? "open";
    let query = db().from("trc_board_rooms").select("*").order("created_at", { ascending: false }).limit(100);
    if (wantedStatus === "open") query = query.eq("status", "open");
    else if (wantedStatus === "in_progress") query = query.eq("status", "in_progress");
    else query = query.in("status", ["open", "in_progress"]);
    if (filters.visibility && filters.visibility !== "all") query = query.eq("visibility", filters.visibility);
    if (filters.game) query = query.eq("game", filters.game);
    if (filters.ruleset) query = query.eq("ruleset", filters.ruleset);
    if (filters.playerCount) query = query.eq("max_players", filters.playerCount);
    if (filters.free) query = query.eq("entry_fee", 0);
    if (filters.wagered) query = query.gt("entry_fee", 0);
    if (filters.minBuyIn != null) query = query.gte("entry_fee", filters.minBuyIn);
    if (filters.maxBuyIn != null) query = query.lte("entry_fee", filters.maxBuyIn);
    if (filters.entry != null) query = query.eq("entry_fee", filters.entry);
    if (filters.spectators != null) query = query.eq("allow_spectators", filters.spectators);
    const { data, error } = await query;
    if (error) throw new TrcFinanceError(error.message);

    let invitedRoomIds = new Set<string>();
    if (filters.mineUserId && isUuid(filters.mineUserId)) {
      const invRes = await db()
        .from("trc_board_room_invites")
        .select("room_id")
        .eq("user_id", filters.mineUserId)
        .neq("status", "declined");
      invitedRoomIds = new Set(((invRes.data ?? []) as Array<{ room_id: string }>).map((r) => r.room_id));
    }

    const rooms = ((data ?? []) as Array<Record<string, unknown>>)
      .map((row) => fromDb<RoomRow>(row))
      .filter(
        (room) =>
          room.visibility === "public" ||
          filters.visibility === "private" ||
          filters.mineUserId === room.hostId ||
          invitedRoomIds.has(room.id),
      )
      .filter((room) => !filters.q || room.name.toLowerCase().includes(filters.q.toLowerCase()))
      .filter(
        (room) =>
          filters.rating == null ||
          ((room.ratingMin == null || filters.rating >= room.ratingMin) &&
            (room.ratingMax == null || filters.rating <= room.ratingMax)),
      );
    if (!filters.available) return rooms;
    const open: RoomRow[] = [];
    for (const room of rooms) {
      if (room.status !== "open") continue;
      const seated = await this.seats(room.id);
      if (seated.length < room.maxPlayers) open.push(room);
    }
    return open;
  }

  async expiredOpenRooms(now: number): Promise<RoomRow[]> {
    const { data } = await db()
      .from("trc_board_rooms")
      .select("*")
      .in("status", ["open", "forming"])
      .lte("expires_at", new Date(now).toISOString())
      .limit(100);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async seats(roomId: string): Promise<SeatRow[]> {
    const { data } = await db().from("trc_board_room_seats").select("*").eq("room_id", roomId).is("left_at", null).order("seat");
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async takeSeat(seat: SeatRow): Promise<{ ok: true; seat: number } | { ok: false; reason: "full" | "seated" | "closed" }> {
    const { data, error } = await db().rpc("trc_board_take_room_seat", {
      p_room_id: seat.roomId,
      p_user_id: seat.userId,
      p_entry_id: seat.entryId,
      p_display_name: seat.displayName,
      p_rating: seat.rating,
      p_token_hash: seat.tokenHash,
    });
    if (error) return { ok: false, reason: "closed" };
    return data as { ok: true; seat: number } | { ok: false; reason: "full" | "seated" | "closed" };
  }

  async saveSeat(seat: SeatRow): Promise<void> {
    await db().from("trc_board_room_seats").upsert(toDb(seat));
  }

  async invite(roomId: string, userId: string): Promise<InviteRow | null> {
    const { data } = await db().from("trc_board_room_invites").select("*").eq("room_id", roomId).eq("user_id", userId).maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async invitesForUser(userId: string): Promise<InviteRow[]> {
    if (!isUuid(userId)) return [];
    const { data } = await db()
      .from("trc_board_room_invites")
      .select("*")
      .eq("user_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async saveInvite(row: InviteRow): Promise<void> {
    await db().from("trc_board_room_invites").upsert(toDb(row));
  }

  async match(id: string): Promise<MatchRow | null> {
    if (!isUuid(id)) return null;
    const { data } = await db().from("trc_board_matches").select("*").eq("id", id).maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async insertMatch(row: MatchRow): Promise<void> {
    const { error } = await db().from("trc_board_matches").upsert(toDb(row));
    if (error) throw new TrcFinanceError(error.message);
  }

  async commitMatch(
    id: string,
    expectedVersion: number,
    next: MatchRow,
    event: EventRow | null,
  ): Promise<CommitResult | { ok: false; reason: "version_conflict" | "duplicate_action" | "not_found" | "terminal" }> {
    const { data, error } = await db().rpc("trc_board_commit_match", {
      p_id: id,
      p_expected: expectedVersion,
      p_row: next,
      p_event: event,
    });
    if (error) throw new TrcFinanceError(error.message);
    return data as CommitResult | { ok: false; reason: "version_conflict" | "duplicate_action" | "not_found" | "terminal" };
  }

  async players(matchId: string): Promise<PlayerRow[]> {
    const { data } = await db().from("trc_board_match_players").select("*").eq("match_id", matchId).order("seat");
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async insertPlayers(rows: PlayerRow[]): Promise<void> {
    if (rows.length === 0) return;
    await db().from("trc_board_match_players").insert(rows.map((row) => toDb(row)));
  }

  async savePlayer(row: PlayerRow): Promise<void> {
    await db().from("trc_board_match_players").upsert(toDb(row));
  }

  async spectators(matchId: string): Promise<SpectatorRow[]> {
    const { data } = await db().from("trc_board_spectators").select("*").eq("match_id", matchId);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async joinSpectator(row: SpectatorRow): Promise<void> {
    if (!isUuid(row.userId)) return;
    await db().from("trc_board_spectators").upsert(toDb(row));
  }

  async insertEntry(row: EntryRow): Promise<EntryRow> {
    const { error } = await db().from("trc_board_entries").insert(toDb(row));
    if (conflict(error)) throw new StoreConflictError();
    if (error) throw new TrcFinanceError(error.message);
    return row;
  }

  async entryById(id: string): Promise<EntryRow | null> {
    const { data } = await db().from("trc_board_entries").select("*").eq("id", id).maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async openEntry(userId: string, sourceType: EntryRow["sourceType"], sourceId: string): Promise<EntryRow | null> {
    const { data } = await db()
      .from("trc_board_entries")
      .select("*")
      .eq("user_id", userId)
      .eq("source_type", sourceType)
      .eq("source_id", sourceId)
      .in("status", ["pending", "held", "free", "in_match"])
      .maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async entriesForSource(sourceType: EntryRow["sourceType"], sourceId: string): Promise<EntryRow[]> {
    const { data } = await db().from("trc_board_entries").select("*").eq("source_type", sourceType).eq("source_id", sourceId);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async entriesForMatch(matchId: string): Promise<EntryRow[]> {
    const { data } = await db().from("trc_board_entries").select("*").eq("match_id", matchId);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async heldEntries(): Promise<EntryRow[]> {
    const { data } = await db().from("trc_board_entries").select("*").in("status", ["held", "in_match"]);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async saveEntry(row: EntryRow): Promise<void> {
    await db().from("trc_board_entries").upsert(toDb(row));
  }

  async putLedger(row: LedgerRefRow): Promise<{ row: LedgerRefRow; inserted: boolean }> {
    const existing = await db().from("trc_board_ledger_refs").select("*").eq("idempotency_key", row.idempotencyKey).maybeSingle();
    if (existing.data) {
      const current = fromDb<LedgerRefRow>(existing.data as Record<string, unknown>);
      if (row.status !== "pending" && current.status !== "posted") {
        await db().from("trc_board_ledger_refs").update({ status: row.status, txn_id: row.txnId }).eq("idempotency_key", row.idempotencyKey);
        return { row: { ...current, status: row.status, txnId: row.txnId }, inserted: false };
      }
      return { row: current, inserted: false };
    }
    await db().from("trc_board_ledger_refs").insert(toDb(row));
    return { row, inserted: true };
  }

  async ledgerForMatch(matchId: string): Promise<LedgerRefRow[]> {
    const { data } = await db().from("trc_board_ledger_refs").select("*").eq("scope_id", matchId).eq("scope_type", "match");
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async recentLedgerRefs(limit = 50): Promise<LedgerRefRow[]> {
    const { data } = await db().from("trc_board_ledger_refs").select("*").order("created_at", { ascending: false }).limit(limit);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async insertTicket(row: TicketRow): Promise<void> {
    const { error } = await db().from("trc_board_queue_tickets").insert(toDb(row));
    if (conflict(error)) throw new StoreConflictError();
    if (error) throw new TrcFinanceError(error.message);
  }

  async ticketById(id: string): Promise<TicketRow | null> {
    if (!isUuid(id)) return null;
    const { data } = await db().from("trc_board_queue_tickets").select("*").eq("id", id).maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async activeTicket(userId: string): Promise<TicketRow | null> {
    if (!isUuid(userId)) return null;
    const { data } = await db().from("trc_board_queue_tickets").select("*").eq("user_id", userId).eq("status", "queued").maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async cancelQueuedTicket(ticketId: string, userId: string): Promise<TicketRow | null> {
    if (!isUuid(ticketId) || !isUuid(userId)) return null;
    const { data, error } = await db()
      .from("trc_board_queue_tickets")
      .update({ status: "cancelled" })
      .eq("id", ticketId)
      .eq("user_id", userId)
      .eq("status", "queued")
      .select("*")
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async queuedInBucket(bucketKey: string): Promise<TicketRow[]> {
    const { data } = await db().from("trc_board_queue_tickets").select("*").eq("bucket_key", bucketKey).eq("status", "queued").order("enqueued_at");
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async claimQueue(bucketKey: string, count: number, matchId: string): Promise<TicketRow[]> {
    const { data, error } = await db().rpc("trc_board_claim_queue", {
      p_bucket: bucketKey,
      p_count: count,
      p_match_id: matchId,
    });
    if (error) throw new TrcFinanceError(error.message);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async expiredQueueTickets(now: number): Promise<TicketRow[]> {
    const { data } = await db()
      .from("trc_board_queue_tickets")
      .select("*")
      .eq("status", "queued")
      .lte("expires_at", new Date(now).toISOString())
      .limit(100);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async saveTicket(row: TicketRow): Promise<void> {
    await db().from("trc_board_queue_tickets").upsert(toDb(row));
  }

  async insertTournament(row: BoardTournamentRow): Promise<void> {
    const { error } = await db().from("trc_board_tournaments").insert(toDb(row));
    if (error) throw new TrcFinanceError(error.message);
  }

  async tournament(id: string): Promise<BoardTournamentRow | null> {
    if (!isUuid(id)) return null;
    const { data, error } = await db().from("trc_board_tournaments").select("*").eq("id", id).maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async listTournaments(): Promise<BoardTournamentRow[]> {
    const { data, error } = await db()
      .from("trc_board_tournaments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new TrcFinanceError(error.message);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async saveTournament(row: BoardTournamentRow): Promise<void> {
    const { error } = await db().from("trc_board_tournaments").upsert(toDb(row));
    if (error) throw new TrcFinanceError(error.message);
  }

  async claimTournamentStatus(
    id: string,
    from: BoardTournamentRow["status"],
    to: BoardTournamentRow["status"],
  ): Promise<boolean> {
    const { data, error } = await db()
      .from("trc_board_tournaments")
      .update({ status: to })
      .eq("id", id)
      .eq("status", from)
      .select("id")
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return Boolean(data);
  }

  async registerTournamentEntry(
    row: BoardTournamentEntryRow,
    accessCode?: string | null,
  ): Promise<{ ok: boolean; reason?: "closed" | "full" | "duplicate" | "code" }> {
    const { data, error } = await db().rpc("trc_board_register_tournament_entry", {
      p_tournament_id: row.tournamentId,
      p_user_id: row.userId,
      p_entry: toDb(row),
      p_access_code: accessCode ?? null,
    });
    if (error) throw new TrcFinanceError(error.message);
    return data as { ok: boolean; reason?: "closed" | "full" | "duplicate" | "code" };
  }

  async tournamentEntry(tournamentId: string, userId: string): Promise<BoardTournamentEntryRow | null> {
    if (!isUuid(tournamentId) || !isUuid(userId)) return null;
    const { data, error } = await db()
      .from("trc_board_tournament_entries")
      .select("*")
      .eq("tournament_id", tournamentId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async tournamentEntries(tournamentId: string): Promise<BoardTournamentEntryRow[]> {
    const { data, error } = await db()
      .from("trc_board_tournament_entries")
      .select("*")
      .eq("tournament_id", tournamentId)
      .order("seed");
    if (error) throw new TrcFinanceError(error.message);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async saveTournamentEntry(row: BoardTournamentEntryRow): Promise<void> {
    const { error } = await db().from("trc_board_tournament_entries").upsert(toDb(row));
    if (error) throw new TrcFinanceError(error.message);
  }

  async insertTournamentMatches(rows: BoardTournamentMatchRow[]): Promise<void> {
    if (rows.length === 0) return;
    const { error } = await db().from("trc_board_tournament_matches").insert(rows.map((row) => toDb(row)));
    if (error) throw new TrcFinanceError(error.message);
  }

  async tournamentMatches(tournamentId: string): Promise<BoardTournamentMatchRow[]> {
    const { data, error } = await db()
      .from("trc_board_tournament_matches")
      .select("*")
      .eq("tournament_id", tournamentId)
      .order("round_number")
      .order("match_number");
    if (error) throw new TrcFinanceError(error.message);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async tournamentMatch(id: string): Promise<BoardTournamentMatchRow | null> {
    if (!isUuid(id)) return null;
    const { data, error } = await db().from("trc_board_tournament_matches").select("*").eq("id", id).maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async tournamentMatchByBoardMatch(boardMatchId: string): Promise<BoardTournamentMatchRow | null> {
    if (!isUuid(boardMatchId)) return null;
    const { data, error } = await db()
      .from("trc_board_tournament_matches")
      .select("*")
      .eq("board_match_id", boardMatchId)
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async saveTournamentMatch(row: BoardTournamentMatchRow): Promise<void> {
    const { error } = await db().from("trc_board_tournament_matches").upsert(toDb(row));
    if (error) throw new TrcFinanceError(error.message);
  }

  async claimTournamentMatchStatus(
    id: string,
    from: BoardTournamentMatchRow["status"],
    to: BoardTournamentMatchRow["status"],
  ): Promise<boolean> {
    const { data, error } = await db()
      .from("trc_board_tournament_matches")
      .update({ status: to })
      .eq("id", id)
      .eq("status", from)
      .select("id")
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return Boolean(data);
  }

  async completeTournamentMatchIfLive(
    id: string,
    winnerUserId: string,
    loserUserId: string,
    completedAt: number,
  ): Promise<BoardTournamentMatchRow | null> {
    const { data, error } = await db()
      .from("trc_board_tournament_matches")
      .update({
        status: "completed",
        winner_user_id: winnerUserId,
        loser_user_id: loserUserId,
        completed_at: new Date(completedAt).toISOString(),
        progression_advanced: false,
      })
      .eq("id", id)
      .eq("status", "live")
      .select("*")
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async setTournamentMatchSlot(id: string, slot: 1 | 2, userId: string | null): Promise<boolean> {
    const userColumn = slot === 1 ? "slot_one_user_id" : "slot_two_user_id";
    const readyColumn = slot === 1 ? "slot_one_ready" : "slot_two_ready";
    const { data, error } = await db()
      .from("trc_board_tournament_matches")
      .update({ [userColumn]: userId, [readyColumn]: true })
      .eq("id", id)
      .eq(readyColumn, false)
      .select("id")
      .maybeSingle();
    if (error) throw new TrcFinanceError(error.message);
    if (data) return true;
    const current = await this.tournamentMatch(id);
    if (!current) return false;
    return slot === 1
      ? current.slotOneReady && current.slotOneUserId === userId
      : current.slotTwoReady && current.slotTwoUserId === userId;
  }

  async insertHistory(rows: HistoryRow[]): Promise<number> {
    if (rows.length === 0) return 0;
    const { data, error } = await db().rpc("trc_board_record_result", { p_rows: rows });
    if (error) throw new TrcFinanceError(error.message);
    return Number(data ?? 0);
  }

  async history(game: GameId, ruleset: string | null, since: number): Promise<HistoryRow[]> {
    let query = db()
      .from("trc_board_match_history")
      .select("*")
      .eq("game", game)
      .gte("finished_at", new Date(since).toISOString())
      .limit(2000);
    if (ruleset) query = query.eq("ruleset", ruleset);
    const { data } = await query;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async historyForUser(userId: string, game: GameId): Promise<HistoryRow[]> {
    if (!isUuid(userId)) return [];
    const { data } = await db()
      .from("trc_board_match_history")
      .select("*")
      .eq("user_id", userId)
      .eq("game", game)
      .order("finished_at", { ascending: false })
      .limit(100);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async stats(userId: string, game: GameId, ruleset: string): Promise<StatsRow | null> {
    if (!isUuid(userId)) return null;
    const { data } = await db()
      .from("trc_board_player_stats")
      .select("*")
      .eq("user_id", userId)
      .eq("game", game)
      .eq("ruleset", ruleset)
      .maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async saveStats(row: StatsRow): Promise<void> {
    if (!isUuid(row.userId)) return;
    await db().from("trc_board_player_stats").upsert(toDb(row));
  }

  async listStats(game: GameId, ruleset: string | null): Promise<StatsRow[]> {
    let query = db().from("trc_board_player_stats").select("*").eq("game", game);
    if (ruleset) query = query.eq("ruleset", ruleset);
    const { data } = await query;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async insertSocial(row: SocialRow): Promise<void> {
    await db().from("trc_board_social_events").insert(toDb(row));
  }

  async socialSince(userId: string, since: number): Promise<SocialRow[]> {
    const { data } = await db()
      .from("trc_board_social_events")
      .select("*")
      .eq("user_id", userId)
      .gte("created_at", new Date(since).toISOString());
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async socialForMatch(matchId: string): Promise<SocialRow[]> {
    const { data } = await db()
      .from("trc_board_social_events")
      .select("*")
      .eq("match_id", matchId)
      .order("created_at", { ascending: true })
      .limit(100);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async insertDispute(row: DisputeRow): Promise<void> {
    await db().from("trc_board_disputes").insert(toDb(row));
  }

  async saveDispute(row: DisputeRow): Promise<void> {
    await db().from("trc_board_disputes").upsert(toDb(row));
  }

  async listDisputes(game?: GameId): Promise<DisputeRow[]> {
    let query = db().from("trc_board_disputes").select("*").order("created_at", { ascending: false }).limit(100);
    if (game) query = query.eq("game", game);
    const { data } = await query;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async suspension(userId: string, game: GameId): Promise<SuspensionRow | null> {
    if (!isUuid(userId)) return null;
    const { data } = await db().from("trc_board_suspensions").select("*").eq("user_id", userId).eq("game", game).maybeSingle();
    return data ? fromDb(data as Record<string, unknown>) : null;
  }

  async saveSuspension(row: SuspensionRow): Promise<void> {
    await db().from("trc_board_suspensions").upsert(toDb(row));
  }

  async deleteSuspension(userId: string, game: GameId): Promise<void> {
    await db().from("trc_board_suspensions").delete().eq("user_id", userId).eq("game", game);
  }

  async listSuspensions(game?: GameId): Promise<SuspensionRow[]> {
    let query = db().from("trc_board_suspensions").select("*");
    if (game) query = query.eq("game", game);
    const { data } = await query;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async liveMatches(game?: GameId): Promise<MatchRow[]> {
    let query = db().from("trc_board_matches").select("*").eq("status", "active").limit(200);
    if (game) query = query.eq("game", game);
    const { data } = await query;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async pendingSettlementMatches(): Promise<MatchRow[]> {
    const { data } = await db()
      .from("trc_board_matches")
      .select("*")
      .eq("status", "completed")
      .eq("settlement_status", "pending")
      .limit(100);
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }

  async completedMatches(game?: GameId, limit = 30): Promise<MatchRow[]> {
    let query = db()
      .from("trc_board_matches")
      .select("*")
      .in("status", ["completed", "cancelled"])
      .order("completed_at", { ascending: false })
      .limit(limit);
    if (game) query = query.eq("game", game);
    const { data } = await query;
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => fromDb(row));
  }
}
