import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceRoleClient } from "@/lib/automation-auth";
import type {
  AvatarId,
  CompetitiveMode,
  Difficulty,
  HostId,
  QuizCategoryId,
  StudioNameplateId,
  StudioOutfitId,
} from "@/games/trc-quiz-arena/types";
import type {
  ArtworkThemeId,
  PrizeDistribution,
  TournamentBracket,
  TournamentMatchFormat,
  TournamentResult,
  TournamentStatus,
  TournamentVisibility,
} from "@/games/trc-quiz-arena/tournaments/types";
import {
  defaultQuizArenaSettings,
  type PaidEligibilityRecord,
  type QuizArenaSettingsRecord,
} from "./compliance";
import type { StoredExposureRow } from "./question-service";
import type {
  CoinPostCall,
  CosmeticEntitlementRecord,
  DisputeRecord,
  MatchPlayerRecord,
  MatchRecord,
  ParticipantRecord,
  QuizArenaEntryRecord,
  QuizArenaLedgerRefRecord,
  QuizArenaProfileRecord,
  QuizArenaStatsRecord,
  QuizArenaStore,
  RoomCodeAttemptRecord,
  RoomCodeAuditRecord,
  SoloSessionRecord,
  SpectatorSessionRecord,
  TournamentAuditRecord,
  TournamentRecord,
} from "./store-types";

