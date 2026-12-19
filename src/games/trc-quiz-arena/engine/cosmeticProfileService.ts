import type {
  AchievementProgress,
  AvatarId,
  DailyProgress,
  HostId,
  LocalStats,
  StudioNameplateId,
  StudioOutfitId,
  TrcUserIdentity,
} from '../types';
import {
  getUnlockedNameplateIds,
  getUnlockedOutfitIds,
  STUDIO_HOST_MAP,
  STUDIO_NAMEPLATE_MAP,
  STUDIO_OUTFIT_MAP,
  type CosmeticUnlockContext,
} from './cosmetics';

export interface CosmeticProfile {
  userId: string;
  avatarId: AvatarId;
  equippedOutfitId: StudioOutfitId;
  equippedNameplateId: StudioNameplateId;
  preferredHostId: HostId;
  unlockedOutfitIds: StudioOutfitId[];
  unlockedNameplateIds: StudioNameplateId[];
  achievementProgress: {
    gamesPlayed: number;
    bestStreak: number;
    totalCorrect: number;
    totalAnswered: number;
    unlockedBadgeCount: number;
    dailyCompletedCount: number;
    dailyBestStreak: number;
    tournamentsWon: number;
    tournamentsFinalist: number;
    ladderMatchesWon: number;
    categoriesMastered: number;
  };
  adminGrantedOutfitIds: StudioOutfitId[];
  adminGrantedNameplateIds: StudioNameplateId[];
  updatedAtIso: string;
}

export interface ContestantIdentitySnapshot {
  userId: string;
  displayName: string;
  handle?: string;
  avatarId: AvatarId;
  studioOutfitId: StudioOutfitId;
  studioNameplateId: StudioNameplateId;
  snapshottedAtIso: string;
}

export interface CosmeticEquipResult {
  ok: boolean;
  reason?: string;
  profile: CosmeticProfile;
}

/**
 * Clean persistence contract for Antigravity backend integration.
 * Replace MockCosmeticProfileService with a real authenticated TRC API adapter.
 */
