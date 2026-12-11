// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ChaseStage } from "@/components/games/ChaseStage";
import { CHASE_QUESTION_SEED_PACK } from "@/lib/games/chase-question-seed";
import {
  createChaseMatch,
  projectChaseForViewer,
  submitChaserPrediction,
  submitHotSeatAnswer,
} from "@/lib/games/chase";

describe("ChaseStage UI", () => {
  it("displays hot-seat pick to chasers before lock, shows capture/misdirection badges on reveal, and opens PlayerProfileDrawer", () => {
    const base = createChaseMatch({
      matchId: "ui-chase-1",
      mode: "chase_3p",
      participantIds: ["p1", "p2", "p3"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "ui-seed",
      nowMs: 1_000,
    });
    const turn = base.currentTurn!;
    const hs = turn.hotSeatUserId;
    const chasers = base.activePlayerIds.filter((id) => id !== hs);
    const wrongA = turn.question.options.find(
      (o) => o.id !== turn.question.correctOptionId,
    )!.id;
    const wrongLabel = turn.question.options.find((o) => o.id === wrongA)!.label;

    // Hot-seat answers wrongA
    const afterHot = submitHotSeatAnswer({
      state: base,
      userId: hs,
      optionId: wrongA,
      nowMs: 2_000,
    });

    const viewChaser = projectChaseForViewer(afterHot, "contestant", chasers[0]);
    const onSubmitChaser = vi.fn();
    const onOpenProfile = vi.fn();

    const profilesById = {
      p1: { id: "p1", username: "ada", display_name: "Ada", player_level: 12, gifter_tier: 1 },
      p2: { id: "p2", username: "chidi", display_name: "Chidi", player_level: 18, gifter_tier: 2 },
      p3: { id: "p3", username: "tunde", display_name: "Tunde", player_level: 7, gifter_tier: 0 },
    };

    const { rerender } = render(
      <ChaseStage
        view={viewChaser}
        mode="full_broadcast"
        viewerUserId={chasers[0]}
        profilesById={profilesById}
        onSubmitChaser={onSubmitChaser}
        onOpenProfile={onOpenProfile}
      />,
    );

    // Chaser clearly sees HOT-SEAT LOCKED pick before choosing
    expect(screen.getByText(/HOT-SEAT LOCKED:/i)).toBeTruthy();
    expect(screen.getAllByText(wrongLabel).length).toBeGreaterThanOrEqual(1);

    // Clicking another player's avatar badge invokes in-game profile drawer without pausing/leaving
    fireEvent.click(screen.getByText("Chidi").closest("button")!);
    expect(onOpenProfile).toHaveBeenCalledWith("p2");

    // Both chasers capture hs with wrongA -> reveal banner shows CAUGHT! (+6 / -2)
    let resolved = submitChaserPrediction({
      state: afterHot,
      userId: chasers[0],
      optionId: wrongA,
      nowMs: 3_000,
    });
    resolved = submitChaserPrediction({
      state: resolved,
      userId: chasers[1],
      optionId: wrongA,
      nowMs: 3_500,
    });

    const revealedView = projectChaseForViewer(resolved, "contestant", chasers[0]);
    rerender(
      <ChaseStage
        view={revealedView}
        mode="full_broadcast"
        viewerUserId={chasers[0]}
        profilesById={profilesById}
      />,
    );

    expect(screen.getByText(/CAUGHT!/i)).toBeTruthy();
  });
});
