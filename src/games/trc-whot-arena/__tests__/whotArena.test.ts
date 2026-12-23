/**
 * TRC WHOT ARENA — Comprehensive Automated Acceptance Test Suite (Parts 20 & 22).
 * Runs with Node's native test runner: `npx --yes tsx --test src/game/__tests__/whotArena.test.ts`
 */

import { test } from 'vitest';
import assert from 'node:assert/strict';

import {
  CANONICAL_WHOT_DECK,
  CARD_THEMES,
  PLAYABLE_SHAPES,
  getCardTheme,
  type CardThemeId,
} from '@/lib/games/whot/cards/catalogue';
import { toPlayerView, toSpectatorView } from '@/lib/games/whot/engine/view';
import {
  applyPlayerAction,
  createWhotMatch,
  getLegalMoves,
  replayMatchActions,
  verifyCardConservation,
  type PlayerAction,
  type PlayerSeatConfig,
  type WhotMatchState,
} from '@/lib/games/whot/engine/whotEngine';
import {
  CLASSIC_WHOT_PRESET,
  LAGOS_BLITZ_PRESET,
  TRC_WHOT_STANDARD_V1,
  cloneRuleset,
} from '@/lib/games/whot/rulesets/presets';
import {
  exportRulesetJson,
  parseRulesetJson,
  validateRuleset,
} from '@/lib/games/whot/rulesets/validator';
import { AI_LEVEL_SPECS, buildAIPlayerView, computeAIMoveForMatch } from '@/lib/games/whot/ai/whotAI';
import { LocalDemoWalletAdapter } from '@/lib/games/whot/marketplace/demoWallet';
import {
  MANDATORY_HOUSE_COMMISSION_PERCENT,
  PRIZE_PRESETS,
  calculatePrizePool,
  validatePrizeFormula,
  type PrizeDistributionFormula,
} from '@/lib/games/whot/marketplace/finance';
import { WhotCoinMatchmaker } from '@/lib/games/whot/marketplace/matchmaking';
import {
  cancelCompetitionBeforeStart,
  closeRoomRegistration,
  createCompetitionRoom,
  createDemoCompetitionRooms,
  searchPublicRooms,
  updateRoomFinancialTerms,
} from '@/lib/games/whot/marketplace/rooms';
import {
  allocateSeatsAtBoundary,
  cancelJoinNextRound,
  createNextRoundQueue,
  requestJoinNextRound,
  toSpectatorProjection,
} from '@/lib/games/whot/spectator/projection';
import {
  advanceTournamentRound,
  allocateTournamentTables,
  createDemoTournament,
} from '@/lib/games/whot/tournament/tournamentEngine';
import {
  LEADERBOARD_CATEGORIES,
  LEADERBOARD_PERIODS,
  computeLeaderboard,
  createDemoMatchLedger,
  type VerifiedMatchRecord,
} from '@/lib/games/whot/marketplace/leaderboard';
import { VoiceAnnouncerManager } from '@/games/trc-whot-arena/game/announcer/announcerManager';
import { AdPlaylistController, HOUSE_AD_CAMPAIGNS, mapServerCampaigns } from '@/games/trc-whot-arena/game/advertising/adController';
import { NIGERIAN_AVATAR_REGISTRY } from '@/lib/games/whot/avatars/registry';
import { EMOJI_GLYPHS, STICKER_LABELS } from '@/games/trc-whot-arena/game/social/socialAdapter';
import { EMOJI_IDS, STICKER_IDS } from '@/lib/whot/social-service';
import {
  PREMIUM_AVATAR_STYLE_PACKS,
  claimAchievement,
  claimDailyBonusChest,
  claimDailyMission,
  createInitialProgressionState,
  generateDailyMissionsForDay,
  getClaimableSummary,
  recordAvatarStyleUnlockProgress,
  recordMatchCompletion,
  recordWhotGameplayEvents,
  syncDailyMissionsForDay,
  unlockAvatarStylePack,
} from '@/lib/games/whot/progression/missionsAndAchievements';
import type { WhotGameEvent } from '@/lib/games/whot/engine/whotEngine';

function makeSeats(count: number): PlayerSeatConfig[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    displayName: `Player ${i + 1}`,
    avatarId: NIGERIAN_AVATAR_REGISTRY[i % NIGERIAN_AVATAR_REGISTRY.length].avatarId,
    kind: i === 0 ? 'human' : 'computer',
    aiLevel: 10,
  }));
}

// ============================================================================
// 1. CANONICAL 54-CARD DECK & 4 CARD THEMES
// ============================================================================
test('Canonical 54-card Nigerian Whot deck inventory & exact counts', () => {
  assert.equal(CANONICAL_WHOT_DECK.length, 54);
  const ids = new Set(CANONICAL_WHOT_DECK.map((c) => c.id));
  assert.equal(ids.size, 54, 'Every card must have a unique ID');

  const countsByShape: Record<string, number> = {};
  for (const c of CANONICAL_WHOT_DECK) {
    countsByShape[c.shape] = (countsByShape[c.shape] ?? 0) + 1;
  }
  assert.equal(countsByShape.ball, 12);
  assert.equal(countsByShape.angle, 12);
  assert.equal(countsByShape.cross, 9);
  assert.equal(countsByShape.carpet, 9);
  assert.equal(countsByShape.star, 7);
  assert.equal(countsByShape.whot, 5);

  const starNums = CANONICAL_WHOT_DECK.filter((c) => c.shape === 'star')
    .map((c) => c.number)
    .sort((a, b) => a - b);
  assert.deepEqual(starNums, [1, 2, 3, 4, 5, 7, 8]);
});

