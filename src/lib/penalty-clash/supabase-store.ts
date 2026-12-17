/**
 * Production Penalty Clash store (service-role Supabase client).
 * Money-moving operations only ever call the `trc_pc_*_paid` RPCs, which debit the ordinary wallet and create
 * the resource in ONE database transaction. This file never posts to the ledger directly.
 */

import { createServiceRoleClient } from "@/lib/automation-auth";
import type {
  BallSkinId,
  CharacterAppearance,
  CustomBallConfig,
  StadiumEnvironmentConfig,
  TeamRoster,
} from "./game-types";
import { aggregateLeaderboard, LEADERBOARD_CHANNELS } from "./records";
import { parseSettingsRow, settingsToRow } from "./settings";
import type { PcPaidArgs, PcQueueResult, PcRoomPatch, PcStore } from "./store";
import {
  PcError,
  type PcCareerIdentity,
  type PcCareerSession,
  type PcFinalizePayload,
  type PcFixture,
  type PcInvite,
  type PcInviteStatus,
  type PcLeaderboardEntry,
  type PcLeaderboardMetric,
  type PcLineup,
  type PcMatchSummary,
  type PcPaidResult,
  type PcProfileRef,
  type PcRoom,
  type PcRoomStatus,
  type PcSettings,
  type PcStatsChannel,
  type PcStatsRow,
  type PcStoredCharacter,
  type PcTournament,
  type PcTournamentEntry,
  type PcTournamentStatus,
  type PcTrophy,
} from "./types";

type Row = Record<string, unknown>;

function db() {
  const c = createServiceRoleClient();
  if (!c) throw new PcError("storage_unavailable", "Supabase service-role configuration is missing.", 503);
  return c;
}

