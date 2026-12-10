import { describe, expect, it } from "vitest";
import {
  createGameShowState,
  eliminateLowestContestants,
  pressShowBuzzer,
  projectGameShowForViewer,
  startTurnQuestion,
  submitBuzzAnswer,
  submitTurnAnswer,
} from "@/lib/games/game-show";

const QUESTIONS = Array.from({ length: 5 }, (_, i) => ({
  questionId: `gs-q${i + 1}`,
  prompt: `Show Question ${i + 1}`,
  options: ["A", "B", "C", "D"],
  correctIndex: i % 4,
  explanation: `Explanation ${i + 1}`,
}));

describe("games/game-show", () => {
  it("supports 5 contestants, false-start buzzer locks, steals after wrong turns, elimination, and final duel without leaking answers", () => {
    let state = createGameShowState({
      matchId: "show-1",
      contestantIds: ["c1", "c2", "c3", "c4", "c5"],
      questions: QUESTIONS,
    });

    // Present Q1 to c1
    state = startTurnQuestion(state, "c1", 1_000).nextState;
    expect(state.phase).toBe("turn_question");

    // Viewer projection hides answer key during turn_question
    const hiddenView = projectGameShowForViewer(state, "spectator");
    expect(hiddenView.currentQuestion?.correctIndex).toBeUndefined();
    expect(hiddenView.remainingQuestionsCount).toBe(4);

    // c2 buzzes early before buzzer opens -> false start lock!
    const earlyBuzz = pressShowBuzzer(state, { userId: "c2", occurredAtMs: 2_000 });
    expect(earlyBuzz.accepted).toBe(false);
    expect(earlyBuzz.reason).toBe("false_start_locked");
    state = earlyBuzz.nextState;

    // c1 answers wrongly -> opens buzzer!
    const turnWrong = submitTurnAnswer(state, {
      userId: "c1",
      selectedIndex: 3, // wrong (correctIndex is 0)
      occurredAtMs: 4_000,
    });
    state = turnWrong.nextState;
    expect(state.phase).toBe("buzz_open");

    // c2 still locked at 4_500ms (locked until 5_000ms); c3 steals cleanly!
    const lockedTry = pressShowBuzzer(state, { userId: "c2", occurredAtMs: 4_500 });
    expect(lockedTry.accepted).toBe(false);
    expect(lockedTry.reason).toBe("still_locked");

    const c3Buzz = pressShowBuzzer(state, { userId: "c3", occurredAtMs: 4_600 });
    expect(c3Buzz.accepted).toBe(true);
    state = c3Buzz.nextState;
    expect(state.phase).toBe("buzz_answering");
    expect(state.activeBuzzerUserId).toBe("c3");

    // c3 answers correctly -> steal points + safe reveal
    const steal = submitBuzzAnswer(state, {
      userId: "c3",
      selectedIndex: 0,
      occurredAtMs: 6_000,
    });
    expect(steal.isCorrect).toBe(true);
    state = steal.nextState;
    expect(state.phase).toBe("round_reveal");
    expect(state.contestants.find((c) => c.userId === "c3")?.score).toBe(15);

    const revealedView = projectGameShowForViewer(state, "spectator");
    expect(revealedView.currentQuestion?.correctIndex).toBe(0);

    // Eliminate lowest 3 contestants sequentially down to Final Duel (2 remaining), then crown champion
    for (let step = 0; step < 3; step += 1) {
      state = eliminateLowestContestants(state, 10_000 + step * 1_000).nextState;
    }
    expect(state.contestants.filter((c) => !c.eliminated)).toHaveLength(2);
    expect(state.phase).toBe("final_duel");

    const finalElim = eliminateLowestContestants(state, 20_000);
    expect(finalElim.nextState.phase).toBe("completed");
    expect(finalElim.nextState.winnerId).toBe("c3");
  });
});