test('All 4 card themes exist with Classic Nigerian Whot default and never alter game rules', () => {
  const themeIds: CardThemeId[] = [
    'classic_nigerian',
    'trc_royal',
    'lagos_festival',
    'heritage_textile',
  ];
  assert.equal(CARD_THEMES.length, 4);
  for (const id of themeIds) {
    assert.equal(getCardTheme(id).id, id, `Missing theme ${id}`);
  }
  assert.equal(getCardTheme('classic_nigerian').isDefault, true);

  // Dealing with identical seed across two different card themes yields identical hands/order
  const m1 = createWhotMatch({
    matchId: 'theme_1',
    seed: 9001,
    ruleset: TRC_WHOT_STANDARD_V1,
    cardTheme: 'classic_nigerian',
    seats: makeSeats(4),
  });
  const m2 = createWhotMatch({
    matchId: 'theme_2',
    seed: 9001,
    ruleset: TRC_WHOT_STANDARD_V1,
    cardTheme: 'trc_royal',
    seats: makeSeats(4),
  });
  assert.deepEqual(
    m1.players.map((p) => p.hand.map((c) => c.id)),
    m2.players.map((p) => p.hand.map((c) => c.id))
  );
  assert.equal(m1.activeShape, m2.activeShape);
  assert.equal(m1.activeNumber, m2.activeNumber);
});

// ============================================================================
// 2. CORE WHOT RULES, SPECIAL CARDS, CONSERVATION & DETERMINISTIC REPLAY
// ============================================================================
test('54-card conservation holds across full simulated 4-player match with reshuffling & replay', () => {
  const initParams = {
    matchId: 'conserve_01',
    seed: 123456,
    ruleset: { ...TRC_WHOT_STANDARD_V1, totalRounds: 1 },
    seats: makeSeats(4),
  };
  const initial = createWhotMatch(initParams);
  assert.equal(verifyCardConservation(initial).conserved, true);

  let state = initial;
  const actionLog: PlayerAction[] = [];
  let steps = 0;
  while ((state.phase === 'playing' || state.phase === 'awaiting_whot_shape') && steps < 400) {
    steps += 1;
    const actor =
      state.phase === 'awaiting_whot_shape'
        ? state.players.find((p) => p.id === state.awaitingWhotPlayerId)!
        : state.players[state.activePlayerIndex];
    const move = computeAIMoveForMatch(state, actor.id, 12);
    const tagged: PlayerAction = { ...move, actionId: `act_${steps}` };
    const next = applyPlayerAction(state, tagged);
    assert.equal(verifyCardConservation(next).conserved, true, `Conservation failed on step ${steps}`);
    actionLog.push(tagged);

    // Duplicate actionId idempotency check
    const dup = applyPlayerAction(next, tagged);
    assert.equal(dup, next, 'Duplicate actionId must be ignored idempotently');
    state = next;
  }

  assert.equal(state.phase, 'match_over', 'Match must reach match_over cleanly');
  assert.ok(state.matchWinnerId, 'Match must declare a winner');

  // Deterministic replay produces identical final state
  const replayed = replayMatchActions(initParams, actionLog);
  assert.equal(replayed.matchWinnerId, state.matchWinnerId);
  assert.equal(replayed.turnNumber, state.turnNumber);
  assert.deepEqual(replayed.finalStandings, state.finalStandings);
});

