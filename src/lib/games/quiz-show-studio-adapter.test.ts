// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  createGameShowState,
  projectGameShowForViewer,
  pressShowBuzzer,
  startTurnQuestion,
  submitTurnAnswer,
  type GameShowState,
  type ProjectedGameShowView,
} from "@/lib/games/game-show";
import {
  adaptProjectedQuizShowToContestant,
  adaptProjectedQuizShowToSpectator,
  canUseQuizStudio,
  viewerAnswerPermission,
} from "@/lib/games/quiz-show-studio-adapter";
import { QuizContestantStage } from "@/games/trc-arena-quiz-show/components/QuizContestantStage";
import { QuizSpectatorStage } from "@/games/trc-arena-quiz-show/components/QuizSpectatorStage";

const SECRET_PROMPT = "Which Lagos bridge is the longest SECRET-PROMPT-7f3a?";
const SECRET_OPTIONS = ["Third Mainland SECRET-OPT-A", "Carter SECRET-OPT-B", "Eko SECRET-OPT-C", "Lekki-Ikoyi SECRET-OPT-D"];
const SECRET_EXPLANATION = "SECRET-EXPLANATION-91bc Third Mainland is about 11.8km.";

function makeState(): GameShowState {
  return createGameShowState({
    matchId: "m1",
    contestantIds: ["u1", "u2", "u3", "u4", "u5"],
    questions: [
      {
        questionId: "q1",
        prompt: SECRET_PROMPT,
        options: SECRET_OPTIONS,
        correctIndex: 0,
        explanation: SECRET_EXPLANATION,
      },
    ],
  });
}

const names = { u1: "Ada", u2: "Bayo", u3: "Chi", u4: "Dami", u5: "Eze" };

function serialise(data: unknown): string {
  return JSON.stringify(data);
}

describe("quiz show studio adapter — zero-leak spectator contract", () => {
  it("never puts question, options, answer key or explanation in spectator data before reveal, even from a HOST projection", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;

    // A host projection includes correctIndex + explanation at every phase.
    const hostView = projectGameShowForViewer(state, "host");
    expect(hostView.currentQuestion?.correctIndex).toBe(0);

    for (const phase of ["turn_question", "buzz_open", "buzz_answering"] as const) {
      const v: ProjectedGameShowView = { ...hostView, phase };
      const data = adaptProjectedQuizShowToSpectator({ view: v, playerNames: names });
      const json = serialise(data);
      expect(data.publicReveal).toBeNull();
      expect(data.broadcastPhase).toBe("ACTIVE_ANSWERING");
      expect(json).not.toContain("SECRET-");
      expect(json).not.toContain("Lagos bridge");
      expect(json).not.toContain("correctOptionId");
    }
  });

  it("publishes the reveal payload only in round_reveal", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    state = submitTurnAnswer(state, { userId: "u1", selectedIndex: 0, occurredAtMs: 2_000 }).nextState;
    expect(state.phase).toBe("round_reveal");

    const view = projectGameShowForViewer(state, "spectator");
    const data = adaptProjectedQuizShowToSpectator({ view, playerNames: names });
    expect(data.broadcastPhase).toBe("PUBLIC_REVEAL");
    expect(data.publicReveal?.correctOptionId).toBe("A");
    expect(data.publicReveal?.questionText).toBe(SECRET_PROMPT);
    expect(data.publicReveal?.explanationText).toContain("SECRET-EXPLANATION");
  });

  it("renders no question/answer DOM in the spectator stage until reveal", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    const stage = new QuizSpectatorStage({
      onReaction: () => {},
      onGiftRequest: () => {},
      onPostComment: () => {},
      onCastPollVote: () => {},
    });
    document.body.appendChild(stage.el);

    const sealedView = projectGameShowForViewer(state, "host");
    stage.update({
      data: adaptProjectedQuizShowToSpectator({ view: sealedView, playerNames: names }),
      lowData: false,
      muted: true,
      reducedMotion: true,
      onReaction: () => {},
      onGiftRequest: () => {},
      onPostComment: () => {},
      onCastPollVote: () => {},
    });
    expect(stage.el.innerHTML).not.toContain("SECRET-");
    expect(stage.el.textContent).not.toContain("Lagos bridge");
    expect(stage.el.querySelector(".epa-public-reveal")).toBeNull();
    expect(stage.el.querySelector(".epa-sealed-stage")).not.toBeNull();

    const revealed = submitTurnAnswer(state, { userId: "u1", selectedIndex: 1, occurredAtMs: 2_000 }).nextState;
    expect(revealed.phase).toBe("buzz_open"); // wrong turn answer opens the steal buzzer, still sealed
    stage.update({
      data: adaptProjectedQuizShowToSpectator({
        view: projectGameShowForViewer(revealed, "host"),
        playerNames: names,
      }),
      lowData: false,
      muted: true,
      reducedMotion: true,
      onReaction: () => {},
      onGiftRequest: () => {},
      onPostComment: () => {},
      onCastPollVote: () => {},
    });
    expect(stage.el.innerHTML).not.toContain("SECRET-");

    stage.dispose();
    stage.el.remove();
  });

  it("escapes user-controlled contestant names in the sealed buzz banner", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    state = submitTurnAnswer(state, { userId: "u1", selectedIndex: 2, occurredAtMs: 2_000 }).nextState;
    state = pressShowBuzzer(state, { userId: "u2", occurredAtMs: 3_000 }).nextState;
    expect(state.phase).toBe("buzz_answering");

    const stage = new QuizSpectatorStage({
      onReaction: () => {},
      onGiftRequest: () => {},
      onPostComment: () => {},
      onCastPollVote: () => {},
    });
    document.body.appendChild(stage.el);
    stage.update({
      data: adaptProjectedQuizShowToSpectator({
        view: projectGameShowForViewer(state, "spectator"),
        playerNames: { ...names, u2: '<img src=x onerror="window.__xss=1">' },
      }),
      lowData: true,
      muted: true,
      reducedMotion: true,
      onReaction: () => {},
      onGiftRequest: () => {},
      onPostComment: () => {},
      onCastPollVote: () => {},
    });
    expect(stage.el.querySelector(".epa-sealed-buzz img")).toBeNull();
    expect(stage.el.querySelector(".epa-sealed-buzz")?.textContent).toContain("<img");
    stage.dispose();
    stage.el.remove();
  });
});

