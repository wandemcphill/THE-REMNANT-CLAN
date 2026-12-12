import { describe, expect, it } from "vitest";
import { CHASE_QUESTION_SEED_PACK } from "@/lib/games/chase-question-seed";
import {
  advanceChaseTurn,
  createChaseMatch,
  forceChaseTimeout,
  forfeitChasePlayer,
  projectChaseForViewer,
  scoreChaseQuestion,
  submitChaserPrediction,
  submitHotSeatAnswer,
  type ChaseMatchState,
} from "@/lib/games/chase";

describe("CHASE scoring matrix (§3.4) & rules A–E", () => {
  const correct = "opt_a"; // represents 10
  const wrongHot = "opt_b"; // represents 8
  const wrongAlt = "opt_c"; // represents 9

  it("Scenario 1: Hot-seat correct 10; everyone answers 10 -> +2 / +2 / +2 / +2", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: correct,
      chaserSubmissions: { a: correct, b: correct, c: correct },
    });
    expect(res.deltasByUserId).toEqual({ hs: 2, a: 2, b: 2, c: 2 });
    expect(res.captured).toBe(false);
    expect(res.misdirectionTriggered).toBe(false);
  });

  it("Scenario 2: Hot-seat wrong 8; chasers choose 8, 10, 9 -> -2 / +6 / +2 / 0", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: wrongHot,
      chaserSubmissions: { a: wrongHot, b: correct, c: wrongAlt },
    });
    expect(res.deltasByUserId).toEqual({ hs: -2, a: 6, b: 2, c: 0 });
    expect(res.captured).toBe(true);
    expect(res.misdirectionTriggered).toBe(false);
  });

  it("Scenario 3: Hot-seat wrong 8; all three chasers choose 8 -> -2 once / +6 / +6 / +6", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: wrongHot,
      chaserSubmissions: { a: wrongHot, b: wrongHot, c: wrongHot },
    });
    expect(res.deltasByUserId).toEqual({ hs: -2, a: 6, b: 6, c: 6 });
    expect(res.captured).toBe(true);
    expect(res.caughtByUserIds).toEqual(["a", "b", "c"]);
  });

  it("Scenario 4: Hot-seat wrong 8; chasers choose 10, 10, 9 -> 0 / +2 / +2 / 0", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: wrongHot,
      chaserSubmissions: { a: correct, b: correct, c: wrongAlt },
    });
    expect(res.deltasByUserId).toEqual({ hs: 0, a: 2, b: 2, c: 0 });
    expect(res.captured).toBe(false);
    expect(res.misdirectionTriggered).toBe(false);
  });

  it("Scenario 5: Hot-seat wrong 8; chasers choose 9, 9, 10 -> +1 misdirection / 0 / 0 / +2", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: wrongHot,
      chaserSubmissions: { a: wrongAlt, b: wrongAlt, c: correct },
    });
    expect(res.deltasByUserId).toEqual({ hs: 1, a: 0, b: 0, c: 2 });
    expect(res.captured).toBe(false);
    expect(res.misdirectionTriggered).toBe(true);
  });

  it("Scenario 6 (Rule E): Capture + Misdirection coexist: hot-seat wrong 8; chasers choose 8, 9, 9 -> -1 / +6 / 0 / 0", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: wrongHot,
      chaserSubmissions: { a: wrongHot, b: wrongAlt, c: wrongAlt },
    });
    expect(res.deltasByUserId).toEqual({ hs: -1, a: 6, b: 0, c: 0 });
    expect(res.captured).toBe(true);
    expect(res.misdirectionTriggered).toBe(true);
  });

  it("Scenario 7: Hot-seat correct 10; chasers choose 8, 10, 10 -> +2 / 0 / +2 / +2", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: correct,
      chaserSubmissions: { a: wrongHot, b: correct, c: correct },
    });
    expect(res.deltasByUserId).toEqual({ hs: 2, a: 0, b: 2, c: 2 });
    expect(res.captured).toBe(false);
  });

  it("Hot-seat timeout (null) never triggers capture (+6/-2) or misdirection (+1)", () => {
    const res = scoreChaseQuestion({
      correctOptionId: correct,
      hotSeatUserId: "hs",
      hotSeatOptionId: null,
      chaserSubmissions: { a: wrongHot, b: wrongHot, c: correct },
    });
    expect(res.hotSeatTimedOut).toBe(true);
    expect(res.deltasByUserId).toEqual({ hs: 0, a: 0, b: 0, c: 2 });
    expect(res.captured).toBe(false);
    expect(res.misdirectionTriggered).toBe(false);
  });
});