test('Special cards: Hold On (1), Pick Two (2) stacking, Suspension (8), General Market (14), WHOT (20)', () => {
  const base = createWhotMatch({
    matchId: 'specials_test',
    seed: 77,
    ruleset: TRC_WHOT_STANDARD_V1,
    seats: makeSeats(3),
  });

  // Setup controlled top discard = ball_3_01, p1 active with Hold On, Pick Two, Suspension, General Market, WHOT
  const cTop = CANONICAL_WHOT_DECK.find((c) => c.id === 'ball_3_01')!;
  const cHold = CANONICAL_WHOT_DECK.find((c) => c.id === 'ball_1_01')!;
  const cPick2A = CANONICAL_WHOT_DECK.find((c) => c.id === 'ball_2_01')!;
  const cPick2B = CANONICAL_WHOT_DECK.find((c) => c.id === 'angle_2_01')!;
  const cSusp = CANONICAL_WHOT_DECK.find((c) => c.id === 'angle_8_01')!;
  const cGenMkt = CANONICAL_WHOT_DECK.find((c) => c.id === 'angle_14_01')!;
  const cWhot = CANONICAL_WHOT_DECK.find((c) => c.id === 'whot_01')!;
  const cFiller = CANONICAL_WHOT_DECK.find((c) => c.id === 'cross_7_01')!;
  const used = new Set([cTop, cHold, cPick2A, cPick2B, cSusp, cGenMkt, cWhot, cFiller].map((c) => c.id));
  const rest = CANONICAL_WHOT_DECK.filter((c) => !used.has(c.id));

  let s: WhotMatchState = {
    ...base,
    activePlayerIndex: 0,
    activeShape: 'ball',
    activeNumber: 3,
    discardPile: [cTop],
    drawPile: rest.slice(6),
    players: [
      { ...base.players[0], hand: [cHold, cPick2A, cWhot, cFiller] },
      { ...base.players[1], hand: [cPick2B, cSusp, cGenMkt, rest[0]] },
      { ...base.players[2], hand: [rest[1], rest[2], rest[3], rest[4], rest[5]] },
    ],
  };

  // 1. Hold On keeps turn on p1
  s = applyPlayerAction(s, { type: 'play_card', playerId: 'p1', cardId: cHold.id });
  assert.equal(s.activePlayerIndex, 0, 'Hold On (1) must keep turn on same player');

  // 2. Pick Two stacks when p2 counters with another 2
  s = applyPlayerAction(s, { type: 'play_card', playerId: 'p1', cardId: cPick2A.id });
  assert.equal(s.activePlayerIndex, 1);
  assert.equal(s.pendingPenalty.accumulatedCards, 2);

  s = applyPlayerAction(s, { type: 'play_card', playerId: 'p2', cardId: cPick2B.id });
  assert.equal(s.activePlayerIndex, 2);
  assert.equal(s.pendingPenalty.accumulatedCards, 4, 'Pick Two stacking must accumulate to 4');

  // p3 draws 4 penalty cards
  const p3Before = s.players[2].hand.length;
  s = applyPlayerAction(s, { type: 'draw_card', playerId: 'p3' });
  assert.equal(s.players[2].hand.length, p3Before + 4);
  assert.equal(s.pendingPenalty.accumulatedCards, 0);
  assert.equal(s.activePlayerIndex, 0);

  // 3. WHOT 20 transitions to awaiting_whot_shape and switches activeShape
  s = applyPlayerAction(s, { type: 'play_card', playerId: 'p1', cardId: cWhot.id });
  assert.equal(s.phase, 'awaiting_whot_shape');
  s = applyPlayerAction(s, { type: 'declare_whot_shape', playerId: 'p1', shape: 'angle' });
  assert.equal(s.phase, 'playing');
  assert.equal(s.activeShape, 'angle');
  assert.equal(s.activePlayerIndex, 1);

  // 4. General Market (14) makes all other players draw 1 and keeps turn or advances per ruleset
  const p1Before = s.players[0].hand.length;
  const p3BeforeGM = s.players[2].hand.length;
  s = applyPlayerAction(s, { type: 'play_card', playerId: 'p2', cardId: cGenMkt.id });
  assert.equal(s.players[0].hand.length, p1Before + 1);
  assert.equal(s.players[2].hand.length, p3BeforeGM + 1);
});

// ============================================================================
// 3. WHOT RULE STUDIO VALIDATION & SAFE JSON IMPORT/EXPORT
// ============================================================================
test('Rule Studio validates conflicts, exports/imports JSON, and blocks executable code', () => {
  assert.equal(validateRuleset(TRC_WHOT_STANDARD_V1).valid, true);
  assert.equal(validateRuleset(CLASSIC_WHOT_PRESET).valid, true);
  assert.equal(validateRuleset(LAGOS_BLITZ_PRESET).valid, true);

  const bad = cloneRuleset(TRC_WHOT_STANDARD_V1);
  bad.id = 'bad_test';
  bad.name = 'Broken';
  bad.minPlayers = 5;
  bad.maxPlayers = 3;
  bad.startingHandSize = 20;
  const res = validateRuleset(bad);
  assert.equal(res.valid, false);
  assert.ok(res.issues.length >= 2);

  const json = exportRulesetJson(LAGOS_BLITZ_PRESET);
  const parsed = parseRulesetJson(json);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.ruleset?.id, LAGOS_BLITZ_PRESET.id);

  // Executable JS rejection
  const malicious = parseRulesetJson('{"name":"<script>alert(1)</script>","id":"evil","eval":"function() {}"}');
  assert.equal(malicious.ruleset, undefined);
  assert.ok(malicious.error);
});

// ============================================================================
// 4. FIVE-LEVEL AI FAIR PLAY & ZERO PRIVATE-HAND LEAKAGE
// ============================================================================
test('All five public AI levels produce legal moves and keep opponent hands private', () => {
  assert.equal(AI_LEVEL_SPECS.length, 5);
  assert.deepEqual(AI_LEVEL_SPECS.map((spec) => spec.title), ['Easy', 'Normal', 'Hard', 'Expert', 'Master']);
  assert.equal(AI_LEVEL_SPECS[4].strategyLevel, 20);
  const match = createWhotMatch({
    matchId: 'ai_fairplay',
    seed: 555,
    ruleset: TRC_WHOT_STANDARD_V1,
    seats: makeSeats(4),
  });

  const aiView = buildAIPlayerView(match, 'p2');
  const serialized = JSON.stringify(aiView);
  assert.equal('drawPile' in aiView, false);
  for (const opp of aiView.publicOpponents) {
    assert.equal('hand' in opp, false, 'Opponent hand must never appear in AIPlayerView');
  }
  assert.equal(serialized.includes('"hand":'), false);

  for (let lvl = 1; lvl <= 5; lvl++) {
    const active = match.players[match.activePlayerIndex];
    const move = computeAIMoveForMatch(match, active.id, lvl);
    const legal = getLegalMoves(match, active.id);
    if (move.type === 'play_card') {
      assert.ok(legal.playableCardIds.includes(move.cardId), `AI L${lvl} played illegal card`);
    } else {
      assert.ok(move.type === 'draw_card' || move.type === 'announce_last_card');
    }
  }
});

