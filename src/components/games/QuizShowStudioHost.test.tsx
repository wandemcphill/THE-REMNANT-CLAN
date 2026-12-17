// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createGameShowState,
  projectGameShowForViewer,
  startTurnQuestion,
  submitTurnAnswer,
} from "@/lib/games/game-show";
import { QuizShowStudioHost } from "@/components/games/QuizShowStudioHost";

vi.mock("@/games/trc-arena-quiz-show/stage3d/StudioBackdrop3D", () => ({
  StudioBackdrop3D: class {
    setSettings() {}
    setViewMode() {}
    triggerFx() {}
    resize() {}
    dispose() {}
  },
}));

const base = createGameShowState({
  matchId: "m1",
  contestantIds: ["u1", "u2", "u3"],
  questions: [
    {
      questionId: "q1",
      prompt: "HOST-TEST-PROMPT?",
      options: ["One", "Two", "Three", "Four"],
      correctIndex: 2,
      explanation: "HOST-TEST-EXPLAIN",
    },
  ],
});

afterEach(() => cleanup());

describe("QuizShowStudioHost", () => {
  it("shows the private contestant stage and dispatches the submitted option", async () => {
    const live = startTurnQuestion(base, "u1", 1_000).nextState;
    const onSubmitOption = vi.fn();
    render(
      <QuizShowStudioHost
        view={projectGameShowForViewer(live, "contestant")}
        mode="low_data"
        viewerUserId="u1"
        contestantNames={{ u1: "Ada", u2: "Bayo", u3: "Chi" }}
        onSubmitOption={onSubmitOption}
      />,
    );
    const host = screen.getByTestId("quiz-show-studio-host");
    expect(host.dataset.role).toBe("contestant");
    expect(host.textContent).toContain("HOST-TEST-PROMPT?");
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-option="B"]')?.click();
    });
    expect(onSubmitOption).toHaveBeenCalledWith(1, "turn");
  });

  it("shows a sealed spectator stage with no question text, then the reveal", () => {
    const live = startTurnQuestion(base, "u1", 1_000).nextState;
    const { rerender } = render(
      <QuizShowStudioHost
        view={projectGameShowForViewer(live, "spectator")}
        mode="low_data"
        viewerUserId="viewer-1"
        contestantNames={{ u1: "Ada", u2: "Bayo", u3: "Chi" }}
      />,
    );
    const host = screen.getByTestId("quiz-show-studio-host");
    expect(host.dataset.role).toBe("spectator");
    expect(host.textContent).not.toContain("HOST-TEST-PROMPT?");
    expect(host.textContent).not.toContain("HOST-TEST-EXPLAIN");

    const revealed = submitTurnAnswer(live, { userId: "u1", selectedIndex: 2, occurredAtMs: 2_000 }).nextState;
    rerender(
      <QuizShowStudioHost
        view={projectGameShowForViewer(revealed, "spectator")}
        mode="low_data"
        viewerUserId="viewer-1"
        contestantNames={{ u1: "Ada", u2: "Bayo", u3: "Chi" }}
      />,
    );
    expect(host.textContent).toContain("HOST-TEST-PROMPT?");
    expect(host.textContent).toContain("HOST-TEST-EXPLAIN");
  });
});
