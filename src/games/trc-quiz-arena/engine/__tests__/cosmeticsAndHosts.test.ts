import { test } from 'vitest';
import assert from 'node:assert/strict';

import {
  STUDIO_HOSTS,
  STUDIO_NAMEPLATES,
  STUDIO_OUTFITS,
  getStudioHost,
} from '../cosmetics';
import {
  MockCosmeticProfileService,
  buildUnlockContext,
} from '../cosmeticProfileService';
import { getHostDialogue } from '../hostDialogue';
import { createEmptyAchievementProgress } from '../achievements';
import type { DailyProgress, HostMood, LocalStats, TrcUserIdentity } from '../../types';

function makeStats(overrides: Partial<LocalStats> = {}): LocalStats {
  return {
    gamesPlayed: 0,
    bestScore: 0,
    bestStreak: 0,
    totalCorrect: 0,
    totalAnswered: 0,
    ...overrides,
  };
}

function makeDaily(overrides: Partial<DailyProgress> = {}): DailyProgress {
  return {
    completedDateKeys: [],
    currentStreak: 0,
    bestStreak: 0,
    lastCompletedDateKey: null,
    totalBonusEarned: 0,
    totalArenaPoints: 0,
    dailyBestByDate: {},
    ...overrides,
  };
}

const AUTH_USER: TrcUserIdentity = {
  id: 'trc-user-adebayo',
  displayName: 'Adebayo O.',
  handle: '@adebayo_trc',
  isAuthenticated: true,
};

const GUEST_USER: TrcUserIdentity = {
  id: 'guest_session_9021',
  displayName: 'Guest Player',
  isAuthenticated: false,
};

test('Cosmetic catalog ships exactly 10 original Studio Outfits, 10 Nameplates, and 4 permanent Hosts', () => {
  assert.equal(STUDIO_OUTFITS.length, 10);
  assert.equal(STUDIO_NAMEPLATES.length, 10);
  assert.equal(STUDIO_HOSTS.length, 4);

  const hostNames = STUDIO_HOSTS.map((h) => h.name);
  assert.deepEqual(hostNames, ['Chidi', 'Amina', 'Babatunde', 'Ngozi']);

  const hostArchetypes = STUDIO_HOSTS.map((h) => h.archetype);
  assert.deepEqual(hostArchetypes, [
    'Jovial Entertainer',
    'Stern Quizmaster',
    'Charismatic Showman',
    'Witty Analyst',
  ]);
});

test('CosmeticProfileService enforces unlock entitlements, rejects locked items, and supports admin grants', () => {
  const svc = new MockCosmeticProfileService();
  const starterCtx = buildUnlockContext({
    stats: makeStats({ gamesPlayed: 0 }),
    achievements: createEmptyAchievementProgress(),
    dailyProgress: makeDaily(),
    isGuest: false,
  });

  const initial = svc.loadProfile(AUTH_USER, starterCtx);
  assert.equal(initial.equippedOutfitId, 'classic-navy');
  assert.equal(initial.equippedNameplateId, 'studio-standard');
  assert.ok(initial.unlockedOutfitIds.includes('classic-navy'));
  assert.ok(!initial.unlockedOutfitIds.includes('sovereign-crown'));

  // Locked outfit cannot be equipped
  const blockedOutfit = svc.equipOutfit(AUTH_USER, 'sovereign-crown', starterCtx);
  assert.equal(blockedOutfit.ok, false);
  assert.equal(blockedOutfit.profile.equippedOutfitId, 'classic-navy');

  // Locked nameplate cannot be equipped
  const blockedPlate = svc.equipNameplate(AUTH_USER, 'sovereign-prism', starterCtx);
  assert.equal(blockedPlate.ok, false);
  assert.equal(blockedPlate.profile.equippedNameplateId, 'studio-standard');

  // Unlock via earned gameplay stats (gamesPlayed >= 1 unlocks royal-gold & gold-contender)
  const earnedCtx = buildUnlockContext({
    stats: makeStats({ gamesPlayed: 3, bestStreak: 6, totalCorrect: 25, totalAnswered: 30 }),
    achievements: createEmptyAchievementProgress(),
    dailyProgress: makeDaily({ completedDateKeys: ['2026-12-19'], bestStreak: 1 }),
    isGuest: false,
  });

  const equipEarnedOutfit = svc.equipOutfit(AUTH_USER, 'royal-gold', earnedCtx);
  assert.equal(equipEarnedOutfit.ok, true);
  assert.equal(equipEarnedOutfit.profile.equippedOutfitId, 'royal-gold');

  const equipEarnedPlate = svc.equipNameplate(AUTH_USER, 'gold-contender', earnedCtx);
  assert.equal(equipEarnedPlate.ok, true);
  assert.equal(equipEarnedPlate.profile.equippedNameplateId, 'gold-contender');

  // Admin grant unlocks mythic/champion cosmetic immediately for authenticated user
  const afterGrant = svc.grantAdminCosmetic(
    AUTH_USER,
    { outfitId: 'sovereign-crown', nameplateId: 'sovereign-prism' },
    starterCtx
  );
  assert.ok(afterGrant.unlockedOutfitIds.includes('sovereign-crown'));
  assert.ok(afterGrant.unlockedNameplateIds.includes('sovereign-prism'));

  const equipGranted = svc.equipOutfit(AUTH_USER, 'sovereign-crown', starterCtx);
  assert.equal(equipGranted.ok, true);
  assert.equal(equipGranted.profile.equippedOutfitId, 'sovereign-crown');
});

