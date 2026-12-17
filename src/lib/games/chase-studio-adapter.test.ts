import { describe, expect, it } from "vitest";
import {
  adaptProjectedChaseToStudio,
  isContestantStageData,
} from "@/lib/games/chase-studio-adapter";
import type { ProjectedChaseView } from "@/lib/games/chase";

function baseView(
  overrides: Partial<ProjectedChaseView> = {},
): ProjectedChaseView {
  return {
    matchId: "match-1",
    mode: "chase_2p",
    isRanked: true,
    phase: "hot_seat_turn",
    stageNumber: 1,
    totalPlannedStages: 1,
    questionsPerPlayerPerStage: 7,
    stageScoringPolicy: "reset_per_stage",
    activePlayerIds: ["u-hot", "u-chase"],
    eliminatedUserIds: [],
    forfeitedUserIds: [],
    stageScores: { "u-hot": 0, "u-chase": 0 },
    cumulativeScores: { "u-hot": 0, "u-chase": 0 },
    hotSeatTurnsCompletedInStage: { "u-hot": 0, "u-chase": 0 },
    isSuddenDeath: false,
    suddenDeathMode: null,
    suddenDeathCycle: 0,
    winnerId: null,
    stageHistory: [],
    scoringRules: {
      normalCorrectPoints: 2,
      chaseMatchMultiplier: 3,
      chaseSuccessPoints: 6,
      hotSeatCapturePenalty: -2,
      hotSeatMisdirectionBonus: 1,
    },
    activeTurn: {
      turnNumber: 1,
      hotSeatUserId: "u-hot",
      hotSeatQuestionNumber: 3,
      questionId: "q1",
      prompt: "What does no wahala mean?",
      category: "naija_culture",
      difficulty: "easy",
      options: [
        { id: "opt-a", label: "No problem" },
        { id: "opt-b", label: "Come quickly" },
        { id: "opt-c", label: "Speak louder" },
        { id: "opt-d", label: "Wait outside" },
      ],
      openedAtMs: 1,
      turnClosesAtMs: 20_000,
      hotSeatOptionId: null,
      hotSeatLocked: false,
      submittedChaserIds: [],
    },
    lastRevealSummary: null,
    ...overrides,
  };
}

describe("chase-studio-adapter", () => {
  it("builds contestant data with empty offers and mapped board steps", () => {
    const data = adaptProjectedChaseToStudio({
      view: baseView(),
      viewerUserId: "u-hot",
      asSpectator: false,
      playerNames: { "u-hot": "Kemi", "u-chase": "Vex" },
    });

    expect(isContestantStageData(data)).toBe(true);
    if (!isContestantStageData(data)) return;
    expect(data.offers).toEqual([]);
    expect(data.selectedOfferId).toBeNull();
    expect(data.playerStep).toBe(3);
    expect(data.boardSteps).toHaveLength(7);
    expect(data.boardSteps[6]?.isSafetyZone).toBe(true);
    expect(data.phase).toBe("SELECTION_OPEN");
    expect(data.selectionOptions).toHaveLength(4);
    expect(data.selectionOptions[0]?.code).toBe("A");
    expect(data.player.displayName).toBe("Kemi");
    expect(data.player.avatarUrl).toBeUndefined();
  });

  it("omits official reveal from spectator data before question_revealed", () => {
    const data = adaptProjectedChaseToStudio({
      view: baseView({
        phase: "chasers_turn",
        activeTurn: {
          ...baseView().activeTurn!,
          hotSeatOptionId: "opt-a",
          hotSeatLocked: true,
          submittedChaserIds: [],
        },
      }),
      asSpectator: true,
      playerNames: { "u-hot": "Kemi", "u-chase": "Vex" },
    });

    expect(data.contractType).toBe("SPECTATOR_SAFE_PUBLIC");
    if (data.contractType !== "SPECTATOR_SAFE_PUBLIC") return;
    expect(data.publicOffers).toEqual([]);
    expect(data.officialReveal).toBeUndefined();
    expect(data.phase).toBe("PLAYER_LOCKED");
  });

  it("includes outcome on reveal and maps capture to CAUGHT", () => {
    const data = adaptProjectedChaseToStudio({
      view: baseView({
        phase: "question_revealed",
        activeTurn: {
          ...baseView().activeTurn!,
          hotSeatOptionId: "opt-b",
          hotSeatLocked: true,
          submittedChaserIds: ["u-chase"],
          revealed: {
            correctOptionId: "opt-a",
            explanation: "No wahala means no problem.",
            chaserSubmissions: { "u-chase": "opt-b" },
            scoringResult: {
              deltasByUserId: { "u-hot": -2, "u-chase": 6 },
              hotSeatTimedOut: false,
              hotSeatWasCorrect: false,
              captured: true,
              caughtByUserIds: ["u-chase"],
              misdirectionTriggered: false,
              misdirectedOptionIds: [],
              correctChaserUserIds: [],
            },
            revealAutoAdvanceAtMs: 30_000,
          },
        },
      }),
      asSpectator: true,
    });

    expect(data.contractType).toBe("SPECTATOR_SAFE_PUBLIC");
    if (data.contractType !== "SPECTATOR_SAFE_PUBLIC") return;
    expect(data.officialReveal?.outcome?.type).toBe("CAUGHT");
    expect(data.officialReveal?.playerSelection.optionId).toBe("opt-b");
  });

  it("passes avatarUrl through from profiles", () => {
    const data = adaptProjectedChaseToStudio({
      view: baseView(),
      viewerUserId: "u-hot",
      asSpectator: false,
      profilesById: {
        "u-hot": {
          id: "u-hot",
          username: "kemi",
          display_name: "Kemi Ade",
          avatar_url: "https://cdn.example/kemi.png",
        },
        "u-chase": {
          id: "u-chase",
          username: "vex",
          display_name: "Vex",
          avatar_url: null,
        },
      },
    });
    expect(isContestantStageData(data)).toBe(true);
    if (!isContestantStageData(data)) return;
    expect(data.player.avatarUrl).toBe("https://cdn.example/kemi.png");
  });
});