describe("quiz show studio adapter — contestant contract", () => {
  it("gives an active contestant the question but hides the answer key until round_reveal", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    const view = projectGameShowForViewer(state, "contestant");

    const data = adaptProjectedQuizShowToContestant({ view, viewerUserId: "u1", playerNames: names, secondsLeft: 8 });
    expect(data.activeQuestion?.text).toBe(SECRET_PROMPT);
    expect(data.activeQuestion?.options.map((o) => o.id)).toEqual(["A", "B", "C", "D"]);
    expect(data.reveal.isRevealed).toBe(false);
    expect(data.reveal.correctOptionId).toBeNull();
    expect(serialise(data)).not.toContain("SECRET-EXPLANATION");
    expect(data.answerLocked).toBe(false);
    expect(data.countdown.status).toBe("WARNING");
    expect(viewerAnswerPermission(view, "u1")).toBe("turn");
    expect(viewerAnswerPermission(view, "u2")).toBeNull();
  });

  it("locks answers for contestants who are not on turn and for eliminated viewers", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    const view = projectGameShowForViewer(state, "contestant");

    const notMyTurn = adaptProjectedQuizShowToContestant({ view, viewerUserId: "u2", playerNames: names });
    expect(notMyTurn.answerLocked).toBe(true);
    expect(notMyTurn.buzzer.enabled).toBe(false);

    const eliminatedView: ProjectedGameShowView = {
      ...view,
      contestants: view.contestants.map((c) => (c.userId === "u3" ? { ...c, eliminated: true } : c)),
    };
    const eliminated = adaptProjectedQuizShowToContestant({
      view: eliminatedView,
      viewerUserId: "u3",
      playerNames: names,
    });
    expect(eliminated.activeQuestion).toBeNull();
  });

  it("opens the buzzer for non-turn contestants only, and shows false-start locks", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    state = submitTurnAnswer(state, { userId: "u1", selectedIndex: 3, occurredAtMs: 2_000 }).nextState;
    const view = projectGameShowForViewer(state, "contestant");

    expect(adaptProjectedQuizShowToContestant({ view, viewerUserId: "u2", playerNames: names, nowMs: 2_500 }).buzzer.enabled).toBe(true);
    expect(adaptProjectedQuizShowToContestant({ view, viewerUserId: "u1", playerNames: names }).buzzer.enabled).toBe(false);

    const locked: ProjectedGameShowView = {
      ...view,
      contestants: view.contestants.map((c) =>
        c.userId === "u2" ? { ...c, buzzerLockedUntilMs: 9_000 } : c,
      ),
    };
    const lockedData = adaptProjectedQuizShowToContestant({ view: locked, viewerUserId: "u2", playerNames: names, nowMs: 5_000 });
    expect(lockedData.buzzer.enabled).toBe(false);
    expect(lockedData.buzzer.lockedReason).toBe("FALSE START LOCK");
  });

  it("exposes the correct option and the viewer's result only on round_reveal", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    state = submitTurnAnswer(state, { userId: "u1", selectedIndex: 0, occurredAtMs: 2_000 }).nextState;
    const view = projectGameShowForViewer(state, "contestant");
    const data = adaptProjectedQuizShowToContestant(
      { view, viewerUserId: "u1", playerNames: names },
      { submittedOptionId: "A" },
    );
    expect(data.reveal.isRevealed).toBe(true);
    expect(data.reveal.correctOptionId).toBe("A");
    expect(data.reveal.contestantResult).toBe("CORRECT");
    expect(data.contestants.find((c) => c.id === "u1")?.score).toBe(20);
  });

  it("renders the contestant stage in jsdom and wires option clicks", () => {
    let state = makeState();
    state = startTurnQuestion(state, "u1", 1_000).nextState;
    const selected: string[] = [];
    const stage = new QuizContestantStage({
      onBuzz: () => {},
      onSelectOption: (id) => selected.push(id),
      onActivateAudiencePoll: () => {},
    });
    document.body.appendChild(stage.el);
    stage.update({
      data: adaptProjectedQuizShowToContestant({
        view: projectGameShowForViewer(state, "contestant"),
        viewerUserId: "u1",
        playerNames: names,
      }),
      lowData: true,
      muted: true,
      reducedMotion: true,
      onBuzz: () => {},
      onSelectOption: () => {},
      onActivateAudiencePoll: () => {},
    });
    expect(stage.el.textContent).toContain("SECRET-PROMPT-7f3a");
    stage.el.querySelector<HTMLButtonElement>('[data-option="C"]')?.click();
    expect(selected).toEqual(["C"]);
    stage.dispose();
    stage.el.remove();
  });

  it("only offers the studio stage for four-option, 2-5 contestant shows", () => {
    const state = startTurnQuestion(makeState(), "u1", 1_000).nextState;
    const view = projectGameShowForViewer(state, "spectator");
    expect(canUseQuizStudio(view)).toBe(true);
    expect(
      canUseQuizStudio({
        ...view,
        currentQuestion: view.currentQuestion && { ...view.currentQuestion, options: ["a", "b"] },
      }),
    ).toBe(false);
  });
});