test('Guest identity is strictly isolated: displays Guest Player and cannot equip non-starter unlocks', () => {
  const svc = new MockCosmeticProfileService();
  const richGuestCtx = buildUnlockContext({
    stats: makeStats({ gamesPlayed: 50, bestStreak: 20, totalCorrect: 300, totalAnswered: 320 }),
    achievements: createEmptyAchievementProgress(),
    dailyProgress: makeDaily({ completedDateKeys: ['2026-12-19'], bestStreak: 10 }),
    isGuest: true,
    tournamentsWon: 5,
    ladderMatchesWon: 5,
  });

  const guestProfile = svc.loadProfile(GUEST_USER, richGuestCtx);
  assert.deepEqual(guestProfile.unlockedOutfitIds, ['classic-navy']);
  assert.deepEqual(guestProfile.unlockedNameplateIds, ['studio-standard']);

  const attemptEquip = svc.equipOutfit(GUEST_USER, 'royal-gold', richGuestCtx);
  assert.equal(attemptEquip.ok, false);

  const snapshot = svc.createIdentitySnapshot(GUEST_USER, guestProfile);
  assert.equal(snapshot.displayName, 'Guest Player');
  assert.equal(snapshot.handle, undefined);
});

test('Tournament identity snapshot preserves pre-edit cosmetics and authoritative TRC display name', () => {
  const svc = new MockCosmeticProfileService();
  const ctx = buildUnlockContext({
    stats: makeStats({ gamesPlayed: 5, bestStreak: 5 }),
    achievements: createEmptyAchievementProgress(),
    dailyProgress: makeDaily(),
    isGuest: false,
  });

  svc.saveAvatar(AUTH_USER, 'adaeze', ctx);
  const equipped = svc.equipOutfit(AUTH_USER, 'royal-gold', ctx);
  const snap = svc.createIdentitySnapshot(AUTH_USER, equipped.profile);

  assert.equal(snap.displayName, 'Adebayo O.');
  assert.equal(snap.avatarId, 'adaeze');
  assert.equal(snap.studioOutfitId, 'royal-gold');

  // Subsequent profile edit does not mutate the captured snapshot
  svc.saveAvatar(AUTH_USER, 'tunde', ctx);
  assert.equal(snap.avatarId, 'adaeze');
});

test('All 4 permanent hosts produce distinct character dialogue across solo, tournament & Ladder moods with zero buzzer copy', () => {
  const moods: HostMood[] = [
    'welcoming',
    'correct',
    'incorrect',
    'question-open',
    'round-resolved',
    'tournament-intro',
    'elimination',
    'finalist',
    'ladder-climb',
    'ladder-fall',
    'ladder-challenge',
    'briefcase-claimed',
  ];

  for (const mood of moods) {
    const speeches = STUDIO_HOSTS.map(
      (h) =>
        getHostDialogue(mood, {
          hostId: h.id,
          winnerName: 'Adebayo O.',
          selectorName: 'Adebayo O.',
          targetName: 'Tunde (Sim)',
          currentRung: 8,
          tournamentTitle: 'TRC Briefcase Cup',
          pointsEarned: 180,
          competitiveMode: 'SPEED_CHALLENGE',
        }).speech
    );
    const unique = new Set(speeches);
    assert.equal(
      unique.size,
      4,
      `All 4 hosts must produce unique character speech for mood "${mood}"`
    );
    for (const speech of speeches) {
      assert.equal(
        /\bbuzz/i.test(speech),
        false,
        `Host dialogue must never mention buzzers (mood "${mood}"): ${speech}`
      );
    }
  }

  for (const host of STUDIO_HOSTS) {
    const line = getHostDialogue('question-open', {
      hostId: host.id,
      competitiveMode: 'SPEED_CHALLENGE',
    });
    assert.equal(/\bbuzz/i.test(line.speech), false);
    assert.equal(getStudioHost(host.id).name, host.name);
  }
});