function playOneTurnFavoringPlayer(
  state: ChaseMatchState,
  favoredWinnerId: string,
  nowMs: number,
  seenQuestionIds: Set<string>,
): { state: ChaseMatchState; nextNow: number } {
  let s = state;
  const turn = s.currentTurn!;
  expect(seenQuestionIds.has(turn.question.id)).toBe(false);
  seenQuestionIds.add(turn.question.id);

  const hsId = turn.hotSeatUserId;
  const correctOpt = turn.question.correctOptionId;
  const wrongOpt = turn.question.options.find((o) => o.id !== correctOpt)!.id;

  // Verify hotSeatOptionId is hidden during hot_seat_turn and correctOptionId is hidden
  const preView = projectChaseForViewer(s, "contestant", hsId);
  expect(preView.activeTurn?.hotSeatOptionId).toBeNull();
  expect(preView.activeTurn?.revealed).toBeUndefined();

  // Hot-seat answers: favoredWinner answers correctly, others answer wrong so favored catches them!
  const hsPick = hsId === favoredWinnerId ? correctOpt : wrongOpt;
  s = submitHotSeatAnswer({ state: s, userId: hsId, optionId: hsPick, nowMs: nowMs + 100 });

  // Verify hotSeatOptionId IS REVEALED during chasers_turn!
  if (s.phase === "chasers_turn") {
    const chasers = s.activePlayerIds.filter((id) => id !== hsId);
    const chaserView = projectChaseForViewer(s, "contestant", chasers[0]);
    expect(chaserView.activeTurn?.hotSeatOptionId).toBe(hsPick);
    expect(chaserView.activeTurn?.revealed).toBeUndefined();

    // Ensure chaser 1's submission stays hidden from chaser 2 before reveal
    for (let i = 0; i < chasers.length; i += 1) {
      const cid = chasers[i];
      const pick =
        cid === favoredWinnerId
          ? hsId === favoredWinnerId
            ? correctOpt
            : wrongOpt // catch the non-favored hot seat for +6!
          : wrongOpt === hsPick
            ? turn.question.options.find((o) => o.id !== correctOpt && o.id !== wrongOpt)!.id
            : wrongOpt;
      s = submitChaserPrediction({
        state: s,
        userId: cid,
        optionId: pick,
        nowMs: nowMs + 200 + i * 50,
      });
      if (i === 0 && chasers.length > 1) {
        const otherView = projectChaseForViewer(s, "contestant", chasers[1]);
        expect(otherView.activeTurn?.submittedChaserIds).toContain(cid);
        expect(otherView.activeTurn?.revealed).toBeUndefined();
      }
    }
  }

  expect(s.phase).toBe("question_revealed");
  s = advanceChaseTurn({ state: s, nowMs: nowMs + 1000 });
  return { state: s, nextNow: nowMs + 1000 };
}