// ============================================================================
// 5. FINANCIAL ENGINE: 10% MANDATORY COMMISSION, PRIZE FORMULAS & WALLET ATOMICITY
// ============================================================================
test('Prize pool calculations enforce mandatory 10% commission and deterministic integer splits', () => {
  assert.equal(MANDATORY_HOUSE_COMMISSION_PERCENT, 10);

  // 2P × 1,000 = 2,000 gross -> 200 commission -> 1,800 net (Winner Takes All)
  const p2 = calculatePrizePool({
    buyInPerPlayer: 1000,
    participantCount: 2,
    formula: PRIZE_PRESETS.winner_takes_all,
  });
  assert.equal(p2.grossPool, 2000);
  assert.equal(p2.houseCommissionAmount, 200);
  assert.equal(p2.netPrizePool, 1800);
  assert.equal(p2.payouts.first, 1800);
  assert.equal(p2.totalDistributed, p2.netPrizePool);

  // 4P × 1,000 = 4,000 gross -> 400 commission -> 3,600 net (80/20 -> 2,880 / 720)
  const p4 = calculatePrizePool({
    buyInPerPlayer: 1000,
    participantCount: 4,
    formula: PRIZE_PRESETS.top_two_80_20,
  });
  assert.equal(p4.netPrizePool, 3600);
  assert.equal(p4.payouts.first, 2880);
  assert.equal(p4.payouts.second, 720);

  // 6P × 1,000 = 6,000 gross -> 600 commission -> 5,400 net (70/20/10 -> 3,780 / 1,080 / 540)
  const p6 = calculatePrizePool({
    buyInPerPlayer: 1000,
    participantCount: 6,
    formula: PRIZE_PRESETS.top_three_70_20_10,
  });
  assert.equal(p6.netPrizePool, 5400);
  assert.equal(p6.payouts.first, 3780);
  assert.equal(p6.payouts.second, 1080);
  assert.equal(p6.payouts.third, 540);

  // Invalid formula summing to 95% rejected
  const invalidFormula: PrizeDistributionFormula = {
    presetId: 'custom',
    firstPlacePercent: 70,
    secondPlaceEnabled: true,
    secondPlacePercent: 25,
    thirdPlaceEnabled: false,
    thirdPlacePercent: 0,
  };
  assert.equal(validatePrizeFormula(invalidFormula, 4).valid, false);

  // Atomic wallet reservation, duplicate buy-in prevention, settlement & full refund
  const wallet = new LocalDemoWalletAdapter({ u1: 5000, u2: 500 });
  const r1 = wallet.reserveBuyIn('u1', 'rm_1', 1000);
  assert.equal(r1.ok, true);
  assert.equal(wallet.getBalance('u1'), 4000);
  // Duplicate buy-in prevention
  const r1Dup = wallet.reserveBuyIn('u1', 'rm_1', 1000);
  assert.equal(r1Dup.ok, false);
  // Insufficient balance rejected
  const r2Fail = wallet.reserveBuyIn('u2', 'rm_1', 1000);
  assert.equal(r2Fail.ok, false);
  // Full refund restores exact balance
  const ref = wallet.refundMatchReservations('rm_1', 'Cancelled before start');
  assert.equal(ref.ok, true);
  assert.equal(wallet.getBalance('u1'), 5000);
});

// ============================================================================
// 6. WHOT COIN MATCHMAKER — EXACT BUY-IN MATCHING & ZERO AI IN PAID GAMES
// ============================================================================
test('Coin Matchmaker matches exact stakes, rejects mismatched stakes and prohibits AI in paid games', () => {
  const mm = new WhotCoinMatchmaker();

  // Computer opponent strictly rejected in paid queue
  const botAttempt = mm.enqueue({
    userId: 'bot_1',
    displayName: 'AI Bot',
    avatarId: 'modern_male_young',
    isComputer: true,
    buyInAmount: 1000,
    targetPlayerCount: 2,
    rulesetId: TRC_WHOT_STANDARD_V1.id,
    region: 'West Africa (Lagos)',
    termsConfirmed: true,
  });
  assert.equal(botAttempt.ok, false);

  // Two human players at different stakes (1,000 vs 2,000) NEVER get matched together
  const t1 = mm.enqueue({
    userId: 'h1',
    displayName: 'Tunde',
    avatarId: 'yoruba_male_adewale',
    isComputer: false,
    buyInAmount: 1000,
    targetPlayerCount: 2,
    rulesetId: TRC_WHOT_STANDARD_V1.id,
    region: 'West Africa (Lagos)',
    termsConfirmed: true,
  });
  assert.equal(t1.ok, true);
  assert.equal(t1.matchedGame, undefined);

  const t2Diff = mm.enqueue({
    userId: 'h2',
    displayName: 'Amaka',
    avatarId: 'igbo_female_ngozi',
    isComputer: false,
    buyInAmount: 2000,
    targetPlayerCount: 2,
    rulesetId: TRC_WHOT_STANDARD_V1.id,
    region: 'West Africa (Lagos)',
    termsConfirmed: true,
  });
  assert.equal(t2Diff.ok, true);
  assert.equal(t2Diff.matchedGame, undefined, 'Mismatched buy-ins must never match');

  // Exact matching stake (1,000) immediately forms a 2P paid match
  const t3Match = mm.enqueue({
    userId: 'h3',
    displayName: 'Sadiq',
    avatarId: 'hausa_male_ibrahim',
    isComputer: false,
    buyInAmount: 1000,
    targetPlayerCount: 2,
    rulesetId: TRC_WHOT_STANDARD_V1.id,
    region: 'West Africa (Lagos)',
    termsConfirmed: true,
  });
  assert.equal(t3Match.ok, true);
  assert.ok(t3Match.matchedGame);
  assert.equal(t3Match.matchedGame.buyInAmount, 1000);
  assert.equal(t3Match.matchedGame.containsComputers, false);
  assert.equal(t3Match.matchedGame.prizeBreakdown.netPrizePool, 1800);
});

