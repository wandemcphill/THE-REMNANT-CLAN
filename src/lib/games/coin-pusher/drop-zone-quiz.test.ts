import { describe, expect, it } from "vitest";
import {
  applyCoinPusherAction,
  createCoinPusherMatch,
  projectCoinPusherState,
  type CoinPusherMatchState,
  type CoinPusherSeat,
  type DropZoneQuizQuestion,
} from "./match";

const ada: CoinPusherSeat = {
  playerId: "player-ada",
  displayName: "Ada",
  initials: "AD",
  accentColor: "#D4AF37",
  isComputer: false,
};
const ben: CoinPusherSeat = {
  playerId: "player-ben",
  displayName: "Ben",
  initials: "BE",
  accentColor: "#38BDF8",
  isComputer: false,
};

const questions: DropZoneQuizQuestion[] = [
  {
    questionId: "question-one",
    prompt: "Which planet is known as the Red Planet?",
    options: ["Venus", "Mars", "Jupiter", "Mercury"],
    correctIndex: 1,
    explanation: "Mars is commonly called the Red Planet.",
    subject: "Science",
  },
  {
    questionId: "question-two",
    prompt: "What is the capital of Ghana?",
    options: ["Kumasi", "Tamale", "Accra", "Cape Coast"],
    correctIndex: 2,
    explanation: "Accra is the capital of Ghana.",
    subject: "Geography",
  },
];

function makeMatch(): CoinPusherMatchState {
  return createCoinPusherMatch({
    matchId: "drop-zone-quiz-test",
    mode: "public",
    nowMs: 1_000,
    rules: { dropsPerTurn: 1, rounds: 2 },
    seats: [ada, ben],
    quizQuestions: questions,
  });
}

function act(
  state: CoinPusherMatchState,
  action: Parameters<typeof applyCoinPusherAction>[1],
  clientActionId: string,
  occurredAtMs = 5_000,
) {
  return applyCoinPusherAction(state, action, {
    seqStart: 2,
    occurredAtMs,
    clientActionId,
  });
}