function mapSettings(row: Record<string, unknown> | null): QuizArenaSettingsRecord {
  if (!row) return defaultQuizArenaSettings();
  return {
    id: 1,
    tournamentsEnabled: Boolean(row.tournaments_enabled),
    paidEntryEnabled: Boolean(row.paid_entry_enabled),
    payoutsEnabled: Boolean(row.payouts_enabled),
    complianceApproved: Boolean(row.compliance_approved),
    allowedJurisdictions: Array.isArray(row.allowed_jurisdictions)
      ? (row.allowed_jurisdictions as string[])
      : [],
    platformFeeBps: Number(row.platform_fee_bps ?? 1000),
    defaultResponseDeadlineSeconds: Number(row.default_response_deadline_seconds ?? 30),
    reconnectGraceSeconds: Number(row.reconnect_grace_seconds ?? 90),
    spectatorBroadcastDelaySeconds: Number(row.spectator_broadcast_delay_seconds ?? 0),
    updatedBy: (row.updated_by as string | null) ?? null,
    updatedAtIso: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapTournament(row: Record<string, unknown>): TournamentRecord {
  return {
    id: String(row.id),
    publicSlug: String(row.public_slug),
    organizerId: String(row.organizer_id),
    organizerDisplayName: String(row.organizer_display_name),
    organizerAvatarId: String(row.organizer_avatar_id) as AvatarId,
    officialHostId: String(row.official_host_id) as HostId,
    title: String(row.title),
    description: String(row.description ?? ""),
    artworkTheme: String(row.artwork_theme) as ArtworkThemeId,
    category: String(row.category) as QuizCategoryId,
    countrySubtopic: (row.country_subtopic as string | null) ?? undefined,
    difficulty: String(row.difficulty) as Difficulty,
    competitiveMode: String(row.competitive_mode) as CompetitiveMode,
    matchFormat: Number(row.match_format) as TournamentMatchFormat,
    advancingPerMatch: Number(row.advancing_per_match) as 1 | 2,
    maxCapacity: Number(row.max_capacity),
    questionsPerMatch: Number(row.questions_per_match),
    responseDeadlineSeconds: Number(row.response_deadline_seconds ?? 30),
    aiLevel: String(row.ai_level ?? "contender"),
    launchMode: String(row.launch_mode ?? "MANUAL") as "MANUAL" | "SCHEDULED",
    scheduledStartAtIso: (row.scheduled_start_at as string | null) ?? null,
    registrationDeadlineAtIso: (row.registration_deadline_at as string | null) ?? null,
    checkInWindowMinutes: Number(row.check_in_window_minutes ?? 10),
    visibility: String(row.visibility) as TournamentVisibility,
    isRoomLocked: Boolean(row.is_room_locked),
    roomCodeHash: (row.room_code_hash as string | null) ?? null,
    roomCodeSalt: (row.room_code_salt as string | null) ?? null,
    spectateTokenHash: (row.spectate_token_hash as string | null) ?? null,
    spectatorTokenPublic: (row.spectator_token_public as string | null) ?? null,
    allowSpectators: Boolean(row.allow_spectators),
    allowSpectatorsWithoutCode: Boolean(row.allow_spectators_without_code),
    entryType: String(row.entry_type) as "FREE" | "COIN_ENTRY",
    entryFeeCoins: Number(row.entry_fee_coins ?? 0),
    platformFeeBpsSnapshot: Number(row.platform_fee_bps_snapshot ?? 1000),
    prizeDistribution: row.prize_distribution as PrizeDistribution,
    status: String(row.status) as TournamentStatus,
    rulesLocked: Boolean(row.rules_locked),
    usedQuestionIds: Array.isArray(row.used_question_ids) ? (row.used_question_ids as string[]) : [],
    bracketState: (row.bracket_state as TournamentBracket | null) ?? null,
    resultState: (row.result_state as TournamentResult | null) ?? null,
    settlementStatus: String(row.settlement_status ?? "none") as TournamentRecord["settlementStatus"],
    version: Number(row.version ?? 1),
    createdAtIso: String(row.created_at),
    startedAtIso: (row.started_at as string | null) ?? null,
    completedAtIso: (row.completed_at as string | null) ?? null,
    updatedAtIso: String(row.updated_at),
  };
}

function mapParticipant(row: Record<string, unknown>): ParticipantRecord {
  return {
    id: String(row.id),
    tournamentId: String(row.tournament_id),
    userId: String(row.user_id),
    displayNameSnapshot: String(row.display_name_snapshot),
    avatarIdSnapshot: String(row.avatar_id_snapshot) as AvatarId,
    outfitIdSnapshot: String(row.outfit_id_snapshot) as StudioOutfitId,
    nameplateIdSnapshot: String(row.nameplate_id_snapshot) as StudioNameplateId,
    seed: Number(row.seed),
    checkedIn: Boolean(row.checked_in),
    eliminatedInRound: row.eliminated_in_round === null ? null : Number(row.eliminated_in_round),
    finalPlacement: row.final_placement === null ? null : Number(row.final_placement),
    cumulativeScore: Number(row.cumulative_score ?? 0),
    matchesPlayed: Number(row.matches_played ?? 0),
    matchesWon: Number(row.matches_won ?? 0),
    isOrganizer: Boolean(row.is_organizer),
    entryId: (row.entry_id as string | null) ?? null,
    status: String(row.status) as ParticipantRecord["status"],
    joinedAtIso: String(row.joined_at),
  };
}

function mapMatch(row: Record<string, unknown>): MatchRecord {
  return {
    id: String(row.id),
    tournamentId: String(row.tournament_id),
    roundNumber: Number(row.round_number),
    matchNumber: Number(row.match_number),
    label: String(row.label),
    isFinal: Boolean(row.is_final),
    isBye: Boolean(row.is_bye),
    advancingSlots: Number(row.advancing_slots) as 1 | 2,
    competitiveMode: String(row.competitive_mode) as CompetitiveMode,
    status: String(row.status) as MatchRecord["status"],
    questionIds: Array.isArray(row.question_ids) ? (row.question_ids as string[]) : [],
    authoritativeState: (row.authoritative_state as Record<string, unknown>) ?? {},
    stateVersion: Number(row.state_version ?? 1),
    suddenDeathPlayed: Boolean(row.sudden_death_played),
    suddenDeathNote: (row.sudden_death_note as string | null) ?? null,
    createdAtIso: String(row.created_at),
    startedAtIso: (row.started_at as string | null) ?? null,
    completedAtIso: (row.completed_at as string | null) ?? null,
    updatedAtIso: String(row.updated_at),
  };
}

function mapMatchPlayer(row: Record<string, unknown>): MatchPlayerRecord {
  return {
    matchId: String(row.match_id),
    userId: String(row.user_id),
    seat: Number(row.seat),
    displayName: String(row.display_name),
    avatarId: String(row.avatar_id) as AvatarId,
    outfitId: String(row.outfit_id) as StudioOutfitId,
    nameplateId: String(row.nameplate_id) as StudioNameplateId,
    connected: Boolean(row.connected),
    lastHeartbeatAtIso: String(row.last_heartbeat_at),
    score: Number(row.score ?? 0),
    correctCount: Number(row.correct_count ?? 0),
    incorrectCount: Number(row.incorrect_count ?? 0),
    skippedCount: Number(row.skipped_count ?? 0),
    perfectSpeedCount: Number(row.perfect_speed_count ?? 0),
    ladderRung: Number(row.ladder_rung ?? 0),
    advanced: Boolean(row.advanced),
    placement: row.placement === null ? null : Number(row.placement),
  };
}

export class SupabaseQuizArenaStore implements QuizArenaStore {
  public coinPoster;

  constructor(private readonly db: SupabaseClient) {
    this.coinPoster = {
      post: async (payload: CoinPostCall) => {
        const { data, error } = await this.db.rpc("trc_quiz_arena_post", {
          p_payload: payload,
        });
        if (error) throw new Error(error.message);
        const res = data as { ok?: boolean; transaction_id?: string; replayed?: boolean } | null;
        return {
          ok: Boolean(res?.ok),
          transaction_id: res?.transaction_id,
          replayed: res?.replayed,
        };
      },
    };
  }

  async getSettings() {
    const { data } = await this.db
      .from("trc_quiz_arena_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();
    return mapSettings((data as Record<string, unknown> | null) ?? null);
  }

  async updateSettings(patch: Partial<QuizArenaSettingsRecord>, updatedBy: string) {
    const payload: Record<string, unknown> = { updated_by: updatedBy };
    if (patch.tournamentsEnabled !== undefined) payload.tournaments_enabled = patch.tournamentsEnabled;
    if (patch.paidEntryEnabled !== undefined) payload.paid_entry_enabled = patch.paidEntryEnabled;
    if (patch.payoutsEnabled !== undefined) payload.payouts_enabled = patch.payoutsEnabled;
    if (patch.complianceApproved !== undefined) payload.compliance_approved = patch.complianceApproved;
    if (patch.allowedJurisdictions !== undefined) payload.allowed_jurisdictions = patch.allowedJurisdictions;
    if (patch.platformFeeBps !== undefined) payload.platform_fee_bps = patch.platformFeeBps;
    if (patch.defaultResponseDeadlineSeconds !== undefined) {
      payload.default_response_deadline_seconds = patch.defaultResponseDeadlineSeconds;
    }
    if (patch.reconnectGraceSeconds !== undefined) payload.reconnect_grace_seconds = patch.reconnectGraceSeconds;
    if (patch.spectatorBroadcastDelaySeconds !== undefined) {
      payload.spectator_broadcast_delay_seconds = patch.spectatorBroadcastDelaySeconds;
    }
    const { data, error } = await this.db
      .from("trc_quiz_arena_settings")
      .update(payload)
      .eq("id", 1)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return mapSettings(data as Record<string, unknown>);
  }

  async getCanonicalUserIdentity(userId: string) {
    const { data } = await this.db
      .from("profiles")
      .select("id, display_name, username")
      .eq("id", userId)
      .maybeSingle();
    if (!data) return null;
    const row = data as { id: string; display_name?: string | null; username?: string | null };
    const displayName =
      row.display_name?.trim() || row.username?.trim() || `TRC Member`;
    return { userId: row.id, displayName };
  }

  async getDailyBonusBalance(userId: string): Promise<number> {
    const { data: account, error: accountError } = await this.db
      .from("trc_coin_accounts")
      .select("id")
      .eq("code", `user:${userId}:trc_coin:daily_bonus`)
      .maybeSingle();
    if (accountError) throw new Error(accountError.message);
    const accountId = (account as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: projection, error } = await this.db
      .from("trc_coin_balance_projections")
      .select("balance")
      .eq("account_id", accountId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const amount = Number((projection as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(amount) ? Math.max(0, amount) : 0;
  }

  async getReferralBalance(userId: string): Promise<number> {
    const { data: account, error: accountError } = await this.db
      .from("trc_coin_accounts")
      .select("id")
      .eq("code", `user:${userId}:trc_coin:referral`)
      .maybeSingle();
    if (accountError) throw new Error(accountError.message);
    const accountId = (account as { id?: string } | null)?.id;
    if (!accountId) return 0;
    const { data: projection, error } = await this.db
      .from("trc_coin_balance_projections")
      .select("balance")
      .eq("account_id", accountId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const amount = Number((projection as { balance?: number | string } | null)?.balance ?? 0);
    return Number.isFinite(amount) ? Math.max(0, amount) : 0;
  }

  async getPaidEligibility(userId: string): Promise<PaidEligibilityRecord | null> {
    const { data } = await this.db
      .from("trc_quiz_arena_paid_eligibility")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      userId: String(r.user_id),
      ageVerifiedAtIso: (r.age_verified_at as string | null) ?? null,
      jurisdiction: String(r.jurisdiction ?? ""),
      jurisdictionOk: Boolean(r.jurisdiction_ok),
      kycVerifiedAtIso: (r.kyc_verified_at as string | null) ?? null,
    };
  }

  async getOrCreateProfile(userId: string): Promise<QuizArenaProfileRecord> {
    const { data } = await this.db
      .from("trc_quiz_arena_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (data) {
      const r = data as Record<string, unknown>;
      return {
        userId: String(r.user_id),
        avatarId: String(r.avatar_id) as AvatarId,
        outfitId: String(r.outfit_id) as StudioOutfitId,
        nameplateId: String(r.nameplate_id) as StudioNameplateId,
        preferredHostId: String(r.preferred_host_id) as HostId,
        updatedAtIso: String(r.updated_at),
      };
    }
    const { data: inserted } = await this.db
      .from("trc_quiz_arena_profiles")
      .upsert({ user_id: userId }, { onConflict: "user_id" })
      .select("*")
      .single();
    const r = (inserted as Record<string, unknown>) ?? {};
    return {
      userId,
      avatarId: (String(r.avatar_id ?? "player") as AvatarId) || "player",
      outfitId: (String(r.outfit_id ?? "classic-navy") as StudioOutfitId) || "classic-navy",
      nameplateId:
        (String(r.nameplate_id ?? "studio-standard") as StudioNameplateId) || "studio-standard",
      preferredHostId: (String(r.preferred_host_id ?? "chidi") as HostId) || "chidi",
      updatedAtIso: String(r.updated_at ?? new Date().toISOString()),
    };
  }

  async updateProfile(
    userId: string,
    patch: Partial<
      Pick<QuizArenaProfileRecord, "avatarId" | "outfitId" | "nameplateId" | "preferredHostId">
    >
  ) {
    await this.getOrCreateProfile(userId);
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.avatarId) update.avatar_id = patch.avatarId;
    if (patch.outfitId) update.outfit_id = patch.outfitId;
    if (patch.nameplateId) update.nameplate_id = patch.nameplateId;
    if (patch.preferredHostId) update.preferred_host_id = patch.preferredHostId;
    const { data, error } = await this.db
      .from("trc_quiz_arena_profiles")
      .update(update)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    const r = data as Record<string, unknown>;
    return {
      userId,
      avatarId: String(r.avatar_id) as AvatarId,
      outfitId: String(r.outfit_id) as StudioOutfitId,
      nameplateId: String(r.nameplate_id) as StudioNameplateId,
      preferredHostId: String(r.preferred_host_id) as HostId,
      updatedAtIso: String(r.updated_at),
    };
  }

  async getEntitlements(userId: string): Promise<CosmeticEntitlementRecord[]> {
    const { data } = await this.db
      .from("trc_quiz_arena_cosmetic_entitlements")
      .select("*")
      .eq("user_id", userId);
    return (data ?? []).map((r: Record<string, unknown>) => ({
      userId: String(r.user_id),
      cosmeticId: String(r.cosmetic_id),
      category: String(r.category) as CosmeticEntitlementRecord["category"],
      unlockSource: String(r.unlock_source),
      referenceEvent: String(r.reference_event ?? ""),
      grantedBy: (r.granted_by as string | null) ?? null,
      unlockedAtIso: String(r.unlocked_at),
    }));
  }

  async grantEntitlement(rec: Omit<CosmeticEntitlementRecord, "unlockedAtIso">) {
    await this.db.from("trc_quiz_arena_cosmetic_entitlements").upsert(
      {
        user_id: rec.userId,
        cosmetic_id: rec.cosmeticId,
        category: rec.category,
        unlock_source: rec.unlockSource,
        reference_event: rec.referenceEvent,
        granted_by: rec.grantedBy,
      },
      { onConflict: "user_id,cosmetic_id", ignoreDuplicates: true }
    );
  }

  async getOrCreateStats(userId: string): Promise<QuizArenaStatsRecord> {
    const { data } = await this.db
      .from("trc_quiz_arena_stats")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    const row =
      (data as Record<string, unknown> | null) ??
      ((
        await this.db
          .from("trc_quiz_arena_stats")
          .upsert({ user_id: userId }, { onConflict: "user_id" })
          .select("*")
          .single()
      ).data as Record<string, unknown> | null);

    const dp = (row?.daily_progress as Record<string, unknown> | undefined) ?? {};
    return {
      userId,
      gamesPlayed: Number(row?.games_played ?? 0),
      wins: Number(row?.wins ?? 0),
      bestScore: Number(row?.best_score ?? 0),
      bestStreak: Number(row?.best_streak ?? 0),
      totalCorrect: Number(row?.total_correct ?? 0),
      totalAnswered: Number(row?.total_answered ?? 0),
      totalSkipped: Number(row?.total_skipped ?? 0),
      perfectSpeedCount: Number(row?.perfect_speed_count ?? 0),
      unlockedBadgeCount: Number(row?.unlocked_badge_count ?? 0),
      tournamentsWon: Number(row?.tournaments_won ?? 0),
      tournamentsFinalist: Number(row?.tournaments_finalist ?? 0),
      ladderMatchesWon: Number(row?.ladder_matches_won ?? 0),
      achievements: (row?.achievements as QuizArenaStatsRecord["achievements"]) ?? {},
      dailyProgress: {
        completedDates: (dp.completedDates as QuizArenaStatsRecord["dailyProgress"]["completedDates"]) ?? {},
        currentStreak: Number(dp.currentStreak ?? 0),
        bestStreak: Number(dp.bestStreak ?? 0),
        lastCompletedDateKey: (dp.lastCompletedDateKey as string | null) ?? null,
      },
      updatedAtIso: String(row?.updated_at ?? new Date().toISOString()),
    };
  }

  async updateStats(
    userId: string,
    updater: (prev: QuizArenaStatsRecord) => QuizArenaStatsRecord
  ) {
    const prev = await this.getOrCreateStats(userId);
    const next = updater(prev);
    await this.db.from("trc_quiz_arena_stats").upsert(
      {
        user_id: userId,
        games_played: next.gamesPlayed,
        wins: next.wins,
        best_score: next.bestScore,
        best_streak: next.bestStreak,
        total_correct: next.totalCorrect,
        total_answered: next.totalAnswered,
        total_skipped: next.totalSkipped,
        perfect_speed_count: next.perfectSpeedCount,
        unlocked_badge_count: next.unlockedBadgeCount,
        tournaments_won: next.tournamentsWon,
        tournaments_finalist: next.tournamentsFinalist,
        ladder_matches_won: next.ladderMatchesWon,
        achievements: next.achievements,
        daily_progress: next.dailyProgress,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    return next;
  }

  async listExposures(userId: string): Promise<StoredExposureRow[]> {
    const { data } = await this.db
      .from("trc_quiz_arena_question_exposures")
      .select("*")
      .eq("user_id", userId);
    return (data ?? []).map((r: Record<string, unknown>) => ({
      userId: String(r.user_id),
      questionId: String(r.question_id),
      canonicalFactId: (r.canonical_fact_id as string | null) ?? undefined,
      category: String(r.category),
      subcategory: (r.subcategory as string | null) ?? undefined,
      lastMode: String(r.last_mode),
      lastTournamentId: (r.last_tournament_id as string | null) ?? undefined,
      lastMatchId: (r.last_match_id as string | null) ?? undefined,
      exposureSource: String(r.exposure_source),
      outcome: String(r.outcome) as StoredExposureRow["outcome"],
      fallbackUsed: Boolean(r.fallback_used),
      exposureCount: Number(r.exposure_count ?? 1),
      firstSeenAtIso: String(r.first_seen_at),
      lastSeenAtIso: String(r.last_seen_at),
    }));
  }

  async recordExposures(
    userIds: readonly string[],
    items: Array<{
      questionId: string;
      canonicalFactId?: string;
      category: string;
      subcategory?: string;
      lastMode: string;
      lastTournamentId?: string;
      lastMatchId?: string;
      exposureSource: string;
      outcome: StoredExposureRow["outcome"];
      fallbackUsed?: boolean;
    }>
  ) {
    if (userIds.length === 0 || items.length === 0) return;
    const now = new Date().toISOString();
    const rows = [];
    for (const uid of userIds) {
      for (const item of items) {
        rows.push({
          user_id: uid,
          question_id: item.questionId,
          canonical_fact_id: item.canonicalFactId ?? null,
          category: item.category,
          subcategory: item.subcategory ?? null,
          last_mode: item.lastMode,
          last_tournament_id: item.lastTournamentId ?? null,
          last_match_id: item.lastMatchId ?? null,
          exposure_source: item.exposureSource,
          outcome: item.outcome,
          fallback_used: Boolean(item.fallbackUsed),
          last_seen_at: now,
        });
      }
    }
    const { error } = await this.db.rpc("trc_quiz_arena_record_exposures", {
      p_rows: rows,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async createSoloSession(session: Omit<SoloSessionRecord, "createdAtIso" | "updatedAtIso">) {
    const { data, error } = await this.db
      .from("trc_quiz_arena_solo_sessions")
      .insert({
        id: session.id,
        user_id: session.userId,
        guest_session_id: session.guestSessionId,
        mode: session.mode,
        competitive_mode: session.competitiveMode,
        config: session.config,
        question_ids: session.questionIds,
        secret_answers: session.secretAnswers,
        revealed_indices: session.revealedIndices,
        answers: session.answers,
        status: session.status,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    const r = data as Record<string, unknown>;
    return {
      ...session,
      createdAtIso: String(r.created_at),
      updatedAtIso: String(r.updated_at),
    };
  }

  async getSoloSession(sessionId: string): Promise<SoloSessionRecord | null> {
    const { data } = await this.db
      .from("trc_quiz_arena_solo_sessions")
      .select("*")
      .eq("id", sessionId)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      id: String(r.id),
      userId: (r.user_id as string | null) ?? null,
      guestSessionId: (r.guest_session_id as string | null) ?? null,
      mode: String(r.mode) as SoloSessionRecord["mode"],
      competitiveMode: String(r.competitive_mode) as CompetitiveMode,
      config: (r.config as Record<string, unknown>) ?? {},
      questionIds: (r.question_ids as string[]) ?? [],
      secretAnswers: (r.secret_answers as SoloSessionRecord["secretAnswers"]) ?? {},
      revealedIndices: (r.revealed_indices as number[]) ?? [],
      answers: (r.answers as SoloSessionRecord["answers"]) ?? {},
      status: String(r.status) as SoloSessionRecord["status"],
      createdAtIso: String(r.created_at),
      updatedAtIso: String(r.updated_at),
    };
  }

  async updateSoloSession(sessionId: string, patch: Partial<SoloSessionRecord>) {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.revealedIndices !== undefined) update.revealed_indices = patch.revealedIndices;
    if (patch.answers !== undefined) update.answers = patch.answers;
    if (patch.status !== undefined) update.status = patch.status;
    await this.db.from("trc_quiz_arena_solo_sessions").update(update).eq("id", sessionId);
    return this.getSoloSession(sessionId);
  }

  async createTournament(
    t: Omit<TournamentRecord, "version" | "createdAtIso" | "updatedAtIso">
  ) {
    const { data, error } = await this.db
      .from("trc_quiz_arena_tournaments")
      .insert({
        id: t.id,
        public_slug: t.publicSlug,
        organizer_id: t.organizerId,
        organizer_display_name: t.organizerDisplayName,
        organizer_avatar_id: t.organizerAvatarId,
        official_host_id: t.officialHostId,
        title: t.title,
        description: t.description,
        artwork_theme: t.artworkTheme,
        category: t.category,
        country_subtopic: t.countrySubtopic ?? null,
        difficulty: t.difficulty,
        competitive_mode: t.competitiveMode,
        match_format: t.matchFormat,
        advancing_per_match: t.advancingPerMatch,
        max_capacity: t.maxCapacity,
        questions_per_match: t.questionsPerMatch,
        response_deadline_seconds: t.responseDeadlineSeconds,
        ai_level: t.aiLevel,
        launch_mode: t.launchMode,
        scheduled_start_at: t.scheduledStartAtIso,
        registration_deadline_at: t.registrationDeadlineAtIso,
        check_in_window_minutes: t.checkInWindowMinutes,
        visibility: t.visibility,
        is_room_locked: t.isRoomLocked,
        room_code_hash: t.roomCodeHash,
        room_code_salt: t.roomCodeSalt,
        spectate_token_hash: t.spectateTokenHash,
        spectator_token_public: t.spectatorTokenPublic,
        allow_spectators: t.allowSpectators,
        allow_spectators_without_code: t.allowSpectatorsWithoutCode,
        entry_type: t.entryType,
        entry_fee_coins: t.entryFeeCoins,
        platform_fee_bps_snapshot: t.platformFeeBpsSnapshot,
        prize_distribution: t.prizeDistribution,
        status: t.status,
        rules_locked: t.rulesLocked,
        used_question_ids: t.usedQuestionIds,
        bracket_state: t.bracketState,
        result_state: t.resultState,
        settlement_status: t.settlementStatus,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return mapTournament(data as Record<string, unknown>);
  }

  async getTournamentById(id: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_tournaments")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data ? mapTournament(data as Record<string, unknown>) : null;
  }

  async getTournamentBySlug(slug: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_tournaments")
      .select("*")
      .ilike("public_slug", slug)
      .maybeSingle();
    return data ? mapTournament(data as Record<string, unknown>) : null;
  }

  async listTournaments(limit = 200) {
    const { data } = await this.db
      .from("trc_quiz_arena_tournaments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data ?? []).map((r: Record<string, unknown>) => mapTournament(r));
  }

  async updateTournament(id: string, patch: Partial<TournamentRecord>) {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status !== undefined) update.status = patch.status;
    if (patch.rulesLocked !== undefined) update.rules_locked = patch.rulesLocked;
    if (patch.isRoomLocked !== undefined) update.is_room_locked = patch.isRoomLocked;
    if (patch.roomCodeHash !== undefined) update.room_code_hash = patch.roomCodeHash;
    if (patch.roomCodeSalt !== undefined) update.room_code_salt = patch.roomCodeSalt;
    if (patch.usedQuestionIds !== undefined) update.used_question_ids = patch.usedQuestionIds;
    if (patch.bracketState !== undefined) update.bracket_state = patch.bracketState;
    if (patch.resultState !== undefined) update.result_state = patch.resultState;
    if (patch.settlementStatus !== undefined) update.settlement_status = patch.settlementStatus;
    if (patch.startedAtIso !== undefined) update.started_at = patch.startedAtIso;
    if (patch.completedAtIso !== undefined) update.completed_at = patch.completedAtIso;

    const { data, error } = await this.db
      .from("trc_quiz_arena_tournaments")
      .update(update)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapTournament(data as Record<string, unknown>) : null;
  }

  async listParticipants(tournamentId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_participants")
      .select("*")
      .eq("tournament_id", tournamentId)
      .neq("status", "withdrawn")
      .order("seed", { ascending: true });
    return (data ?? []).map((r: Record<string, unknown>) => mapParticipant(r));
  }

  async listParticipantsForUser(userId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_participants")
      .select("*")
      .eq("user_id", userId)
      .neq("status", "withdrawn");
    return (data ?? []).map((r: Record<string, unknown>) => mapParticipant(r));
  }

  async takeTournamentSlot(params: {
    tournamentId: string;
    userId: string;
    snapshot: {
      avatarId: AvatarId;
      outfitId: StudioOutfitId;
      nameplateId: StudioNameplateId;
    };
    entryId: string | null;
  }) {
    const { data, error } = await this.db.rpc("trc_quiz_arena_take_slot", {
      p_tournament: params.tournamentId,
      p_user: params.userId,
      p_snapshot: {
        avatar_id: params.snapshot.avatarId,
        outfit_id: params.snapshot.outfitId,
        nameplate_id: params.snapshot.nameplateId,
      },
      p_entry_id: params.entryId,
    });
    if (error) throw new Error(error.message);
    const res = data as {
      ok?: boolean;
      reason?: string;
      seed?: number;
      display_name?: string;
    };
    if (!res?.ok) return { ok: false as const, reason: res?.reason ?? "rejected" };
    return {
      ok: true as const,
      seed: Number(res.seed ?? 1),
      displayName: String(res.display_name ?? "TRC Challenger"),
    };
  }

  async updateParticipant(
    tournamentId: string,
    userId: string,
    patch: Partial<ParticipantRecord>
  ) {
    const update: Record<string, unknown> = {};
    if (patch.checkedIn !== undefined) update.checked_in = patch.checkedIn;
    if (patch.seed !== undefined) update.seed = patch.seed;
    if (patch.eliminatedInRound !== undefined) update.eliminated_in_round = patch.eliminatedInRound;
    if (patch.finalPlacement !== undefined) update.final_placement = patch.finalPlacement;
    if (patch.cumulativeScore !== undefined) update.cumulative_score = patch.cumulativeScore;
    if (patch.matchesPlayed !== undefined) update.matches_played = patch.matchesPlayed;
    if (patch.matchesWon !== undefined) update.matches_won = patch.matchesWon;
    if (patch.status !== undefined) update.status = patch.status;
    const { data } = await this.db
      .from("trc_quiz_arena_participants")
      .update(update)
      .eq("tournament_id", tournamentId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();
    return data ? mapParticipant(data as Record<string, unknown>) : null;
  }

  async getRoomCodeAttempt(tournamentId: string, userId: string | null, ipHash: string) {
    let q = this.db
      .from("trc_quiz_arena_room_code_attempts")
      .select("*")
      .eq("tournament_id", tournamentId)
      .eq("ip_hash", ipHash);
    q = userId ? q.eq("user_id", userId) : q.is("user_id", null);
    const { data } = await q.maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      tournamentId,
      userId: (r.user_id as string | null) ?? null,
      ipHash: String(r.ip_hash),
      failedCount: Number(r.failed_count ?? 0),
      lockedUntilIso: (r.locked_until as string | null) ?? null,
      lastAttemptAtIso: String(r.last_attempt_at),
    };
  }

  async upsertRoomCodeAttempt(attempt: RoomCodeAttemptRecord) {
    await this.db.from("trc_quiz_arena_room_code_attempts").upsert(
      {
        tournament_id: attempt.tournamentId,
        user_id: attempt.userId,
        ip_hash: attempt.ipHash,
        failed_count: attempt.failedCount,
        locked_until: attempt.lockedUntilIso,
        last_attempt_at: attempt.lastAttemptAtIso,
      },
      { onConflict: "tournament_id,user_id,ip_hash" }
    );
  }

  async clearRoomCodeAttempts(tournamentId: string, userId: string | null, ipHash: string) {
    let q = this.db
      .from("trc_quiz_arena_room_code_attempts")
      .delete()
      .eq("tournament_id", tournamentId)
      .eq("ip_hash", ipHash);
    q = userId ? q.eq("user_id", userId) : q.is("user_id", null);
    await q;
  }

  async appendRoomCodeAudit(entry: Omit<RoomCodeAuditRecord, "id" | "createdAtIso">) {
    await this.db.from("trc_quiz_arena_room_code_audit").insert({
      tournament_id: entry.tournamentId,
      actor_user_id: entry.actorUserId,
      action: entry.action,
      meta: entry.meta,
    });
  }

  async appendTournamentAudit(entry: Omit<TournamentAuditRecord, "id" | "createdAtIso">) {
    await this.db.from("trc_quiz_arena_tournament_audit").insert({
      tournament_id: entry.tournamentId,
      actor_user_id: entry.actorUserId,
      event_type: entry.eventType,
      details: entry.details,
    });
  }

  async listTournamentAudit(tournamentId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_tournament_audit")
      .select("*")
      .eq("tournament_id", tournamentId)
      .order("created_at", { ascending: false });
    return (data ?? []).map((r: Record<string, unknown>) => ({
      id: Number(r.id),
      tournamentId: String(r.tournament_id),
      actorUserId: (r.actor_user_id as string | null) ?? null,
      eventType: String(r.event_type),
      details: (r.details as Record<string, unknown>) ?? {},
      createdAtIso: String(r.created_at),
    }));
  }

  async createMatch(match: Omit<MatchRecord, "stateVersion" | "createdAtIso" | "updatedAtIso">) {
    const { data, error } = await this.db
      .from("trc_quiz_arena_matches")
      .insert({
        id: match.id,
        tournament_id: match.tournamentId,
        round_number: match.roundNumber,
        match_number: match.matchNumber,
        label: match.label,
        is_final: match.isFinal,
        is_bye: match.isBye,
        advancing_slots: match.advancingSlots,
        competitive_mode: match.competitiveMode,
        status: match.status,
        question_ids: match.questionIds,
        authoritative_state: match.authoritativeState,
        sudden_death_played: match.suddenDeathPlayed,
        sudden_death_note: match.suddenDeathNote,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return mapMatch(data as Record<string, unknown>);
  }

  async upsertMatchPlayers(players: MatchPlayerRecord[]) {
    if (players.length === 0) return;
    await this.db.from("trc_quiz_arena_match_players").upsert(
      players.map((p) => ({
        match_id: p.matchId,
        user_id: p.userId,
        seat: p.seat,
        display_name: p.displayName,
        avatar_id: p.avatarId,
        outfit_id: p.outfitId,
        nameplate_id: p.nameplateId,
        connected: p.connected,
        last_heartbeat_at: p.lastHeartbeatAtIso,
        score: p.score,
        correct_count: p.correctCount,
        incorrect_count: p.incorrectCount,
        skipped_count: p.skippedCount,
        perfect_speed_count: p.perfectSpeedCount,
        ladder_rung: p.ladderRung,
        advanced: p.advanced,
        placement: p.placement,
      })),
      { onConflict: "match_id,user_id" }
    );
  }

  async getMatchById(matchId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_matches")
      .select("*")
      .eq("id", matchId)
      .maybeSingle();
    return data ? mapMatch(data as Record<string, unknown>) : null;
  }

  async listMatchesForTournament(tournamentId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_matches")
      .select("*")
      .eq("tournament_id", tournamentId)
      .order("round_number", { ascending: true })
      .order("match_number", { ascending: true });
    return (data ?? []).map((r: Record<string, unknown>) => mapMatch(r));
  }

  async listMatchPlayers(matchId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_match_players")
      .select("*")
      .eq("match_id", matchId)
      .order("seat", { ascending: true });
    return (data ?? []).map((r: Record<string, unknown>) => mapMatchPlayer(r));
  }

  async commitMatchState(params: {
    matchId: string;
    expectedVersion: number;
    newState: Record<string, unknown>;
    status: MatchRecord["status"];
    events: Array<{
      seq: number;
      eventType: string;
      actorUserId: string | null;
      clientActionId: string | null;
      payload: Record<string, unknown>;
    }>;
    patch?: { suddenDeathPlayed?: boolean; suddenDeathNote?: string | null };
    playerUpdates?: MatchPlayerRecord[];
  }) {
    const { data, error } = await this.db.rpc("trc_quiz_arena_commit_match", {
      p_match_id: params.matchId,
      p_expected_version: params.expectedVersion,
      p_new_state: params.newState,
      p_status: params.status,
      p_events: params.events.map((ev) => ({
        seq: ev.seq,
        event_type: ev.eventType,
        actor_user_id: ev.actorUserId ?? "",
        client_action_id: ev.clientActionId ?? "",
        payload: ev.payload,
      })),
      p_patch: {
        sudden_death_played: params.patch?.suddenDeathPlayed,
        sudden_death_note: params.patch?.suddenDeathNote,
      },
    });
    if (error) throw new Error(error.message);
    const res = data as { ok?: boolean; reason?: string; version?: number };
    if (!res?.ok) {
      return {
        ok: false as const,
        reason: res?.reason ?? "conflict",
        version: res?.version,
      };
    }
    if (params.playerUpdates && params.playerUpdates.length > 0) {
      await this.upsertMatchPlayers(params.playerUpdates);
    }
    return { ok: true as const, version: Number(res.version ?? params.expectedVersion + 1) };
  }

  async recordSpectatorSession(
    session: Omit<SpectatorSessionRecord, "createdAtIso" | "lastSeenAtIso">
  ) {
    await this.db.from("trc_quiz_arena_spectator_sessions").insert({
      id: session.id,
      tournament_id: session.tournamentId,
      viewer_user_id: session.viewerUserId,
      session_token_hash: session.sessionTokenHash,
      role: "spectator",
    });
  }

  async countSpectators(tournamentId: string) {
    const { count } = await this.db
      .from("trc_quiz_arena_spectator_sessions")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", tournamentId);
    return count ?? 0;
  }

  async createEntry(entry: Omit<QuizArenaEntryRecord, "createdAtIso" | "updatedAtIso">) {
    const { data, error } = await this.db
      .from("trc_quiz_arena_entries")
      .insert({
        id: entry.id,
        tournament_id: entry.tournamentId,
        user_id: entry.userId,
        entry_fee_coins: entry.entryFeeCoins,
        daily_bonus_entry_fee_coins: entry.dailyBonusEntryFeeCoins ?? 0,
        referral_entry_fee_coins: entry.referralEntryFeeCoins ?? 0,
        wallet_split_locked: entry.walletSplitLocked ?? false,
        status: entry.status,
        idempotency_key: entry.idempotencyKey,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    const r = data as Record<string, unknown>;
    return {
      ...entry,
      createdAtIso: String(r.created_at),
      updatedAtIso: String(r.updated_at),
    };
  }

  async listEntries(tournamentId: string) {
    const { data } = await this.db
      .from("trc_quiz_arena_entries")
      .select("*")
      .eq("tournament_id", tournamentId);
    return (data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      userId: String(r.user_id),
      entryFeeCoins: Number(r.entry_fee_coins),
      dailyBonusEntryFeeCoins: Number(r.daily_bonus_entry_fee_coins ?? 0),
      referralEntryFeeCoins: Number(r.referral_entry_fee_coins ?? 0),
      walletSplitLocked: Boolean(r.wallet_split_locked),
      status: String(r.status) as QuizArenaEntryRecord["status"],
      idempotencyKey: (r.idempotency_key as string | null) ?? null,
      createdAtIso: String(r.created_at),
      updatedAtIso: String(r.updated_at),
    }));
  }

  async updateEntry(entryId: string, patch: Partial<QuizArenaEntryRecord>): Promise<void> {
    const body: Record<string, unknown> = {};
    if (patch.dailyBonusEntryFeeCoins != null) body.daily_bonus_entry_fee_coins = patch.dailyBonusEntryFeeCoins;
    if (patch.referralEntryFeeCoins != null) body.referral_entry_fee_coins = patch.referralEntryFeeCoins;
    if (patch.walletSplitLocked != null) body.wallet_split_locked = patch.walletSplitLocked;
    if (patch.status != null) body.status = patch.status;
    if (patch.idempotencyKey !== undefined) body.idempotency_key = patch.idempotencyKey;
    if (Object.keys(body).length === 0) return;
    const { data, error } = await this.db
      .from("trc_quiz_arena_entries")
      .update(body)
      .eq("id", entryId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Quiz Arena entry disappeared while saving its wallet source split.");
  }

  async insertLedgerRef(
    ref: Omit<QuizArenaLedgerRefRecord, "id" | "createdAtIso" | "updatedAtIso">
  ) {
    const { data: existing } = await this.db
      .from("trc_quiz_arena_ledger_refs")
      .select("*")
      .eq("idempotency_key", ref.idempotencyKey)
      .maybeSingle();
    if (existing) {
      const r = existing as Record<string, unknown>;
      return {
        ok: false as const,
        existing: {
          id: String(r.id),
          tournamentId: String(r.tournament_id),
          userId: (r.user_id as string | null) ?? null,
          kind: String(r.kind) as QuizArenaLedgerRefRecord["kind"],
          amountTrc: Number(r.amount_trc),
          idempotencyKey: String(r.idempotency_key),
          status: String(r.status) as QuizArenaLedgerRefRecord["status"],
          txnId: (r.txn_id as string | null) ?? null,
          meta: (r.meta as Record<string, unknown> | null) ?? null,
          error: (r.error as string | null) ?? null,
          createdAtIso: String(r.created_at),
          updatedAtIso: String(r.updated_at),
        },
      };
    }

    const { data, error } = await this.db
      .from("trc_quiz_arena_ledger_refs")
      .insert({
        tournament_id: ref.tournamentId,
        user_id: ref.userId,
        kind: ref.kind,
        amount_trc: ref.amountTrc,
        idempotency_key: ref.idempotencyKey,
        status: ref.status,
        txn_id: ref.txnId,
        meta: ref.meta,
        error: ref.error,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    const r = data as Record<string, unknown>;
    return {
      ok: true as const,
      row: {
        id: String(r.id),
        tournamentId: String(r.tournament_id),
        userId: (r.user_id as string | null) ?? null,
        kind: String(r.kind) as QuizArenaLedgerRefRecord["kind"],
        amountTrc: Number(r.amount_trc),
        idempotencyKey: String(r.idempotency_key),
        status: String(r.status) as QuizArenaLedgerRefRecord["status"],
        txnId: (r.txn_id as string | null) ?? null,
        meta: (r.meta as Record<string, unknown> | null) ?? null,
        error: (r.error as string | null) ?? null,
        createdAtIso: String(r.created_at),
        updatedAtIso: String(r.updated_at),
      },
    };
  }

  async updateLedgerRef(idempotencyKey: string, patch: Partial<QuizArenaLedgerRefRecord>) {
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status) update.status = patch.status;
    if (patch.txnId !== undefined) update.txn_id = patch.txnId;
    if (patch.error !== undefined) update.error = patch.error;
    await this.db
      .from("trc_quiz_arena_ledger_refs")
      .update(update)
      .eq("idempotency_key", idempotencyKey);
  }

  async listLedgerRefs(tournamentId?: string) {
    let q = this.db.from("trc_quiz_arena_ledger_refs").select("*");
    if (tournamentId) q = q.eq("tournament_id", tournamentId);
    const { data } = await q;
    return (data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      userId: (r.user_id as string | null) ?? null,
      kind: String(r.kind) as QuizArenaLedgerRefRecord["kind"],
      amountTrc: Number(r.amount_trc),
      idempotencyKey: String(r.idempotency_key),
      status: String(r.status) as QuizArenaLedgerRefRecord["status"],
      txnId: (r.txn_id as string | null) ?? null,
      meta: (r.meta as Record<string, unknown> | null) ?? null,
      error: (r.error as string | null) ?? null,
      createdAtIso: String(r.created_at),
      updatedAtIso: String(r.updated_at),
    }));
  }

  async createDispute(dispute: Omit<DisputeRecord, "id" | "createdAtIso">) {
    const { data, error } = await this.db
      .from("trc_quiz_arena_disputes")
      .insert({
        tournament_id: dispute.tournamentId,
        match_id: dispute.matchId,
        raised_by: dispute.raisedBy,
        category: dispute.category,
        reason: dispute.reason,
        status: dispute.status,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    const r = data as Record<string, unknown>;
    return {
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      matchId: (r.match_id as string | null) ?? null,
      raisedBy: String(r.raised_by),
      category: String(r.category) as DisputeRecord["category"],
      reason: String(r.reason),
      status: String(r.status) as DisputeRecord["status"],
      resolutionNote: (r.resolution_note as string | null) ?? null,
      resolvedBy: (r.resolved_by as string | null) ?? null,
      resolvedAtIso: (r.resolved_at as string | null) ?? null,
      createdAtIso: String(r.created_at),
    };
  }

  async listDisputes(tournamentId?: string) {
    let q = this.db
      .from("trc_quiz_arena_disputes")
      .select("*")
      .order("created_at", { ascending: false });
    if (tournamentId) q = q.eq("tournament_id", tournamentId);
    const { data } = await q;
    return (data ?? []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      matchId: (r.match_id as string | null) ?? null,
      raisedBy: String(r.raised_by),
      category: String(r.category) as DisputeRecord["category"],
      reason: String(r.reason),
      status: String(r.status) as DisputeRecord["status"],
      resolutionNote: (r.resolution_note as string | null) ?? null,
      resolvedBy: (r.resolved_by as string | null) ?? null,
      resolvedAtIso: (r.resolved_at as string | null) ?? null,
      createdAtIso: String(r.created_at),
    }));
  }

  async updateDispute(disputeId: string, patch: Partial<DisputeRecord>) {
    const update: Record<string, unknown> = {};
    if (patch.status) update.status = patch.status;
    if (patch.resolutionNote !== undefined) update.resolution_note = patch.resolutionNote;
    if (patch.resolvedBy !== undefined) update.resolved_by = patch.resolvedBy;
    if (patch.resolvedAtIso !== undefined) update.resolved_at = patch.resolvedAtIso;
    const { data } = await this.db
      .from("trc_quiz_arena_disputes")
      .update(update)
      .eq("id", disputeId)
      .select("*")
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      id: String(r.id),
      tournamentId: String(r.tournament_id),
      matchId: (r.match_id as string | null) ?? null,
      raisedBy: String(r.raised_by),
      category: String(r.category) as DisputeRecord["category"],
      reason: String(r.reason),
      status: String(r.status) as DisputeRecord["status"],
      resolutionNote: (r.resolution_note as string | null) ?? null,
      resolvedBy: (r.resolved_by as string | null) ?? null,
      resolvedAtIso: (r.resolved_at as string | null) ?? null,
      createdAtIso: String(r.created_at),
    };
  }
}

export function createSupabaseQuizArenaStore(): SupabaseQuizArenaStore | null {
  const client = createServiceRoleClient();
  return client ? new SupabaseQuizArenaStore(client) : null;
}
