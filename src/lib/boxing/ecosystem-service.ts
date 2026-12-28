import crypto from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import {
  applyAuthoritativeCombatInput,
  createInitialAuthoritativeBoutState,
  type AuthoritativeInputCommand,
} from "./combat-authority";
import type {
  AuthoritativeBoutState,
  BoxerCompetitiveMetrics,
  BoxingLeaderboardEntry,
  BoxingRoomMode,
  BoxingRoomRecord,
  BoxingRoomStatus,
  BoxingTournamentFixtureRecord,
  ChampionshipLifecycleStatus,
  ChampionshipQualificationRecord,
  DirectChallengeRecord,
  ExtendedPublicBoxerProfile,
  FightRequestKind,
  FightRequestRecord,
  LeaderboardCategory,
  MatchHighlightAspectRatio,
  MatchHighlightRecord,
  MatchTimelineEvent,
  OfficialChampionshipRecord,
  TitleHistoryRecord,
} from "./ecosystem-types";
import { BoxingDomainError } from "./errors";
import {
  buildBoxingLeaderboard,
  calculateProBoutGlicko2,
  computeBoxerRankPositions,
  defaultBoxerGlicko,
} from "./ranking";
import {
  buildLockedTournamentSnapshot,
  computeAttributeGroups,
  computeCareerStage,
  computeLevelFromXp,
  computeOverallRating,
} from "./rules";
import {
  createSupabaseServiceClient,
  getBoxingService,
  isBoxingPersistentStore,
} from "./runtime";
import type { FighterRecord, LockedFighterSnapshot, MatchOutcome } from "./types";
import { computeServerMatchRewards, sanitizeText } from "./validation";

const OFFICIAL_SEASON_1_ID = "11111111-1111-4111-8111-111111110001";

function normalizeMatchHighlightAspectRatio(value: unknown): MatchHighlightAspectRatio {
  return value === "16:9" || value === "4:5" || value === "1:1" || value === "9:16"
    ? value
    : "9:16";
}

interface InternalFighterRuntimeState {
  fighterId: string;
  userId: string;
  rating: number;
  rd: number;
  volatility: number;
  proFights: number;
  proWins: number;
  proLosses: number;
  proDraws: number;
  proKos: number;
  proTkos: number;
  proDecisionWins: number;
  currentWinStreak: number;
  bestWinStreak: number;
  practiceWins: number;
  practiceLosses: number;
  practiceDraws: number;
  practiceKos: number;
  practiceRounds: number;
  practiceSeconds: number;
  likesCount: number;
  giftsReceivedCount: number;
  giftsReceivedTrc: number;
  championshipsWon: number;
  championshipDefences: number;
  inGoodStanding: boolean;
  lastProMatchAt: string | null;
}

class MemoryBoxingEcosystemState {
  runtimeByFighter = new Map<string, InternalFighterRuntimeState>();
  follows = new Map<string, Set<string>>();
  likes = new Map<string, Set<string>>();
  gifts = new Map<
    string,
    Array<{
      id: string;
      fighterId: string;
      ownerUserId: string;
      senderUserId: string;
      grossAmount: number;
      beneficiaryAmount: number;
      publicAnonymous: boolean;
      idempotencyKey: string;
      createdAt: string;
    }>
  >();
  giftIdempotency = new Map<string, { senderUserId: string; result: unknown }>();
  requests = new Map<string, FightRequestRecord & { userId: string }>();
  challenges = new Map<
    string,
    DirectChallengeRecord & { challengerUserId: string; targetUserId: string }
  >();
  queue = new Map<
    string,
    {
      id: string;
      fighterId: string;
      userId: string;
      division: string;
      ratingSnapshot: number;
      minRating: number;
      maxRating: number;
      minRank: number | null;
      maxRank: number | null;
      enqueuedAtMs: number;
      matchedRoomId: string | null;
    }
  >();
  rooms = new Map<
    string,
    BoxingRoomRecord & { redUserId: string; blueUserId: string | null; spectators: Set<string> }
  >();
  pairHistory = new Map<string, number[]>();
  highlights = new Map<string, MatchHighlightRecord & { createdByUserId: string }>();
  fixtures = new Map<string, BoxingTournamentFixtureRecord[]>();
  championships = new Map<string, OfficialChampionshipRecord>();
  qualifications = new Map<string, ChampionshipQualificationRecord[]>();
  titleHistory: TitleHistoryRecord[] = [];
  adminActions: Array<{
    id: number;
    adminUserId: string;
    actionType: string;
    targetId: string;
    reason: string;
    createdAt: string;
  }> = [];

  constructor() {
    this.championships.set(OFFICIAL_SEASON_1_ID, {
      id: OFFICIAL_SEASON_1_ID,
      seasonName: "TRC Heavyweight Championship — Season I",
      division: "Heavyweight",
      status: "registration_open",
      minProWins: 3,
      minRating: 1500,
      championFighterId: null,
      scheduledAt: null,
      createdAt: new Date().toISOString(),
    });
    this.qualifications.set(OFFICIAL_SEASON_1_ID, []);
  }
}

declare global {
  var __trcBoxingEcosystemMem: MemoryBoxingEcosystemState | undefined;
}

function getMem(): MemoryBoxingEcosystemState {
  if (!globalThis.__trcBoxingEcosystemMem) {
    globalThis.__trcBoxingEcosystemMem = new MemoryBoxingEcosystemState();
  }
  return globalThis.__trcBoxingEcosystemMem;
}

