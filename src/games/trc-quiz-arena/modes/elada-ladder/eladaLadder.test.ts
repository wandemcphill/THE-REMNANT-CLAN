import { test } from 'vitest';
import assert from 'node:assert/strict';

import { QUESTION_BANK } from '../../data/questions';
import { QUIZ_ARENA_SCORING, TRC_QUIZ_ARENA_SCORING } from '../../config/scoringConfig';
import {
  ELADA_MULTIPLAYER_POLICY_MESSAGE,
  advanceAfterStage1Evaluation,
  advanceAfterStage2Evaluation,
  advanceAfterStage3Evaluation,
  beginEladaStage1,
  beginEladaStage2,
  beginEladaStage3,
  buildEladaMatchResult,
  createEladaMatchState,
  getStage1TileCount,
  getStage2TileCount,
  nominateStage2Target,
  proceedToEladaResults,
  selectStage1Tile,
  selectStage2Tile,
  skipStage1Question,
  submitStage1Answer,
  submitStage2TargetAnswer,
  submitStage3Answer,
  tickEladaStage1Timer,
  tickEladaStage2Timer,
  tickEladaStage3Timer,
} from './EladaLadderEngine';
import { simulateEladaMatchToCompletion } from './MockEladaMultiplayerAdapter';
import type { EladaContestantInput } from './EladaLadderTypes';
import type { ContestantCount } from '../../types';
import {
  estimateTournamentProgression,
  getEffectiveAdvancingPerMatch,
  simulateFullTournamentToChampion,
} from '../../tournaments/bracketEngine';
import { MockTournamentService } from '../../tournaments/MockTournamentService';
import type { TournamentSettings } from '../../tournaments/types';