export interface CosmeticProfileService {
  loadProfile(user: TrcUserIdentity, unlockCtx: CosmeticUnlockContext): CosmeticProfile;
  saveAvatar(
    user: TrcUserIdentity,
    avatarId: AvatarId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticProfile;
  savePreferredHost(
    user: TrcUserIdentity,
    hostId: HostId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticProfile;
  equipOutfit(
    user: TrcUserIdentity,
    outfitId: StudioOutfitId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticEquipResult;
  equipNameplate(
    user: TrcUserIdentity,
    nameplateId: StudioNameplateId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticEquipResult;
  grantAdminCosmetic(
    user: TrcUserIdentity,
    grant: { outfitId?: StudioOutfitId; nameplateId?: StudioNameplateId },
    unlockCtx: CosmeticUnlockContext
  ): CosmeticProfile;
  createIdentitySnapshot(
    user: TrcUserIdentity,
    profile: CosmeticProfile
  ): ContestantIdentitySnapshot;
}

const STORAGE_PREFIX = 'trc_quiz_arena_cosmetic_profile_v2:';

interface StoredProfileRecord {
  avatarId: AvatarId;
  equippedOutfitId: StudioOutfitId;
  equippedNameplateId: StudioNameplateId;
  preferredHostId: HostId;
  adminGrantedOutfitIds: StudioOutfitId[];
  adminGrantedNameplateIds: StudioNameplateId[];
  tournamentsWon?: number;
  tournamentsFinalist?: number;
  ladderMatchesWon?: number;
  categoriesMastered?: number;
  updatedAtIso: string;
}

function defaultRecord(): StoredProfileRecord {
  return {
    avatarId: 'player',
    equippedOutfitId: 'classic-navy',
    equippedNameplateId: 'studio-standard',
    preferredHostId: 'chidi',
    adminGrantedOutfitIds: [],
    adminGrantedNameplateIds: [],
    tournamentsWon: 0,
    tournamentsFinalist: 0,
    ladderMatchesWon: 0,
    categoriesMastered: 0,
    updatedAtIso: new Date().toISOString(),
  };
}

function readStoredRecord(user: TrcUserIdentity): StoredProfileRecord {
  // Guest sessions NEVER persist account-linked cosmetics or receive permanent unlock entitlements
  if (!user.isAuthenticated) {
    return defaultRecord();
  }
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return defaultRecord();
    }
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${user.id}`);
    if (!raw) return defaultRecord();
    const parsed = JSON.parse(raw) as Partial<StoredProfileRecord>;
    const base = defaultRecord();
    return {
      ...base,
      ...parsed,
      equippedOutfitId:
        parsed.equippedOutfitId && STUDIO_OUTFIT_MAP[parsed.equippedOutfitId]
          ? parsed.equippedOutfitId
          : base.equippedOutfitId,
      equippedNameplateId:
        parsed.equippedNameplateId && STUDIO_NAMEPLATE_MAP[parsed.equippedNameplateId]
          ? parsed.equippedNameplateId
          : base.equippedNameplateId,
      preferredHostId:
        parsed.preferredHostId && STUDIO_HOST_MAP[parsed.preferredHostId]
          ? parsed.preferredHostId
          : base.preferredHostId,
      adminGrantedOutfitIds: Array.isArray(parsed.adminGrantedOutfitIds)
        ? parsed.adminGrantedOutfitIds.filter((id): id is StudioOutfitId => Boolean(STUDIO_OUTFIT_MAP[id]))
        : [],
      adminGrantedNameplateIds: Array.isArray(parsed.adminGrantedNameplateIds)
        ? parsed.adminGrantedNameplateIds.filter(
            (id): id is StudioNameplateId => Boolean(STUDIO_NAMEPLATE_MAP[id])
          )
        : [],
    };
  } catch {
    return defaultRecord();
  }
}

function writeStoredRecord(user: TrcUserIdentity, rec: StoredProfileRecord): void {
  if (!user.isAuthenticated) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${STORAGE_PREFIX}${user.id}`, JSON.stringify(rec));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function materializeProfile(
  user: TrcUserIdentity,
  rec: StoredProfileRecord,
  unlockCtx: CosmeticUnlockContext
): CosmeticProfile {
  const effectiveCtx: CosmeticUnlockContext = {
    ...unlockCtx,
    isGuest: !user.isAuthenticated,
    adminGrantedOutfitIds: user.isAuthenticated ? rec.adminGrantedOutfitIds : [],
    adminGrantedNameplateIds: user.isAuthenticated ? rec.adminGrantedNameplateIds : [],
    tournamentsWon: unlockCtx.tournamentsWon ?? rec.tournamentsWon ?? 0,
    tournamentsFinalist: unlockCtx.tournamentsFinalist ?? rec.tournamentsFinalist ?? 0,
    ladderMatchesWon: unlockCtx.ladderMatchesWon ?? rec.ladderMatchesWon ?? 0,
    categoriesMastered: unlockCtx.categoriesMastered ?? rec.categoriesMastered ?? 0,
  };

  const unlockedOutfitIds = getUnlockedOutfitIds(effectiveCtx);
  const unlockedNameplateIds = getUnlockedNameplateIds(effectiveCtx);

  const safeOutfitId: StudioOutfitId = unlockedOutfitIds.includes(rec.equippedOutfitId)
    ? rec.equippedOutfitId
    : 'classic-navy';
  const safeNameplateId: StudioNameplateId = unlockedNameplateIds.includes(rec.equippedNameplateId)
    ? rec.equippedNameplateId
    : 'studio-standard';

  return {
    userId: user.id,
    avatarId: rec.avatarId,
    equippedOutfitId: safeOutfitId,
    equippedNameplateId: safeNameplateId,
    preferredHostId: rec.preferredHostId,
    unlockedOutfitIds,
    unlockedNameplateIds,
    achievementProgress: {
      gamesPlayed: unlockCtx.stats.gamesPlayed,
      bestStreak: unlockCtx.stats.bestStreak,
      totalCorrect: unlockCtx.stats.totalCorrect,
      totalAnswered: unlockCtx.stats.totalAnswered,
      unlockedBadgeCount: unlockCtx.achievements.unlockedIds.length,
      dailyCompletedCount: unlockCtx.dailyProgress.completedDateKeys.length,
      dailyBestStreak: unlockCtx.dailyProgress.bestStreak,
      tournamentsWon: effectiveCtx.tournamentsWon ?? 0,
      tournamentsFinalist: effectiveCtx.tournamentsFinalist ?? 0,
      ladderMatchesWon: effectiveCtx.ladderMatchesWon ?? 0,
      categoriesMastered: effectiveCtx.categoriesMastered ?? 0,
    },
    adminGrantedOutfitIds: effectiveCtx.adminGrantedOutfitIds ?? [],
    adminGrantedNameplateIds: effectiveCtx.adminGrantedNameplateIds ?? [],
    updatedAtIso: rec.updatedAtIso,
  };
}

export class MockCosmeticProfileService implements CosmeticProfileService {
  private memoryStore = new Map<string, StoredProfileRecord>();

  private getRecord(user: TrcUserIdentity): StoredProfileRecord {
    if (!user.isAuthenticated) {
      const mem = this.memoryStore.get(user.id);
      if (mem) return mem;
      const fresh = defaultRecord();
      this.memoryStore.set(user.id, fresh);
      return fresh;
    }
    const existing = this.memoryStore.get(user.id);
    if (existing) return existing;
    const loaded = readStoredRecord(user);
    this.memoryStore.set(user.id, loaded);
    return loaded;
  }

  private setRecord(user: TrcUserIdentity, rec: StoredProfileRecord): void {
    const next = { ...rec, updatedAtIso: new Date().toISOString() };
    this.memoryStore.set(user.id, next);
    writeStoredRecord(user, next);
  }

  loadProfile(user: TrcUserIdentity, unlockCtx: CosmeticUnlockContext): CosmeticProfile {
    return materializeProfile(user, this.getRecord(user), unlockCtx);
  }

  saveAvatar(
    user: TrcUserIdentity,
    avatarId: AvatarId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticProfile {
    const rec = { ...this.getRecord(user), avatarId };
    this.setRecord(user, rec);
    return materializeProfile(user, rec, unlockCtx);
  }

  savePreferredHost(
    user: TrcUserIdentity,
    hostId: HostId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticProfile {
    const safeHost: HostId = STUDIO_HOST_MAP[hostId] ? hostId : 'chidi';
    const rec = { ...this.getRecord(user), preferredHostId: safeHost };
    this.setRecord(user, rec);
    return materializeProfile(user, rec, unlockCtx);
  }

  equipOutfit(
    user: TrcUserIdentity,
    outfitId: StudioOutfitId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticEquipResult {
    const current = this.loadProfile(user, unlockCtx);
    if (!current.unlockedOutfitIds.includes(outfitId)) {
      return {
        ok: false,
        reason: user.isAuthenticated
          ? 'This studio outfit is still locked. Complete its requirement to unlock and equip.'
          : 'Guests can preview all studio outfits, but must sign in with a TRC account to unlock and equip items.',
        profile: current,
      };
    }
    const rec = { ...this.getRecord(user), equippedOutfitId: outfitId };
    this.setRecord(user, rec);
    return { ok: true, profile: materializeProfile(user, rec, unlockCtx) };
  }

  equipNameplate(
    user: TrcUserIdentity,
    nameplateId: StudioNameplateId,
    unlockCtx: CosmeticUnlockContext
  ): CosmeticEquipResult {
    const current = this.loadProfile(user, unlockCtx);
    if (!current.unlockedNameplateIds.includes(nameplateId)) {
      return {
        ok: false,
        reason: user.isAuthenticated
          ? 'This nameplate is still locked. Complete its requirement to unlock and equip.'
          : 'Guests can preview all nameplates, but must sign in with a TRC account to unlock and equip items.',
        profile: current,
      };
    }
    const rec = { ...this.getRecord(user), equippedNameplateId: nameplateId };
    this.setRecord(user, rec);
    return { ok: true, profile: materializeProfile(user, rec, unlockCtx) };
  }

  grantAdminCosmetic(
    user: TrcUserIdentity,
    grant: { outfitId?: StudioOutfitId; nameplateId?: StudioNameplateId },
    unlockCtx: CosmeticUnlockContext
  ): CosmeticProfile {
    if (!user.isAuthenticated) {
      return this.loadProfile(user, unlockCtx);
    }
    const rec = { ...this.getRecord(user) };
    if (grant.outfitId && STUDIO_OUTFIT_MAP[grant.outfitId]) {
      rec.adminGrantedOutfitIds = Array.from(
        new Set([...rec.adminGrantedOutfitIds, grant.outfitId])
      );
    }
    if (grant.nameplateId && STUDIO_NAMEPLATE_MAP[grant.nameplateId]) {
      rec.adminGrantedNameplateIds = Array.from(
        new Set([...rec.adminGrantedNameplateIds, grant.nameplateId])
      );
    }
    this.setRecord(user, rec);
    return materializeProfile(user, rec, unlockCtx);
  }

  createIdentitySnapshot(
    user: TrcUserIdentity,
    profile: CosmeticProfile
  ): ContestantIdentitySnapshot {
    return {
      userId: user.id,
      displayName: user.isAuthenticated ? user.displayName : 'Guest Player',
      handle: user.isAuthenticated ? user.handle : undefined,
      avatarId: profile.avatarId,
      studioOutfitId: profile.equippedOutfitId,
      studioNameplateId: profile.equippedNameplateId,
      snapshottedAtIso: new Date().toISOString(),
    };
  }
}

export const defaultCosmeticProfileService = new MockCosmeticProfileService();

export function buildUnlockContext(params: {
  stats: LocalStats;
  achievements: AchievementProgress;
  dailyProgress: DailyProgress;
  isGuest?: boolean;
  tournamentsWon?: number;
  tournamentsFinalist?: number;
  ladderMatchesWon?: number;
  categoriesMastered?: number;
  adminGrantedOutfitIds?: StudioOutfitId[];
  adminGrantedNameplateIds?: StudioNameplateId[];
}): CosmeticUnlockContext {
  return {
    stats: params.stats,
    achievements: params.achievements,
    dailyProgress: params.dailyProgress,
    isGuest: params.isGuest,
    tournamentsWon: params.tournamentsWon ?? 0,
    tournamentsFinalist: params.tournamentsFinalist ?? 0,
    ladderMatchesWon: params.ladderMatchesWon ?? 0,
    categoriesMastered: params.categoriesMastered ?? 0,
    adminGrantedOutfitIds: params.adminGrantedOutfitIds ?? [],
    adminGrantedNameplateIds: params.adminGrantedNameplateIds ?? [],
  };
}
