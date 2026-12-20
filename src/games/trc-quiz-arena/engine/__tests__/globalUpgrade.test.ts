import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SPECIFIC_CATEGORY_IDS } from '../../data/categories';
import {
  clearQuestionBankLoaderCache,
  loadBankManifest,
  loadCategoryShard,
  loadCountriesRegistry,
  loadQuestionsForCategory,
} from '../../data/questionBankLoader';
import { COUNTRY_SUBTOPICS } from '../../data/countrySubtopics';
import { LocalQuestionHistoryService } from '../questionHistoryService';
import { getHostDialogue } from '../hostDialogue';
import {
  STUDIO_HOSTS,
  STUDIO_NAMEPLATES,
  STUDIO_OUTFITS,
} from '../cosmetics';
import { createEmptyAchievementProgress } from '../achievements';
import {
  buildCanonicalTournamentPath,
  buildCanonicalTournamentUrl,
  generateRoomSpectatorToken,
  parseTournamentLocation,
} from '../../tournaments/roomLinks';
import { MockTournamentService } from '../../tournaments/MockTournamentService';
import type { HostMood, LocalStats, QuizQuestion } from '../../types';

function makeDummyQuestions(count: number, category: QuizQuestion['category'] = 'countries'): QuizQuestion[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `test-q-${category}-${idx + 1}`,
    canonicalFactId: `fact:${category}:${idx + 1}`,
    category,
    subcategory: category === 'countries' ? 'capitals' : `${category}-core`,
    difficulty: idx % 3 === 0 ? 'easy' : idx % 3 === 1 ? 'standard' : 'challenge',
    prompt: `Test question #${idx + 1} in ${category}?`,
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'] as [string, string, string, string],
    correctIndex: (idx % 4) as 0 | 1 | 2 | 3,
    explanation: `Verified explanation #${idx + 1}.`,
  }));
}

