import {
  STUDIO_HOST_MAP,
  STUDIO_NAMEPLATES,
  STUDIO_NAMEPLATE_MAP,
  STUDIO_OUTFITS,
  STUDIO_OUTFIT_MAP,
  getUnlockedNameplateIds,
  getUnlockedOutfitIds,
  type CosmeticUnlockContext,
} from "@/games/trc-quiz-arena/engine/cosmetics";
import { SELECTABLE_ARA_AVATARS } from "@/games/trc-quiz-arena/config/scoringConfig";
import type {
  AchievementId,
  AvatarId,
  HostId,
  StudioNameplateId,
  StudioOutfitId,
} from "@/games/trc-quiz-arena/types";
import type { QuizArenaStatsRecord, QuizArenaStore } from "./store-types";

function buildContextFromStats(
  stats: QuizArenaStatsRecord,
  entitledIds: readonly string[],
  adminGrantedOutfitIds: readonly StudioOutfitId[],
  adminGrantedNameplateIds: readonly StudioNameplateId[]
): CosmeticUnlockContext {
  const unlockedIds = Object.keys(stats.achievements) as AchievementId[];
  const completedDates = Object.keys(stats.dailyProgress.completedDates);
  return {
    stats: {
      bestScore: stats.bestScore,
      bestStreak: stats.bestStreak,
      gamesPlayed: stats.gamesPlayed,
      totalCorrect: stats.totalCorrect,
      totalAnswered: stats.totalAnswered,
    },
    achievements: {
      unlockedIds,
      unlockedAtById: {},
    },
    dailyProgress: {
      currentStreak: stats.dailyProgress.currentStreak,
      bestStreak: stats.dailyProgress.bestStreak,
      lastCompletedDateKey: stats.dailyProgress.lastCompletedDateKey,
      completedDateKeys: completedDates,
      totalBonusEarned: 0,
      totalArenaPoints: 0,
      dailyBestByDate: {},
    },
    isGuest: false,
    tournamentsWon: stats.tournamentsWon + (entitledIds.includes("tournament-champ-regalia") ? 1 : 0),
    tournamentsFinalist: stats.tournamentsFinalist,
    ladderMatchesWon: stats.ladderMatchesWon,
    categoriesMastered: 0,
    adminGrantedOutfitIds: [...adminGrantedOutfitIds],
    adminGrantedNameplateIds: [...adminGrantedNameplateIds],
  };
}

export class QuizArenaCosmeticsService {
  constructor(private readonly store: QuizArenaStore) {}

  async getAuthenticatedBundle(userId: string) {
    const [identity, profile, stats, entitlements] = await Promise.all([
      this.store.getCanonicalUserIdentity(userId),
      this.store.getOrCreateProfile(userId),
      this.store.getOrCreateStats(userId),
      this.store.getEntitlements(userId),
    ]);

    const adminOutfits = entitlements
      .filter((e) => e.category === "outfit")
      .map((e) => e.cosmeticId as StudioOutfitId);
    const adminNameplates = entitlements
      .filter((e) => e.category === "nameplate")
      .map((e) => e.cosmeticId as StudioNameplateId);

    const ctx = buildContextFromStats(
      stats,
      entitlements.map((e) => e.cosmeticId),
      adminOutfits,
      adminNameplates
    );

    const earnedOutfits = new Set(getUnlockedOutfitIds(ctx));
    const earnedNameplates = new Set(getUnlockedNameplateIds(ctx));
    const unlockedOutfitIds = STUDIO_OUTFITS.filter(
      (o) => adminOutfits.includes(o.id) || earnedOutfits.has(o.id)
    ).map((o) => o.id);
    const unlockedNameplateIds = STUDIO_NAMEPLATES.filter(
      (n) => adminNameplates.includes(n.id) || earnedNameplates.has(n.id)
    ).map((n) => n.id);

    // Sync any newly achieved milestone cosmetics into persistent entitlement rows
    for (const oid of unlockedOutfitIds) {
      if (oid !== "classic-navy" && !adminOutfits.includes(oid)) {
        await this.store.grantEntitlement({
          userId,
          cosmeticId: oid,
          category: "outfit",
          unlockSource: "achievement_milestone",
          referenceEvent: `games=${stats.gamesPlayed},wins=${stats.tournamentsWon}`,
          grantedBy: null,
        });
      }
    }
    for (const nid of unlockedNameplateIds) {
      if (nid !== "studio-standard" && !adminNameplates.includes(nid)) {
        await this.store.grantEntitlement({
          userId,
          cosmeticId: nid,
          category: "nameplate",
          unlockSource: "achievement_milestone",
          referenceEvent: `games=${stats.gamesPlayed},wins=${stats.tournamentsWon}`,
          grantedBy: null,
        });
      }
    }

    return {
      identity: {
        id: userId,
        // Strictly canonical public TRC display_name — KYC/email/phone never included
        displayName: identity?.displayName ?? "TRC Challenger",
        avatarId: profile.avatarId,
        isAuthenticated: true,
        preferredHostId: profile.preferredHostId,
      },
      profile,
      stats,
      unlockedOutfitIds,
      unlockedNameplateIds,
      adminGrantedOutfitIds: adminOutfits,
      adminGrantedNameplateIds: adminNameplates,
    };
  }

  async updateCosmeticSelection(params: {
    userId: string;
    avatarId?: AvatarId;
    preferredHostId?: HostId;
    outfitId?: StudioOutfitId;
    nameplateId?: StudioNameplateId;
  }): Promise<{ ok: true; bundle: Awaited<ReturnType<QuizArenaCosmeticsService["getAuthenticatedBundle"]>> } | { ok: false; status: number; error: string }> {
    const bundle = await this.getAuthenticatedBundle(params.userId);
    const patch: Partial<{
      avatarId: AvatarId;
      preferredHostId: HostId;
      outfitId: StudioOutfitId;
      nameplateId: StudioNameplateId;
    }> = {};

    if (params.avatarId !== undefined) {
      const valid = SELECTABLE_ARA_AVATARS.some((a) => a.id === params.avatarId);
      if (!valid) {
        return { ok: false, status: 400, error: "Invalid avatar selection." };
      }
      patch.avatarId = params.avatarId;
    }

    if (params.preferredHostId !== undefined) {
      if (!STUDIO_HOST_MAP[params.preferredHostId]) {
        return { ok: false, status: 400, error: "Invalid studio host selection." };
      }
      patch.preferredHostId = params.preferredHostId;
    }

    if (params.outfitId !== undefined) {
      const def = STUDIO_OUTFIT_MAP[params.outfitId];
      if (!def) {
        return { ok: false, status: 400, error: "Unknown studio outfit." };
      }
      if (!bundle.unlockedOutfitIds.includes(params.outfitId)) {
        return {
          ok: false,
          status: 403,
          error: `Outfit "${def.name}" is locked: ${def.unlockRequirement}`,
        };
      }
      patch.outfitId = params.outfitId;
    }

    if (params.nameplateId !== undefined) {
      const def = STUDIO_NAMEPLATE_MAP[params.nameplateId];
      if (!def) {
        return { ok: false, status: 400, error: "Unknown studio nameplate." };
      }
      if (!bundle.unlockedNameplateIds.includes(params.nameplateId)) {
        return {
          ok: false,
          status: 403,
          error: `Nameplate "${def.name}" is locked: ${def.unlockRequirement}`,
        };
      }
      patch.nameplateId = params.nameplateId;
    }

    await this.store.updateProfile(params.userId, patch);
    const refreshed = await this.getAuthenticatedBundle(params.userId);
    return { ok: true, bundle: refreshed };
  }
}