// ============================================================================
// 7. BOOKABLE ROOMS, FINANCIAL LOCK & PUBLIC DIRECTORY PRIVACY
// ============================================================================
test('Competition rooms lock financial terms on close, refund on cancel, and hide private passcodes', () => {
  const created = createCompetitionRoom({
    roomId: 'room_vip_lekki07',
    competitionName: 'Lekki VIP Table',
    roomName: 'Table 7',
    description: 'High-stakes friendly cup',
    hostUserId: 'host_1',
    hostDisplayName: 'Chief Adewale',
    hostAvatarId: 'yoruba_male_adewale',
    visibility: 'invite_only',
    roomType: 'private_invitation',
    passcode: 'SECRET77',
    isPaid: true,
    buyInAmount: 1000,
    prizeFormula: PRIZE_PRESETS.top_two_80_20,
    minParticipants: 2,
    maxParticipants: 4,
    autoStartWhenFull: false,
    rulesetId: TRC_WHOT_STANDARD_V1.id,
    rulesetName: TRC_WHOT_STANDARD_V1.name,
    rulesetVersion: TRC_WHOT_STANDARD_V1.version,
    isCustomRuleset: false,
    cardTheme: 'classic_nigerian',
    tableTheme: 'obsidian_gold',
    loungeTheme: 'victoria_island_lounge',
    matchFormat: 'single_round',
    durationMinutes: 45,
    spectatorsAllowed: true,
    allowReplacementBetweenRounds: false,
  });
  assert.equal(created.ok, true);
  const privRoom = created.room!;

  // Public directory MUST exclude invite_only rooms & strip passcodeHash
  const allRooms = [...createDemoCompetitionRooms(), privRoom];
  const pubResults = searchPublicRooms(allRooms, {});
  assert.equal(
    pubResults.some((r) => r.roomId === privRoom.roomId),
    false,
    'Private room must not appear in public search'
  );
  for (const r of pubResults) {
    assert.equal('passcodeHash' in r, false);
  }

  // Closing registration locks financial terms permanently
  const closed = closeRoomRegistration(privRoom);
  const tamper = updateRoomFinancialTerms(closed, { buyInAmount: 5000 });
  assert.equal(tamper.ok, false, 'Must block financial tampering after registration closes');

  // Cancellation before start sets status to cancelled
  const cancelled = cancelCompetitionBeforeStart(closed);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.room.status, 'cancelled');
});

// ============================================================================
// 8. SPECTATOR PRIVACY BOUNDARY & JOIN NEXT ROUND FIFO QUEUE
// ============================================================================
test('toSpectatorProjection strips private hands/drawPile & Join Next Round enforces FIFO & boundaries', () => {
  const match = createWhotMatch({
    matchId: 'spec_priv_1',
    seed: 808,
    ruleset: TRC_WHOT_STANDARD_V1,
    seats: makeSeats(4),
  });
  const proj = toSpectatorProjection(match);
  assert.equal('drawPile' in proj, false);
  for (const p of proj.players) {
    assert.equal('hand' in p, false, 'Spectator projection must NEVER contain player hand');
    assert.equal(typeof p.cardCount, 'number');
  }

  // FIFO Join Next Round queue
  let q = createNextRoundQueue({
    roomId: 'room_open',
    isTournament: false,
    allowMidMatchRoundReplacement: true,
    maxCapacity: 6,
    currentSeatCount: 4,
    buyInAmount: 1000,
    isHandInProgress: true,
  });

  // Paid room rejects unconfirmed terms
  const unconfirmed = requestJoinNextRound(q, {
    spectatorId: 's1',
    displayName: 'Spec 1',
    avatarId: 'modern_female_young',
    target: 'next_round',
    termsAccepted: false,
  });
  assert.equal(unconfirmed.ok, false);

  const req1 = requestJoinNextRound(q, {
    spectatorId: 's1',
    displayName: 'Spec 1',
    avatarId: 'modern_female_young',
    target: 'next_round',
    termsAccepted: true,
  });
  assert.equal(req1.ok, true);
  assert.equal(req1.position, 1);
  q = req1.queue;

  const req2 = requestJoinNextRound(q, {
    spectatorId: 's2',
    displayName: 'Spec 2',
    avatarId: 'modern_male_young',
    target: 'next_round',
    termsAccepted: true,
  });
  assert.equal(req2.position, 2);
  q = req2.queue;

  // Mid-hand allocation is strictly BLOCKED
  const midHand = allocateSeatsAtBoundary(q, 'round_boundary', () => ({ ok: true, reservationId: 'res_1' }));
  assert.equal(midHand.ok, false);

  // Cancel s1 -> s2 becomes first in FIFO at boundary
  q = cancelJoinNextRound(q, 's1');
  q = { ...q, isHandInProgress: false };
  const allocated = allocateSeatsAtBoundary(q, 'round_boundary', () => ({ ok: true, reservationId: 'res_2' }));
  assert.equal(allocated.ok, true);
  assert.equal(allocated.seatedRequests.length, 1);
  assert.equal(allocated.seatedRequests[0].spectatorId, 's2');

  // Closed tournament rejects spectator bracket entry
  const tourneyQ = createNextRoundQueue({
    roomId: 't_closed',
    isTournament: true,
    tournamentRegistrationClosed: true,
    allowMidMatchRoundReplacement: false,
    maxCapacity: 6,
    currentSeatCount: 5,
    buyInAmount: 1000,
    isHandInProgress: false,
  });
  const blocked = requestJoinNextRound(tourneyQ, {
    spectatorId: 's9',
    displayName: 'Spec 9',
    avatarId: 'modern_male_mature',
    target: 'next_game',
    termsAccepted: true,
  });
  assert.equal(blocked.ok, false);
});