function fail(error: { message: string; code?: string } | null, ctx: string): never {
  const code = error?.code;
  const message = error?.message ?? "unknown database error";
  if (code === "40001") throw new PcError("price_changed", message, 409);
  if (code === "22023") throw new PcError("invalid_request", message, 400);
  if (code === "55000") throw new PcError("disabled", message, 503);
  if (code === "P0001" && /insufficient/i.test(message)) throw new PcError("insufficient_balance", message, 402);
  throw new PcError("storage_error", `${ctx}: ${message}`, 500);
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

/* ───────────── row mappers ───────────── */

const toRoom = (r: Row): PcRoom => ({
  id: String(r.id),
  code: String(r.code),
  hostUserId: String(r.host_user_id),
  guestUserId: str(r.guest_user_id),
  name: String(r.name),
  status: r.status as PcRoomStatus,
  config: r.config as PcRoom["config"],
  hostReady: Boolean(r.host_ready),
  guestReady: Boolean(r.guest_ready),
  arenaMatchId: str(r.arena_match_id),
  expiresAt: String(r.expires_at),
  createdAt: String(r.created_at),
});

const toInvite = (r: Row): PcInvite => ({
  id: String(r.id),
  roomId: String(r.room_id),
  fromUserId: String(r.from_user_id),
  toUserId: String(r.to_user_id),
  status: r.status as PcInviteStatus,
  createdAt: String(r.created_at),
});

const toTournament = (r: Row): PcTournament => ({
  id: String(r.id),
  organiserUserId: String(r.organiser_user_id),
  name: String(r.name),
  description: String(r.description ?? ""),
  visibility: r.visibility as "public" | "private",
  joinCode: str(r.join_code),
  format: r.format as PcTournament["format"],
  maxEntries: num(r.max_entries),
  penaltiesPerTeam: num(r.penalties_per_team),
  environment: r.environment as StadiumEnvironmentConfig,
  ballSkin: r.ball_skin as BallSkinId,
  status: r.status as PcTournamentStatus,
  edition: String(r.edition),
  championUserId: str(r.champion_user_id),
  runnerUpUserId: str(r.runner_up_user_id),
  finalScore: str(r.final_score),
  createdAt: String(r.created_at),
  completedAt: str(r.completed_at),
});

const toFixture = (r: Row): PcFixture => ({
  tournamentId: String(r.tournament_id),
  fixtureKey: String(r.fixture_key),
  roundNumber: num(r.round_number),
  position: num(r.position),
  label: str(r.label),
  slot1UserId: str(r.slot1_user_id),
  slot2UserId: str(r.slot2_user_id),
  status: r.status as PcFixture["status"],
  winnerUserId: str(r.winner_user_id),
  slot1Score: r.slot1_score === null || r.slot1_score === undefined ? null : num(r.slot1_score),
  slot2Score: r.slot2_score === null || r.slot2_score === undefined ? null : num(r.slot2_score),
  arenaMatchId: str(r.arena_match_id),
  winnerNextKey: str(r.winner_next_key),
  winnerNextSlot: r.winner_next_slot === null || r.winner_next_slot === undefined ? null : (num(r.winner_next_slot) as 1 | 2),
  checkins: Array.isArray(r.checkins) ? (r.checkins as unknown[]).map(String) : [],
});

const toStats = (r: Row): PcStatsRow => ({
  userId: String(r.user_id),
  channel: r.channel as PcStatsChannel,
  shootoutsPlayed: num(r.shootouts_played),
  wins: num(r.wins),
  losses: num(r.losses),
  penaltiesTaken: num(r.penalties_taken),
  goalsScored: num(r.goals_scored),
  savesSuffered: num(r.saves_suffered),
  penaltiesFaced: num(r.penalties_faced),
  savesMade: num(r.saves_made),
  goalsConceded: num(r.goals_conceded),
  currentWinStreak: num(r.current_win_streak),
  bestWinStreak: num(r.best_win_streak),
  tournamentAppearances: num(r.tournament_appearances),
  tournamentWins: num(r.tournament_wins),
  runnerUpFinishes: num(r.runner_up_finishes),
});

const toCareerSession = (r: Row): PcCareerSession => ({
  id: String(r.id),
  userId: String(r.user_id),
  format: r.format as PcCareerSession["format"],
  status: r.status as PcCareerSession["status"],
  targetAttempts: num(r.target_attempts),
  goals: num(r.goals),
  saves: num(r.saves),
  arenaMatchId: String(r.arena_match_id),
  startedAt: String(r.started_at),
  completedAt: str(r.completed_at),
  config: (r.config ?? {}) as Record<string, unknown>,
});

const toPaid = (r: Row): PcPaidResult => ({
  replayed: Boolean(r.replayed),
  resourceId: String(r.resource_id),
  amount: num(r.amount),
  operationId: String(r.operation_id),
  ledgerTransactionId: str(r.ledger_transaction_id),
  code: r.code === undefined ? undefined : String(r.code),
  seasonPass: r.season_pass === undefined ? undefined : Boolean(r.season_pass),
});

function roomPatchToRow(p: PcRoomPatch): Row {
  const out: Row = {};
  if (p.guestUserId !== undefined) out.guest_user_id = p.guestUserId;
  if (p.status !== undefined) out.status = p.status;
  if (p.hostReady !== undefined) out.host_ready = p.hostReady;
  if (p.guestReady !== undefined) out.guest_ready = p.guestReady;
  if (p.arenaMatchId !== undefined) out.arena_match_id = p.arenaMatchId;
  if (p.status === "active") out.started_at = new Date().toISOString();
  if (p.status === "completed") out.completed_at = new Date().toISOString();
  return out;
}

const SETTINGS_COLUMNS = "*";

export class SupabasePcStore implements PcStore {
  /* ───── settings ───── */
  async getSettings(): Promise<PcSettings> {
    const { data, error } = await db().from("trc_pc_settings").select(SETTINGS_COLUMNS).eq("id", 1).maybeSingle();
    if (error) fail(error, "settings");
    return parseSettingsRow((data ?? {}) as Row);
  }

  async updateSettings(patch: Partial<PcSettings>, adminUserId: string): Promise<PcSettings> {
    const row = { ...settingsToRow(patch), updated_by: adminUserId, updated_at: new Date().toISOString() };
    const { data, error } = await db().from("trc_pc_settings").update(row).eq("id", 1).select(SETTINGS_COLUMNS).single();
    if (error) fail(error, "settings update");
    return parseSettingsRow(data as Row);
  }

  /* ───── identities / social ───── */
  async getProfiles(ids: string[]): Promise<PcProfileRef[]> {
    if (ids.length === 0) return [];
    const { data, error } = await db().from("profiles").select("id, username, display_name").in("id", ids);
    if (error) fail(error, "profiles");
    return ((data ?? []) as Row[]).map((r) => ({
      id: String(r.id),
      username: String(r.username ?? ""),
      displayName: String(r.display_name ?? r.username ?? "Member"),
    }));
  }

  async findProfilesByUsername(usernames: string[]): Promise<PcProfileRef[]> {
    const out: PcProfileRef[] = [];
    for (const raw of usernames) {
      const uname = raw.replace(/^@+/, "").trim();
      if (!uname) continue;
      const { data, error } = await db().from("profiles").select("id, username, display_name").ilike("username", uname).maybeSingle();
      if (error) fail(error, "profile lookup");
      if (data) {
        const r = data as Row;
        out.push({ id: String(r.id), username: String(r.username ?? ""), displayName: String(r.display_name ?? r.username ?? "Member") });
      }
    }
    return out;
  }

  async isBlockedEitherWay(a: string, b: string): Promise<boolean> {
    const { data, error } = await db()
      .from("trc_dm_blocks")
      .select("blocker_user_id")
      .or(`and(blocker_user_id.eq.${a},blocked_user_id.eq.${b}),and(blocker_user_id.eq.${b},blocked_user_id.eq.${a})`)
      .limit(1);
    if (error) fail(error, "blocks");
    return (data ?? []).length > 0;
  }

  async listMutualFollows(userId: string, limit: number): Promise<PcProfileRef[]> {
    const c = db();
    const mine = await c.from("trc_page_follows").select("target_id").eq("follower_user_id", userId).eq("target_type", "member").limit(500);
    if (mine.error) fail(mine.error, "follows");
    const targets = ((mine.data ?? []) as Row[]).map((r) => String(r.target_id));
    if (targets.length === 0) return [];
    const back = await c
      .from("trc_page_follows")
      .select("follower_user_id")
      .eq("target_type", "member")
      .eq("target_id", userId)
      .in("follower_user_id", targets)
      .limit(limit);
    if (back.error) fail(back.error, "follows");
    return this.getProfiles(((back.data ?? []) as Row[]).map((r) => String(r.follower_user_id)));
  }

  /* ───── team setup ───── */
  async getActiveLineup(userId: string): Promise<PcLineup | null> {
    const { data, error } = await db().from("trc_pc_lineups").select("*").eq("user_id", userId).eq("is_active", true).maybeSingle();
    if (error) fail(error, "lineup");
    return data ? this.toLineup(data as Row) : null;
  }

  private toLineup(r: Row): PcLineup {
    return {
      userId: String(r.user_id),
      version: num(r.version),
      teamName: String(r.team_name),
      roster: r.roster as TeamRoster,
      environment: r.environment as StadiumEnvironmentConfig,
      ballSkin: r.ball_skin as BallSkinId,
      customBall: (r.custom_ball ?? null) as CustomBallConfig | null,
      createdAt: String(r.created_at),
    };
  }

  async saveLineup(
    userId: string,
    input: { roster: TeamRoster; environment: StadiumEnvironmentConfig; ballSkin: BallSkinId; customBall: CustomBallConfig | null },
  ): Promise<PcLineup> {
    const c = db();
    // Versioned: deactivate the previous active row, then insert version+1. The partial unique index
    // (one active lineup per user) rejects a concurrent racer, which we retry once.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const prev = await c.from("trc_pc_lineups").select("version").eq("user_id", userId).order("version", { ascending: false }).limit(1).maybeSingle();
      if (prev.error) fail(prev.error, "lineup version");
      const version = prev.data ? num((prev.data as Row).version) + 1 : 1;
      const off = await c.from("trc_pc_lineups").update({ is_active: false }).eq("user_id", userId).eq("is_active", true);
      if (off.error) fail(off.error, "lineup deactivate");
      const ins = await c
        .from("trc_pc_lineups")
        .insert({
          user_id: userId,
          version,
          team_name: input.roster.teamName,
          roster: input.roster,
          environment: input.environment,
          ball_skin: input.ballSkin,
          custom_ball: input.customBall,
          is_active: true,
        })
        .select("*")
        .single();
      if (!ins.error) return this.toLineup(ins.data as Row);
      if (ins.error.code !== "23505") fail(ins.error, "lineup insert");
    }
    throw new PcError("conflict", "Could not save the team setup; please retry.", 409);
  }

  async listCharacters(userId: string): Promise<PcStoredCharacter[]> {
    const { data, error } = await db().from("trc_pc_characters").select("*").eq("user_id", userId).order("updated_at", { ascending: false }).limit(100);
    if (error) fail(error, "characters");
    return ((data ?? []) as Row[]).map((r) => ({
      characterId: String(r.character_id),
      kind: r.kind as "shooter" | "goalkeeper",
      appearance: r.appearance as CharacterAppearance,
      updatedAt: String(r.updated_at),
    }));
  }

  async saveCharacter(userId: string, characterId: string, kind: "shooter" | "goalkeeper", appearance: CharacterAppearance): Promise<void> {
    const { error } = await db()
      .from("trc_pc_characters")
      .upsert({ user_id: userId, character_id: characterId, kind, appearance, updated_at: new Date().toISOString() }, { onConflict: "user_id,character_id" });
    if (error) fail(error, "character save");
  }

  async deleteCharacter(userId: string, characterId: string): Promise<void> {
    const { error } = await db().from("trc_pc_characters").delete().eq("user_id", userId).eq("character_id", characterId);
    if (error) fail(error, "character delete");
  }

  async getCareerIdentity(userId: string): Promise<PcCareerIdentity | null> {
    const { data, error } = await db().from("trc_pc_career_identities").select("*").eq("user_id", userId).maybeSingle();
    if (error) fail(error, "career identity");
    if (!data) return null;
    const r = data as Row;
    return {
      userId,
      shooter: r.shooter as CharacterAppearance,
      goalkeeper: r.goalkeeper as CharacterAppearance,
      environment: r.environment as StadiumEnvironmentConfig,
      ballSkin: r.ball_skin as BallSkinId,
    };
  }

  async saveCareerIdentity(identity: PcCareerIdentity): Promise<void> {
    const { error } = await db().from("trc_pc_career_identities").upsert(
      {
        user_id: identity.userId,
        shooter: identity.shooter,
        goalkeeper: identity.goalkeeper,
        environment: identity.environment,
        ball_skin: identity.ballSkin,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (error) fail(error, "career identity save");
  }

  /* ───── paid operations ───── */
  async hasActiveSeasonPass(userId: string, days: number): Promise<boolean> {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const { data, error } = await db()
      .from("trc_pc_paid_operations")
      .select("id")
      .eq("user_id", userId)
      .eq("operation", "career")
      .gt("amount", 0)
      .gt("created_at", since)
      .limit(1);
    if (error) fail(error, "season pass");
    return (data ?? []).length > 0;
  }

  async getSpendableBalance(userId: string): Promise<number> {
    const { data: account, error } = await db()
      .from("trc_coin_accounts")
      .select("id")
      .eq("code", `user:${userId}:trc_coin`)
      .maybeSingle();
    if (error) fail(error, "balance lookup");
    if (!account) return 0;
    const { data, error: balErr } = await db()
      .from("trc_coin_balance_projections")
      .select("balance")
      .eq("account_id", (account as { id: string }).id)
      .maybeSingle();
    if (balErr) fail(balErr, "balance lookup");
    const n = Number((data as { balance?: string | number } | null)?.balance ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private async rpcPaid(fn: string, args: PcPaidArgs, payloadKey: string, payload: unknown): Promise<PcPaidResult> {
    const { data, error } = await db().rpc(fn, {
      p_user_id: args.userId,
      p_idempotency_key: args.idempotencyKey,
      p_confirm: args.confirm,
      p_expected_amount: args.expectedAmount,
      [payloadKey]: payload,
    });
    if (error) fail(error, fn);
    return toPaid(data as Row);
  }

  createRoomPaid(args: Parameters<PcStore["createRoomPaid"]>[0]) {
    return this.rpcPaid("trc_pc_create_room_paid", args, "p_room", { name: args.room.name, config: args.room.config });
  }

  createTournamentPaid(args: Parameters<PcStore["createTournamentPaid"]>[0]) {
    const t = args.tournament;
    return this.rpcPaid("trc_pc_create_tournament_paid", args, "p_tournament", {
      name: t.name,
      description: t.description,
      visibility: t.visibility,
      format: t.format,
      max_entries: t.maxEntries,
      penalties_per_team: t.penaltiesPerTeam,
      environment: t.environment,
      ball_skin: t.ballSkin,
      edition: t.edition,
      organiser_plays: t.organiserPlays,
      organiser_team_name: t.organiserTeamName,
    });
  }

  startCareerPaid(args: Parameters<PcStore["startCareerPaid"]>[0]) {
    const c = args.career;
    return this.rpcPaid("trc_pc_start_career_paid", args, "p_career", {
      format: c.format,
      config: c.config,
      target_attempts: c.targetAttempts,
      match_id: c.matchId,
    });
  }

  /* ───── rooms + invites ───── */
  async getRoom(id: string) {
    const { data, error } = await db().from("trc_pc_rooms").select("*").eq("id", id).maybeSingle();
    if (error) fail(error, "room");
    return data ? toRoom(data as Row) : null;
  }

  async getRoomByCode(code: string) {
    const { data, error } = await db().from("trc_pc_rooms").select("*").eq("code", code.toUpperCase()).maybeSingle();
    if (error) fail(error, "room by code");
    return data ? toRoom(data as Row) : null;
  }

  async listRoomsForUser(userId: string, limit: number) {
    const { data, error } = await db()
      .from("trc_pc_rooms")
      .select("*")
      .or(`host_user_id.eq.${userId},guest_user_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) fail(error, "rooms");
    return ((data ?? []) as Row[]).map(toRoom);
  }

  async updateRoom(id: string, patch: PcRoomPatch, expectStatus?: PcRoomStatus[]) {
    let q = db().from("trc_pc_rooms").update(roomPatchToRow(patch)).eq("id", id);
    if (expectStatus) q = q.in("status", expectStatus);
    const { data, error } = await q.select("*").maybeSingle();
    if (error) fail(error, "room update");
    return data ? toRoom(data as Row) : null;
  }

  async createInvite(roomId: string, fromUserId: string, toUserId: string) {
    const c = db();
    const existing = await c.from("trc_pc_room_invites").select("*").eq("room_id", roomId).eq("to_user_id", toUserId).maybeSingle();
    if (existing.error) fail(existing.error, "invite lookup");
    if (existing.data) {
      const prev = toInvite(existing.data as Row);
      if (prev.status === "pending") return prev;
      const re = await c
        .from("trc_pc_room_invites")
        .update({ status: "pending", from_user_id: fromUserId, responded_at: null })
        .eq("id", prev.id)
        .select("*")
        .single();
      if (re.error) fail(re.error, "invite reopen");
      return toInvite(re.data as Row);
    }
    const ins = await c.from("trc_pc_room_invites").insert({ room_id: roomId, from_user_id: fromUserId, to_user_id: toUserId }).select("*").single();
    if (ins.error) fail(ins.error, "invite create");
    return toInvite(ins.data as Row);
  }

  async getInvite(id: string) {
    const { data, error } = await db().from("trc_pc_room_invites").select("*").eq("id", id).maybeSingle();
    if (error) fail(error, "invite");
    return data ? toInvite(data as Row) : null;
  }

  async listInvitesForUser(userId: string) {
    const { data, error } = await db()
      .from("trc_pc_room_invites")
      .select("*")
      .eq("to_user_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) fail(error, "invites");
    return ((data ?? []) as Row[]).map(toInvite);
  }

  async listInvitesForRoom(roomId: string) {
    const { data, error } = await db().from("trc_pc_room_invites").select("*").eq("room_id", roomId).order("created_at", { ascending: false }).limit(50);
    if (error) fail(error, "room invites");
    return ((data ?? []) as Row[]).map(toInvite);
  }

  async updateInvite(id: string, status: PcInviteStatus) {
    const { data, error } = await db()
      .from("trc_pc_room_invites")
      .update({ status, responded_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) fail(error, "invite update");
    return data ? toInvite(data as Row) : null;
  }

  async expireDueRooms(nowIso: string) {
    const { data, error } = await db()
      .from("trc_pc_rooms")
      .update({ status: "expired" })
      .in("status", ["waiting", "ready"])
      .lt("expires_at", nowIso)
      .select("id");
    if (error) fail(error, "room expiry");
    return (data ?? []).length;
  }

  /* ───── matches / career ───── */
  async finalizeMatch(payload: PcFinalizePayload) {
    const { data, error } = await db().rpc("trc_pc_finalize_match", { p_payload: payload });
    if (error) fail(error, "finalize match");
    const r = data as Row;
    return { finalized: Boolean(r.finalized), already: Boolean(r.already) };
  }

  async listMatchesForUser(userId: string, limit: number): Promise<PcMatchSummary[]> {
    const { data, error } = await db()
      .from("trc_pc_matches")
      .select("*")
      .or(`home_user_id.eq.${userId},away_user_id.eq.${userId}`)
      .order("completed_at", { ascending: false })
      .limit(limit);
    if (error) fail(error, "matches");
    return ((data ?? []) as Row[]).map((r) => ({
      id: String(r.id),
      mode: r.mode as PcMatchSummary["mode"],
      homeTeam: String(r.home_team),
      awayTeam: String(r.away_team),
      homeScore: num(r.home_score),
      awayScore: num(r.away_score),
      winnerUserId: str(r.winner_user_id),
      homeUserId: str(r.home_user_id),
      awayUserId: str(r.away_user_id),
      completedReason: r.completed_reason as PcMatchSummary["completedReason"],
      attemptCount: num(r.attempt_count),
      completedAt: String(r.completed_at),
      tournamentId: str(r.tournament_id),
    }));
  }

  async listCareerSessions(userId: string, limit: number) {
    const { data, error } = await db().from("trc_pc_career_sessions").select("*").eq("user_id", userId).order("started_at", { ascending: false }).limit(limit);
    if (error) fail(error, "career sessions");
    return ((data ?? []) as Row[]).map(toCareerSession);
  }

  async getCareerSession(id: string) {
    const { data, error } = await db().from("trc_pc_career_sessions").select("*").eq("id", id).maybeSingle();
    if (error) fail(error, "career session");
    return data ? toCareerSession(data as Row) : null;
  }

  /* ───── tournaments ───── */
  async getTournament(id: string) {
    const { data, error } = await db().from("trc_pc_tournaments").select("*").eq("id", id).maybeSingle();
    if (error) fail(error, "tournament");
    return data ? toTournament(data as Row) : null;
  }

  async getTournamentByCode(code: string) {
    const { data, error } = await db().from("trc_pc_tournaments").select("*").eq("join_code", code.toUpperCase()).maybeSingle();
    if (error) fail(error, "tournament by code");
    return data ? toTournament(data as Row) : null;
  }

  async listTournaments(opts: { userId?: string; status?: PcTournamentStatus[]; limit: number }) {
    const c = db();
    let ids: string[] | null = null;
    if (opts.userId) {
      const e = await c.from("trc_pc_tournament_entries").select("tournament_id").eq("user_id", opts.userId).limit(200);
      if (e.error) fail(e.error, "entries");
      ids = ((e.data ?? []) as Row[]).map((r) => String(r.tournament_id));
    }
    let q = c.from("trc_pc_tournaments").select("*").order("created_at", { ascending: false }).limit(opts.limit);
    if (opts.status) q = q.in("status", opts.status);
    if (opts.userId) {
      // public cups for browsing + cups the member organises or entered
      const idList = ids && ids.length ? `,id.in.(${ids.join(",")})` : "";
      q = q.or(`visibility.eq.public,organiser_user_id.eq.${opts.userId}${idList}`);
    } else {
      q = q.eq("visibility", "public");
    }
    const { data, error } = await q;
    if (error) fail(error, "tournaments");
    return ((data ?? []) as Row[]).map(toTournament);
  }

  async listEntries(tournamentId: string): Promise<PcTournamentEntry[]> {
    const { data, error } = await db().from("trc_pc_tournament_entries").select("*").eq("tournament_id", tournamentId).order("joined_at");
    if (error) fail(error, "entries");
    return ((data ?? []) as Row[]).map((r) => ({
      tournamentId,
      userId: String(r.user_id),
      seed: r.seed === null || r.seed === undefined ? null : num(r.seed),
      teamName: String(r.team_name),
    }));
  }

  async addEntry(tournamentId: string, userId: string, teamName: string) {
    const { error } = await db().from("trc_pc_tournament_entries").insert({ tournament_id: tournamentId, user_id: userId, team_name: teamName });
    if (error) {
      if (error.code === "23505") return false;
      fail(error, "join tournament");
    }
    return true;
  }

  async removeEntry(tournamentId: string, userId: string) {
    const { error } = await db().from("trc_pc_tournament_entries").delete().eq("tournament_id", tournamentId).eq("user_id", userId);
    if (error) fail(error, "leave tournament");
  }

  async setTournamentStatus(id: string, status: PcTournamentStatus, expect: PcTournamentStatus[]) {
    const patch: Row = { status };
    if (status === "in_progress") patch.started_at = new Date().toISOString();
    const { data, error } = await db().from("trc_pc_tournaments").update(patch).eq("id", id).in("status", expect).select("id");
    if (error) fail(error, "tournament status");
    return (data ?? []).length > 0;
  }

  async cancelTournament(tournamentId: string, organiserUserId: string) {
    const { data, error } = await db().rpc("trc_pc_cancel_tournament", { p_tournament: tournamentId, p_user: organiserUserId });
    if (error) {
      if (error.code === "42501") throw new PcError("forbidden", error.message, 403);
      if (error.code === "55000") throw new PcError("closed", error.message, 409);
      if (error.code === "P0002") throw new PcError("not_found", error.message, 404);
      fail(error, "cancel tournament");
    }
    const r = data as Row;
    return { cancelled: Boolean(r.cancelled), already: Boolean(r.already), refunded: Boolean(r.refunded), amount: Number(r.amount ?? 0) };
  }

  private queueResult(data: unknown): PcQueueResult {
    const r = (data ?? {}) as Row;
    if (r.status === "matched") {
      return { status: "matched", matchId: String(r.match_id), homeUserId: String(r.home_user_id), awayUserId: String(r.away_user_id) };
    }
    return r.status === "waiting" ? { status: "waiting" } : { status: "idle" };
  }
  async queueJoin(userId: string) {
    const { data, error } = await db().rpc("trc_pc_queue_join", { p_user: userId });
    if (error) fail(error, "queue join");
    return this.queueResult(data);
  }
  async queueStatus(userId: string) {
    const { data, error } = await db().rpc("trc_pc_queue_status", { p_user: userId });
    if (error) fail(error, "queue status");
    return this.queueResult(data);
  }
  async queueLeave(userId: string) {
    const { data, error } = await db().rpc("trc_pc_queue_leave", { p_user: userId });
    if (error) fail(error, "queue leave");
    return Boolean(data);
  }

  async seedEntries(tournamentId: string, order: string[]) {
    const c = db();
    for (const [i, uid] of order.entries()) {
      const { error } = await c.from("trc_pc_tournament_entries").update({ seed: i + 1 }).eq("tournament_id", tournamentId).eq("user_id", uid);
      if (error) fail(error, "seed entries");
    }
  }

  async upsertFixtures(tournamentId: string, fixtures: PcFixture[]) {
    if (fixtures.length === 0) return;
    const rows = fixtures.map((f) => ({
      tournament_id: tournamentId,
      fixture_key: f.fixtureKey,
      round_number: f.roundNumber,
      position: f.position,
      label: f.label,
      slot1_user_id: f.slot1UserId,
      slot2_user_id: f.slot2UserId,
      status: f.status,
      winner_user_id: f.winnerUserId,
      slot1_score: f.slot1Score,
      slot2_score: f.slot2Score,
      arena_match_id: f.arenaMatchId,
      winner_next_key: f.winnerNextKey,
      winner_next_slot: f.winnerNextSlot,
    }));
    // ignoreDuplicates keeps a retried "start tournament" from clobbering results.
    const { error } = await db().from("trc_pc_tournament_fixtures").upsert(rows, { onConflict: "tournament_id,fixture_key", ignoreDuplicates: true });
    if (error) fail(error, "fixtures");
  }

  async listFixtures(tournamentId: string) {
    const { data, error } = await db()
      .from("trc_pc_tournament_fixtures")
      .select("*")
      .eq("tournament_id", tournamentId)
      .order("round_number")
      .order("position");
    if (error) fail(error, "fixtures");
    return ((data ?? []) as Row[]).map(toFixture);
  }

  async updateFixture(tournamentId: string, fixtureKey: string, patch: Partial<PcFixture>, expectStatus?: PcFixture["status"][]) {
    const row: Row = {};
    if (patch.slot1UserId !== undefined) row.slot1_user_id = patch.slot1UserId;
    if (patch.slot2UserId !== undefined) row.slot2_user_id = patch.slot2UserId;
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.winnerUserId !== undefined) row.winner_user_id = patch.winnerUserId;
    if (patch.arenaMatchId !== undefined) row.arena_match_id = patch.arenaMatchId;
    let q = db().from("trc_pc_tournament_fixtures").update(row).eq("tournament_id", tournamentId).eq("fixture_key", fixtureKey);
    if (expectStatus) q = q.in("status", expectStatus);
    const { data, error } = await q.select("*").maybeSingle();
    if (error) fail(error, "fixture update");
    return data ? toFixture(data as Row) : null;
  }

  async checkinFixture(tournamentId: string, fixtureKey: string, userId: string) {
    const { data, error } = await db().rpc("trc_pc_fixture_checkin", { p_tournament: tournamentId, p_key: fixtureKey, p_user: userId });
    if (error) {
      if (error.code === "42501") throw new PcError("forbidden", error.message, 403);
      if (error.code === "55000") throw new PcError("not_ready", error.message, 409);
      if (error.code === "P0002") throw new PcError("not_found", error.message, 404);
      fail(error, "fixture check-in");
    }
    const r = data as Row;
    return {
      status: r.status as "ready" | "live",
      launch: Boolean(r.launch),
      arenaMatchId: str(r.arena_match_id),
      checkins: ((r.checkins ?? []) as unknown[]).map(String),
    };
  }

  async completeTournament(input: { tournamentId: string; championUserId: string; runnerUpUserId: string | null; finalScore: string }) {
    const { data, error } = await db().rpc("trc_pc_complete_tournament", {
      p_tournament_id: input.tournamentId,
      p_champion: input.championUserId,
      p_runner_up: input.runnerUpUserId,
      p_final_score: input.finalScore,
    });
    if (error) fail(error, "complete tournament");
    const r = data as Row;
    return { completed: Boolean(r.completed), already: Boolean(r.already) };
  }

  /* ───── records ───── */
  async listTrophies(userId: string): Promise<PcTrophy[]> {
    const { data, error } = await db().from("trc_pc_trophies").select("*").eq("user_id", userId).order("won_at", { ascending: false }).limit(100);
    if (error) fail(error, "trophies");
    return ((data ?? []) as Row[]).map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      tournamentId: String(r.tournament_id),
      tournamentName: String(r.tournament_name),
      edition: String(r.edition),
      participantsCount: num(r.participants_count),
      runnerUpName: String(r.runner_up_name),
      finalScore: String(r.final_score),
      styleVariant: r.style_variant as PcTrophy["styleVariant"],
      wonAt: String(r.won_at),
    }));
  }

  async listStats(userId: string) {
    const { data, error } = await db().from("trc_pc_player_stats").select("*").eq("user_id", userId);
    if (error) fail(error, "stats");
    return ((data ?? []) as Row[]).map(toStats);
  }

  async leaderboard(metric: PcLeaderboardMetric, limit: number): Promise<PcLeaderboardEntry[]> {
    const channels = metric === "tournament_wins" ? ["tournament"] : [...LEADERBOARD_CHANNELS];
    const { data, error } = await db().from("trc_pc_player_stats").select("*").in("channel", channels).limit(5000);
    if (error) fail(error, "leaderboard");
    const rows = ((data ?? []) as Row[]).map(toStats);
    const top = aggregateLeaderboard(rows, metric, new Map(), limit);
    const profiles = await this.getProfiles(top.map((t) => t.userId));
    return aggregateLeaderboard(rows, metric, new Map(profiles.map((p) => [p.id, p])), limit);
  }
}

export const supabasePcStore = new SupabasePcStore();
