import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { QUESTION_BANK, validateQuestionBank } from '../data/questions';
import { SPECIFIC_CATEGORY_IDS } from '../data/categories';
import {
  createInitialContestants,
  createTournamentMatchContestants,
} from '../engine/opponentSimulation';
import { SELECTABLE_ARA_AVATARS } from '../config/scoringConfig';
import {
  PLATFORM_COMMISSION_PERCENT,
  calculateEntryPaymentPreview,
  getPresetPrizeTiers,
  validatePrizeDistribution,
} from './prizePool';
import {
  MAX_TOURNAMENT_CAPACITY,
  detectAdvancementCutoffTie,
  estimateTournamentProgression,
  generateInitialBracket,
  simulateFullTournamentToChampion,
} from './bracketEngine';
import { MockTournamentService } from './MockTournamentService';
import type { TournamentSettings } from './types';

function makeBaseSettings(
  overrides: Partial<TournamentSettings> = {}
): TournamentSettings {
  return {
    title: 'Test Cup',
    description: 'Unit test tournament',
    category: 'mixed',
    artworkTheme: 'royal-gold',
    competitiveMode: 'SPEED_CHALLENGE',
    matchFormat: 4,
    advancingPerMatch: 1,
    maxCapacity: 16,
    difficulty: 'standard',
    questionsPerMatch: 5,
    responseDeadlineSeconds: 30,
    aiLevel: 'contender',
    launchMode: 'MANUAL',
    scheduledStartIso: new Date(Date.now() + 3600_000).toISOString(),
    registrationDeadlineIso: new Date(Date.now() + 1800_000).toISOString(),
    checkInWindowMinutes: 15,
    visibility: 'PUBLIC',
    isRoomLocked: false,
    roomCode: null,
    allowSpectators: true,
    allowSpectatorsWithoutCode: true,
    entryType: 'FREE',
    entryFeeCoins: 0,
    prizeDistribution: {
      preset: 'WINNER_TAKES_ALL',
      tiers: getPresetPrizeTiers('WINNER_TAKES_ALL'),
    },
    ...overrides,
  };
}

describe('Expanded Question Bank & New Categories', () => {
  it('passes full validation with 0 errors and >= 36 questions in all 14 categories', () => {
    const validation = validateQuestionBank(QUESTION_BANK);
    assert.equal(
      validation.valid,
      true,
      `Question bank validation errors: ${validation.errors.slice(0, 5).join('; ')}`
    );
    assert.ok(
      QUESTION_BANK.length >= 540,
      `Expected >= 540 questions, got ${QUESTION_BANK.length}`
    );

    const requiredNew = ['countries', 'football', 'bible-quiz'] as const;
    for (const cat of requiredNew) {
      assert.ok(
        SPECIFIC_CATEGORY_IDS.includes(cat),
        `Missing new category ${cat}`
      );
      const expectedMin = cat === 'countries' ? 108 : 36;
      assert.ok(
        validation.countsByCategory[cat] >= expectedMin,
        `Expected >= ${expectedMin} questions for ${cat}, got ${validation.countsByCategory[cat]}`
      );
    }

    for (const cat of SPECIFIC_CATEGORY_IDS) {
      assert.ok(
        validation.countsByCategory[cat] >= 36,
        `Expected >= 36 questions for ${cat}, got ${validation.countsByCategory[cat]}`
      );
    }
  });
});

describe('Ara 3D Avatar Selection & 6-Player Lineups', () => {
  it('assigns player chosen Ara 3D avatar and never duplicates it onto AI rivals', () => {
    assert.equal(SELECTABLE_ARA_AVATARS.length, 6);

    for (const avatarOption of SELECTABLE_ARA_AVATARS) {
      const lineup = createInitialContestants(
        'Host',
        'champion',
        6,
        avatarOption.id
      );
      assert.equal(lineup.length, 6);
      assert.equal(lineup[0].avatarId, avatarOption.id);
      const uniqueIds = new Set(lineup.map((c) => c.avatarId));
      assert.equal(
        uniqueIds.size,
        6,
        `Duplicate avatar detected when player chose ${avatarOption.id}`
      );
    }
  });
});