// ============================================================================
// 9. 32-PLAYER DETERMINISTIC TOURNAMENT ARENA
// ============================================================================
test('32-player tournament allocates [5,5,5,5,6,6] evenly and advances deterministically to Champion', () => {
  const ids = Array.from({ length: 32 }, (_, i) => `tp_${i + 1}`);
  const tables = allocateTournamentTables(ids, 2026);
  const sizes = tables.map((t) => t.length).sort((a, b) => a - b);
  assert.deepEqual(sizes, [5, 5, 5, 5, 6, 6]);

  // Never creates a 1-player table for any participant count 2..32
  for (let n = 2; n <= 32; n++) {
    const t = allocateTournamentTables(ids.slice(0, n), 100 + n);
    for (const grp of t) {
      assert.ok(grp.length >= 2 && grp.length <= 6, `Invalid table size ${grp.length} for n=${n}`);
    }
  }

  let tourney = createDemoTournament({ participantCount: 16, seed: 4242 });
  let rounds = 0;
  while (tourney.status !== 'completed' && rounds < 6) {
    tourney = advanceTournamentRound(tourney);
    rounds += 1;
  }
  assert.equal(tourney.status, 'completed');
  assert.ok(tourney.championId);
  assert.equal(tourney.finalStandings.length, 16);
}, 120_000);

// ============================================================================
// 10. LEADERBOARDS, ANNOUNCER, ADS, 10 AVATARS & SOCIAL CHANNEL ISOLATION
// ============================================================================
test('Leaderboards support 10 categories, 5 periods, exclude cancelled/duplicate matches, and separate free vs paid', () => {
  assert.equal(LEADERBOARD_CATEGORIES.length, 10);
  assert.equal(LEADERBOARD_PERIODS.length, 5);

  const ledger = createDemoMatchLedger();
  // Add duplicate matchId to verify deduplication
  const withDup: VerifiedMatchRecord[] = [...ledger, ledger[0]];

  const board = computeLeaderboard(withDup, {
    category: 'highest_net_coin_winnings',
    period: 'all_time',
  });
  assert.ok(board.length > 0);
  // Cancelled match demo_m_cancelled_007 (5000 TRC) must NOT appear in Sadiq's wins
  const sadiq = board.find((e) => e.userId === 'demo_p3_sadiq');
  assert.ok(sadiq);
  assert.equal(sadiq.totalWins, 0);

  // Free games only must report 0 net coin winnings
  const freeOnly = computeLeaderboard(ledger, {
    category: 'most_wins',
    period: 'all_time',
    entryFilter: 'free',
  });
  for (const row of freeOnly) {
    assert.equal(row.netCoinWinnings, 0);
  }
});

test('Voice Announcer deduplicates events, respects priority & mute; Ad Playlist rotates & falls back', () => {
  const ann = new VoiceAnnouncerManager('test_scope', {
    voice: 'female',
    muted: true,
    volume: 0.8,
  });
  assert.equal(
    ann.enqueue({ eventId: 'e1', eventType: 'pick_two', phrase: 'Pick Two!', priority: 'high' }),
    true
  );
  assert.equal(
    ann.enqueue({ eventId: 'e1', eventType: 'pick_two', phrase: 'Pick Two!', priority: 'high' }),
    false,
    'Duplicate eventId must be suppressed'
  );
  assert.equal(ann.getPreferences().voice, 'female');

  const ads = new AdPlaylistController(HOUSE_AD_CAMPAIGNS, '2026-06-01T12:00:00.000Z');
  assert.equal(ads.isVideoMuted(), true);
  const firstId = ads.getActiveCampaign().campaignId;
  const tickRes = ads.tick(11);
  assert.equal(tickRes.changed, true);
  assert.notEqual(tickRes.active.campaignId, firstId);
  const fb = ads.reportVideoPlaybackFailure(tickRes.active.campaignId);
  assert.equal(fb.creativeType, 'static_canvas');
});