describe("CHASE full staged elimination, tie-breakers, timeout & solo practice", () => {
  it("runs a complete 2-player match (14 total turns: 7 hot seats each)", () => {
    let state = createChaseMatch({
      matchId: "chase-2p-1",
      mode: "chase_2p",
      participantIds: ["p1", "p2"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-2p",
      nowMs: 1_000,
    });
    const seen = new Set<string>();
    let t = 1_000;
    let turns = 0;
    while (state.phase !== "completed") {
      const res = playOneTurnFavoringPlayer(state, "p1", t, seen);
      state = res.state;
      t = res.nextNow;
      turns += 1;
    }
    expect(turns).toBe(14);
    expect(seen.size).toBe(14);
    expect(state.winnerId).toBe("p1");
    expect(state.stageHistory).toHaveLength(1);
  });

  it("runs a complete 3-player elimination + final (21 + 14 = 35 unique turns)", () => {
    let state = createChaseMatch({
      matchId: "chase-3p-1",
      mode: "chase_3p",
      participantIds: ["p1", "p2", "p3"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-3p",
      nowMs: 1_000,
    });
    const seen = new Set<string>();
    let t = 1_000;
    let turns = 0;

    // Give p1 highest, p2 middle, p3 lowest
    while (state.phase !== "completed") {
      const turn = state.currentTurn!;
      expect(seen.has(turn.question.id)).toBe(false);
      seen.add(turn.question.id);

      const hs = turn.hotSeatUserId;
      const correct = turn.question.correctOptionId;
      const wrongA = turn.question.options.find((o) => o.id !== correct)!.id;
      const wrongB = turn.question.options.find(
        (o) => o.id !== correct && o.id !== wrongA,
      )!.id;

      const isFinal = state.activePlayerIds.length === 2;
      const hsPick = hs === "p1" ? correct : hs === "p2" && !isFinal ? correct : wrongA;
      state = submitHotSeatAnswer({ state, userId: hs, optionId: hsPick, nowMs: t + 100 });
      for (const cid of state.activePlayerIds.filter((id) => id !== hs)) {
        const pick =
          cid === "p1" ? correct : cid === "p2" && !isFinal ? correct : wrongB;
        state = submitChaserPrediction({ state, userId: cid, optionId: pick, nowMs: t + 200 });
      }
      state = advanceChaseTurn({ state, nowMs: t + 500 });
      t += 1000;
      turns += 1;
    }

    expect(turns).toBe(35);
    expect(seen.size).toBe(35);
    expect(state.stageHistory).toHaveLength(2);
    expect(state.stageHistory[0].eliminatedUserId).toBe("p3");
    expect(state.eliminatedUserIds).toContain("p3");
    expect(state.winnerId).toBe("p1");
  });

  it("runs a complete 4-player match through 2 eliminations and final (28 + 21 + 14 = 63 unique questions)", () => {
    let state = createChaseMatch({
      matchId: "chase-4p-1",
      mode: "chase_4p",
      participantIds: ["p1", "p2", "p3", "p4"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-4p",
      nowMs: 1_000,
    });
    const seen = new Set<string>();
    let t = 1_000;
    let turns = 0;

    while (state.phase !== "completed") {
      const turn = state.currentTurn!;
      expect(seen.has(turn.question.id)).toBe(false);
      seen.add(turn.question.id);

      const hs = turn.hotSeatUserId;
      const correct = turn.question.correctOptionId;
      const wrongA = turn.question.options.find((o) => o.id !== correct)!.id;
      const wrongB = turn.question.options.find(
        (o) => o.id !== correct && o.id !== wrongA,
      )!.id;
      const stageLen = state.activePlayerIds.length;

      // Stage 1 (4p): p1 catches p4, p2 answers correct, p3 earns correct on p1 turns, p4 gets caught -> p4 eliminated
      // Stage 2 (3p): p1 & p2 answer correct, p3 wrong -> p3 eliminated
      // Stage 3 (2p Final): p1 answers correct, p2 wrong -> p1 wins cleanly
      const hsPick =
        hs === "p1"
          ? correct
          : hs === "p2" && stageLen > 2
            ? correct
            : wrongA;
      state = submitHotSeatAnswer({ state, userId: hs, optionId: hsPick, nowMs: t + 100 });
      for (const cid of state.activePlayerIds.filter((id) => id !== hs)) {
        const pick =
          cid === "p1"
            ? hs === "p4"
              ? wrongA
              : correct
            : cid === "p2"
              ? stageLen > 2
                ? correct
                : wrongB
              : cid === "p3" && stageLen === 4 && hs === "p1"
                ? correct
                : wrongB;
        state = submitChaserPrediction({ state, userId: cid, optionId: pick, nowMs: t + 200 });
      }
      state = advanceChaseTurn({ state, nowMs: t + 500 });
      t += 1000;
      turns += 1;
    }

    expect(turns).toBe(63);
    expect(seen.size).toBe(63);
    expect(state.stageHistory).toHaveLength(3);
    expect(state.stageHistory[0].eliminatedUserId).toBe("p4");
    expect(state.stageHistory[1].eliminatedUserId).toBe("p3");
    expect(state.winnerId).toBe("p1");
    // Stage 1 cumulative records remain preserved even though stageScores reset for Stage 2 & Final
    expect(state.cumulativeScores.p1).toBeGreaterThan(state.stageScores.p1);
  });

  it("triggers symmetric sudden death when finalists tie after 7 questions each", () => {
    let state = createChaseMatch({
      matchId: "chase-sd-1",
      mode: "chase_2p",
      participantIds: ["p1", "p2"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-sd",
      nowMs: 1_000,
    });

    // Both answer correctly every turn -> 14 turns -> both tied at 28 pts -> Sudden Death cycle opens!
    let t = 1_000;
    for (let i = 0; i < 14; i += 1) {
      const turn = state.currentTurn!;
      const hs = turn.hotSeatUserId;
      const cid = hs === "p1" ? "p2" : "p1";
      const correct = turn.question.correctOptionId;
      state = submitHotSeatAnswer({ state, userId: hs, optionId: correct, nowMs: t + 100 });
      state = submitChaserPrediction({ state, userId: cid, optionId: correct, nowMs: t + 200 });
      state = advanceChaseTurn({ state, nowMs: t + 500 });
      t += 1000;
    }

    expect(state.phase).toBe("hot_seat_turn");
    expect(state.isSuddenDeath).toBe(true);
    expect(state.suddenDeathMode).toBe("final");
    expect(state.suddenDeathCycle).toBe(1);

    // Sudden death turn 1 (p1 hot seat): both get +2
    const sd1 = state.currentTurn!;
    state = submitHotSeatAnswer({
      state,
      userId: sd1.hotSeatUserId,
      optionId: sd1.question.correctOptionId,
      nowMs: t + 100,
    });
    state = submitChaserPrediction({
      state,
      userId: "p2",
      optionId: sd1.question.correctOptionId,
      nowMs: t + 200,
    });
    state = advanceChaseTurn({ state, nowMs: t + 500 });
    // Still inside cycle 1 because p2 has not had their sudden-death turn yet!
    expect(state.phase).toBe("hot_seat_turn");
    expect(state.currentTurn?.hotSeatUserId).toBe("p2");

    // Sudden death turn 2 (p2 hot seat): p2 picks wrong, p1 catches p2 for +6!
    const sd2 = state.currentTurn!;
    const wrong = sd2.question.options.find((o) => o.id !== sd2.question.correctOptionId)!.id;
    state = submitHotSeatAnswer({ state, userId: "p2", optionId: wrong, nowMs: t + 600 });
    state = submitChaserPrediction({ state, userId: "p1", optionId: wrong, nowMs: t + 700 });
    state = advanceChaseTurn({ state, nowMs: t + 900 });

    expect(state.phase).toBe("completed");
    expect(state.winnerId).toBe("p1");
    expect(state.stageHistory[0].hadSuddenDeath).toBe(true);
  });

  it("handles hot-seat & chaser timeouts and forfeits cleanly", () => {
    let state = createChaseMatch({
      matchId: "chase-timeout-1",
      mode: "chase_2p",
      participantIds: ["p1", "p2"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-to",
      nowMs: 1_000,
    });
    // Hot-seat times out at 21_000
    state = forceChaseTimeout({ state, nowMs: 21_000 });
    expect(state.phase).toBe("chasers_turn");
    expect(state.currentTurn?.hotSeatOptionId).toBeNull();

    // Chaser also times out at 41_500 -> reveal scores 0 / 0
    state = forceChaseTimeout({ state, nowMs: 41_500 });
    expect(state.phase).toBe("question_revealed");
    expect(state.currentTurn?.scoringResult?.deltasByUserId).toEqual({ p1: 0, p2: 0 });

    // Forfeit gives clean victory to remaining player
    const ended = forfeitChasePlayer({ state, userId: "p1", nowMs: 42_000 });
    expect(ended.phase).toBe("completed");
    expect(ended.winnerId).toBe("p2");
    expect(ended.forfeitedUserIds).toEqual(["p1"]);
  });

  it("keeps solo practice clearly unranked with zero fabricated opponents", () => {
    let state = createChaseMatch({
      matchId: "chase-solo-1",
      mode: "chase_solo_practice",
      participantIds: ["solo-user"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-solo",
      nowMs: 1_000,
    });
    expect(state.isRanked).toBe(false);
    expect(state.participantIds).toEqual(["solo-user"]);
    for (let i = 0; i < 7; i += 1) {
      const turn = state.currentTurn!;
      state = submitHotSeatAnswer({
        state,
        userId: "solo-user",
        optionId: turn.question.correctOptionId,
        nowMs: 2_000 + i * 1_000,
      });
      state = advanceChaseTurn({ state, nowMs: 2_500 + i * 1_000 });
    }
    expect(state.phase).toBe("completed");
    expect(state.cumulativeScores["solo-user"]).toBe(14);
  });

  it("hides answer key and fellow chaser picks before lock and matches canonical shuffled IDs", () => {
    const base = createChaseMatch({
      matchId: "chase-proj-1",
      mode: "chase_3p",
      participantIds: ["p1", "p2", "p3"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "seed-proj",
      nowMs: 1_000,
    });
    const turn = base.currentTurn!;
    const hs = turn.hotSeatUserId;
    const chasers = base.activePlayerIds.filter((id) => id !== hs);

    // During hot_seat_turn, nobody sees correctOptionId, revealed breakdown, or hotSeatOptionId
    const hotView = projectChaseForViewer(base, "contestant", chasers[0]);
    expect(hotView.activeTurn?.revealed).toBeUndefined();
    expect(hotView.activeTurn?.hotSeatOptionId).toBeNull();
    expect(hotView.activeTurn?.options).toHaveLength(4);
    expect(hotView.activeTurn?.options.map((o) => o.id).sort()).toEqual([
      "opt_a",
      "opt_b",
      "opt_c",
      "opt_d",
    ]);

    // After hot-seat locks, chasers MUST see hotSeatOptionId, NOT revealed key or fellow chaser picks
    const wrongA = turn.question.options.find((o) => o.id !== turn.question.correctOptionId)!.id;
    let s = submitHotSeatAnswer({ state: base, userId: hs, optionId: wrongA, nowMs: 2_000 });
    s = submitChaserPrediction({ state: s, userId: chasers[0], optionId: wrongA, nowMs: 2_500 });

    const viewP2 = projectChaseForViewer(s, "contestant", chasers[1]);
    expect(viewP2.activeTurn?.hotSeatOptionId).toBe(wrongA);
    expect(viewP2.activeTurn?.revealed).toBeUndefined();
    expect(viewP2.activeTurn?.viewerSelectedOptionId).toBeUndefined();
    expect(viewP2.activeTurn?.submittedChaserIds).toEqual([chasers[0]]);

    const viewP1 = projectChaseForViewer(s, "contestant", chasers[0]);
    expect(viewP1.activeTurn?.viewerSelectedOptionId).toBe(wrongA);

    // Chaser 1 submits wrongA too -> auto-reveals capture (+6 each, -2 hot seat)
    s = submitChaserPrediction({ state: s, userId: chasers[1], optionId: wrongA, nowMs: 3_000 });
    const revealedView = projectChaseForViewer(s, "spectator");
    expect(revealedView.phase).toBe("question_revealed");
    expect(revealedView.activeTurn?.revealed?.correctOptionId).toBe(turn.question.correctOptionId);
    expect(revealedView.activeTurn?.revealed?.scoringResult.caughtByUserIds).toEqual([
      chasers[0],
      chasers[1],
    ]);
  });
});