describe('Tournament Prize Pool & Commission', () => {
  it('enforces immutable 10% platform commission and validates 100% split totals', () => {
    assert.equal(PLATFORM_COMMISSION_PERCENT, 10);

    const badLow = validatePrizeDistribution({
      preset: 'CUSTOM',
      tiers: [
        { rank: 1, label: '1st', percentage: 60 },
        { rank: 2, label: '2nd', percentage: 39 },
      ],
    });
    assert.equal(badLow.valid, false);

    const badHigh = validatePrizeDistribution({
      preset: 'CUSTOM',
      tiers: [
        { rank: 1, label: '1st', percentage: 60 },
        { rank: 2, label: '2nd', percentage: 41 },
      ],
    });
    assert.equal(badHigh.valid, false);

    const good = validatePrizeDistribution({
      preset: 'TOP_3',
      tiers: getPresetPrizeTiers('TOP_3'),
    });
    assert.equal(good.valid, true);

    const preview = calculateEntryPaymentPreview({
      entryType: 'COIN_ENTRY',
      entryFeeCoins: 200,
      registeredCount: 60,
      maxCapacity: 60,
      prizeDistribution: {
        preset: 'TOP_3',
        tiers: getPresetPrizeTiers('TOP_3'),
      },
    });
    assert.equal(preview.grossPoolCoins, 12_000);
    assert.equal(preview.platformCommissionCoins, 1_200);
    assert.equal(preview.netPrizePoolCoins, 10_800);
    assert.equal(preview.isSimulatedPreview, true);
  });
});

describe('Elimination Bracket Engine (1v1, 3p, 4p, 6p up to 60 Entrants)', () => {
  it('plans valid elimination paths for all formats and rejects > 60 capacity', () => {
    const overCap = estimateTournamentProgression(61, 4, 1);
    assert.equal(overCap.valid, false);
    assert.equal(MAX_TOURNAMENT_CAPACITY, 60);

    for (const [entrants, format, adv] of [
      [16, 2, 1],
      [9, 3, 1],
      [20, 4, 2],
      [60, 6, 2],
      [60, 4, 1],
      [13, 2, 1],
    ] as const) {
      const plan = estimateTournamentProgression(entrants, format, adv);
      assert.equal(
        plan.valid,
        true,
        `Expected valid plan for ${entrants}/${format}/${adv}: ${plan.validationError}`
      );
      assert.ok(plan.totalRounds >= 1);
      assert.equal(plan.rounds[plan.rounds.length - 1].entrantsOut, 1);
    }
  });

  it('detects advancement cutoff ties cleanly', () => {
    const seats = createTournamentMatchContestants(
      [
        { id: 'a', name: 'A', avatarId: 'player', isHuman: false },
        { id: 'b', name: 'B', avatarId: 'adaeze', isHuman: false },
        { id: 'c', name: 'C', avatarId: 'tunde', isHuman: false },
      ],
      'contender'
    );
    seats[0].score = 300;
    seats[1].score = 150;
    seats[2].score = 150;

    const tied = detectAdvancementCutoffTie(seats, 2).map((c) => c.id);
    assert.deepEqual(tied.sort(), ['b', 'c']);
  });

  it('simulates a full 60-player 6-man tournament to a single Champion with zero duplicate active placements', async () => {
    const svc = new MockTournamentService(false);
    const created = await svc.createTournament({
      organizerId: 'org-1',
      organizerName: 'Arena Director',
      organizerAvatarId: 'kemi',
      settings: makeBaseSettings({
        title: '60-Player Grand Simulation',
        competitiveMode: 'SPEED_CHALLENGE',
        matchFormat: 6,
        advancingPerMatch: 2,
        maxCapacity: 60,
        category: 'football',
      }),
    });
    assert.equal(created.settings.competitiveMode, 'SPEED_CHALLENGE');
    assert.equal(created.settings.responseDeadlineSeconds, 30);

    const filled = await svc.fillDemoContestants(created.id, 60);
    assert.ok(filled);
    assert.equal(filled.contestants.length, 60);

    const bracket = generateInitialBracket(filled);
    assert.equal(bracket.rounds[0].matches.length, 10);

    const completed = simulateFullTournamentToChampion(filled);
    assert.equal(completed.status, 'COMPLETED');
    assert.ok(completed.bracket?.championId);
    assert.ok(completed.result?.champion);
    assert.equal(completed.result.standings.length, 60);

    for (const round of completed.bracket!.rounds) {
      const seen = new Set<string>(round.byeContestantIds);
      for (const m of round.matches) {
        for (const p of m.participants) {
          assert.equal(
            seen.has(p.contestantId),
            false,
            `Duplicate placement for ${p.contestantId} in round ${round.roundNumber}`
          );
          seen.add(p.contestantId);
        }
      }
    }
  });
});