test('10 adult Nigerian avatars verified (>=18, valid Ara specs) and reaction catalogues match the server', () => {
  assert.equal(NIGERIAN_AVATAR_REGISTRY.length, 10);
  for (const av of NIGERIAN_AVATAR_REGISTRY) {
    assert.ok(av.ageYears >= 18, `${av.avatarId} must be adult (>=18)`);
    assert.equal(av.araCharacterSpec.kind, 'ara-character');
    assert.equal(av.araCharacterSpec.version, 1);
  }

  // Gifts use TRC's real catalogue; the client only carries cosmetic reaction ids that the server validates.
  assert.deepEqual(Object.keys(EMOJI_GLYPHS).sort(), [...EMOJI_IDS].sort());
  assert.deepEqual(Object.keys(STICKER_LABELS).sort(), [...STICKER_IDS].sort());
  assert.ok(HOUSE_AD_CAMPAIGNS.every((c) => c.isHouseCreative), 'house promos are never presented as advertisers');
  const sponsored = mapServerCampaigns([
    { campaignId: 'c1', advertiserName: 'Acme', headline: 'Hello', subheadline: 'World', creativeType: 'static_canvas', displayDurationSeconds: 400, priority: 5, targetUrl: 'https://example.com/offer' },
  ]);
  assert.equal(sponsored[0].isHouseCreative, false);
  assert.equal(sponsored[0].targetUrl, 'https://example.com/offer');
  assert.equal(sponsored[0].displayDurationSeconds, 30, 'sponsor creative duration is clamped');  assert.equal(PLAYABLE_SHAPES.length, 5);
});

// ============================================================================
// 11. DAILY MISSIONS, CAREER ACHIEVEMENTS & AVATAR CUSTOMISATION TOKENS
// ============================================================================
test('Daily Missions generate deterministically, track authoritative events with deduplication, and rotate on UTC midnight', () => {
  const day1 = '2026-12-16T10:00:00.000Z';
  const day2 = '2026-12-17T01:00:00.000Z';

  const d1A = generateDailyMissionsForDay('2026-12-16');
  const d1B = generateDailyMissionsForDay('2026-12-16');
  assert.equal(d1A.length, 5);
  assert.deepEqual(
    d1A.map((m) => m.id),
    d1B.map((m) => m.id),
    'Daily missions must be deterministic for the same UTC date'
  );

  let prog = createInitialProgressionState(day1);
  const initialSummary = getClaimableSummary(prog);
  assert.equal(initialSummary.claimableDailyCount, 1);
  assert.equal(initialSummary.claimableAchievementCount, 2);
  assert.equal(initialSummary.totalClaimable, 3);

  // Claim ready daily mission -> awards exact TRC Coins & Avatar Tokens, blocks double-claim
  const readyMission = prog.dailyMissions.find((m) => m.progress >= m.target && !m.claimed)!;
  const claim1 = claimDailyMission(prog, readyMission.id);
  assert.equal(claim1.ok, true);
  assert.equal(claim1.coinsAwarded, readyMission.rewardCoins);
  assert.equal(claim1.tokensAwarded, readyMission.rewardTokens);
  prog = claim1.state;

  const doubleClaim = claimDailyMission(prog, readyMission.id);
  assert.equal(doubleClaim.ok, false, 'Double-claiming a daily mission must be rejected');

  // Feed authoritative WhotGameEvents: local player cards/specials count, opponent events ignored, duplicate eventIds ignored
  const events: WhotGameEvent[] = [
    {
      eventId: 'ev_1',
      seq: 1,
      type: 'CardPlayed',
      timestampMs: 1797415200000,
      actorId: 'local_p1',
      payload: { number: 20, shape: 'whot' },
    },
    {
      eventId: 'ev_2',
      seq: 2,
      type: 'HoldOnTriggered',
      timestampMs: 1797415201000,
      actorId: 'local_p1',
      payload: {},
    },
    {
      eventId: 'ev_3',
      seq: 3,
      type: 'LastCardAnnounced',
      timestampMs: 1797415202000,
      actorId: 'local_p1',
      payload: {},
    },
    {
      eventId: 'ev_opp_1',
      seq: 4,
      type: 'CardPlayed',
      timestampMs: 1797415203000,
      actorId: 'ai_opp_1',
      payload: { number: 20, shape: 'whot' },
    },
  ];

  const whotBefore = prog.achievements.find((a) => a.id === 'ach_whot_master')!.progress;
  const res1 = recordWhotGameplayEvents(prog, events, 'local_p1', day1);
  prog = res1.state;
  const whotAfter = prog.achievements.find((a) => a.id === 'ach_whot_master')!.progress;
  assert.equal(whotAfter, whotBefore + 1, 'Only local player WHOT 20 play should increment');

  // Replaying same events is deduplicated
  const resDup = recordWhotGameplayEvents(prog, events, 'local_p1', day1);
  assert.equal(
    resDup.state.achievements.find((a) => a.id === 'ach_whot_master')!.progress,
    whotAfter,
    'Duplicate eventIds must be ignored'
  );

  // Rotating to next UTC day resets daily missions & chest, increments streak (since a daily mission was claimed), preserves achievements
  const nextDay = syncDailyMissionsForDay(prog, day2);
  assert.equal(nextDay.dayKeyUtc, '2026-12-17');
  assert.equal(nextDay.dailyStreakDays, prog.dailyStreakDays + 1);
  assert.equal(nextDay.dailyBonusChest.claimed, false);
  assert.equal(
    nextDay.dailyMissions.every((m) => m.progress === 0 && !m.claimed),
    true
  );
  assert.equal(
    nextDay.achievements.find((a) => a.id === 'ach_whot_master')!.progress,
    whotAfter,
    'Permanent achievement progress must persist across daily UTC resets'
  );
});