function mapDbFighterRow(r: Record<string, unknown>): FighterRecord {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    slot: Number(r.slot) as 1 | 2 | 3,
    name: String(r.name),
    nickname: String(r.nickname ?? ""),
    gender: r.gender as FighterRecord["gender"],
    heightCm: Number(r.height_cm),
    bodyType: r.body_type as FighterRecord["bodyType"],
    fightingStyle: r.fighting_style as FighterRecord["fightingStyle"],
    stance: r.stance as FighterRecord["stance"],
    appearance: r.appearance as FighterRecord["appearance"],
    attributes: r.attributes as FighterRecord["attributes"],
    equippedTechniques: Array.isArray(r.equipped_techniques) ? r.equipped_techniques : [],
    ownedTechniques: [],
    equippedCosmetics: r.equipped_cosmetics as FighterRecord["equippedCosmetics"],
    cosmeticInventoryRefs: [],
    maxTechniqueSlots: Number(r.max_technique_slots ?? 2) === 3 ? 3 : 2,
    trainingPoints: Number(r.training_points ?? 0),
    trainingCredits: Number(r.training_credits ?? 0),
    xp: Number(r.xp ?? 0),
    level: Number(r.level ?? 1),
    careerStage: r.career_stage as FighterRecord["careerStage"],
    division: String(r.division ?? "Welterweight"),
    fightsTotal: Number(r.fights_total ?? 0),
    wins: Number(r.wins ?? 0),
    losses: Number(r.losses ?? 0),
    draws: Number(r.draws ?? 0),
    knockouts: Number(r.knockouts ?? 0),
    tournamentsEntered: Number(r.tournaments_entered ?? 0),
    championshipsWon: Number(r.championships_won ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapDbRoomRow(r: Record<string, unknown>): BoxingRoomRecord {
  return {
    id: String(r.id),
    roomMode: r.room_mode as BoxingRoomMode,
    visibility: (r.visibility === "private" ? "private" : "public") as "public" | "private",
    status: r.status as BoxingRoomStatus,
    division: String(r.division ?? "Welterweight"),
    roundsScheduled: Number(r.rounds_scheduled ?? 3),
    redFighterId: String(r.red_fighter_id),
    redSnapshot: r.red_snapshot as LockedFighterSnapshot,
    blueFighterId: r.blue_fighter_id ? String(r.blue_fighter_id) : null,
    blueSnapshot: (r.blue_snapshot as LockedFighterSnapshot | null) ?? null,
    sourceRequestId: r.source_request_id ? String(r.source_request_id) : null,
    sourceChallengeId: r.source_challenge_id ? String(r.source_challenge_id) : null,
    tournamentId: r.tournament_id ? String(r.tournament_id) : null,
    championshipId: r.championship_id ? String(r.championship_id) : null,
    winnerFighterId: r.winner_fighter_id ? String(r.winner_fighter_id) : null,
    spectatorsCount: Number(r.spectators_count ?? 0),
    combatState: r.combat_state as AuthoritativeBoutState,
    scheduledAt: r.scheduled_at ? String(r.scheduled_at) : null,
    startedAt: r.started_at ? String(r.started_at) : null,
    completedAt: r.completed_at ? String(r.completed_at) : null,
    createdAt: String(r.created_at),
  };
}

function mapDbChampionshipRow(r: Record<string, unknown>): OfficialChampionshipRecord {
  return {
    id: String(r.id),
    seasonName: String(r.season_name),
    division: "Heavyweight",
    status: r.status as ChampionshipLifecycleStatus,
    minProWins: Number(r.min_pro_wins ?? 3),
    minRating: Number(r.min_rating ?? 1500),
    championFighterId: r.champion_fighter_id ? String(r.champion_fighter_id) : null,
    scheduledAt: r.scheduled_at ? String(r.scheduled_at) : null,
    createdAt: String(r.created_at),
  };
}

export class BoxingEcosystemService {
  private readonly mem: MemoryBoxingEcosystemState;

  constructor(private readonly forceMemory = false) {
    this.mem = forceMemory ? new MemoryBoxingEcosystemState() : getMem();
  }

  private get persistent(): boolean {
    return !this.forceMemory && isBoxingPersistentStore();
  }

  private ensureRuntime(f: FighterRecord): InternalFighterRuntimeState {
    let rt = this.mem.runtimeByFighter.get(f.id);
    if (!rt) {
      const def = defaultBoxerGlicko();
      rt = {
        fighterId: f.id,
        userId: f.userId,
        rating: def.rating,
        rd: def.rd,
        volatility: def.volatility,
        proFights: f.fightsTotal,
        proWins: f.wins,
        proLosses: f.losses,
        proDraws: f.draws,
        proKos: f.knockouts,
        proTkos: 0,
        proDecisionWins: Math.max(0, f.wins - f.knockouts),
        currentWinStreak: 0,
        bestWinStreak: 0,
        practiceWins: 0,
        practiceLosses: 0,
        practiceDraws: 0,
        practiceKos: 0,
        practiceRounds: 0,
        practiceSeconds: 0,
        likesCount: 0,
        giftsReceivedCount: 0,
        giftsReceivedTrc: 0,
        championshipsWon: f.championshipsWon,
        championshipDefences: 0,
        inGoodStanding: true,
        lastProMatchAt: null,
      };
      this.mem.runtimeByFighter.set(f.id, rt);
    }
    return rt;
  }

  private async listAllActiveFighterRowsInternal(): Promise<
    Array<{ fighter: FighterRecord; raw: Record<string, unknown> | null }>
  > {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_fighters")
        .select("*")
        .eq("is_archived", false);
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      return (data ?? []).map((r: Record<string, unknown>) => ({
        fighter: mapDbFighterRow(r),
        raw: r,
      }));
    }

    const svc = getBoxingService();
    const internal = svc.store as unknown as { fighters?: Map<string, FighterRecord> };
    return (internal.fighters ? [...internal.fighters.values()] : []).map((fighter) => ({
      fighter,
      raw: null,
    }));
  }

  private async listAllActiveFightersInternal(): Promise<FighterRecord[]> {
    const rows = await this.listAllActiveFighterRowsInternal();
    return rows.map((x) => x.fighter);
  }

  async getFighterMetricsMap(): Promise<Map<string, BoxerCompetitiveMetrics>> {
    const rows = await this.listAllActiveFighterRowsInternal();

    const followCountsByFighter = new Map<string, number>();
    if (this.persistent && rows.length > 0) {
      const db = createSupabaseServiceClient();
      const ids = rows.map((x) => x.fighter.id);
      const { data: followRows } = await db
        .from("trc_page_follows")
        .select("target_id")
        .eq("target_type", "boxer")
        .in("target_id", ids);
      for (const fr of followRows ?? []) {
        const fid = String(fr.target_id);
        followCountsByFighter.set(fid, (followCountsByFighter.get(fid) ?? 0) + 1);
      }
    }

    const def = defaultBoxerGlicko();
    const partial = rows.map(({ fighter: f, raw }) => {
      if (raw) {
        const proWins = Number(raw.pro_wins ?? 0);
        const proKos = Number(raw.pro_kos ?? 0);
        const proTkos = Number(raw.pro_tkos ?? 0);
        return {
          fighterId: f.id,
          name: f.name,
          nickname: f.nickname,
          gender: f.gender,
          division: f.division,
          fightingStyle: f.fightingStyle,
          stance: f.stance,
          rating: Number(raw.rating ?? def.rating),
          rd: Number(raw.rd ?? def.rd),
          volatility: Number(raw.volatility ?? def.volatility),
          proFights: Number(raw.pro_fights ?? 0),
          proWins,
          proLosses: Number(raw.pro_losses ?? 0),
          proDraws: Number(raw.pro_draws ?? 0),
          proKos,
          proTkos,
          proDecisionWins: Number(raw.pro_decision_wins ?? 0),
          knockoutPercentage:
            proWins > 0 ? Math.round(((proKos + proTkos) / proWins) * 1000) / 10 : 0,
          currentWinStreak: Number(raw.current_win_streak ?? 0),
          bestWinStreak: Number(raw.best_win_streak ?? 0),
          practiceWins: Number(raw.practice_wins ?? 0),
          practiceLosses: Number(raw.practice_losses ?? 0),
          practiceDraws: Number(raw.practice_draws ?? 0),
          practiceKos: Number(raw.practice_kos ?? 0),
          practiceRounds: Number(raw.practice_rounds ?? 0),
          practiceSeconds: Number(raw.practice_seconds ?? 0),
          followersCount: followCountsByFighter.get(f.id) ?? 0,
          likesCount: Number(raw.likes_count ?? 0),
          giftsReceivedCount: Number(raw.gifts_received_count ?? 0),
          giftsReceivedTrc: Number(raw.gifts_received_trc ?? 0),
          championshipsWon: Number(raw.championships_won ?? 0),
          championshipDefences: Number(raw.championship_defences ?? 0),
          inGoodStanding: raw.in_good_standing !== false,
          lastProMatchAt: raw.last_pro_match_at ? String(raw.last_pro_match_at) : null,
        };
      }

      const rt = this.ensureRuntime(f);
      const followersCount = this.mem.follows.get(f.id)?.size ?? 0;
      const likesCount = this.mem.likes.get(f.id)?.size ?? rt.likesCount;
      return {
        fighterId: f.id,
        name: f.name,
        nickname: f.nickname,
        gender: f.gender,
        division: f.division,
        fightingStyle: f.fightingStyle,
        stance: f.stance,
        rating: rt.rating,
        rd: rt.rd,
        volatility: rt.volatility,
        proFights: rt.proFights,
        proWins: rt.proWins,
        proLosses: rt.proLosses,
        proDraws: rt.proDraws,
        proKos: rt.proKos,
        proTkos: rt.proTkos,
        proDecisionWins: rt.proDecisionWins,
        knockoutPercentage:
          rt.proWins > 0 ? Math.round(((rt.proKos + rt.proTkos) / rt.proWins) * 1000) / 10 : 0,
        currentWinStreak: rt.currentWinStreak,
        bestWinStreak: rt.bestWinStreak,
        practiceWins: rt.practiceWins,
        practiceLosses: rt.practiceLosses,
        practiceDraws: rt.practiceDraws,
        practiceKos: rt.practiceKos,
        practiceRounds: rt.practiceRounds,
        practiceSeconds: rt.practiceSeconds,
        followersCount,
        likesCount,
        giftsReceivedCount: rt.giftsReceivedCount,
        giftsReceivedTrc: rt.giftsReceivedTrc,
        championshipsWon: rt.championshipsWon,
        championshipDefences: rt.championshipDefences,
        inGoodStanding: rt.inGoodStanding,
        lastProMatchAt: rt.lastProMatchAt,
      };
    });

    const ranks = computeBoxerRankPositions(partial);
    const out = new Map<string, BoxerCompetitiveMetrics>();
    for (const row of partial) {
      out.set(row.fighterId, {
        ...row,
        overallRank: ranks.overallRankByFighter.get(row.fighterId) ?? 0,
        divisionRank: ranks.divisionRankByFighter.get(row.fighterId) ?? 0,
      });
    }
    return out;
  }

  async getExtendedPublicProfile(fighterId: string): Promise<ExtendedPublicBoxerProfile | null> {
    const baseFighters = await this.listAllActiveFightersInternal();
    const f = baseFighters.find((x) => x.id === fighterId);
    if (!f) return null;

    const metricsMap = await this.getFighterMetricsMap();
    const metrics = metricsMap.get(fighterId)!;
    const recentMatches = await getBoxingService().listFighterMatches(fighterId, 12);

    let upcomingRooms: ExtendedPublicBoxerProfile["upcomingRooms"] = [];
    let recentGifts: ExtendedPublicBoxerProfile["recentGifts"] = [];

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: roomRows } = await db
        .from("trc_bx_rooms")
        .select("*")
        .eq("visibility", "public")
        .in("status", ["waiting", "scheduled", "live"])
        .or(`red_fighter_id.eq.${fighterId},blue_fighter_id.eq.${fighterId}`)
        .order("created_at", { ascending: false })
        .limit(6);

      upcomingRooms = (roomRows ?? []).map((raw: Record<string, unknown>) => {
        const r = mapDbRoomRow(raw);
        return {
          roomId: r.id,
          opponentName:
            r.redFighterId === fighterId
              ? r.blueSnapshot?.name ?? "Open Slot"
              : r.redSnapshot.name,
          roomMode: r.roomMode,
          status: r.status,
          scheduledAt: r.scheduledAt,
        };
      });

      const { data: giftRows } = await db
        .from("trc_bx_fighter_gifts")
        .select("id, gross_amount, beneficiary_amount, public_anonymous, created_at")
        .eq("fighter_id", fighterId)
        .order("created_at", { ascending: false })
        .limit(12);

      recentGifts = (giftRows ?? []).map((g: Record<string, unknown>) => ({
        id: String(g.id),
        grossAmount: Number(g.gross_amount),
        beneficiaryAmount: Number(g.beneficiary_amount),
        publicAnonymous: Boolean(g.public_anonymous),
        createdAt: String(g.created_at),
      }));
    } else {
      upcomingRooms = [...this.mem.rooms.values()]
        .filter(
          (r) =>
            r.visibility === "public" &&
            (r.status === "waiting" || r.status === "scheduled" || r.status === "live") &&
            (r.redFighterId === fighterId || r.blueFighterId === fighterId),
        )
        .slice(0, 6)
        .map((r) => ({
          roomId: r.id,
          opponentName:
            r.redFighterId === fighterId
              ? r.blueSnapshot?.name ?? "Open Slot"
              : r.redSnapshot.name,
          roomMode: r.roomMode,
          status: r.status,
          scheduledAt: r.scheduledAt,
        }));

      recentGifts = (this.mem.gifts.get(fighterId) ?? []).slice(0, 12).map((g) => ({
        id: g.id,
        grossAmount: g.grossAmount,
        beneficiaryAmount: g.beneficiaryAmount,
        publicAnonymous: g.publicAnonymous,
        createdAt: g.createdAt,
      }));
    }

    const achievements: string[] = [];
    if (metrics.proWins >= 1) achievements.push("First Pro Victory");
    if (metrics.proKos >= 1) achievements.push("Knockout Artist");
    if (metrics.bestWinStreak >= 3) achievements.push("3-Bout Unbeaten Run");
    if (metrics.championshipsWon >= 1) achievements.push("TRC Title Holder");

    return {
      id: f.id,
      name: f.name,
      nickname: f.nickname,
      gender: f.gender,
      heightCm: f.heightCm,
      bodyType: f.bodyType,
      fightingStyle: f.fightingStyle,
      stance: f.stance,
      appearance: f.appearance,
      equippedCosmetics: f.equippedCosmetics,
      equippedTechniques: f.equippedTechniques,
      attributeGroups: computeAttributeGroups(f.attributes),
      overallAttributeRating: computeOverallRating(f.attributes),
      level: f.level,
      careerStage: f.careerStage,
      division: f.division,
      metrics,
      recentMatches,
      upcomingRooms,
      recentGifts,
      achievements,
    };
  }

  // -------------------------------------------------------------------------
  // Social: Boxer Follows, Unique Likes & Owner-Verified Gift Attribution
  // -------------------------------------------------------------------------

  async toggleFollowBoxer(userId: string, fighterId: string) {
    const fighters = await this.listAllActiveFightersInternal();
    const target = fighters.find((f) => f.id === fighterId);
    if (!target) throw new BoxingDomainError("NOT_FOUND", "Boxer not found.", 404);
    if (target.userId === userId) {
      throw new BoxingDomainError("SELF_FOLLOW", "You cannot follow your own boxer.", 400);
    }

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: existing } = await db
        .from("trc_page_follows")
        .select("id")
        .eq("follower_user_id", userId)
        .eq("target_type", "boxer")
        .eq("target_id", fighterId)
        .maybeSingle();

      const willFollow = !existing;
      let usedUserRpc = false;

      try {
        const userDb = await createClient();
        const {
          data: { user: sessionUser },
        } = await userDb.auth.getUser();
        if (sessionUser?.id === userId) {
          const { error } = await userDb.rpc(
            willFollow ? "trc_follow_page" : "trc_unfollow_page",
            { p_target_type: "boxer", p_target_id: fighterId },
          );
          if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);
          usedUserRpc = true;
        }
      } catch (err) {
        if (err instanceof BoxingDomainError) throw err;
      }

      if (!usedUserRpc) {
        if (willFollow) {
          const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
          const { count: recentCount } = await db
            .from("trc_page_follows")
            .select("id", { count: "exact", head: true })
            .eq("follower_user_id", userId)
            .eq("is_mandatory", false)
            .gte("created_at", cutoff);
          if ((recentCount ?? 0) >= 60) {
            throw new BoxingDomainError("RATE_LIMIT", "Follow rate limit reached.", 429);
          }
          const { error } = await db.from("trc_page_follows").insert({
            follower_user_id: userId,
            target_type: "boxer",
            target_id: fighterId,
            is_mandatory: false,
          });
          if (error && error.code !== "23505") {
            throw new BoxingDomainError("DB_ERROR", error.message, 400);
          }
        } else {
          const { error } = await db
            .from("trc_page_follows")
            .delete()
            .eq("follower_user_id", userId)
            .eq("target_type", "boxer")
            .eq("target_id", fighterId)
            .eq("is_mandatory", false);
          if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);
        }
      }

      const { count } = await db
        .from("trc_page_follows")
        .select("id", { count: "exact", head: true })
        .eq("target_type", "boxer")
        .eq("target_id", fighterId);

      return { fighterId, following: willFollow, followersCount: count ?? 0 };
    }

    if (!this.mem.follows.has(fighterId)) this.mem.follows.set(fighterId, new Set());
    const set = this.mem.follows.get(fighterId)!;
    const following = !set.has(userId);
    if (following) set.add(userId);
    else set.delete(userId);

    return { fighterId, following, followersCount: set.size };
  }

  async toggleLikeBoxer(userId: string, fighterId: string) {
    const fighters = await this.listAllActiveFightersInternal();
    const target = fighters.find((f) => f.id === fighterId);
    if (!target) throw new BoxingDomainError("NOT_FOUND", "Boxer not found.", 404);
    if (target.userId === userId) {
      throw new BoxingDomainError("SELF_LIKE", "Members cannot like their own boxer.", 400);
    }

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db.rpc("trc_bx_toggle_like", {
        p_user_id: userId,
        p_fighter_id: fighterId,
      });
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);
      return data as { liked: boolean; likes_count: number };
    }

    if (!this.mem.likes.has(fighterId)) this.mem.likes.set(fighterId, new Set());
    const set = this.mem.likes.get(fighterId)!;
    const liked = !set.has(userId);
    if (liked) set.add(userId);
    else set.delete(userId);
    const rt = this.ensureRuntime(target);
    rt.likesCount = set.size;
    return { liked, likes_count: set.size };
  }

  /**
   * Sends a TRC Coin gift targeting a specific boxer.
   * Server ALWAYS resolves fighter.userId as the gift beneficiary and rejects client overrides.
   */
  async giftBoxer(params: {
    senderUserId: string;
    fighterId: string;
    amountTrc: number;
    idempotencyKey: string;
    publicAnonymous?: boolean;
    roomId?: string | null;
  }) {
    const key = sanitizeText(params.idempotencyKey, 120);
    if (key.length < 8) {
      throw new BoxingDomainError("INVALID_IDEMPOTENCY", "Idempotency key required.", 400);
    }
    if (!Number.isFinite(params.amountTrc) || params.amountTrc <= 0) {
      throw new BoxingDomainError("INVALID_AMOUNT", "Gift amount must be positive.", 400);
    }

    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter) throw new BoxingDomainError("NOT_FOUND", "Boxer not found.", 404);
    if (fighter.userId === params.senderUserId) {
      throw new BoxingDomainError("SELF_GIFT", "Cannot gift your own boxer.", 400);
    }

    const amount = Math.round(params.amountTrc * 10000) / 10000;

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: existing } = await db
        .from("trc_bx_fighter_gifts")
        .select("*")
        .eq("idempotency_key", key)
        .maybeSingle();

      if (existing) {
        if (String(existing.sender_user_id) !== params.senderUserId) {
          throw new BoxingDomainError("IDEMPOTENCY_CONFLICT", "Idempotency key used by another sender.", 409);
        }
        const gross = Number(existing.gross_amount);
        const ben = Number(existing.beneficiary_amount);
        return {
          ok: true,
          idempotent: true,
          giftId: String(existing.gift_id ?? existing.id),
          fighterId: fighter.id,
          beneficiaryOwnerId: String(existing.owner_user_id),
          grossAmount: gross,
          platformFeeAmount: Math.round((gross - ben) * 10000) / 10000,
          beneficiaryAmount: ben,
        };
      }

      const userDb = await createClient();
      const {
        data: { user: sessionUser },
      } = await userDb.auth.getUser();
      if (!sessionUser || sessionUser.id !== params.senderUserId) {
        throw new BoxingDomainError("UNAUTHENTICATED", "Active member session required to send TRC Coin gift.", 401);
      }

      const { data: giftData, error: giftErr } = await userDb.rpc("trc_send_gift", {
        p_payload: {
          amount,
          idempotency_key: key,
          beneficiary_profile_id: fighter.userId,
          programme_code: "standard_member_gift",
          posted_by_user_id: params.senderUserId,
          public_anonymous: Boolean(params.publicAnonymous),
          content_type: "boxer",
          content_id: fighter.id,
        },
      });
      if (giftErr) {
        const msg = giftErr.message || "Gift transaction failed.";
        const status = /insufficient/i.test(msg) ? 402 : 400;
        const code = /insufficient/i.test(msg) ? "INSUFFICIENT_BALANCE" : "GIFT_ERROR";
        throw new BoxingDomainError(code, msg, status);
      }

      const resJson = (giftData ?? {}) as Record<string, unknown>;
      const giftId = String(resJson.gift_id ?? crypto.randomUUID());
      const platformFeeAmount = Number(resJson.platform_fee_amount ?? 0);
      const beneficiaryAmount = Number(resJson.beneficiary_amount ?? 0);
      const idempotent = Boolean(resJson.idempotent);

      const { data: inserted } = await db
        .from("trc_bx_fighter_gifts")
        .upsert(
          {
            fighter_id: fighter.id,
            owner_user_id: fighter.userId,
            sender_user_id: params.senderUserId,
            gift_id: giftId,
            room_id: params.roomId ?? null,
            gross_amount: amount,
            beneficiary_amount: beneficiaryAmount,
            public_anonymous: Boolean(params.publicAnonymous),
            idempotency_key: key,
          },
          { onConflict: "idempotency_key", ignoreDuplicates: true },
        )
        .select("id")
        .maybeSingle();

      if (inserted && !idempotent) {
        const { data: fRow } = await db
          .from("trc_bx_fighters")
          .select("gifts_received_count, gifts_received_trc")
          .eq("id", fighter.id)
          .single();
        await db
          .from("trc_bx_fighters")
          .update({
            gifts_received_count: Number(fRow?.gifts_received_count ?? 0) + 1,
            gifts_received_trc:
              Math.round((Number(fRow?.gifts_received_trc ?? 0) + amount) * 10000) / 10000,
          })
          .eq("id", fighter.id);
      }

      return {
        ok: true,
        idempotent,
        giftId,
        fighterId: fighter.id,
        beneficiaryOwnerId: fighter.userId,
        grossAmount: amount,
        platformFeeAmount,
        beneficiaryAmount,
      };
    }

    const existing = this.mem.giftIdempotency.get(key);
    if (existing) {
      if (existing.senderUserId !== params.senderUserId) {
        throw new BoxingDomainError("IDEMPOTENCY_CONFLICT", "Idempotency key used by another sender.", 409);
      }
      return { ...(existing.result as Record<string, unknown>), idempotent: true };
    }

    const platformFee = Math.round(amount * 0.1 * 10000) / 10000;
    const beneficiaryAmount = Math.round((amount - platformFee) * 10000) / 10000;

    const svc = getBoxingService();
    const memStore = svc.store as unknown as {
      userWallets?: Map<string, number>;
    };
    if (memStore.userWallets) {
      const senderBal = memStore.userWallets.get(params.senderUserId) ?? 0;
      if (senderBal < amount) {
        throw new BoxingDomainError("INSUFFICIENT_BALANCE", "Insufficient ordinary TRC Coin for gift.", 402);
      }
      memStore.userWallets.set(params.senderUserId, Math.round((senderBal - amount) * 10000) / 10000);
      const ownerBal = memStore.userWallets.get(fighter.userId) ?? 0;
      memStore.userWallets.set(fighter.userId, Math.round((ownerBal + beneficiaryAmount) * 10000) / 10000);
    }

    const rt = this.ensureRuntime(fighter);
    rt.giftsReceivedCount += 1;
    rt.giftsReceivedTrc = Math.round((rt.giftsReceivedTrc + amount) * 10000) / 10000;

    const record = {
      id: crypto.randomUUID(),
      fighterId: fighter.id,
      ownerUserId: fighter.userId,
      senderUserId: params.senderUserId,
      grossAmount: amount,
      beneficiaryAmount,
      publicAnonymous: Boolean(params.publicAnonymous),
      idempotencyKey: key,
      createdAt: new Date().toISOString(),
    };
    if (!this.mem.gifts.has(fighter.id)) this.mem.gifts.set(fighter.id, []);
    this.mem.gifts.get(fighter.id)!.unshift(record);

    const res = {
      ok: true,
      idempotent: false,
      giftId: record.id,
      fighterId: fighter.id,
      beneficiaryOwnerId: fighter.userId,
      grossAmount: amount,
      platformFeeAmount: platformFee,
      beneficiaryAmount,
    };
    this.mem.giftIdempotency.set(key, { senderUserId: params.senderUserId, result: res });
    return res;
  }

  // -------------------------------------------------------------------------
  // Public Ranked Fight Requests & Tournament Entry Requests
  // -------------------------------------------------------------------------

  async listFightRequests(filters?: {
    division?: string;
    requestKind?: FightRequestKind;
    minRating?: number;
    maxRating?: number;
    maxRank?: number;
    status?: FightRequestRecord["status"];
  }): Promise<FightRequestRecord[]> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      let q = db
        .from("trc_bx_fight_requests")
        .select("*")
        .eq("is_public", true)
        .eq("status", filters?.status ?? "open")
        .order("created_at", { ascending: false })
        .limit(80);
      if (filters?.division && filters.division !== "all") {
        q = q.eq("division", filters.division);
      }
      if (filters?.requestKind) {
        q = q.eq("request_kind", filters.requestKind);
      }
      const { data, error } = await q;
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);

      const fighters = await this.listAllActiveFightersInternal();
      const nameById = new Map(fighters.map((f) => [f.id, f.name]));

      return (data ?? [])
        .map((r: Record<string, unknown>): FightRequestRecord => ({
          id: String(r.id),
          requestKind: r.request_kind as FightRequestKind,
          fighterId: String(r.fighter_id),
          fighterName: nameById.get(String(r.fighter_id)) ?? "TRC Boxer",
          division: String(r.division),
          minRating: Number(r.min_rating),
          maxRating: Number(r.max_rating),
          minRank: r.min_rank !== null ? Number(r.min_rank) : null,
          maxRank: r.max_rank !== null ? Number(r.max_rank) : null,
          preferredRounds: Number(r.preferred_rounds ?? 3),
          preferredSchedule: String(r.preferred_schedule ?? "Flexible"),
          description: String(r.description ?? ""),
          tournamentId: r.tournament_id ? String(r.tournament_id) : null,
          requesterRatingSnapshot: Number(r.requester_rating_snapshot),
          requesterRankSnapshot:
            r.requester_rank_snapshot !== null ? Number(r.requester_rank_snapshot) : null,
          isPublic: Boolean(r.is_public),
          status: r.status as FightRequestRecord["status"],
          acceptedByFighterId: r.accepted_by_fighter_id ? String(r.accepted_by_fighter_id) : null,
          acceptedRoomId: r.accepted_room_id ? String(r.accepted_room_id) : null,
          createdAt: String(r.created_at),
        }))
        .filter((r) => {
          if (filters?.minRating !== undefined && r.maxRating < filters.minRating) return false;
          if (filters?.maxRating !== undefined && r.minRating > filters.maxRating) return false;
          if (filters?.maxRank !== undefined && r.minRank !== null && r.minRank > filters.maxRank) {
            return false;
          }
          return true;
        });
    }

    return [...this.mem.requests.values()]
      .filter((r) => {
        if (filters?.status && r.status !== filters.status) return false;
        if (!filters?.status && r.status !== "open") return false;
        if (filters?.division && filters.division !== "all" && r.division !== filters.division) return false;
        if (filters?.requestKind && r.requestKind !== filters.requestKind) return false;
        if (filters?.minRating !== undefined && r.maxRating < filters.minRating) return false;
        if (filters?.maxRating !== undefined && r.minRating > filters.maxRating) return false;
        if (filters?.maxRank !== undefined && r.minRank !== null && r.minRank > filters.maxRank) return false;
        return r.isPublic;
      })
      .map(({ userId: _u, ...pub }) => structuredClone(pub));
  }

  /**
   * Publishes a Fight Request verifying server-side fighter rating and rank snapshot.
   * NEVER mutates fighter rating on posting.
   */
  async publishFightRequest(params: {
    userId: string;
    fighterId: string;
    requestKind: FightRequestKind;
    minRating: number;
    maxRating: number;
    minRank?: number | null;
    maxRank?: number | null;
    preferredRounds?: number;
    preferredSchedule?: string;
    description?: string;
    tournamentId?: string | null;
  }): Promise<FightRequestRecord> {
    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter || fighter.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Selected boxer not found on your account.", 403);
    }

    const minR = Math.max(100, Math.min(3500, Math.round(params.minRating)));
    const maxR = Math.max(minR, Math.min(3500, Math.round(params.maxRating)));
    const minRank = params.minRank ? Math.max(1, Math.round(params.minRank)) : null;
    const maxRank =
      params.maxRank !== null && params.maxRank !== undefined
        ? Math.max(minRank ?? 1, Math.round(params.maxRank))
        : null;

    const metricsMap = await this.getFighterMetricsMap();
    const metrics = metricsMap.get(fighter.id)!;
    const rounds = Math.max(3, Math.min(12, Math.round(params.preferredRounds ?? 3)));
    const schedule = sanitizeText(params.preferredSchedule ?? "Flexible", 64) || "Flexible";
    const description = sanitizeText(params.description ?? "", 240);

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_fight_requests")
        .insert({
          request_kind: params.requestKind,
          fighter_id: fighter.id,
          user_id: params.userId,
          division: fighter.division,
          min_rating: minR,
          max_rating: maxR,
          min_rank: minRank,
          max_rank: maxRank,
          preferred_rounds: rounds,
          preferred_schedule: schedule,
          description,
          tournament_id: params.tournamentId ?? null,
          requester_rating_snapshot: metrics.rating,
          requester_rank_snapshot: metrics.divisionRank,
          is_public: true,
          status: "open",
        })
        .select("*")
        .single();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);

      return {
        id: String(data.id),
        requestKind: data.request_kind as FightRequestKind,
        fighterId: fighter.id,
        fighterName: fighter.name,
        division: fighter.division,
        minRating: minR,
        maxRating: maxR,
        minRank,
        maxRank,
        preferredRounds: rounds,
        preferredSchedule: schedule,
        description,
        tournamentId: data.tournament_id ? String(data.tournament_id) : null,
        requesterRatingSnapshot: Number(data.requester_rating_snapshot),
        requesterRankSnapshot:
          data.requester_rank_snapshot !== null ? Number(data.requester_rank_snapshot) : null,
        isPublic: true,
        status: "open",
        acceptedByFighterId: null,
        acceptedRoomId: null,
        createdAt: String(data.created_at),
      };
    }

    const rec: FightRequestRecord & { userId: string } = {
      id: crypto.randomUUID(),
      userId: params.userId,
      requestKind: params.requestKind,
      fighterId: fighter.id,
      fighterName: fighter.name,
      division: fighter.division,
      minRating: minR,
      maxRating: maxR,
      minRank,
      maxRank,
      preferredRounds: rounds,
      preferredSchedule: schedule,
      description,
      tournamentId: params.tournamentId ?? null,
      requesterRatingSnapshot: metrics.rating,
      requesterRankSnapshot: metrics.divisionRank,
      isPublic: true,
      status: "open",
      acceptedByFighterId: null,
      acceptedRoomId: null,
      createdAt: new Date().toISOString(),
    };
    this.mem.requests.set(rec.id, rec);
    const { userId: _omit, ...pub } = rec;
    return structuredClone(pub);
  }

  async withdrawFightRequest(userId: string, requestId: string): Promise<{ withdrawn: true }> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: row } = await db
        .from("trc_bx_fight_requests")
        .select("id, user_id, status")
        .eq("id", requestId)
        .maybeSingle();
      if (!row) throw new BoxingDomainError("NOT_FOUND", "Fight request not found.", 404);
      if (String(row.user_id) !== userId) {
        throw new BoxingDomainError("FORBIDDEN", "Not your request.", 403);
      }
      if (row.status !== "open") {
        throw new BoxingDomainError("CONFLICT", "Request is no longer open.", 409);
      }
      const { error } = await db
        .from("trc_bx_fight_requests")
        .update({ status: "withdrawn", updated_at: new Date().toISOString() })
        .eq("id", requestId)
        .eq("user_id", userId)
        .eq("status", "open");
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);
      return { withdrawn: true };
    }

    const req = this.mem.requests.get(requestId);
    if (!req) throw new BoxingDomainError("NOT_FOUND", "Fight request not found.", 404);
    if (req.userId !== userId) throw new BoxingDomainError("FORBIDDEN", "Not your request.", 403);
    if (req.status !== "open") throw new BoxingDomainError("CONFLICT", "Request is no longer open.", 409);
    req.status = "withdrawn";
    return { withdrawn: true };
  }

  async acceptFightRequest(params: {
    userId: string;
    requestId: string;
    acceptorFighterId: string;
  }): Promise<{ request: FightRequestRecord; room: BoxingRoomRecord }> {
    let reqUserId: string;
    let reqFighterId: string;
    let reqKind: FightRequestKind;
    let reqDivision: string;
    let reqMinRating: number;
    let reqMaxRating: number;
    let reqMinRank: number | null;
    let reqMaxRank: number | null;
    let reqPreferredRounds: number;
    let reqTournamentId: string | null;
    let memReq: (FightRequestRecord & { userId: string }) | undefined;

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: r, error } = await db
        .from("trc_bx_fight_requests")
        .select("*")
        .eq("id", params.requestId)
        .maybeSingle();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      if (!r) throw new BoxingDomainError("NOT_FOUND", "Fight request not found.", 404);
      if (r.status !== "open") {
        throw new BoxingDomainError("CONFLICT", "Request already filled or withdrawn.", 409);
      }
      reqUserId = String(r.user_id);
      reqFighterId = String(r.fighter_id);
      reqKind = r.request_kind as FightRequestKind;
      reqDivision = String(r.division);
      reqMinRating = Number(r.min_rating);
      reqMaxRating = Number(r.max_rating);
      reqMinRank = r.min_rank !== null ? Number(r.min_rank) : null;
      reqMaxRank = r.max_rank !== null ? Number(r.max_rank) : null;
      reqPreferredRounds = Number(r.preferred_rounds ?? 3);
      reqTournamentId = r.tournament_id ? String(r.tournament_id) : null;
    } else {
      memReq = this.mem.requests.get(params.requestId);
      if (!memReq) throw new BoxingDomainError("NOT_FOUND", "Fight request not found.", 404);
      if (memReq.status !== "open") {
        throw new BoxingDomainError("CONFLICT", "Request already filled or withdrawn.", 409);
      }
      reqUserId = memReq.userId;
      reqFighterId = memReq.fighterId;
      reqKind = memReq.requestKind;
      reqDivision = memReq.division;
      reqMinRating = memReq.minRating;
      reqMaxRating = memReq.maxRating;
      reqMinRank = memReq.minRank;
      reqMaxRank = memReq.maxRank;
      reqPreferredRounds = memReq.preferredRounds;
      reqTournamentId = memReq.tournamentId;
    }

    if (reqUserId === params.userId) {
      throw new BoxingDomainError("SELF_MATCH_BLOCKED", "Cannot accept your own fight request.", 403);
    }

    const fighters = await this.listAllActiveFightersInternal();
    const requester = fighters.find((f) => f.id === reqFighterId);
    const acceptor = fighters.find((f) => f.id === params.acceptorFighterId);
    if (!acceptor || acceptor.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "You do not own the selected responding fighter.", 403);
    }
    if (!requester) throw new BoxingDomainError("NOT_FOUND", "Requesting fighter missing.", 404);
    if (acceptor.division !== reqDivision) {
      throw new BoxingDomainError(
        "DIVISION_MISMATCH",
        `Weight division mismatch: request requires ${reqDivision}, boxer is ${acceptor.division}.`,
        400,
      );
    }

    const metricsMap = await this.getFighterMetricsMap();
    const accMetrics = metricsMap.get(acceptor.id)!;
    if (accMetrics.rating < reqMinRating || accMetrics.rating > reqMaxRating) {
      throw new BoxingDomainError(
        "RATING_OUT_OF_RANGE",
        `Your boxer's rating (${accMetrics.rating}) is outside requested range ${reqMinRating}-${reqMaxRating}.`,
        403,
      );
    }
    if (
      (reqMinRank !== null && accMetrics.divisionRank < reqMinRank) ||
      (reqMaxRank !== null && accMetrics.divisionRank > reqMaxRank)
    ) {
      throw new BoxingDomainError(
        "RANK_OUT_OF_RANGE",
        `Your division rank (#${accMetrics.divisionRank}) is outside requested positions #${reqMinRank ?? 1}-#${reqMaxRank ?? "any"}.`,
        403,
      );
    }

    const roomMode: BoxingRoomMode =
      reqKind === "tournament_entry" ? "tournament" : "professional";
    const room = await this.createBoutRoomInternal({
      roomMode,
      visibility: "public",
      redFighter: requester,
      blueFighter: acceptor,
      roundsScheduled: reqPreferredRounds,
      sourceRequestId: params.requestId,
      tournamentId: reqTournamentId,
      status: "scheduled",
    });

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: updated, error: updErr } = await db
        .from("trc_bx_fight_requests")
        .update({
          status: "accepted",
          accepted_by_fighter_id: acceptor.id,
          accepted_by_user_id: params.userId,
          accepted_room_id: room.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", params.requestId)
        .eq("status", "open")
        .select("*")
        .maybeSingle();

      if (updErr || !updated) {
        await db.from("trc_bx_rooms").update({ status: "cancelled" }).eq("id", room.id);
        throw new BoxingDomainError("CONFLICT", "Request already accepted by another boxer.", 409);
      }

      return {
        request: {
          id: String(updated.id),
          requestKind: updated.request_kind as FightRequestKind,
          fighterId: requester.id,
          fighterName: requester.name,
          division: reqDivision,
          minRating: reqMinRating,
          maxRating: reqMaxRating,
          minRank: reqMinRank,
          maxRank: reqMaxRank,
          preferredRounds: reqPreferredRounds,
          preferredSchedule: String(updated.preferred_schedule ?? "Flexible"),
          description: String(updated.description ?? ""),
          tournamentId: reqTournamentId,
          requesterRatingSnapshot: Number(updated.requester_rating_snapshot),
          requesterRankSnapshot:
            updated.requester_rank_snapshot !== null ? Number(updated.requester_rank_snapshot) : null,
          isPublic: Boolean(updated.is_public),
          status: "accepted",
          acceptedByFighterId: acceptor.id,
          acceptedRoomId: room.id,
          createdAt: String(updated.created_at),
        },
        room,
      };
    }

    memReq!.status = "accepted";
    memReq!.acceptedByFighterId = acceptor.id;
    memReq!.acceptedRoomId = room.id;

    const { userId: _omit, ...pub } = memReq!;
    return { request: structuredClone(pub), room };
  }

  // -------------------------------------------------------------------------
  // Direct 1v1 Boxer Challenges (Separate from Requests Board & Matchmaking)
  // -------------------------------------------------------------------------

  async listChallengesForMember(userId: string): Promise<DirectChallengeRecord[]> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_challenges")
        .select("*")
        .or(`challenger_user_id.eq.${userId},target_user_id.eq.${userId}`)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      const fighters = await this.listAllActiveFightersInternal();
      const nameById = new Map(fighters.map((f) => [f.id, f.name]));

      return (data ?? []).map((c: Record<string, unknown>) => ({
        id: String(c.id),
        challengerFighterId: String(c.challenger_fighter_id),
        challengerFighterName: nameById.get(String(c.challenger_fighter_id)) ?? "Challenger",
        targetFighterId: String(c.target_fighter_id),
        targetFighterName: nameById.get(String(c.target_fighter_id)) ?? "Target Boxer",
        division: String(c.division),
        roundsScheduled: Number(c.rounds_scheduled ?? 3),
        isRanked: Boolean(c.is_ranked),
        message: String(c.message ?? ""),
        roomId: c.room_id ? String(c.room_id) : null,
        status: c.status as DirectChallengeRecord["status"],
        expiresAt: String(c.expires_at),
        createdAt: String(c.created_at),
      }));
    }

    return [...this.mem.challenges.values()]
      .filter((c) => c.challengerUserId === userId || c.targetUserId === userId)
      .map(({ challengerUserId: _cu, targetUserId: _tu, ...pub }) => structuredClone(pub));
  }

  async createDirectChallenge(params: {
    userId: string;
    challengerFighterId: string;
    targetFighterId: string;
    roundsScheduled?: number;
    isRanked?: boolean;
    message?: string;
  }): Promise<DirectChallengeRecord> {
    const fighters = await this.listAllActiveFightersInternal();
    const challenger = fighters.find((f) => f.id === params.challengerFighterId);
    const target = fighters.find((f) => f.id === params.targetFighterId);
    if (!challenger || challenger.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Selected challenger boxer not owned.", 403);
    }
    if (!target) throw new BoxingDomainError("NOT_FOUND", "Target boxer not found.", 404);
    if (target.userId === params.userId) {
      throw new BoxingDomainError("SELF_CHALLENGE", "Cannot challenge your own account's boxer.", 400);
    }

    const rounds = Math.max(3, Math.min(12, Math.round(params.roundsScheduled ?? 3)));
    const isRanked = params.isRanked !== false;
    const message = sanitizeText(params.message ?? "", 200);
    const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_challenges")
        .insert({
          challenger_fighter_id: challenger.id,
          challenger_user_id: params.userId,
          target_fighter_id: target.id,
          target_user_id: target.userId,
          division: target.division,
          rounds_scheduled: rounds,
          is_ranked: isRanked,
          message,
          status: "pending",
          expires_at: expiresAt,
        })
        .select("*")
        .single();
      if (error) {
        if (error.code === "23505") {
          throw new BoxingDomainError(
            "DUPLICATE_CHALLENGE",
            "An active challenge already exists between these two boxers.",
            409,
          );
        }
        throw new BoxingDomainError("DB_ERROR", error.message, 400);
      }

      return {
        id: String(data.id),
        challengerFighterId: challenger.id,
        challengerFighterName: challenger.name,
        targetFighterId: target.id,
        targetFighterName: target.name,
        division: target.division,
        roundsScheduled: rounds,
        isRanked,
        message,
        roomId: null,
        status: "pending",
        expiresAt: String(data.expires_at),
        createdAt: String(data.created_at),
      };
    }

    for (const c of this.mem.challenges.values()) {
      if (
        c.challengerFighterId === challenger.id &&
        c.targetFighterId === target.id &&
        (c.status === "pending" || c.status === "accepted")
      ) {
        throw new BoxingDomainError(
          "DUPLICATE_CHALLENGE",
          "An active challenge already exists between these two boxers.",
          409,
        );
      }
    }

    const challenge: DirectChallengeRecord & {
      challengerUserId: string;
      targetUserId: string;
    } = {
      id: crypto.randomUUID(),
      challengerUserId: params.userId,
      targetUserId: target.userId,
      challengerFighterId: challenger.id,
      challengerFighterName: challenger.name,
      targetFighterId: target.id,
      targetFighterName: target.name,
      division: target.division,
      roundsScheduled: rounds,
      isRanked,
      message,
      roomId: null,
      status: "pending",
      expiresAt,
      createdAt: new Date().toISOString(),
    };

    this.mem.challenges.set(challenge.id, challenge);
    const { challengerUserId: _cu, targetUserId: _tu, ...pub } = challenge;
    return structuredClone(pub);
  }

  async respondToDirectChallenge(params: {
    userId: string;
    challengeId: string;
    action: "accept" | "decline" | "withdraw";
  }): Promise<{ challenge: DirectChallengeRecord; room?: BoxingRoomRecord }> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: ch, error } = await db
        .from("trc_bx_challenges")
        .select("*")
        .eq("id", params.challengeId)
        .maybeSingle();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      if (!ch) throw new BoxingDomainError("NOT_FOUND", "Challenge not found.", 404);
      if (ch.status !== "pending") {
        throw new BoxingDomainError("INVALID_STATE", "Challenge is no longer pending.", 409);
      }

      const fighters = await this.listAllActiveFightersInternal();
      const challenger = fighters.find((f) => f.id === String(ch.challenger_fighter_id));
      const target = fighters.find((f) => f.id === String(ch.target_fighter_id));
      const baseRecord = (status: DirectChallengeRecord["status"], roomId: string | null = null): DirectChallengeRecord => ({
        id: String(ch.id),
        challengerFighterId: String(ch.challenger_fighter_id),
        challengerFighterName: challenger?.name ?? "Challenger",
        targetFighterId: String(ch.target_fighter_id),
        targetFighterName: target?.name ?? "Target Boxer",
        division: String(ch.division),
        roundsScheduled: Number(ch.rounds_scheduled),
        isRanked: Boolean(ch.is_ranked),
        message: String(ch.message ?? ""),
        roomId,
        status,
        expiresAt: String(ch.expires_at),
        createdAt: String(ch.created_at),
      });

      if (params.action === "withdraw") {
        if (String(ch.challenger_user_id) !== params.userId) {
          throw new BoxingDomainError("FORBIDDEN", "Only challenger may withdraw.", 403);
        }
        await db
          .from("trc_bx_challenges")
          .update({ status: "withdrawn", updated_at: new Date().toISOString() })
          .eq("id", params.challengeId)
          .eq("status", "pending");
        return { challenge: baseRecord("withdrawn") };
      }

      if (String(ch.target_user_id) !== params.userId) {
        throw new BoxingDomainError("FORBIDDEN", "Only challenged boxer owner may respond.", 403);
      }

      if (params.action === "decline") {
        await db
          .from("trc_bx_challenges")
          .update({ status: "declined", updated_at: new Date().toISOString() })
          .eq("id", params.challengeId)
          .eq("status", "pending");
        return { challenge: baseRecord("declined") };
      }

      if (!challenger || !target) throw new BoxingDomainError("NOT_FOUND", "Boxer missing.", 404);
      const room = await this.createBoutRoomInternal({
        roomMode: ch.is_ranked ? "professional" : "practice",
        visibility: ch.is_ranked ? "public" : "private",
        redFighter: challenger,
        blueFighter: target,
        roundsScheduled: Number(ch.rounds_scheduled),
        sourceChallengeId: String(ch.id),
        status: "scheduled",
      });

      const { data: updated } = await db
        .from("trc_bx_challenges")
        .update({ status: "accepted", room_id: room.id, updated_at: new Date().toISOString() })
        .eq("id", params.challengeId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

      if (!updated) {
        await db.from("trc_bx_rooms").update({ status: "cancelled" }).eq("id", room.id);
        throw new BoxingDomainError("INVALID_STATE", "Challenge already processed.", 409);
      }
      return { challenge: baseRecord("accepted", room.id), room };
    }

    const ch = this.mem.challenges.get(params.challengeId);
    if (!ch) throw new BoxingDomainError("NOT_FOUND", "Challenge not found.", 404);
    if (ch.status !== "pending") {
      throw new BoxingDomainError("INVALID_STATE", "Challenge is no longer pending.", 409);
    }

    if (params.action === "withdraw") {
      if (ch.challengerUserId !== params.userId) {
        throw new BoxingDomainError("FORBIDDEN", "Only challenger may withdraw.", 403);
      }
      ch.status = "withdrawn";
      const { challengerUserId: _cu, targetUserId: _tu, ...pub } = ch;
      return { challenge: structuredClone(pub) };
    }

    if (ch.targetUserId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Only challenged boxer owner may respond.", 403);
    }

    if (params.action === "decline") {
      ch.status = "declined";
      const { challengerUserId: _cu, targetUserId: _tu, ...pub } = ch;
      return { challenge: structuredClone(pub) };
    }

    const fighters = await this.listAllActiveFightersInternal();
    const challenger = fighters.find((f) => f.id === ch.challengerFighterId);
    const target = fighters.find((f) => f.id === ch.targetFighterId);
    if (!challenger || !target) throw new BoxingDomainError("NOT_FOUND", "Boxer missing.", 404);

    const room = await this.createBoutRoomInternal({
      roomMode: ch.isRanked ? "professional" : "practice",
      visibility: ch.isRanked ? "public" : "private",
      redFighter: challenger,
      blueFighter: target,
      roundsScheduled: ch.roundsScheduled,
      sourceChallengeId: ch.id,
      status: "scheduled",
    });

    ch.status = "accepted";
    ch.roomId = room.id;
    const { challengerUserId: _cu, targetUserId: _tu, ...pub } = ch;
    return { challenge: structuredClone(pub), room };
  }

  // -------------------------------------------------------------------------
  // Professional Matchmaking (Division-Strict + Rating/Rank Ranges)
  // -------------------------------------------------------------------------

  async enqueueMatchmaking(params: {
    userId: string;
    fighterId: string;
    minRating?: number;
    maxRating?: number;
    minRank?: number | null;
    maxRank?: number | null;
  }): Promise<{ matched: boolean; room?: BoxingRoomRecord; queueId: string }> {
    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter || fighter.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Fighter not owned.", 403);
    }

    const metricsMap = await this.getFighterMetricsMap();
    const myMetrics = metricsMap.get(fighter.id)!;
    const minRating = Math.max(100, Math.round(params.minRating ?? myMetrics.rating - 200));
    const maxRating = Math.min(
      3500,
      Math.max(minRating, Math.round(params.maxRating ?? myMetrics.rating + 200)),
    );

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: candidates } = await db
        .from("trc_bx_matchmaking_queue")
        .select("*")
        .eq("status", "searching")
        .eq("division", fighter.division)
        .neq("user_id", params.userId)
        .order("created_at", { ascending: true })
        .limit(20);

      for (const candidate of candidates ?? []) {
        const candFighterId = String(candidate.fighter_id);
        const candMetrics = metricsMap.get(candFighterId);
        if (!candMetrics) continue;

        const ratingCompatible =
          candMetrics.rating >= minRating &&
          candMetrics.rating <= maxRating &&
          myMetrics.rating >= Number(candidate.min_rating) &&
          myMetrics.rating <= Number(candidate.max_rating);
        const rankCompatible =
          (params.minRank == null || candMetrics.divisionRank >= params.minRank) &&
          (params.maxRank == null || candMetrics.divisionRank <= params.maxRank);

        if (!ratingCompatible || !rankCompatible) continue;

        const oppFighter = fighters.find((f) => f.id === candFighterId);
        if (!oppFighter) continue;

        const { data: claimed } = await db
          .from("trc_bx_matchmaking_queue")
          .update({ status: "matched" })
          .eq("id", candidate.id)
          .eq("status", "searching")
          .select("id")
          .maybeSingle();
        if (!claimed) continue;

        const room = await this.createBoutRoomInternal({
          roomMode: "professional",
          visibility: "public",
          redFighter: oppFighter,
          blueFighter: fighter,
          roundsScheduled: 3,
          status: "live",
        });

        await db
          .from("trc_bx_matchmaking_queue")
          .update({ matched_room_id: room.id })
          .eq("id", candidate.id);

        return { matched: true, room, queueId: String(candidate.id) };
      }

      const { data: existingSelf } = await db
        .from("trc_bx_matchmaking_queue")
        .select("id")
        .eq("fighter_id", fighter.id)
        .eq("status", "searching")
        .maybeSingle();
      if (existingSelf) {
        return { matched: false, queueId: String(existingSelf.id) };
      }

      const { data: inserted, error } = await db
        .from("trc_bx_matchmaking_queue")
        .insert({
          fighter_id: fighter.id,
          user_id: params.userId,
          division: fighter.division,
          rating_snapshot: myMetrics.rating,
          min_rating: minRating,
          max_rating: maxRating,
          min_rank: params.minRank ?? null,
          max_rank: params.maxRank ?? null,
          status: "searching",
        })
        .select("id")
        .single();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);
      return { matched: false, queueId: String(inserted.id) };
    }

    for (const [qId, candidate] of this.mem.queue.entries()) {
      if (candidate.matchedRoomId) continue;
      if (candidate.userId === params.userId) continue;
      if (candidate.division !== fighter.division) continue;

      const candMetrics = metricsMap.get(candidate.fighterId);
      if (!candMetrics) continue;

      const ratingCompatible =
        candMetrics.rating >= minRating &&
        candMetrics.rating <= maxRating &&
        myMetrics.rating >= candidate.minRating &&
        myMetrics.rating <= candidate.maxRating;
      const rankCompatible =
        (params.minRank == null || candMetrics.divisionRank >= params.minRank) &&
        (params.maxRank == null || candMetrics.divisionRank <= params.maxRank);

      if (ratingCompatible && rankCompatible) {
        const oppFighter = fighters.find((f) => f.id === candidate.fighterId)!;
        const room = await this.createBoutRoomInternal({
          roomMode: "professional",
          visibility: "public",
          redFighter: oppFighter,
          blueFighter: fighter,
          roundsScheduled: 3,
          status: "live",
        });
        candidate.matchedRoomId = room.id;
        return { matched: true, room, queueId: qId };
      }
    }

    const queueId = crypto.randomUUID();
    this.mem.queue.set(queueId, {
      id: queueId,
      fighterId: fighter.id,
      userId: params.userId,
      division: fighter.division,
      ratingSnapshot: myMetrics.rating,
      minRating,
      maxRating,
      minRank: params.minRank ?? null,
      maxRank: params.maxRank ?? null,
      enqueuedAtMs: Date.now(),
      matchedRoomId: null,
    });
    return { matched: false, queueId };
  }

  // -------------------------------------------------------------------------
  // Discoverable Fight Rooms, Authoritative Input & Result Authority
  // -------------------------------------------------------------------------

  private async createBoutRoomInternal(params: {
    roomMode: BoxingRoomMode;
    visibility: "public" | "private";
    redFighter: FighterRecord;
    blueFighter: FighterRecord | null;
    roundsScheduled: number;
    sourceRequestId?: string | null;
    sourceChallengeId?: string | null;
    tournamentId?: string | null;
    championshipId?: string | null;
    status?: BoxingRoomStatus;
  }): Promise<BoxingRoomRecord> {
    const redSnapshot = buildLockedTournamentSnapshot(
      params.redFighter,
      params.roomMode === "practice" ? "amateur" : "professional",
    );
    const blueSnapshot = params.blueFighter
      ? buildLockedTournamentSnapshot(
          params.blueFighter,
          params.roomMode === "practice" ? "amateur" : "professional",
        )
      : null;

    const combatState = createInitialAuthoritativeBoutState({
      red: redSnapshot,
      blue: blueSnapshot ?? {
        ...redSnapshot,
        fighterId: "open-corner",
        name: "Awaiting Challenger",
      },
      roundsScheduled: params.roundsScheduled,
    });

    const visibility =
      params.roomMode === "heavyweight_championship" ? "public" : params.visibility;
    const status = params.status ?? (blueSnapshot ? "live" : "waiting");
    const nowIso = new Date().toISOString();
    const startedAt = status === "live" || blueSnapshot ? nowIso : null;

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_rooms")
        .insert({
          room_mode: params.roomMode,
          visibility,
          status,
          division: params.redFighter.division,
          rounds_scheduled: params.roundsScheduled,
          red_fighter_id: params.redFighter.id,
          red_user_id: params.redFighter.userId,
          red_snapshot: redSnapshot,
          blue_fighter_id: params.blueFighter?.id ?? null,
          blue_user_id: params.blueFighter?.userId ?? null,
          blue_snapshot: blueSnapshot,
          source_request_id: params.sourceRequestId ?? null,
          source_challenge_id: params.sourceChallengeId ?? null,
          tournament_id: params.tournamentId ?? null,
          championship_id: params.championshipId ?? null,
          combat_state: combatState,
          scheduled_at: nowIso,
          started_at: startedAt,
        })
        .select("*")
        .single();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      return mapDbRoomRow(data as Record<string, unknown>);
    }

    const room: BoxingRoomRecord & {
      redUserId: string;
      blueUserId: string | null;
      spectators: Set<string>;
    } = {
      id: crypto.randomUUID(),
      roomMode: params.roomMode,
      visibility,
      status,
      division: params.redFighter.division,
      roundsScheduled: params.roundsScheduled,
      redFighterId: params.redFighter.id,
      redUserId: params.redFighter.userId,
      redSnapshot,
      blueFighterId: params.blueFighter?.id ?? null,
      blueUserId: params.blueFighter?.userId ?? null,
      blueSnapshot,
      sourceRequestId: params.sourceRequestId ?? null,
      sourceChallengeId: params.sourceChallengeId ?? null,
      tournamentId: params.tournamentId ?? null,
      championshipId: params.championshipId ?? null,
      winnerFighterId: null,
      spectatorsCount: 0,
      combatState,
      scheduledAt: nowIso,
      startedAt,
      completedAt: null,
      createdAt: nowIso,
      spectators: new Set(),
    };
    this.mem.rooms.set(room.id, room);
    return this.sanitizeRoom(room);
  }

  private sanitizeRoom(
    room: BoxingRoomRecord & {
      redUserId: string;
      blueUserId: string | null;
      spectators: Set<string>;
    },
  ): BoxingRoomRecord {
    const { redUserId: _ru, blueUserId: _bu, spectators: _sp, ...pub } = room;
    return structuredClone({ ...pub, spectatorsCount: room.spectators.size });
  }

  async createRoom(params: {
    userId: string;
    fighterId: string;
    roomMode: "practice" | "professional";
    visibility: "public" | "private";
    roundsScheduled?: number;
  }): Promise<BoxingRoomRecord> {
    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter || fighter.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Fighter not owned.", 403);
    }
    return this.createBoutRoomInternal({
      roomMode: params.roomMode,
      visibility: params.visibility,
      redFighter: fighter,
      blueFighter: null,
      roundsScheduled: Math.max(3, Math.min(12, Math.round(params.roundsScheduled ?? 3))),
      status: "waiting",
    });
  }

  async joinRoom(params: {
    userId: string;
    roomId: string;
    fighterId: string;
  }): Promise<BoxingRoomRecord> {
    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter || fighter.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Fighter not owned.", 403);
    }

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: raw, error } = await db
        .from("trc_bx_rooms")
        .select("*")
        .eq("id", params.roomId)
        .maybeSingle();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      if (!raw) throw new BoxingDomainError("NOT_FOUND", "Fight room not found.", 404);
      if (raw.blue_fighter_id) throw new BoxingDomainError("ROOM_FULL", "Both corners filled.", 409);
      if (String(raw.red_user_id) === params.userId) {
        throw new BoxingDomainError("SELF_MATCH_BLOCKED", "Cannot occupy both corners in a room.", 403);
      }

      const snap = buildLockedTournamentSnapshot(
        fighter,
        raw.room_mode === "practice" ? "amateur" : "professional",
      );
      const combatState = createInitialAuthoritativeBoutState({
        red: raw.red_snapshot as LockedFighterSnapshot,
        blue: snap,
        roundsScheduled: Number(raw.rounds_scheduled ?? 3),
      });

      const { data: updated, error: uErr } = await db
        .from("trc_bx_rooms")
        .update({
          blue_fighter_id: fighter.id,
          blue_user_id: params.userId,
          blue_snapshot: snap,
          status: "live",
          started_at: new Date().toISOString(),
          combat_state: combatState,
        })
        .eq("id", params.roomId)
        .is("blue_fighter_id", null)
        .select("*")
        .maybeSingle();
      if (uErr || !updated) {
        throw new BoxingDomainError("ROOM_FULL", "Both corners filled.", 409);
      }
      return mapDbRoomRow(updated as Record<string, unknown>);
    }

    const room = this.mem.rooms.get(params.roomId);
    if (!room) throw new BoxingDomainError("NOT_FOUND", "Fight room not found.", 404);
    if (room.blueFighterId) throw new BoxingDomainError("ROOM_FULL", "Both corners filled.", 409);
    if (room.redUserId === params.userId) {
      throw new BoxingDomainError("SELF_MATCH_BLOCKED", "Cannot occupy both corners in a room.", 403);
    }

    const snap = buildLockedTournamentSnapshot(
      fighter,
      room.roomMode === "practice" ? "amateur" : "professional",
    );
    room.blueFighterId = fighter.id;
    room.blueUserId = params.userId;
    room.blueSnapshot = snap;
    room.status = "live";
    room.startedAt = new Date().toISOString();
    room.combatState = createInitialAuthoritativeBoutState({
      red: room.redSnapshot,
      blue: snap,
      roundsScheduled: room.roundsScheduled,
    });
    return this.sanitizeRoom(room);
  }

  async listRooms(params?: {
    userId?: string | null;
    status?: BoxingRoomStatus;
    roomMode?: BoxingRoomMode;
  }): Promise<BoxingRoomRecord[]> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      let q = db
        .from("trc_bx_rooms")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60);
      if (params?.userId) {
        q = q.or(`visibility.eq.public,red_user_id.eq.${params.userId},blue_user_id.eq.${params.userId}`);
      } else {
        q = q.eq("visibility", "public");
      }
      if (params?.status) q = q.eq("status", params.status);
      if (params?.roomMode) q = q.eq("room_mode", params.roomMode);
      const { data, error } = await q;
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      return (data ?? []).map((r: Record<string, unknown>) => mapDbRoomRow(r));
    }

    return [...this.mem.rooms.values()]
      .filter((r) => {
        const canSee =
          r.visibility === "public" ||
          (params?.userId &&
            (r.redUserId === params.userId || r.blueUserId === params.userId));
        if (!canSee) return false;
        if (params?.status && r.status !== params.status) return false;
        if (params?.roomMode && r.roomMode !== params.roomMode) return false;
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((r) => this.sanitizeRoom(r));
  }

  async getRoomForViewer(roomId: string, viewerUserId: string | null): Promise<BoxingRoomRecord> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: raw, error } = await db
        .from("trc_bx_rooms")
        .select("*")
        .eq("id", roomId)
        .maybeSingle();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      if (!raw) throw new BoxingDomainError("NOT_FOUND", "Fight room not found.", 404);
      const isParticipant =
        viewerUserId !== null &&
        (String(raw.red_user_id) === viewerUserId ||
          (raw.blue_user_id ? String(raw.blue_user_id) === viewerUserId : false));
      if (raw.visibility === "private" && !isParticipant) {
        throw new BoxingDomainError("FORBIDDEN", "Private fight room access restricted.", 403);
      }
      return mapDbRoomRow(raw as Record<string, unknown>);
    }

    const room = this.mem.rooms.get(roomId);
    if (!room) throw new BoxingDomainError("NOT_FOUND", "Fight room not found.", 404);
    const isParticipant =
      viewerUserId !== null &&
      (room.redUserId === viewerUserId || room.blueUserId === viewerUserId);
    if (room.visibility === "private" && !isParticipant) {
      throw new BoxingDomainError("FORBIDDEN", "Private fight room access restricted.", 403);
    }
    if (viewerUserId && !isParticipant) {
      room.spectators.add(viewerUserId);
    }
    return this.sanitizeRoom(room);
  }

  /**
   * Authoritative combat input handler: spectators strictly rejected (403);
   * resolves completion & updates Practice vs Professional stats accurately.
   */
  async submitRoomCombatInput(params: {
    userId: string;
    roomId: string;
    command: AuthoritativeInputCommand;
  }): Promise<BoxingRoomRecord> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      // Optimistic compare-and-swap retry on tickSeq so concurrent Red/Blue punches never lose updates
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data: raw, error } = await db
          .from("trc_bx_rooms")
          .select("*")
          .eq("id", params.roomId)
          .maybeSingle();
        if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
        if (!raw) throw new BoxingDomainError("NOT_FOUND", "Room not found.", 404);
        if (!raw.blue_snapshot || !raw.blue_fighter_id) {
          throw new BoxingDomainError("WAITING_FOR_OPPONENT", "Opponent has not joined yet.", 409);
        }

        const actorCorner =
          String(raw.red_user_id) === params.userId
            ? "red"
            : String(raw.blue_user_id) === params.userId
              ? "blue"
              : null;
        if (!actorCorner) {
          throw new BoxingDomainError(
            "SPECTATOR_READ_ONLY",
            "Spectators cannot submit combat controls in a live bout.",
            403,
          );
        }

        const prevState = raw.combat_state as AuthoritativeBoutState;
        const prevEventCount = Array.isArray(prevState.events) ? prevState.events.length : 0;
        const redSnap = raw.red_snapshot as LockedFighterSnapshot;
        const blueSnap = raw.blue_snapshot as LockedFighterSnapshot;

        const nextState = applyAuthoritativeCombatInput({
          state: prevState,
          actorCorner,
          actorSnapshot: actorCorner === "red" ? redSnap : blueSnap,
          defenderSnapshot: actorCorner === "red" ? blueSnap : redSnap,
          command: params.command,
          nowMs: Date.now(),
        });

        const { data: updatedRow, error: upErr } = await db
          .from("trc_bx_rooms")
          .update({ combat_state: nextState })
          .eq("id", params.roomId)
          .filter("combat_state->>tickSeq", "eq", String(prevState.tickSeq))
          .select("id")
          .maybeSingle();
        if (upErr) throw new BoxingDomainError("DB_ERROR", upErr.message, 500);
        if (!updatedRow) {
          // Concurrent update from opponent bumped tickSeq — retry cleanly against fresh state
          continue;
        }

        const newEvents: MatchTimelineEvent[] = nextState.events.slice(prevEventCount);
        if (newEvents.length > 0) {
          await db.from("trc_bx_match_events").insert(
            newEvents.map((ev) => ({
              room_id: params.roomId,
              round_number: ev.roundNumber,
              timestamp_sec: ev.timestampSec,
              event_type: ev.eventType,
              actor_fighter_id:
                ev.actorCorner === "red" ? String(raw.red_fighter_id) : String(raw.blue_fighter_id),
              payload: { summary: ev.summary, actorCorner: ev.actorCorner },
            })),
          );
        }

        if (raw.status !== "completed" && nextState.phase === "completed" && nextState.outcome) {
          return this.finalizeCompletedPersistentRoom(
            mapDbRoomRow({ ...raw, combat_state: nextState }),
          );
        }
        return mapDbRoomRow({ ...raw, combat_state: nextState });
      }
      throw new BoxingDomainError(
        "CONFLICT",
        "High ring activity — please retry your action.",
        409,
      );
    }

    const room = this.mem.rooms.get(params.roomId);
    if (!room) throw new BoxingDomainError("NOT_FOUND", "Room not found.", 404);
    if (!room.blueSnapshot || !room.blueFighterId) {
      throw new BoxingDomainError("WAITING_FOR_OPPONENT", "Opponent has not joined yet.", 409);
    }

    const actorCorner =
      room.redUserId === params.userId
        ? "red"
        : room.blueUserId === params.userId
          ? "blue"
          : null;

    if (!actorCorner) {
      throw new BoxingDomainError(
        "SPECTATOR_READ_ONLY",
        "Spectators cannot submit combat controls in a live bout.",
        403,
      );
    }

    const wasCompleted = room.status === "completed";
    const actorSnapshot = actorCorner === "red" ? room.redSnapshot : room.blueSnapshot;
    const defenderSnapshot = actorCorner === "red" ? room.blueSnapshot : room.redSnapshot;

    room.combatState = applyAuthoritativeCombatInput({
      state: room.combatState,
      actorCorner,
      actorSnapshot,
      defenderSnapshot,
      command: params.command,
      nowMs: Date.now(),
    });

    if (!wasCompleted && room.combatState.phase === "completed" && room.combatState.outcome) {
      await this.finalizeCompletedRoom(room);
    }

    return this.sanitizeRoom(room);
  }

  private async finalizeCompletedPersistentRoom(room: BoxingRoomRecord): Promise<BoxingRoomRecord> {
    const db = createSupabaseServiceClient();
    const outcome = room.combatState.outcome!;
    const completedAt = new Date().toISOString();
    const winnerFighterId =
      outcome.winnerCorner === "red"
        ? room.redFighterId
        : outcome.winnerCorner === "blue"
          ? room.blueFighterId
          : null;

    const { data: claimed } = await db
      .from("trc_bx_rooms")
      .update({
        status: "completed",
        winner_fighter_id: winnerFighterId,
        result_summary: outcome,
        completed_at: completedAt,
        combat_state: room.combatState,
      })
      .eq("id", room.id)
      .neq("status", "completed")
      .select("*")
      .maybeSingle();

    if (!claimed) {
      const { data: latest } = await db.from("trc_bx_rooms").select("*").eq("id", room.id).single();
      return mapDbRoomRow(latest as Record<string, unknown>);
    }

    const rows = await this.listAllActiveFighterRowsInternal();
    const redEntry = rows.find((x) => x.fighter.id === room.redFighterId);
    const blueEntry = rows.find((x) => x.fighter.id === room.blueFighterId);
    if (!redEntry || !blueEntry || !redEntry.raw || !blueEntry.raw) {
      return mapDbRoomRow(claimed as Record<string, unknown>);
    }

    const redF = redEntry.fighter;
    const blueF = blueEntry.fighter;
    const redRaw = redEntry.raw;
    const blueRaw = blueEntry.raw;
    const isPractice = room.roomMode === "practice";

    if (isPractice) {
      const elapsedSec = room.combatState.round * room.combatState.roundDurationSec;
      const isStoppage = outcome.method === "KO" || outcome.method === "TKO";
      await db
        .from("trc_bx_fighters")
        .update({
          practice_rounds: Number(redRaw.practice_rounds ?? 0) + room.combatState.round,
          practice_seconds: Number(redRaw.practice_seconds ?? 0) + elapsedSec,
          practice_wins: Number(redRaw.practice_wins ?? 0) + (outcome.outcomeForRed === "win" ? 1 : 0),
          practice_losses: Number(redRaw.practice_losses ?? 0) + (outcome.outcomeForRed === "loss" ? 1 : 0),
          practice_draws: Number(redRaw.practice_draws ?? 0) + (outcome.outcomeForRed === "draw" ? 1 : 0),
          practice_kos:
            Number(redRaw.practice_kos ?? 0) +
            (outcome.outcomeForRed === "win" && isStoppage ? 1 : 0),
        })
        .eq("id", redF.id);

      await db
        .from("trc_bx_fighters")
        .update({
          practice_rounds: Number(blueRaw.practice_rounds ?? 0) + room.combatState.round,
          practice_seconds: Number(blueRaw.practice_seconds ?? 0) + elapsedSec,
          practice_wins: Number(blueRaw.practice_wins ?? 0) + (outcome.outcomeForRed === "loss" ? 1 : 0),
          practice_losses: Number(blueRaw.practice_losses ?? 0) + (outcome.outcomeForRed === "win" ? 1 : 0),
          practice_draws: Number(blueRaw.practice_draws ?? 0) + (outcome.outcomeForRed === "draw" ? 1 : 0),
          practice_kos:
            Number(blueRaw.practice_kos ?? 0) +
            (outcome.outcomeForRed === "loss" && isStoppage ? 1 : 0),
        })
        .eq("id", blueF.id);

      return mapDbRoomRow(claimed as Record<string, unknown>);
    }

    const cutoffIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count: pairRecentCount } = await db
      .from("trc_bx_rooms")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed")
      .neq("room_mode", "practice")
      .neq("id", room.id)
      .gte("completed_at", cutoffIso)
      .or(
        `and(red_fighter_id.eq.${redF.id},blue_fighter_id.eq.${blueF.id}),and(red_fighter_id.eq.${blueF.id},blue_fighter_id.eq.${redF.id})`,
      );

    const def = defaultBoxerGlicko();
    const redPrevRating = Number(redRaw.rating ?? def.rating);
    const redPrevRd = Number(redRaw.rd ?? def.rd);
    const bluePrevRating = Number(blueRaw.rating ?? def.rating);
    const bluePrevRd = Number(blueRaw.rd ?? def.rd);

    const { nextRed, nextBlue, appliedWeight } = calculateProBoutGlicko2({
      red: {
        rating: redPrevRating,
        rd: redPrevRd,
        volatility: Number(redRaw.volatility ?? def.volatility),
      },
      blue: {
        rating: bluePrevRating,
        rd: bluePrevRd,
        volatility: Number(blueRaw.volatility ?? def.volatility),
      },
      outcomeForRed: outcome.outcomeForRed,
      recentPairMatchesInWindow: pairRecentCount ?? 0,
      countsForProRanking: true,
    });

    const outcomeBlue: MatchOutcome =
      outcome.outcomeForRed === "win" ? "loss" : outcome.outcomeForRed === "loss" ? "win" : "draw";

    const updateSide = async (
      f: FighterRecord,
      raw: Record<string, unknown>,
      opp: FighterRecord,
      oppRating: number,
      sideOutcome: MatchOutcome,
      nextGlicko: { rating: number; rd: number; volatility: number },
      kdScored: number,
      kdSuffered: number,
      thrown: number,
      landed: number,
    ) => {
      const streak =
        sideOutcome === "win" ? Number(raw.current_win_streak ?? 0) + 1 : 0;
      const bestStreak = Math.max(Number(raw.best_win_streak ?? 0), streak);
      const isWin = sideOutcome === "win";
      const matchInput = {
        fighterId: f.id,
        opponentName: opp.name,
        opponentStyle: opp.fightingStyle,
        opponentRating: Math.round(oppRating),
        mode: "career_bout" as const,
        competitionFormat: (room.roomMode === "heavyweight_championship"
          ? "open_championship"
          : "professional") as "open_championship" | "professional",
        outcome: sideOutcome,
        method: outcome.method,
        endedRound: room.combatState.round,
        endedTimeSec: 60,
        roundsScheduled: room.roundsScheduled,
        knockdownsScored: kdScored,
        knockdownsSuffered: kdSuffered,
        judgeScores: outcome.judgeScores,
        rounds: [
          {
            roundNumber: room.combatState.round,
            fighterPoints: isWin ? 10 : 9,
            opponentPoints: sideOutcome === "loss" ? 10 : 9,
            fighterThrown: thrown,
            fighterLanded: landed,
            opponentThrown: thrown,
            opponentLanded: landed,
            fighterKnockdowns: kdScored,
            opponentKnockdowns: kdSuffered,
          },
        ],
      };
      const { xp, tp } = computeServerMatchRewards(matchInput);
      const nextXp = f.xp + xp;
      const nextWins = f.wins + (isWin ? 1 : 0);
      const nextLevel = computeLevelFromXp(nextXp);
      const nextStage = computeCareerStage(nextLevel, nextWins, f.championshipsWon);

      await db.from("trc_bx_matches").insert({
        fighter_id: f.id,
        user_id: f.userId,
        opponent_name: opp.name,
        opponent_style: opp.fightingStyle,
        opponent_rating: Math.round(oppRating),
        mode: "career_bout",
        competition_format: matchInput.competitionFormat,
        tournament_id: room.tournamentId,
        fighter_snapshot: {
          fightingStyle: f.fightingStyle,
          stance: f.stance,
          attributes: f.attributes,
          equippedTechniques: f.equippedTechniques,
        },
        outcome: sideOutcome,
        method: outcome.method,
        ended_round: room.combatState.round,
        ended_time_sec: 60,
        rounds_scheduled: room.roundsScheduled,
        landed_total: landed,
        thrown_total: thrown,
        knockdowns_scored: kdScored,
        knockdowns_suffered: kdSuffered,
        judge_scores: outcome.judgeScores,
        xp_awarded: xp,
        tp_awarded: tp,
        completed_at: completedAt,
      });

      await db
        .from("trc_bx_fighters")
        .update({
          rating: nextGlicko.rating,
          rd: nextGlicko.rd,
          volatility: nextGlicko.volatility,
          pro_fights: Number(raw.pro_fights ?? 0) + 1,
          pro_wins: Number(raw.pro_wins ?? 0) + (isWin ? 1 : 0),
          pro_losses: Number(raw.pro_losses ?? 0) + (sideOutcome === "loss" ? 1 : 0),
          pro_draws: Number(raw.pro_draws ?? 0) + (sideOutcome === "draw" ? 1 : 0),
          pro_kos: Number(raw.pro_kos ?? 0) + (isWin && outcome.method === "KO" ? 1 : 0),
          pro_tkos: Number(raw.pro_tkos ?? 0) + (isWin && outcome.method === "TKO" ? 1 : 0),
          pro_decision_wins:
            Number(raw.pro_decision_wins ?? 0) +
            (isWin && outcome.method !== "KO" && outcome.method !== "TKO" ? 1 : 0),
          current_win_streak: streak,
          best_win_streak: bestStreak,
          last_pro_match_at: completedAt,
          fights_total: f.fightsTotal + 1,
          wins: nextWins,
          losses: f.losses + (sideOutcome === "loss" ? 1 : 0),
          draws: f.draws + (sideOutcome === "draw" ? 1 : 0),
          knockouts:
            f.knockouts + (isWin && (outcome.method === "KO" || outcome.method === "TKO") ? 1 : 0),
          xp: nextXp,
          training_points: f.trainingPoints + tp,
          level: nextLevel,
          career_stage: nextStage,
          updated_at: completedAt,
        })
        .eq("id", f.id);
    };

    await updateSide(
      redF,
      redRaw,
      blueF,
      bluePrevRating,
      outcome.outcomeForRed,
      nextRed,
      room.combatState.blue.knockdownsTotal,
      room.combatState.red.knockdownsTotal,
      room.combatState.red.thrownTotal,
      room.combatState.red.landedTotal,
    );
    await updateSide(
      blueF,
      blueRaw,
      redF,
      redPrevRating,
      outcomeBlue,
      nextBlue,
      room.combatState.red.knockdownsTotal,
      room.combatState.blue.knockdownsTotal,
      room.combatState.blue.thrownTotal,
      room.combatState.blue.landedTotal,
    );

    await db.from("trc_bx_rating_history").insert([
      {
        fighter_id: redF.id,
        room_id: room.id,
        opponent_fighter_id: blueF.id,
        rating_before: redPrevRating,
        rating_after: nextRed.rating,
        rd_before: redPrevRd,
        rd_after: nextRed.rd,
        anti_boost_weight: appliedWeight,
        reason: room.roomMode === "heavyweight_championship" ? "heavyweight_championship_bout" : "verified_pro_bout",
      },
      {
        fighter_id: blueF.id,
        room_id: room.id,
        opponent_fighter_id: redF.id,
        rating_before: bluePrevRating,
        rating_after: nextBlue.rating,
        rd_before: bluePrevRd,
        rd_after: nextBlue.rd,
        anti_boost_weight: appliedWeight,
        reason: room.roomMode === "heavyweight_championship" ? "heavyweight_championship_bout" : "verified_pro_bout",
      },
    ]);

    return mapDbRoomRow(claimed as Record<string, unknown>);
  }

  private async finalizeCompletedRoom(
    room: BoxingRoomRecord & { redUserId: string; blueUserId: string | null },
  ): Promise<void> {
    const outcome = room.combatState.outcome!;
    room.status = "completed";
    room.completedAt = new Date().toISOString();
    room.winnerFighterId =
      outcome.winnerCorner === "red"
        ? room.redFighterId
        : outcome.winnerCorner === "blue"
          ? room.blueFighterId
          : null;

    const fighters = await this.listAllActiveFightersInternal();
    const redF = fighters.find((f) => f.id === room.redFighterId);
    const blueF = fighters.find((f) => f.id === room.blueFighterId);
    if (!redF || !blueF) return;

    const redRt = this.ensureRuntime(redF);
    const blueRt = this.ensureRuntime(blueF);
    const isPractice = room.roomMode === "practice";

    if (isPractice) {
      redRt.practiceRounds += room.combatState.round;
      blueRt.practiceRounds += room.combatState.round;
      const elapsedSec = room.combatState.round * room.combatState.roundDurationSec;
      redRt.practiceSeconds += elapsedSec;
      blueRt.practiceSeconds += elapsedSec;

      if (outcome.outcomeForRed === "win") {
        redRt.practiceWins += 1;
        blueRt.practiceLosses += 1;
        if (outcome.method === "KO" || outcome.method === "TKO") redRt.practiceKos += 1;
      } else if (outcome.outcomeForRed === "loss") {
        blueRt.practiceWins += 1;
        redRt.practiceLosses += 1;
        if (outcome.method === "KO" || outcome.method === "TKO") blueRt.practiceKos += 1;
      } else {
        redRt.practiceDraws += 1;
        blueRt.practiceDraws += 1;
      }
      return;
    }

    const pairKey = [redF.id, blueF.id].sort().join("|");
    const cutoff = Date.now() - 24 * 3600 * 1000;
    const recentTimes = (this.mem.pairHistory.get(pairKey) ?? []).filter((ts) => ts >= cutoff);

    const { nextRed, nextBlue } = calculateProBoutGlicko2({
      red: { rating: redRt.rating, rd: redRt.rd, volatility: redRt.volatility },
      blue: { rating: blueRt.rating, rd: blueRt.rd, volatility: blueRt.volatility },
      outcomeForRed: outcome.outcomeForRed,
      recentPairMatchesInWindow: recentTimes.length,
      countsForProRanking: true,
    });

    recentTimes.push(Date.now());
    this.mem.pairHistory.set(pairKey, recentTimes);

    redRt.rating = nextRed.rating;
    redRt.rd = nextRed.rd;
    redRt.volatility = nextRed.volatility;
    redRt.lastProMatchAt = room.completedAt;

    blueRt.rating = nextBlue.rating;
    blueRt.rd = nextBlue.rd;
    blueRt.volatility = nextBlue.volatility;
    blueRt.lastProMatchAt = room.completedAt;

    redRt.proFights += 1;
    blueRt.proFights += 1;

    if (outcome.outcomeForRed === "win") {
      redRt.proWins += 1;
      redRt.currentWinStreak += 1;
      redRt.bestWinStreak = Math.max(redRt.bestWinStreak, redRt.currentWinStreak);
      if (outcome.method === "KO") redRt.proKos += 1;
      else if (outcome.method === "TKO") redRt.proTkos += 1;
      else redRt.proDecisionWins += 1;

      blueRt.proLosses += 1;
      blueRt.currentWinStreak = 0;
    } else if (outcome.outcomeForRed === "loss") {
      blueRt.proWins += 1;
      blueRt.currentWinStreak += 1;
      blueRt.bestWinStreak = Math.max(blueRt.bestWinStreak, blueRt.currentWinStreak);
      if (outcome.method === "KO") blueRt.proKos += 1;
      else if (outcome.method === "TKO") blueRt.proTkos += 1;
      else blueRt.proDecisionWins += 1;

      redRt.proLosses += 1;
      redRt.currentWinStreak = 0;
    } else {
      redRt.proDraws += 1;
      blueRt.proDraws += 1;
      redRt.currentWinStreak = 0;
      blueRt.currentWinStreak = 0;
    }

    const svc = getBoxingService();
    const winnerOutcomeBlue: MatchOutcome =
      outcome.outcomeForRed === "win" ? "loss" : outcome.outcomeForRed === "loss" ? "win" : "draw";
    await svc.recordMatch(redF.userId, {
      fighterId: redF.id,
      opponentName: blueF.name,
      opponentStyle: blueF.fightingStyle,
      opponentRating: Math.round(blueRt.rating),
      mode: "career_bout",
      competitionFormat: room.roomMode === "heavyweight_championship" ? "open_championship" : "professional",
      outcome: outcome.outcomeForRed,
      method: outcome.method,
      endedRound: room.combatState.round,
      endedTimeSec: 60,
      roundsScheduled: room.roundsScheduled,
      knockdownsScored: room.combatState.blue.knockdownsTotal,
      knockdownsSuffered: room.combatState.red.knockdownsTotal,
      judgeScores: outcome.judgeScores,
      rounds: [
        {
          roundNumber: room.combatState.round,
          fighterPoints: outcome.outcomeForRed === "win" ? 10 : 9,
          opponentPoints: outcome.outcomeForRed === "loss" ? 10 : 9,
          fighterThrown: room.combatState.red.thrownTotal,
          fighterLanded: room.combatState.red.landedTotal,
          opponentThrown: room.combatState.blue.thrownTotal,
          opponentLanded: room.combatState.blue.landedTotal,
          fighterKnockdowns: room.combatState.blue.knockdownsTotal,
          opponentKnockdowns: room.combatState.red.knockdownsTotal,
        },
      ],
    });
    await svc.recordMatch(blueF.userId, {
      fighterId: blueF.id,
      opponentName: redF.name,
      opponentStyle: redF.fightingStyle,
      opponentRating: Math.round(redRt.rating),
      mode: "career_bout",
      competitionFormat: room.roomMode === "heavyweight_championship" ? "open_championship" : "professional",
      outcome: winnerOutcomeBlue,
      method: outcome.method,
      endedRound: room.combatState.round,
      endedTimeSec: 60,
      roundsScheduled: room.roundsScheduled,
      knockdownsScored: room.combatState.red.knockdownsTotal,
      knockdownsSuffered: room.combatState.blue.knockdownsTotal,
      judgeScores: outcome.judgeScores,
      rounds: [
        {
          roundNumber: room.combatState.round,
          fighterPoints: winnerOutcomeBlue === "win" ? 10 : 9,
          opponentPoints: winnerOutcomeBlue === "loss" ? 10 : 9,
          fighterThrown: room.combatState.blue.thrownTotal,
          fighterLanded: room.combatState.blue.landedTotal,
          opponentThrown: room.combatState.red.thrownTotal,
          opponentLanded: room.combatState.red.landedTotal,
          fighterKnockdowns: room.combatState.red.knockdownsTotal,
          opponentKnockdowns: room.combatState.blue.knockdownsTotal,
        },
      ],
    });
  }

  // -------------------------------------------------------------------------
  // Leaderboards
  // -------------------------------------------------------------------------

  async getLeaderboards(category: LeaderboardCategory, division?: string): Promise<BoxingLeaderboardEntry[]> {
    const metricsMap = await this.getFighterMetricsMap();
    return buildBoxingLeaderboard({
      boxers: [...metricsMap.values()],
      category,
      division,
    });
  }

  // -------------------------------------------------------------------------
  // Member Tournaments vs Platform Official Heavyweight Championship
  // -------------------------------------------------------------------------

  async createMemberTournament(params: {
    userId: string;
    title: string;
    division: string;
    bracketType: "single_elimination" | "round_robin";
    maxParticipants: 4 | 8 | 16 | 32;
    equalised?: boolean;
  }) {
    const cleanTitle = sanitizeText(params.title, 80);
    if (cleanTitle.length < 3) {
      throw new BoxingDomainError("INVALID_TITLE", "Tournament title required.", 400);
    }
    if (/official.*heavyweight.*championship/i.test(cleanTitle)) {
      throw new BoxingDomainError(
        "OFFICIAL_TITLE_RESERVED",
        "Member-hosted tournaments cannot claim the Official TRC Heavyweight Championship title.",
        403,
      );
    }
    const created = await getBoxingService().createTournament({
      title: cleanTitle,
      format: params.equalised ? "equalised_championship" : "open_championship",
      division: params.division,
      maxParticipants: params.maxParticipants,
      createdBy: params.userId,
    });

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      await db
        .from("trc_bx_tournaments")
        .update({
          host_type: "member",
          is_public: true,
          bracket_type: params.bracketType,
          min_rating: 100,
          counts_for_pro_ranking: true,
        })
        .eq("id", created.id);
    }
    return created;
  }

  async getHeavyweightChampionshipOverview(): Promise<{
    championship: OfficialChampionshipRecord | null;
    qualifiers: ChampionshipQualificationRecord[];
    titleHistory: TitleHistoryRecord[];
  }> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      let { data: cRows } = await db
        .from("trc_bx_championships")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1);

      if (!cRows || cRows.length === 0) {
        const { data: seeded } = await db
          .from("trc_bx_championships")
          .upsert(
            {
              id: OFFICIAL_SEASON_1_ID,
              season_name: "TRC Heavyweight Championship — Season I",
              division: "Heavyweight",
              status: "registration_open",
              min_pro_wins: 3,
              min_rating: 1500,
            },
            { onConflict: "id" },
          )
          .select("*");
        cRows = seeded ?? [];
      }

      const active = cRows[0] ? mapDbChampionshipRow(cRows[0] as Record<string, unknown>) : null;
      const fighters = await this.listAllActiveFightersInternal();
      const fighterById = new Map(fighters.map((f) => [f.id, f]));
      const metricsMap = await this.getFighterMetricsMap();

      const { data: qRows } = active
        ? await db
            .from("trc_bx_qualifications")
            .select("*")
            .eq("championship_id", active.id)
            .order("created_at", { ascending: true })
        : { data: [] };

      const qualifiers: ChampionshipQualificationRecord[] = (qRows ?? []).map((q: Record<string, unknown>) => {
        const fid = String(q.fighter_id);
        const f = fighterById.get(fid);
        const m = metricsMap.get(fid);
        return {
          id: String(q.id),
          championshipId: String(q.championship_id),
          fighterId: fid,
          fighterName: f?.name ?? "Heavyweight Contender",
          division: f?.division ?? "Heavyweight",
          rating: m?.rating ?? 1500,
          proWins: m?.proWins ?? 0,
          seed: q.seed !== null ? Number(q.seed) : null,
          status: q.status as ChampionshipQualificationRecord["status"],
          notes: String(q.notes ?? ""),
        };
      });

      const { data: tRows } = await db
        .from("trc_bx_title_history")
        .select("*")
        .order("awarded_at", { ascending: false })
        .limit(40);

      const titleHistory: TitleHistoryRecord[] = (tRows ?? []).map((t: Record<string, unknown>) => ({
        id: String(t.id),
        championshipId: String(t.championship_id),
        championFighterId: String(t.champion_fighter_id),
        championNameSnapshot: String(t.champion_name_snapshot),
        defeatedFighterId: t.defeated_fighter_id ? String(t.defeated_fighter_id) : null,
        defeatedNameSnapshot: t.defeated_name_snapshot ? String(t.defeated_name_snapshot) : null,
        isTitleDefence: Boolean(t.is_title_defence),
        method: String(t.method),
        endedRound: Number(t.ended_round),
        awardedAt: String(t.awarded_at),
      }));

      return { championship: active, qualifiers, titleHistory };
    }

    const championships = [...this.mem.championships.values()];
    const active = championships[0];
    const qualifiers = active ? this.mem.qualifications.get(active.id) ?? [] : [];
    return {
      championship: active ?? null,
      qualifiers,
      titleHistory: this.mem.titleHistory,
    };
  }

  async applyForHeavyweightQualifier(params: {
    userId: string;
    championshipId: string;
    fighterId: string;
  }): Promise<ChampionshipQualificationRecord> {
    const overview = await this.getHeavyweightChampionshipOverview();
    const champ =
      overview.championship?.id === params.championshipId ? overview.championship : null;
    if (!champ) throw new BoxingDomainError("NOT_FOUND", "Championship not found.", 404);

    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter || fighter.userId !== params.userId) {
      throw new BoxingDomainError("FORBIDDEN", "Fighter not owned.", 403);
    }
    if (fighter.division !== "Heavyweight") {
      throw new BoxingDomainError(
        "DIVISION_INELIGIBLE",
        "Only Heavyweight division fighters may enter Heavyweight Championship qualifiers.",
        400,
      );
    }
    const metrics = (await this.getFighterMetricsMap()).get(fighter.id)!;
    if (metrics.proWins < champ.minProWins || metrics.rating < champ.minRating) {
      throw new BoxingDomainError(
        "QUALIFICATION_CRITERIA_UNMET",
        `Requires >= ${champ.minProWins} pro wins & >= ${champ.minRating} rating (current: ${metrics.proWins} wins, ${metrics.rating} rating).`,
        403,
      );
    }

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_qualifications")
        .insert({
          championship_id: champ.id,
          fighter_id: fighter.id,
          user_id: params.userId,
          status: "pending",
          notes: "Awaiting platform admin qualification review",
        })
        .select("*")
        .single();
      if (error) {
        if (error.code === "23505") {
          throw new BoxingDomainError("ALREADY_APPLIED", "Fighter already in qualifier pool.", 409);
        }
        throw new BoxingDomainError("DB_ERROR", error.message, 400);
      }
      return {
        id: String(data.id),
        championshipId: champ.id,
        fighterId: fighter.id,
        fighterName: fighter.name,
        division: fighter.division,
        rating: metrics.rating,
        proWins: metrics.proWins,
        seed: null,
        status: "pending",
        notes: String(data.notes ?? ""),
      };
    }

    const list = this.mem.qualifications.get(champ.id) ?? [];
    if (list.some((q) => q.fighterId === fighter.id)) {
      throw new BoxingDomainError("ALREADY_APPLIED", "Fighter already in qualifier pool.", 409);
    }
    const rec: ChampionshipQualificationRecord = {
      id: crypto.randomUUID(),
      championshipId: champ.id,
      fighterId: fighter.id,
      fighterName: fighter.name,
      division: fighter.division,
      rating: metrics.rating,
      proWins: metrics.proWins,
      seed: null,
      status: "pending",
      notes: "Awaiting platform admin qualification review",
    };
    list.push(rec);
    this.mem.qualifications.set(champ.id, list);
    return rec;
  }

  /**
   * Platform-admin-only Heavyweight Championship controls: advance lifecycle,
   * approve qualifiers, crown champion, or record official title defence.
   */
  async adminManageHeavyweightChampionship(params: {
    adminUserId: string;
    championshipId: string;
    action: "set_status" | "approve_qualifier" | "reject_qualifier" | "crown_champion" | "record_defence";
    reason: string;
    status?: ChampionshipLifecycleStatus;
    fighterId?: string;
    defeatedFighterId?: string;
    method?: string;
    endedRound?: number;
  }) {
    const cleanReason = sanitizeText(params.reason, 200);
    if (cleanReason.length < 5) {
      throw new BoxingDomainError("REASON_REQUIRED", "Administrative audit reason (>=5 chars) required.", 400);
    }

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: cRow } = await db
        .from("trc_bx_championships")
        .select("*")
        .eq("id", params.championshipId)
        .maybeSingle();
      if (!cRow) throw new BoxingDomainError("NOT_FOUND", "Championship not found.", 404);

      if (params.action === "set_status" && params.status) {
        await db
          .from("trc_bx_championships")
          .update({ status: params.status, updated_at: new Date().toISOString() })
          .eq("id", params.championshipId);
      } else if (
        (params.action === "approve_qualifier" || params.action === "reject_qualifier") &&
        params.fighterId
      ) {
        const { data: upd } = await db
          .from("trc_bx_qualifications")
          .update({
            status: params.action === "approve_qualifier" ? "approved" : "rejected",
            approved_by: params.adminUserId,
          })
          .eq("championship_id", params.championshipId)
          .eq("fighter_id", params.fighterId)
          .select("id")
          .maybeSingle();
        if (!upd) throw new BoxingDomainError("NOT_FOUND", "Qualifier entry not found.", 404);
      } else if (
        (params.action === "crown_champion" || params.action === "record_defence") &&
        params.fighterId
      ) {
        const rows = await this.listAllActiveFighterRowsInternal();
        const winnerEntry = rows.find((x) => x.fighter.id === params.fighterId);
        if (!winnerEntry || winnerEntry.fighter.division !== "Heavyweight") {
          throw new BoxingDomainError("INVALID_CHAMPION", "Champion must be an active Heavyweight.", 400);
        }
        const defeated = params.defeatedFighterId
          ? rows.find((x) => x.fighter.id === params.defeatedFighterId)?.fighter
          : undefined;
        const isDefence = params.action === "record_defence";
        const wRaw = winnerEntry.raw ?? {};
        const nextWon = Number(wRaw.championships_won ?? winnerEntry.fighter.championshipsWon) + (isDefence ? 0 : 1);
        const nextDef = Number(wRaw.championship_defences ?? 0) + (isDefence ? 1 : 0);

        await db
          .from("trc_bx_fighters")
          .update({ championships_won: nextWon, championship_defences: nextDef })
          .eq("id", winnerEntry.fighter.id);

        await db
          .from("trc_bx_championships")
          .update({
            champion_fighter_id: winnerEntry.fighter.id,
            status: "completed",
            updated_at: new Date().toISOString(),
          })
          .eq("id", params.championshipId);

        await db.from("trc_bx_title_history").insert({
          championship_id: params.championshipId,
          champion_fighter_id: winnerEntry.fighter.id,
          champion_name_snapshot: winnerEntry.fighter.name,
          defeated_fighter_id: defeated?.id ?? null,
          defeated_name_snapshot: defeated?.name ?? null,
          is_title_defence: isDefence,
          method: params.method ?? "UD",
          ended_round: params.endedRound ?? 12,
          awarded_by_admin: params.adminUserId,
        });
      }

      await db.from("trc_bx_admin_actions").insert({
        admin_user_id: params.adminUserId,
        action_type: `hw_champ_${params.action}`,
        target_type: "championship",
        target_id: params.championshipId,
        reason: cleanReason,
        before_state: cRow,
        after_state: {
          action: params.action,
          status: params.status ?? cRow.status,
          fighterId: params.fighterId ?? null,
        },
      });

      return this.getHeavyweightChampionshipOverview();
    }

    const champ = this.mem.championships.get(params.championshipId);
    if (!champ) throw new BoxingDomainError("NOT_FOUND", "Championship not found.", 404);

    if (params.action === "set_status" && params.status) {
      champ.status = params.status;
    } else if (
      (params.action === "approve_qualifier" || params.action === "reject_qualifier") &&
      params.fighterId
    ) {
      const q = (this.mem.qualifications.get(champ.id) ?? []).find(
        (x) => x.fighterId === params.fighterId,
      );
      if (!q) throw new BoxingDomainError("NOT_FOUND", "Qualifier entry not found.", 404);
      q.status = params.action === "approve_qualifier" ? "approved" : "rejected";
    } else if (
      (params.action === "crown_champion" || params.action === "record_defence") &&
      params.fighterId
    ) {
      const fighters = await this.listAllActiveFightersInternal();
      const winner = fighters.find((f) => f.id === params.fighterId);
      if (!winner || winner.division !== "Heavyweight") {
        throw new BoxingDomainError("INVALID_CHAMPION", "Champion must be an active Heavyweight.", 400);
      }
      const defeated = params.defeatedFighterId
        ? fighters.find((f) => f.id === params.defeatedFighterId)
        : undefined;
      const rt = this.ensureRuntime(winner);
      const isDefence = params.action === "record_defence";
      if (isDefence) rt.championshipDefences += 1;
      else rt.championshipsWon += 1;

      champ.championFighterId = winner.id;
      champ.status = "completed";
      this.mem.titleHistory.unshift({
        id: crypto.randomUUID(),
        championshipId: champ.id,
        championFighterId: winner.id,
        championNameSnapshot: winner.name,
        defeatedFighterId: defeated?.id ?? null,
        defeatedNameSnapshot: defeated?.name ?? null,
        isTitleDefence: isDefence,
        method: params.method ?? "UD",
        endedRound: params.endedRound ?? 12,
        awardedAt: new Date().toISOString(),
      });
    }

    this.mem.adminActions.unshift({
      id: this.mem.adminActions.length + 1,
      adminUserId: params.adminUserId,
      actionType: `hw_champ_${params.action}`,
      targetId: params.championshipId,
      reason: cleanReason,
      createdAt: new Date().toISOString(),
    });

    return this.getHeavyweightChampionshipOverview();
  }

  /**
   * Admin rating correction with mandatory audit reason — never mutates past match rows silently.
   */
  async adminAdjustBoxerRating(params: {
    adminUserId: string;
    fighterId: string;
    newRating: number;
    reason: string;
  }) {
    const cleanReason = sanitizeText(params.reason, 200);
    if (cleanReason.length < 5) {
      throw new BoxingDomainError("REASON_REQUIRED", "Audit reason (>= 5 chars) required.", 400);
    }
    const safeRating = Math.max(100, Math.min(3500, Math.round(params.newRating)));

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data: fRow } = await db
        .from("trc_bx_fighters")
        .select("id, rating, rd")
        .eq("id", params.fighterId)
        .eq("is_archived", false)
        .maybeSingle();
      if (!fRow) throw new BoxingDomainError("NOT_FOUND", "Boxer not found.", 404);

      const prevRating = Number(fRow.rating ?? 1500);
      const prevRd = Number(fRow.rd ?? 350);
      await db
        .from("trc_bx_fighters")
        .update({ rating: safeRating, updated_at: new Date().toISOString() })
        .eq("id", params.fighterId);

      await db.from("trc_bx_rating_history").insert({
        fighter_id: params.fighterId,
        rating_before: prevRating,
        rating_after: safeRating,
        rd_before: prevRd,
        rd_after: prevRd,
        anti_boost_weight: 1.0,
        reason: `admin_adjustment: ${cleanReason}`,
      });

      await db.from("trc_bx_admin_actions").insert({
        admin_user_id: params.adminUserId,
        action_type: "rating_adjustment",
        target_type: "fighter",
        target_id: params.fighterId,
        reason: cleanReason,
        before_state: { rating: prevRating },
        after_state: { rating: safeRating },
      });

      return { fighterId: params.fighterId, rating: safeRating, reason: cleanReason };
    }

    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter) throw new BoxingDomainError("NOT_FOUND", "Boxer not found.", 404);
    const rt = this.ensureRuntime(fighter);
    rt.rating = safeRating;
    this.mem.adminActions.unshift({
      id: this.mem.adminActions.length + 1,
      adminUserId: params.adminUserId,
      actionType: "rating_adjustment",
      targetId: fighter.id,
      reason: cleanReason,
      createdAt: new Date().toISOString(),
    });
    return { fighterId: fighter.id, rating: rt.rating, reason: cleanReason };
  }

  // -------------------------------------------------------------------------
  // Match Highlights (Owner Permission + Replay Events)
  // -------------------------------------------------------------------------

  async saveHighlightRecord(params: {
    userId: string;
    fighterId: string;
    roomId?: string | null;
    matchId?: string | null;
    title: string;
    aspectRatio: MatchHighlightAspectRatio;
    durationSec: number;
    eventsIncluded?: MatchHighlightRecord["eventsIncluded"];
  }): Promise<MatchHighlightRecord> {
    const fighters = await this.listAllActiveFightersInternal();
    const fighter = fighters.find((f) => f.id === params.fighterId);
    if (!fighter || fighter.userId !== params.userId) {
      throw new BoxingDomainError(
        "FORBIDDEN",
        "Only the boxer owner may publish verified highlights for their fighter.",
        403,
      );
    }

    const cleanTitle = sanitizeText(params.title, 80) || `${fighter.name} Ring Highlights`;
    const aspectRatio: MatchHighlightAspectRatio = params.aspectRatio;
    const durationSec = Math.max(3, Math.min(60, Math.round(params.durationSec)));
    const eventsIncluded = params.eventsIncluded ?? [];

    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_highlights")
        .insert({
          room_id: params.roomId ?? null,
          match_id: params.matchId ?? null,
          fighter_id: fighter.id,
          created_by_user_id: params.userId,
          title: cleanTitle,
          aspect_ratio: aspectRatio,
          duration_sec: durationSec,
          events_included: eventsIncluded,
          is_public: true,
        })
        .select("*")
        .single();
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 400);

      return {
        id: String(data.id),
        roomId: data.room_id ? String(data.room_id) : null,
        matchId: data.match_id ? String(data.match_id) : null,
        fighterId: fighter.id,
        title: String(data.title),
        aspectRatio: normalizeMatchHighlightAspectRatio(data.aspect_ratio),
        durationSec: Number(data.duration_sec),
        eventsIncluded: (data.events_included as MatchTimelineEvent[]) ?? [],
        isPublic: Boolean(data.is_public),
        shareCount: Number(data.share_count ?? 0),
        createdAt: String(data.created_at),
      };
    }

    const rec: MatchHighlightRecord & { createdByUserId: string } = {
      id: crypto.randomUUID(),
      createdByUserId: params.userId,
      roomId: params.roomId ?? null,
      matchId: params.matchId ?? null,
      fighterId: fighter.id,
      title: cleanTitle,
      aspectRatio,
      durationSec,
      eventsIncluded,
      isPublic: true,
      shareCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.mem.highlights.set(rec.id, rec);
    const { createdByUserId: _omit, ...pub } = rec;
    return structuredClone(pub);
  }

  async listHighlightsForFighter(fighterId: string): Promise<MatchHighlightRecord[]> {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data, error } = await db
        .from("trc_bx_highlights")
        .select("*")
        .eq("fighter_id", fighterId)
        .eq("is_public", true)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw new BoxingDomainError("DB_ERROR", error.message, 500);
      return (data ?? []).map((h: Record<string, unknown>) => ({
        id: String(h.id),
        roomId: h.room_id ? String(h.room_id) : null,
        matchId: h.match_id ? String(h.match_id) : null,
        fighterId: String(h.fighter_id),
        title: String(h.title),
        aspectRatio: normalizeMatchHighlightAspectRatio(h.aspect_ratio),
        durationSec: Number(h.duration_sec),
        eventsIncluded: (h.events_included as MatchTimelineEvent[]) ?? [],
        isPublic: Boolean(h.is_public),
        shareCount: Number(h.share_count ?? 0),
        createdAt: String(h.created_at),
      }));
    }

    return [...this.mem.highlights.values()]
      .filter((h) => h.fighterId === fighterId && h.isPublic)
      .map(({ createdByUserId: _omit, ...pub }) => structuredClone(pub));
  }

  async listAdminAuditLogs() {
    if (this.persistent) {
      const db = createSupabaseServiceClient();
      const { data } = await db
        .from("trc_bx_admin_actions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      return (data ?? []).map((a: Record<string, unknown>) => ({
        id: Number(a.id),
        adminUserId: String(a.admin_user_id),
        actionType: String(a.action_type),
        targetId: String(a.target_id),
        reason: String(a.reason),
        createdAt: String(a.created_at),
      }));
    }
    return [...this.mem.adminActions];
  }
}

declare global {
  var __trcBoxingEcoSingleton: BoxingEcosystemService | undefined;
}

export function getBoxingEcosystemService(): BoxingEcosystemService {
  if (!globalThis.__trcBoxingEcoSingleton) {
    globalThis.__trcBoxingEcoSingleton = new BoxingEcosystemService(false);
  }
  return globalThis.__trcBoxingEcoSingleton;
}