describe('MockTournamentService Security, Locked Rooms & Independent Spectator Access', () => {
  it('never leaks 6-digit codes on public discovery cards and preserves leading zeros', async () => {
    const svc = new MockTournamentService(false);
    const discover = await svc.getDiscoverableTournaments();
    assert.ok(discover.length >= 4);

    for (const card of discover) {
      assert.equal('roomCode' in card, false);
      assert.equal(JSON.stringify(card).includes('042819'), false);
    }

    const badAttempt = await svc.joinTournament({
      tournamentId: 'trc-locked-capitals',
      userId: 'tester-1',
      displayName: 'Tester',
      avatarId: 'emeka',
      roomCode: '999999',
    });
    assert.equal(badAttempt.success, false);
    assert.equal(badAttempt.codeVerification?.valid, false);

    const goodAttempt = await svc.joinTournament({
      tournamentId: 'trc-locked-capitals',
      userId: 'tester-1',
      displayName: 'Tester',
      avatarId: 'emeka',
      roomCode: '042819',
    });
    assert.equal(goodAttempt.success, true);
    assert.ok(
      goodAttempt.tournament?.contestants.some((c) => c.id === 'tester-1')
    );
  });

  it('enforces 5-attempt mock rate-limit cooldown on repeated wrong room codes', async () => {
    const svc = new MockTournamentService(false);
    let lastRes = await svc.verifyRoomCode(
      'trc-locked-capitals',
      '000001',
      'brute-actor'
    );
    for (let i = 0; i < 4; i += 1) {
      lastRes = await svc.verifyRoomCode(
        'trc-locked-capitals',
        `00000${i + 2}`,
        'brute-actor'
      );
    }
    assert.equal(lastRes.valid, false);
    assert.equal(lastRes.lockedOut, true);
    assert.ok(lastRes.retryAfterSeconds > 0);
  });

  it('allows view-only spectator access to locked rooms WITHOUT the 6-digit code', async () => {
    const svc = new MockTournamentService(false);
    const spec = await svc.requestSpectatorAccess({
      tournamentId: 'trc-locked-capitals',
      spectatorId: 'viewer-99',
      displayName: 'Studio Fan',
    });
    assert.equal(spec.allowed, true);
    assert.equal(spec.readOnly, true);
    assert.ok(spec.tournament);
  });

  it('locks scoring/format rules permanently once tournament starts and rotates room codes cleanly', async () => {
    const svc = new MockTournamentService(false);
    const created = await svc.createTournament({
      organizerId: 'player',
      organizerName: 'You',
      organizerAvatarId: 'player',
      settings: makeBaseSettings({
        title: 'Bible Quiz Risk & Reward Cup',
        competitiveMode: 'RISK_REWARD',
        category: 'bible-quiz',
        matchFormat: 3,
        advancingPerMatch: 1,
        maxCapacity: 9,
        isRoomLocked: true,
        roomCode: '007412',
      }),
    });

    const rotated = await svc.rotateRoomCode(created.id, 'player');
    assert.equal(rotated.success, true);
    assert.ok(rotated.newCode && /^\d{6}$/.test(rotated.newCode));
    assert.notEqual(rotated.newCode, '007412');

    await svc.fillDemoContestants(created.id, 9);
    const started = await svc.startTournament(created.id, 'player');
    assert.equal(started.success, true);
    assert.equal(started.tournament?.rulesLocked, true);
    assert.equal(started.tournament?.status, 'LIVE');

    const cancelAttempt = await svc.cancelTournament(created.id, 'player');
    assert.equal(cancelAttempt.success, false);
  });

  it('migrates legacy FASTEST_FINGER tournament settings cleanly to SPEED_CHALLENGE with default 30s deadline', async () => {
    const svc = new MockTournamentService(false);
    const created = await svc.createTournament({
      organizerId: 'legacy-org',
      organizerName: 'Legacy Host',
      organizerAvatarId: 'player',
      settings: makeBaseSettings({
        title: 'Legacy Migration Cup',
        competitiveMode: 'FASTEST_FINGER' as unknown as TournamentSettings['competitiveMode'],
        responseDeadlineSeconds: undefined,
      }),
    });
    assert.equal(created.settings.competitiveMode, 'SPEED_CHALLENGE');
    assert.equal(created.settings.responseDeadlineSeconds, 30);
    assert.equal('submitBuzzer' in svc, false, 'TournamentService must not expose submitBuzzer');
  });
});