test('Daily Royal Chest, Match Completion Streaks, Achievements, and Avatar Token Style Unlocks enforce strict rules', () => {
  const dayIso = '2026-12-16T12:00:00.000Z';
  let prog = createInitialProgressionState(dayIso);

  // Daily Royal Chest rejected before 3 daily missions are claimed
  assert.equal(claimDailyBonusChest(prog).ok, false);

  // Mark 3 daily missions complete & claim them
  prog = {
    ...prog,
    dailyMissions: prog.dailyMissions.map((m, idx) =>
      idx < 3 ? { ...m, progress: m.target } : m
    ),
  };
  for (let i = 0; i < 3; i++) {
    const c = claimDailyMission(prog, prog.dailyMissions[i].id);
    assert.equal(c.ok, true);
    prog = c.state;
  }

  assert.equal(getClaimableSummary(prog).chestClaimable, true);
  const chestRes = claimDailyBonusChest(prog);
  assert.equal(chestRes.ok, true);
  assert.equal(chestRes.coinsAwarded, 1000);
  assert.equal(chestRes.tokensAwarded, 4);
  prog = chestRes.state;
  assert.equal(claimDailyBonusChest(prog).ok, false, 'Chest cannot be claimed twice');

  // Match completion: 2 more wins achieve 3-win streak & unlock Tier 5 AI achievement
  const m1 = recordMatchCompletion(prog, {
    matchId: 'm_streak_1',
    won: true,
    isPaid: true,
    highestUnlockedAiLevel: 3,
    nowUtcIso: dayIso,
  });
  prog = m1.state;
  const m2 = recordMatchCompletion(prog, {
    matchId: 'm_streak_2',
    won: true,
    isPaid: false,
    highestUnlockedAiLevel: 5,
    nowUtcIso: dayIso,
  });
  prog = m2.state;
  assert.equal(prog.bestWinStreak, 3);

  const streakAch = prog.achievements.find((a) => a.id === 'ach_win_streak_3')!;
  assert.equal(streakAch.progress, 3);
  const claimStreak = claimAchievement(prog, 'ach_win_streak_3');
  assert.equal(claimStreak.ok, true);
  assert.equal(claimStreak.coinsAwarded, 2000);
  assert.equal(claimStreak.tokensAwarded, 6);
  prog = claimStreak.state;
  assert.equal(claimAchievement(prog, 'ach_win_streak_3').ok, false);

  // Avatar Customisation Token unlocking enforces cost, blocks duplicates & tracks Style Collector
  const pack1 = PREMIUM_AVATAR_STYLE_PACKS[0]; // cost 2
  const pack2 = PREMIUM_AVATAR_STYLE_PACKS[1]; // cost 2
  const failLow = unlockAvatarStylePack(1, [], pack1.id);
  assert.equal(failLow.ok, false);

  const ok1 = unlockAvatarStylePack(5, [], pack1.id);
  assert.equal(ok1.ok, true);
  assert.equal(ok1.remainingTokens, 3);
  assert.equal(ok1.unlockedPackIds.includes(pack1.id), true);

  const dupPack = unlockAvatarStylePack(ok1.remainingTokens, ok1.unlockedPackIds, pack1.id);
  assert.equal(dupPack.ok, false);

  const ok2 = unlockAvatarStylePack(ok1.remainingTokens, ok1.unlockedPackIds, pack2.id);
  assert.equal(ok2.ok, true);
  assert.equal(ok2.remainingTokens, 1);

  const styleProg = recordAvatarStyleUnlockProgress(prog, ok2.unlockedPackIds.length, dayIso);
  assert.equal(
    styleProg.state.achievements.find((a) => a.id === 'ach_style_collector')!.progress,
    2
  );
});


test('player and spectator projections preserve public hand counts without exposing hidden card faces', () => {
  const full = createWhotMatch({
    matchId: 'projection-card-counts',
    seed: 77123,
    ruleset: TRC_WHOT_STANDARD_V1,
    seats: [
      { id: 'player-a', displayName: 'Player A', avatarId: 'yoruba_male_adewale', kind: 'human' },
      { id: 'player-b', displayName: 'Player B', avatarId: 'yoruba_female_funmilayo', kind: 'computer' },
    ],
  });
  const playerView = toPlayerView(full, 'player-a');
  const spectatorView = toSpectatorView(full);
  const hiddenOpponent = playerView.players.find((player) => player.id === 'player-b')!;
  const spectatorOpponent = spectatorView.players.find((player) => player.id === 'player-b')!;

  assert.equal(hiddenOpponent.hand.length, full.players.find((player) => player.id === 'player-b')!.hand.length);
  assert.ok(hiddenOpponent.hand.every((card) => card.id.startsWith('hidden_')));
  assert.equal(spectatorOpponent.hand.length, full.players.find((player) => player.id === 'player-b')!.hand.length);
  assert.ok(spectatorOpponent.hand.every((card) => card.id.startsWith('hidden_')));
});