describe("Drop Zone quiz-gated coin turns", { timeout: 30_000 }, () => {
  it("passes the same unanswered question to the opponent and grants a push only after a correct answer", () => {
    const start = makeMatch();
    expect(start.phase).toBe("awaiting_answer");
    expect(start.quizQuestionIndex).toBe(0);

    const adaMisses = act(
      start,
      {
        type: "submit_answer",
        playerId: ada.playerId,
        questionId: questions[0].questionId,
        selectedIndex: 0,
      },
      "ada-wrong-one",
    );
    expect(adaMisses.nextState.phase).toBe("awaiting_opponent_answer");
    expect(adaMisses.nextState.quizQuestionIndex).toBe(0);
    expect(adaMisses.nextState.activePlayerIndex).toBe(1);
    expect(adaMisses.events[0]?.type).toBe("question.passed");
    expect(adaMisses.events[0]?.payload).toMatchObject({
      playerId: ada.playerId,
      passedToPlayerId: ben.playerId,
    });

    const benAnswers = act(
      adaMisses.nextState,
      {
        type: "submit_answer",
        playerId: ben.playerId,
        questionId: questions[0].questionId,
        selectedIndex: questions[0].correctIndex,
      },
      "ben-correct-one",
    );
    expect(benAnswers.nextState.phase).toBe("awaiting_drop");
    expect(benAnswers.nextState.quizAnswerRevealed).toBe(true);
    expect(benAnswers.nextState.activePlayerIndex).toBe(1);
    expect(benAnswers.events[0]?.type).toBe("question.answered");
    expect(benAnswers.events[0]?.payload).toMatchObject({
      playerId: ben.playerId,
      correct: true,
      awardedCoinPush: true,
    });

    const projected = projectCoinPusherState(benAnswers.nextState, "full_broadcast");
    expect("quizQuestions" in projected).toBe(false);
    expect(projected.quizEnabled).toBe(true);
    expect(projected.activeQuizPlayerId).toBe(ben.playerId);

    const dropped = act(
      benAnswers.nextState,
      { type: "drop", playerId: ben.playerId, dropPosition: 0.15 },
      "ben-earned-push",
      6_000,
    );
    expect(dropped.nextState.phase).toBe("resolving");
    expect(dropped.nextState.replay?.playerId).toBe(ben.playerId);

    const acked = act(
      dropped.nextState,
      {
        type: "ack_simulation",
        playerId: ben.playerId,
        simulationId: dropped.nextState.replay!.simulationId,
      },
      "ben-ack-push",
      15_000,
    );
    expect(acked.nextState.quizQuestionIndex).toBe(1);
    expect(acked.nextState.activePlayerIndex).toBe(1);
    expect(acked.nextState.phase).toBe("awaiting_answer");
    expect(acked.nextState.quizAnswerRevealed).toBe(false);
  });

  it("declares the winner by total coins collected, not weighted point value", () => {
    const start = makeMatch();
    const state: CoinPusherMatchState = {
      ...start,
      rules: { ...start.rules, rounds: 1 },
      // Ada has fewer points but physically collected more coins.
      scores: { [ada.playerId]: 20, [ben.playerId]: 900 },
      coinsCollectedByPlayer: { [ada.playerId]: 7, [ben.playerId]: 4 },
    };

    const adaMisses = act(
      state,
      {
        type: "submit_answer",
        playerId: ada.playerId,
        questionId: questions[0].questionId,
        selectedIndex: 0,
      },
      "ada-count-miss-q1",
    );
    const benMisses = act(
      adaMisses.nextState,
      {
        type: "submit_answer",
        playerId: ben.playerId,
        questionId: questions[0].questionId,
        selectedIndex: 0,
      },
      "ben-count-miss-q1",
    );
    const benMissesAgain = act(
      benMisses.nextState,
      {
        type: "submit_answer",
        playerId: ben.playerId,
        questionId: questions[1].questionId,
        selectedIndex: 0,
      },
      "ben-count-miss-q2",
    );
    const adaMissesAgain = act(
      benMissesAgain.nextState,
      {
        type: "submit_answer",
        playerId: ada.playerId,
        questionId: questions[1].questionId,
        selectedIndex: 0,
      },
      "ada-count-miss-q2",
    );

    expect(adaMissesAgain.nextState.status).toBe("completed");
    expect(adaMissesAgain.nextState.winnerId).toBe(ada.playerId);
    expect(adaMissesAgain.events.some((event) => event.type === "winner.confirmed")).toBe(true);
  });

  it("moves to the next question and alternates the starter after both players miss", () => {
    const start = makeMatch();
    const adaMisses = act(
      start,
      {
        type: "submit_answer",
        playerId: ada.playerId,
        questionId: questions[0].questionId,
        selectedIndex: 0,
      },
      "ada-miss-two",
    );
    const benMisses = act(
      adaMisses.nextState,
      {
        type: "submit_answer",
        playerId: ben.playerId,
        questionId: questions[0].questionId,
        selectedIndex: 0,
      },
      "ben-miss-two",
      6_000,
    );

    expect(benMisses.events[0]?.type).toBe("question.missed");
    expect(benMisses.events[0]?.payload).toMatchObject({
      playerId: ben.playerId,
      correctIndex: questions[0].correctIndex,
      nextQuestion: true,
    });
    expect(benMisses.nextState.quizQuestionIndex).toBe(1);
    expect(benMisses.nextState.activePlayerIndex).toBe(1);
    expect(benMisses.nextState.phase).toBe("awaiting_answer");
    expect(benMisses.nextState.turnsCompletedByPlayer[ada.playerId]).toBe(1);
    expect(benMisses.nextState.turnsCompletedByPlayer[ben.playerId]).toBe(0);
  });
});