function makeContestants(count: number): EladaContestantInput[] {
  const names = ['Adebayo O.', 'Tunde (Sim)', 'Adaeze (Sim)', 'Emeka (Sim)', 'Kemi (Sim)', 'Zuri (Sim)'];
  const accents = ['#38BDF8', '#F5B731', '#10B981', '#F97360', '#A855F7', '#EC4899'];
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${i + 1}`,
    displayName: names[i] ?? `Player ${i + 1}`,
    avatarId: 'player',
    accentHex: accents[i % accents.length],
    studioOutfitId: 'classic-navy',
    studioNameplateId: 'studio-standard',
    isPrimaryHuman: i === 0,
    isSimulatedParticipant: i > 0,
  }));
}

test('Elada Ladder rejects single-player and unsupported contestant counts with exact policy message', () => {
  for (const badCount of [0, 1, 5, 7]) {
    assert.throws(
      () =>
        createEladaMatchState({
          matchId: `invalid-${badCount}`,
          contestants: makeContestants(badCount),
          questionPool: QUESTION_BANK,
          selectedCategories: ['countries'],
          categoryDisplayLabel: 'Countries',
          difficulty: 'standard',
          officialHostId: 'chidi',
          isDevelopmentSimulation: true,
          seed: 101,
        }),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        if (badCount < 2) {
          assert.equal(err.message, ELADA_MULTIPLAYER_POLICY_MESSAGE);
        }
        return true;
      }
    );
  }
});

test('Elada Ladder tile counts match exact N×7 (Stage 1) and N×5 (Stage 2) for 2, 3, 4, and 6 contestants', () => {
  const expected: Array<[ContestantCount, number, number]> = [
    [2, 14, 10],
    [3, 21, 15],
    [4, 28, 20],
    [6, 42, 30],
  ];
  for (const [n, s1, s2] of expected) {
    assert.equal(getStage1TileCount(n), s1);
    assert.equal(getStage2TileCount(n), s2);
    const state = createEladaMatchState({
      matchId: `tiles-${n}`,
      contestants: makeContestants(n),
      questionPool: QUESTION_BANK,
      selectedCategories: ['countries', 'football'],
      categoryDisplayLabel: 'Countries & Football',
      difficulty: 'standard',
      officialHostId: 'babatunde',
      isDevelopmentSimulation: true,
      seed: 202 + n,
    });
    assert.equal(state.stage1Tiles.length, s1);
    assert.equal(state.stage2Tiles.length, s2);
    assert.ok(state.contestants.every((c) => c.rung === 0 && c.score === 0));

    // Zero overlap between Stage 1 and Stage 2 questions
    const s1Ids = new Set(state.stage1Tiles.map((t) => t.questionId));
    for (const t2 of state.stage2Tiles) {
      assert.ok(!s1Ids.has(t2.questionId), 'Stage 2 must never repeat a Stage 1 question');
    }
  }
});

test('Stage 1 tracks BOTH Ladder Rung (0..12) AND Universal Speed Match Points (+200/decay/-150/skip=0/timeout=0) and never declares a winner', () => {
  let state = createEladaMatchState({
    matchId: 's1-rules',
    contestants: makeContestants(2),
    questionPool: QUESTION_BANK,
    selectedCategories: ['countries'],
    categoryDisplayLabel: 'Countries',
    difficulty: 'standard',
    officialHostId: 'chidi',
    isDevelopmentSimulation: true,
    responseDeadlineSeconds: 30,
    seed: 303,
  });

  state = beginEladaStage1(state);
  assert.equal(state.stateName, 'STAGE_1_NUMBER_SELECTION');
  const firstSelector = state.activeSelectorId!;
  const otherPlayer = state.contestants.find((c) => c.id !== firstSelector)!.id;

  // Out-of-turn pick is ignored
  const outOfTurn = selectStage1Tile(state, otherPlayer, 1);
  assert.equal(outOfTurn.stateName, 'STAGE_1_NUMBER_SELECTION');

  // Turn 1: wrong answer from rung 0 -> rung stays clamped at 0, score drops to -150 (never clamped!)
  state = selectStage1Tile(state, firstSelector, 1);
  assert.equal(state.stateName, 'STAGE_1_QUESTION_ACTIVE');
  const wrongIdx = (state.activeQuestion!.correctIndex + 1) % 4;
  state = submitStage1Answer(state, firstSelector, wrongIdx, 3000);
  assert.equal(state.stateName, 'STAGE_1_ANSWER_EVALUATION');
  assert.equal(state.contestants.find((c) => c.id === firstSelector)!.rung, 0);
  assert.equal(state.contestants.find((c) => c.id === firstSelector)!.score, -150);
  state = advanceAfterStage1Evaluation(state);

  // Attempting to reuse tile 1 is rejected
  const secondSelector = state.activeSelectorId!;
  const reused = selectStage1Tile(state, secondSelector, 1);
  assert.equal(reused.stateName, 'STAGE_1_NUMBER_SELECTION');

  // Turn 2: Skip = 0 rung movement AND 0 points gained/deducted
  state = selectStage1Tile(state, secondSelector, 2);
  state = skipStage1Question(state, secondSelector);
  assert.equal(state.lastOutcome?.outcomeType, 'skipped');
  assert.equal(state.contestants.find((c) => c.id === secondSelector)!.rung, 0);
  assert.equal(state.contestants.find((c) => c.id === secondSelector)!.score, 0);
  state = advanceAfterStage1Evaluation(state);

  // Turn 3: Stage 1 timeout = 0 rung movement AND 0 points gained/deducted
  const thirdSelector = state.activeSelectorId!;
  const scoreBeforeTimeout = state.contestants.find((c) => c.id === thirdSelector)!.score;
  state = selectStage1Tile(state, thirdSelector, 3);
  state = tickEladaStage1Timer(state, 30000);
  assert.equal(state.stateName, 'STAGE_1_ANSWER_EVALUATION');
  assert.equal(state.lastOutcome?.outcomeType, 'timeout');
  assert.equal(state.contestants.find((c) => c.id === thirdSelector)!.score, scoreBeforeTimeout);
  state = advanceAfterStage1Evaluation(state);

  // Turn 4: Correct answer at 8.0s -> +1 rung AND +170 universal speed points!
  const fourthSelector = state.activeSelectorId!;
  const scoreBeforeTurn4 = state.contestants.find((c) => c.id === fourthSelector)!.score;
  state = selectStage1Tile(state, fourthSelector, 4);
  state = submitStage1Answer(state, fourthSelector, state.activeQuestion!.correctIndex, 8000);
  assert.equal(state.contestants.find((c) => c.id === fourthSelector)!.rung, 1);
  assert.equal(
    state.contestants.find((c) => c.id === fourthSelector)!.score,
    scoreBeforeTurn4 + 170
  );
  state = advanceAfterStage1Evaluation(state);

  // Complete remaining Stage 1 turns at 2.5s (+200 pts each) -> verify max rung <= 7 and NO winner
  let tileNum = 5;
  while (state.stateName === 'STAGE_1_NUMBER_SELECTION') {
    const actor = state.activeSelectorId!;
    state = selectStage1Tile(state, actor, tileNum);
    tileNum += 1;
    state = submitStage1Answer(state, actor, state.activeQuestion!.correctIndex, 2500);
    state = advanceAfterStage1Evaluation(state);
  }

  assert.equal(state.stateName, 'STAGE_1_COMPLETE');
  assert.equal(state.winnerId, null);
  for (const c of state.contestants) {
    assert.equal(c.stage1TurnsTaken, 7);
    assert.ok(c.rung <= 7 && c.rung < QUIZ_ARENA_SCORING.eladaLadderMaxRungs);
    assert.ok(c.score > 0);
  }
});

test('Stage 2 enforces rival nomination (no self-nomination, no Skip), universal speed points, 30s timeout failed-challenge (-150 & -1/+1 rung), and immediate briefcase win at rung 12', () => {
  let state = createEladaMatchState({
    matchId: 's2-rules',
    contestants: makeContestants(2),
    questionPool: QUESTION_BANK,
    selectedCategories: ['countries'],
    categoryDisplayLabel: 'Countries',
    difficulty: 'standard',
    officialHostId: 'amina',
    isDevelopmentSimulation: true,
    responseDeadlineSeconds: TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds,
    seed: 404,
    startImmediatelyInStage1: true,
  });

  // Push both players to rung 7 through Stage 1 (7 perfect-speed answers each = 1400 pts)
  let t = 1;
  while (state.stateName === 'STAGE_1_NUMBER_SELECTION') {
    const actor = state.activeSelectorId!;
    state = selectStage1Tile(state, actor, t++);
    state = submitStage1Answer(state, actor, state.activeQuestion!.correctIndex, 3000);
    state = advanceAfterStage1Evaluation(state);
  }
  assert.equal(state.stateName, 'STAGE_1_COMPLETE');
  assert.ok(state.contestants.every((c) => c.rung === 7 && c.score === 1400));

  state = beginEladaStage2(state);
  assert.equal(state.stateName, 'STAGE_2_NUMBER_SELECTION');

  const selector1 = state.activeSelectorId!;
  const rival1 = state.contestants.find((c) => c.id !== selector1)!.id;

  // Pick Stage 2 tile #1 -> nominate self must be rejected
  state = selectStage2Tile(state, selector1, 1);
  assert.equal(state.stateName, 'STAGE_2_TARGET_SELECTION');
  const selfNom = nominateStage2Target(state, selector1, selector1);
  assert.equal(selfNom.stateName, 'STAGE_2_TARGET_SELECTION');

  // Nominate rival -> target answers CORRECTLY at 10s -> target +1 rung (8) & +150 pts (1550), selector unchanged (7, 1400)
  state = nominateStage2Target(state, selector1, rival1);
  assert.equal(state.stateName, 'STAGE_2_TARGET_ANSWER');
  assert.equal(state.stage2DeadlineMs, 30000);

  // Skip is disabled in Stage 2
  const illegalSkip = skipStage1Question(state, rival1);
  assert.equal(illegalSkip.stateName, 'STAGE_2_TARGET_ANSWER');

  state = submitStage2TargetAnswer(state, rival1, state.activeQuestion!.correctIndex, 10000);
  assert.equal(state.contestants.find((c) => c.id === rival1)!.rung, 8);
  assert.equal(state.contestants.find((c) => c.id === rival1)!.score, 1550);
  assert.equal(state.contestants.find((c) => c.id === selector1)!.rung, 7);
  state = advanceAfterStage2Evaluation(state);

  // Next turn: rival1 selects tile #2 and nominates selector1 -> 30s timeout -> failed challenge: target -150 pts (1250) & -1 rung (6), selector +1 rung (9)!
  const selector2 = state.activeSelectorId!;
  const target2 = state.contestants.find((c) => c.id !== selector2)!.id;
  state = selectStage2Tile(state, selector2, 2);
  state = nominateStage2Target(state, selector2, target2);
  state = tickEladaStage2Timer(state, 30000);
  assert.equal(state.stateName, 'STAGE_2_ANSWER_EVALUATION');
  assert.equal(state.lastOutcome?.outcomeType, 'failed-challenge');
  assert.equal(state.contestants.find((c) => c.id === selector2)!.rung, 9);
  assert.equal(state.contestants.find((c) => c.id === target2)!.rung, 6);
  assert.equal(state.contestants.find((c) => c.id === target2)!.score, 1250);
  state = advanceAfterStage2Evaluation(state);

  // Drive rival1 (currently at rung 9) up to rung 12 -> immediate BRIEFCASE_CLAIMED!
  let s2Tile = 3;
  while (state.stateName === 'STAGE_2_NUMBER_SELECTION') {
    const sel = state.activeSelectorId!;
    const tgt = state.contestants.find((c) => c.id !== sel)!.id;
    state = selectStage2Tile(state, sel, s2Tile++);
    state = nominateStage2Target(state, sel, tgt);
    if (tgt === rival1) {
      state = submitStage2TargetAnswer(state, tgt, state.activeQuestion!.correctIndex, 4000);
    } else {
      const wrongIdx = (state.activeQuestion!.correctIndex + 1) % 4;
      state = submitStage2TargetAnswer(state, tgt, wrongIdx, 4000);
    }
    state = advanceAfterStage2Evaluation(state);
    if (state.stateName === 'BRIEFCASE_CLAIMED') break;
  }

  assert.equal(state.stateName, 'BRIEFCASE_CLAIMED');
  assert.equal(state.winnerId, rival1);
  assert.equal(state.winningStage, 2);
  assert.equal(state.contestants.find((c) => c.id === rival1)!.rung, 12);

  // Further gameplay actions after briefcase claim are frozen/rejected
  const frozen = selectStage2Tile(state, selector1, 9);
  assert.equal(frozen.stateName, 'BRIEFCASE_CLAIMED');
  assert.equal(frozen.winnerId, rival1);

  const finalState = proceedToEladaResults(state);
  const res = buildEladaMatchResult(finalState);
  assert.ok(res);
  assert.equal(res.winnerId, rival1);
  assert.equal(res.standings[0].isWinner, true);
  assert.equal(res.standings[0].rung, 12);
});

test('Stage 3 Simultaneous Sudden Death (NO BUZZER, NO SKIP): concealment until resolution, timeout=0, fastest timestamp breaks multi-climber Rung-12 finish, exact timestamp triggers tie-breaker', () => {
  function prepareStage3State(seed: number) {
    let st = createEladaMatchState({
      matchId: `s3-sim-${seed}`,
      contestants: makeContestants(3),
      questionPool: QUESTION_BANK,
      selectedCategories: ['countries', 'football', 'bible-quiz'],
      categoryDisplayLabel: 'Mixed',
      difficulty: 'standard',
      officialHostId: 'ngozi',
      isDevelopmentSimulation: true,
      responseDeadlineSeconds: 30,
      tiePrecisionMs: 1,
      seed,
      startImmediatelyInStage1: true,
    });

    // Skip all Stage 1 turns (everyone at rung 0, score 0)
    let s1Tile = 1;
    while (st.stateName === 'STAGE_1_NUMBER_SELECTION') {
      const sel = st.activeSelectorId!;
      st = selectStage1Tile(st, sel, s1Tile++);
      st = skipStage1Question(st, sel);
      st = advanceAfterStage1Evaluation(st);
    }
    st = beginEladaStage2(st);

    // Finish Stage 2 with every target answering correctly at 4s (max rung < 12)
    let s2Tile = 1;
    while (st.stateName === 'STAGE_2_NUMBER_SELECTION') {
      const sel = st.activeSelectorId!;
      const tgt = st.contestants.find((c) => c.id !== sel)!.id;
      st = selectStage2Tile(st, sel, s2Tile++);
      st = nominateStage2Target(st, sel, tgt);
      st = submitStage2TargetAnswer(st, tgt, st.activeQuestion!.correctIndex, 4000);
      st = advanceAfterStage2Evaluation(st);
    }
    assert.equal(st.stateName, 'STAGE_2_COMPLETE');
    return beginEladaStage3(st);
  }

  // Case A: Simultaneous answering, concealment, timeout = 0, fastest accepted timestamp wins when 2 players reach Rung 12 together
  let stateA = prepareStage3State(505);
  assert.equal(stateA.stateName, 'STAGE_3_QUESTION_ACTIVE');
  assert.equal(stateA.stage3.responseDeadlineMs, 30000);
  assert.equal(stateA.stage3.eligibleContestantIds.length, 3);

  // Q1: p-1 answers right at 3s (concealed!), p-2 wrong at 4s (concealed!), p-3 times out at 30s -> 0 pts & 0 rung change for p-3!
  const p1ScoreBefore = stateA.contestants.find((c) => c.id === 'p-1')!.score;
  const p2ScoreBefore = stateA.contestants.find((c) => c.id === 'p-2')!.score;
  const p3ScoreBefore = stateA.contestants.find((c) => c.id === 'p-3')!.score;
  const p3RungBefore = stateA.contestants.find((c) => c.id === 'p-3')!.rung;

  stateA = submitStage3Answer(stateA, 'p-1', stateA.activeQuestion!.correctIndex, 3000);
  assert.equal(stateA.stateName, 'STAGE_3_QUESTION_ACTIVE', 'Must conceal until all submit or deadline');
  assert.equal(stateA.stage3.answerRevealed, false);

  // Duplicate submission from p-1 must be rejected
  const dupP1 = submitStage3Answer(stateA, 'p-1', (stateA.activeQuestion!.correctIndex + 1) % 4, 3500);
  assert.equal(dupP1.stage3.submissionsById['p-1'].selectedOptionIndex, stateA.activeQuestion!.correctIndex);

  const wrongIdx = (stateA.activeQuestion!.correctIndex + 1) % 4;
  stateA = submitStage3Answer(stateA, 'p-2', wrongIdx, 4000);
  assert.equal(stateA.stateName, 'STAGE_3_QUESTION_ACTIVE');

  // Deadline expires -> p-3 recorded as timeout (0 pts, 0 rungs)
  stateA = tickEladaStage3Timer(stateA, 30000);
  assert.equal(stateA.stateName, 'STAGE_3_ANSWER_EVALUATION');
  assert.equal(stateA.stage3.answerRevealed, true);
  assert.equal(stateA.contestants.find((c) => c.id === 'p-1')!.score, p1ScoreBefore + 200);
  assert.equal(stateA.contestants.find((c) => c.id === 'p-2')!.score, p2ScoreBefore - 150);
  assert.equal(stateA.contestants.find((c) => c.id === 'p-3')!.score, p3ScoreBefore);
  assert.equal(stateA.contestants.find((c) => c.id === 'p-3')!.rung, p3RungBefore);

  // Now set p-1 and p-2 both to Rung 11 on next Stage 3 question -> both answer correctly, p-2 faster (3.1s vs 6.4s) -> p-2 wins briefcase immediately!
  stateA = advanceAfterStage3Evaluation(stateA);
  stateA = {
    ...stateA,
    contestants: stateA.contestants.map((c) =>
      c.id === 'p-1' || c.id === 'p-2' ? { ...c, rung: 11 } : c
    ),
  };
  const qCorrect = stateA.activeQuestion!.correctIndex;
  stateA = submitStage3Answer(stateA, 'p-1', qCorrect, 6400);
  stateA = submitStage3Answer(stateA, 'p-2', qCorrect, 3100);
  stateA = submitStage3Answer(stateA, 'p-3', (qCorrect + 1) % 4, 5000);

  assert.equal(stateA.stateName, 'BRIEFCASE_CLAIMED');
  assert.equal(stateA.winnerId, 'p-2', 'Fastest accepted correct answer must win multi-climber Rung 12 finish');
  assert.equal(stateA.winningStage, 3);
  assert.equal(stateA.contestants.find((c) => c.id === 'p-2')!.rung, 12);

  // Case B: Exact-timestamp tie (within 1ms) at Rung 12 triggers STAGE_3_TIEBREAK_ACTIVE ONLY for tied top contenders!
  let stateB = prepareStage3State(606);
  stateB = {
    ...stateB,
    contestants: stateB.contestants.map((c) =>
      c.id === 'p-1' || c.id === 'p-3' ? { ...c, rung: 11 } : { ...c, rung: 4 }
    ),
  };
  const qB = stateB.activeQuestion!.correctIndex;
  stateB = submitStage3Answer(stateB, 'p-1', qB, 4200);
  stateB = submitStage3Answer(stateB, 'p-2', (qB + 1) % 4, 5000);
  stateB = submitStage3Answer(stateB, 'p-3', qB, 4200); // Exact tie at 4200ms!

  assert.equal(stateB.stateName, 'STAGE_3_ANSWER_EVALUATION');
  assert.equal(stateB.winnerId, null, 'Exact timestamp tie must NOT pick an arbitrary winner');
  assert.equal(stateB.lastOutcome?.outcomeType, 'tiebreak-required');
  assert.deepEqual([...stateB.stage3.pendingTiebreakContestantIds].sort(), ['p-1', 'p-3']);

  stateB = advanceAfterStage3Evaluation(stateB);
  assert.equal(stateB.stateName, 'STAGE_3_TIEBREAK_ACTIVE');
  assert.equal(stateB.stage3.isTiebreaker, true);
  assert.deepEqual([...stateB.stage3.eligibleContestantIds].sort(), ['p-1', 'p-3']);

  // Non-tied p-2 cannot submit during tiebreaker
  const blockedP2 = submitStage3Answer(stateB, 'p-2', stateB.activeQuestion!.correctIndex, 1000);
  assert.equal(blockedP2.stage3.submissionsById['p-2'], undefined);

  // p-3 answers faster in tiebreaker -> claims briefcase!
  const qTie = stateB.activeQuestion!.correctIndex;
  stateB = submitStage3Answer(stateB, 'p-1', qTie, 5500);
  stateB = submitStage3Answer(stateB, 'p-3', qTie, 2800);
  assert.equal(stateB.stateName, 'BRIEFCASE_CLAIMED');
  assert.equal(stateB.winnerId, 'p-3');
  assert.equal(stateB.winningStage, 3);
});

test('MockEladaMultiplayerAdapter deterministically completes 2, 3, 4, and 6 contestant Ladder Matches with zero duplicate questions', () => {
  for (const count of [2, 3, 4, 6] as ContestantCount[]) {
    const { finalState, result } = simulateEladaMatchToCompletion({
      matchId: `sim-${count}`,
      contestants: makeContestants(count),
      questionPool: QUESTION_BANK,
      selectedCategories: ['countries', 'football', 'science-education'],
      categoryDisplayLabel: 'Mixed',
      difficulty: 'standard',
      officialHostId: 'chidi',
      isDevelopmentSimulation: true,
      seed: 700 + count,
    });
    assert.equal(finalState.stateName, 'RESULTS');
    assert.equal(result.standings[0].isWinner, true);
    assert.equal(result.standings[0].rung, 12);

    const uniqueExposed = new Set(finalState.exposedQuestionIds);
    assert.equal(
      uniqueExposed.size,
      finalState.exposedQuestionIds.length,
      `Match with ${count} contestants must never repeat an exposed question`
    );
  }
});

test('60-player Elada Match — Ladder Match tournament enforces winner-only advancement, valid 2/3/4/6 heats (no 5-player heats), and crowns one champion', async () => {
  assert.equal(
    getEffectiveAdvancingPerMatch(4, 2, 'ELADA_LADDER'),
    1,
    'Elada Ladder must always force winner-only advancement'
  );
  const plan = estimateTournamentProgression(60, 4, 2, 'ELADA_LADDER');
  assert.equal(plan.valid, true);

  const svc = new MockTournamentService(false);
  const settings: TournamentSettings = {
    title: '60-Player Elada Briefcase Grand Slam',
    description: 'Full 60-player Ladder elimination test',
    category: 'mixed',
    artworkTheme: 'emerald-pitch',
    officialHostId: 'babatunde',
    competitiveMode: 'ELADA_LADDER',
    matchFormat: 4,
    advancingPerMatch: 2, // Must be automatically clamped to 1 by service & bracket engine
    maxCapacity: 60,
    difficulty: 'standard',
    questionsPerMatch: 5,
    responseDeadlineSeconds: 30,
    aiLevel: 'contender',
    launchMode: 'MANUAL',
    scheduledStartIso: new Date().toISOString(),
    registrationDeadlineIso: new Date().toISOString(),
    checkInWindowMinutes: 10,
    visibility: 'PUBLIC',
    isRoomLocked: false,
    roomCode: null,
    allowSpectators: true,
    allowSpectatorsWithoutCode: true,
    entryType: 'FREE',
    entryFeeCoins: 0,
    prizeDistribution: { preset: 'WINNER_TAKES_ALL', tiers: [{ rank: 1, label: '1st Place', percentage: 100 }] },
  };

  const created = await svc.createTournament({
    organizerId: 'org-ladder',
    organizerName: 'Adebayo O.',
    organizerAvatarId: 'player',
    settings,
  });
  assert.equal(created.settings.advancingPerMatch, 1);
  assert.equal(created.settings.officialHostId, 'babatunde');

  const filled = await svc.fillDemoContestants(created.id, 60);
  assert.ok(filled);
  assert.equal(filled.contestants.length, 60);

  const completed = simulateFullTournamentToChampion(filled);
  assert.equal(completed.status, 'COMPLETED');
  assert.ok(completed.bracket?.championId);
  assert.ok(completed.result?.champion);
  assert.equal(completed.result.standings.length, 60);

  // Verify every single match across all rounds had strictly 2, 3, 4, or 6 contestants (never 5!) and exactly 1 winner advancing
  for (const round of completed.bracket!.rounds) {
    for (const m of round.matches) {
      assert.ok(
        [2, 3, 4, 6].includes(m.participants.length),
        `Invalid Ladder heat size ${m.participants.length} in ${round.name}`
      );
      assert.equal(
        m.winnerIds.length,
        1,
        'Only the single briefcase winner advances from each Ladder heat'
      );
    }
  }
});