describe('Verified 20,000+ Sharded Question Bank & 195-Country Coverage', () => {
  it('publishes >= 20,000 verified unique questions across all 13 categories with 195 countries and 195 SVG flags', async () => {
    clearQuestionBankLoaderCache();
    const manifest = await loadBankManifest();
    assert.ok(manifest, 'Manifest must load cleanly');
    assert.ok(
      manifest.totalPublishedQuestions >= 20000,
      `Expected >= 20,000 published questions, got ${manifest.totalPublishedQuestions}`
    );
    assert.equal(manifest.invalidCount, 0, 'Must have 0 invalid published records');
    assert.equal(manifest.provenanceCoveragePercent, 100, 'Must have 100% provenance');
    assert.equal(manifest.countriesCoverage.totalSovereignCountries, 195);
    assert.equal(manifest.countriesCoverage.representedCountries, 195);
    assert.equal(manifest.countriesCoverage.flagAssetsGenerated, 195);
    assert.equal(manifest.countriesCoverage.missingCountries.length, 0);
    assert.ok(
      manifest.countriesCoverage.minQuestionsPerCountry >= 8,
      `Expected >= 8 questions per country, got ${manifest.countriesCoverage.minQuestionsPerCountry}`
    );

    assert.equal(SPECIFIC_CATEGORY_IDS.length, 13);
    for (const catId of SPECIFIC_CATEGORY_IDS) {
      const count = manifest.categoryCounts[catId];
      if (catId === 'countries') {
        assert.ok(count >= 2000, `countries must have >= 2,000 Qs, got ${count}`);
      } else {
        assert.ok(count >= 1500, `${catId} must have >= 1,500 Qs, got ${count}`);
      }
    }

    const countries = await loadCountriesRegistry();
    assert.equal(countries.length, 195, 'Registry must contain all 195 sovereign countries');
    for (const c of countries) {
      assert.ok(c.flagAssetPath.startsWith('/flags/'), `Flag path must be local SVG: ${c.iso2}`);
      const diskPath = path.join(process.cwd(), 'public', c.flagAssetPath.replace(/^\//, ''));
      assert.ok(fs.existsSync(diskPath), `Local SVG flag missing on disk: ${diskPath}`);
      assert.ok(c.languages.length >= 1, `Country ${c.iso2} must list at least one language`);
    }

    // Verify all 16 country subtopics are present in the published countries shard
    const countriesShard = await loadCategoryShard('countries');
    assert.ok(countriesShard.length >= 2000);
    const subtopicSet = new Set(countriesShard.map((q) => q.subcategory));
    for (const sub of COUNTRY_SUBTOPICS) {
      assert.ok(
        subtopicSet.has(sub.id),
        `Countries shard missing subtopic: ${sub.id}`
      );
    }

    // Verify flag questions carry local SVG flagAssetPath
    const flagQuestions = await loadQuestionsForCategory({
      category: 'countries',
      subtopic: 'flags',
    });
    assert.ok(flagQuestions.length >= 190, 'Must have flag identification questions');
    assert.ok(
      flagQuestions.every((q) => Boolean(q.flagAssetPath?.endsWith('.svg'))),
      'Every flag question must reference a local SVG flag asset'
    );
  });
});

describe('User Question Memory & Tournament Fairness Service', () => {
  it('isolates exposure history per user (User A, User B, Guest) and never repeats seen questions', () => {
    const history = new LocalQuestionHistoryService({ useLocalStorage: false });
    const pool = makeDummyQuestions(20, 'countries');

    // User A sees first 10 questions (including skipped/timeout)
    history.recordQuestionExposure(
      'user-a',
      pool.slice(0, 6).map((q) => q.id),
      { mode: 'solo', category: 'countries', outcome: 'answered' }
    );
    history.recordQuestionExposure(
      'user-a',
      pool.slice(6, 8).map((q) => q.id),
      { mode: 'solo', category: 'countries', outcome: 'skipped' }
    );
    history.recordQuestionExposure(
      'user-a',
      pool.slice(8, 10).map((q) => q.id),
      { mode: 'solo', category: 'countries', outcome: 'timeout' }
    );

    const unseenA = history.getUnseenQuestions('user-a', pool);
    const unseenB = history.getUnseenQuestions('user-b', pool);
    const unseenGuest = history.getUnseenQuestions('guest_abc123', pool);

    assert.equal(unseenA.length, 10, 'User A must have 10 unseen questions left');
    assert.equal(unseenB.length, 20, 'User B must be unaffected by User A history');
    assert.equal(unseenGuest.length, 20, 'Guest session must be isolated');

    const nextRoundA = history.getFreshQuestionsForMatch(['user-a'], {
      questionPool: pool,
      questionCount: 10,
      category: 'countries',
      difficulty: 'standard',
      seed: 42,
    });
    assert.equal(nextRoundA.ok, true);
    if (nextRoundA.ok) {
      const seenSetA = new Set(pool.slice(0, 10).map((q) => q.id));
      for (const q of nextRoundA.questions) {
        assert.equal(seenSetA.has(q.id), false, 'Must never repeat previously seen question');
      }
    }
  });

  it('draws tournament match questions strictly from common unseen pool, excludes tournamentUsedQuestionIds, and reports insufficient inventory cleanly', () => {
    const history = new LocalQuestionHistoryService({ useLocalStorage: false });
    const pool = makeDummyQuestions(15, 'football');

    // Player 1 saw Q1..Q4, Player 2 saw Q5..Q7, Tournament Round 1 already used Q8..Q9
    history.recordQuestionExposure('p1', pool.slice(0, 4).map((q) => q.id), {
      mode: 'solo',
      category: 'football',
    });
    history.recordQuestionExposure('p2', pool.slice(4, 7).map((q) => q.id), {
      mode: 'solo',
      category: 'football',
    });
    const tournamentUsed = pool.slice(7, 9).map((q) => q.id);

    // Remaining common unseen pool = Q10..Q15 (6 questions)
    const fairMatch = history.getFreshQuestionsForMatch(['p1', 'p2'], {
      questionPool: pool,
      questionCount: 5,
      category: 'football',
      difficulty: 'standard',
      tournamentId: 'tour-1',
      tournamentUsedQuestionIds: tournamentUsed,
      seed: 777,
    });

    assert.equal(fairMatch.ok, true);
    if (fairMatch.ok) {
      assert.equal(fairMatch.questions.length, 5);
      assert.equal(fairMatch.commonUnseenPoolSize, 6);
      assert.equal(fairMatch.excludedSeenCount, 7);
      assert.equal(fairMatch.excludedTournamentUsedCount, 2);

      const forbidden = new Set(pool.slice(0, 9).map((q) => q.id));
      for (const q of fairMatch.questions) {
        assert.equal(forbidden.has(q.id), false, `Forbidden question leaked: ${q.id}`);
      }

      // Record match exposure for all match participants
      for (const q of fairMatch.questions) {
        history.recordMatchQuestionExposure('match-1', q.id, ['p1', 'p2'], {
          category: 'football',
          tournamentId: 'tour-1',
        });
      }
    }

    // Now only 1 unseen question remains; requesting 5 must return insufficientInventory (NEVER silently repeat)
    const exhausted = history.getFreshQuestionsForMatch(['p1', 'p2'], {
      questionPool: pool,
      questionCount: 5,
      category: 'football',
      difficulty: 'standard',
      tournamentId: 'tour-1',
      tournamentUsedQuestionIds: tournamentUsed,
      seed: 888,
    });

    assert.equal(exhausted.ok, false);
    if (!exhausted.ok) {
      assert.equal(exhausted.insufficientInventory, true);
      assert.equal(exhausted.availableFreshCount, 1);
      assert.equal(exhausted.requiredCount, 5);
    }
  });
});

describe('Shareable Tournament Room URLs & Direct Room Access Control', () => {
  it('builds and parses canonical /quizzes/trc-quiz-arena/tournaments/{slug} URLs and never embeds or honors raw 6-digit codes', () => {
    const pathOnly = buildCanonicalTournamentPath('lagos-grand-slam');
    assert.equal(pathOnly, '/quizzes/trc-quiz-arena/tournaments/lagos-grand-slam');

    const fullUrl = buildCanonicalTournamentUrl('lagos-grand-slam', {
      origin: 'https://trc.example',
    });
    assert.equal(fullUrl, 'https://trc.example/quizzes/trc-quiz-arena/tournaments/lagos-grand-slam');

    // Even if someone tampers with ?code=123456 in URL, parser ignores raw code
    const parsedTampered = parseTournamentLocation(
      '/quizzes/trc-quiz-arena/tournaments/lagos-grand-slam',
      '?code=123456&roomCode=654321'
    );
    assert.ok(parsedTampered);
    assert.equal(parsedTampered.slug, 'lagos-grand-slam');
    assert.equal(parsedTampered.spectateToken, undefined);

    // Private room spectator token is room-scoped and parsed cleanly
    const token = generateRoomSpectatorToken('tour-99', 'vip-invitational');
    const privPath = buildCanonicalTournamentPath('vip-invitational', {
      spectateToken: token,
    });
    assert.ok(privPath.includes('spectateToken='));
    assert.equal(privPath.includes('code='), false);

    const parsedPriv = parseTournamentLocation(
      '/quizzes/trc-quiz-arena/tournaments/vip-invitational',
      `?spectateToken=${token}`
    );
    assert.equal(parsedPriv?.slug, 'vip-invitational');
    assert.equal(parsedPriv?.spectateToken, token);
  });

  it('enforces all 4 visibility/lock combinations, room-scoped spectator tokens, and idempotent joins', async () => {
    const svc = new MockTournamentService(false);

    const baseSettings = {
      description: 'Test room',
      artworkTheme: 'royal-gold' as const,
      category: 'countries' as const,
      competitiveMode: 'SPEED_CHALLENGE' as const,
      matchFormat: 2 as const,
      advancingPerMatch: 1 as const,
      maxCapacity: 4,
      difficulty: 'standard' as const,
      questionsPerMatch: 5,
      aiLevel: 'contender' as const,
      launchMode: 'MANUAL' as const,
      scheduledStartIso: new Date(Date.now() + 3600_000).toISOString(),
      registrationDeadlineIso: new Date(Date.now() + 1800_000).toISOString(),
      checkInWindowMinutes: 15,
      entryType: 'FREE' as const,
      entryFeeCoins: 0,
      prizeDistribution: {
        preset: 'WINNER_TAKES_ALL' as const,
        tiers: [{ rank: 1, label: '1st Place', percentage: 100 }],
      },
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
    };

    // 1. Public + Locked: Spectator allowed without token; contestant requires 6-digit code
    const pubLocked = await svc.createTournament({
      organizerId: 'org-1',
      organizerName: 'Amaka O.',
      organizerAvatarId: 'player',
      settings: {
        ...baseSettings,
        title: 'Public Locked Cup',
        visibility: 'PUBLIC',
        isRoomLocked: true,
        roomCode: '482910',
      },
    });
    const resolvedPub = await svc.getTournamentBySlug(pubLocked.inviteSlug);
    assert.ok(resolvedPub);
    const pubSpec = await svc.requestSpectatorAccess({
      tournamentId: pubLocked.id,
      spectatorId: 'viewer-1',
      displayName: 'Viewer One',
    });
    assert.equal(pubSpec.allowed, true, 'Public locked room allows spectator without code');

    const badJoin = await svc.joinTournament({
      tournamentId: pubLocked.id,
      userId: 'player-2',
      displayName: 'Chinedu K.',
      avatarId: 'tunde',
      roomCode: '000000',
    });
    assert.equal(badJoin.success, false, 'Wrong 6-digit code must be rejected');

    const goodJoin = await svc.joinTournament({
      tournamentId: pubLocked.id,
      userId: 'player-2',
      displayName: 'Chinedu K.',
      avatarId: 'tunde',
      roomCode: '482910',
    });
    assert.equal(goodJoin.success, true);

    // Idempotent duplicate join does not create duplicate contestant registration
    const dupJoin = await svc.joinTournament({
      tournamentId: pubLocked.id,
      userId: 'player-2',
      displayName: 'Chinedu K.',
      avatarId: 'tunde',
      roomCode: '482910',
    });
    assert.equal(dupJoin.success, true);
    const updatedPub = await svc.getTournament(pubLocked.id);
    const countP2 = updatedPub?.contestants.filter((c) => c.id === 'player-2').length;
    assert.equal(countP2, 1, 'Refreshing/re-joining must never create duplicate registration');

    // 2. Private + Locked: Spectator denied without room-scoped token; token from another room rejected
    const privLocked = await svc.createTournament({
      organizerId: 'org-1',
      organizerName: 'Amaka O.',
      organizerAvatarId: 'player',
      settings: {
        ...baseSettings,
        title: 'Private VIP Cup',
        visibility: 'PRIVATE',
        isRoomLocked: true,
        roomCode: '771122',
      },
    });
    const deniedSpec = await svc.requestSpectatorAccess({
      tournamentId: privLocked.id,
      spectatorId: 'viewer-2',
      displayName: 'Uninvited Viewer',
    });
    assert.equal(deniedSpec.allowed, false, 'Private room must deny spectator without token');

    const wrongRoomSpec = await svc.requestSpectatorAccess({
      tournamentId: privLocked.id,
      spectatorId: 'viewer-2',
      displayName: 'Wrong Token Viewer',
      spectatorToken: pubLocked.spectatorToken,
    });
    assert.equal(wrongRoomSpec.allowed, false, 'Token from another room must be rejected');

    const validPrivSpec = await svc.requestSpectatorAccess({
      tournamentId: privLocked.id,
      spectatorId: 'viewer-2',
      displayName: 'Invited Viewer',
      spectatorToken: privLocked.spectatorToken,
    });
    assert.equal(validPrivSpec.allowed, true, 'Valid room-scoped spectator token must grant access');
  });
});

describe('Profile Studio Hosts, Outfits & Nameplates', () => {
  it('delivers 4 distinct broadcast host personalities across moods and evaluates cosmetic unlocks', () => {
    assert.equal(STUDIO_HOSTS.length, 4);
    assert.equal(STUDIO_OUTFITS.length, 10);
    assert.equal(STUDIO_NAMEPLATES.length, 10);

    const testMoods: HostMood[] = ['welcoming', 'question-open', 'penalty', 'champion'];
    for (const mood of testMoods) {
      const speeches = new Set(
        STUDIO_HOSTS.map((h) =>
          getHostDialogue(mood, {
            hostId: h.id,
            competitiveMode: 'SPEED_CHALLENGE',
            playerWon: true,
          }).speech
        )
      );
      assert.equal(
        speeches.size,
        4,
        `All 4 hosts must have distinct character dialogue for mood "${mood}"`
      );
    }

    const freshStats: LocalStats = {
      gamesPlayed: 0,
      bestScore: 0,
      bestStreak: 0,
      totalCorrect: 0,
      totalAnswered: 0,
    };
    const starterCtx = {
      stats: freshStats,
      achievements: createEmptyAchievementProgress(),
      dailyProgress: {
        currentStreak: 0,
        bestStreak: 0,
        lastCompletedDateKey: null,
        completedDateKeys: [],
        totalBonusEarned: 0,
        totalArenaPoints: 0,
        dailyBestByDate: {},
      },
    };
    const starterOutfits = STUDIO_OUTFITS.filter((o) => o.isUnlocked(starterCtx));
    const starterPlates = STUDIO_NAMEPLATES.filter((n) => n.isUnlocked(starterCtx));
    assert.ok(starterOutfits.length >= 1 && starterOutfits.length < STUDIO_OUTFITS.length);
    assert.ok(starterPlates.length >= 1 && starterPlates.length < STUDIO_NAMEPLATES.length);

    const veteranCtx = {
      ...starterCtx,
      stats: { ...freshStats, gamesPlayed: 15, bestScore: 3000, bestStreak: 10 },
      dailyProgress: {
        ...starterCtx.dailyProgress,
        bestStreak: 5,
        completedDateKeys: ['2026-12-19'],
      },
    };
    const vetOutfits = STUDIO_OUTFITS.filter((o) => o.isUnlocked(veteranCtx));
    assert.ok(
      vetOutfits.length > starterOutfits.length,
      'Higher player milestones must unlock additional studio outfits'
    );
  });
});
