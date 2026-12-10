import { describe, expect, it } from "vitest";
import { createArenaEvent } from "@/lib/arena/events";
import {
  ActionDeduplicator,
  type AuthoritativeMatchState,
  filterEventsForSpectator,
  projectMatchStateForViewer,
} from "@/lib/arena/projection";

function sampleState(revealed = false): AuthoritativeMatchState {
  return {
    matchId: "match-99",
    tournamentId: "tourney-1",
    gameType: "penalty_clash",
    status: "live",
    seq: 12,
    round: 2,
    scores: { shooter1: 1, keeper1: 1 },
    eliminatedUserIds: [],
    activeQuestion: {
      questionId: "q-2",
      prompt: "Which Nigerian river meets the Niger at Lokoja?",
      options: ["Benue", "Ogun", "Cross", "Osun"],
      correctIndex: 0,
      explanation: "Lokoja is the confluence of the Niger and Benue rivers.",
      openedAtMs: 1_000,
      closesAtMs: 16_000,
      answerRevealed: revealed,
    },
    upcomingQuestions: [
      {
        questionId: "q-3-secret",
        prompt: "Future secret question",
        options: ["A", "B", "C", "D"],
        correctIndex: 3,
        explanation: "Secret",
        openedAtMs: 0,
        closesAtMs: 0,
        answerRevealed: false,
      },
    ],
    submissionsByUser: {
      shooter1: {
        userId: "shooter1",
        selectedIndex: 0,
        submittedAtMs: 2_500,
        isCorrect: true,
        pointsAwarded: 10,
      },
      keeper1: {
        userId: "keeper1",
        selectedIndex: 1,
        submittedAtMs: 3_000,
        isCorrect: false,
        pointsAwarded: 0,
      },
    },
    penaltyRound: {
      round: 2,
      shooterId: "shooter1",
      keeperId: "keeper1",
      shooterLocked: true,
      keeperLocked: false,
      shooterZone: 2,
      keeperZone: 4,
      revealed,
      outcome: revealed ? "goal" : null,
    },
    winnerId: null,
    recentAnimationHistory: [{ type: "crowd_erupt", frames: 60 }],
    tournamentBracketSpoiler: {
      nextOpponentId: "finalist-x",
    },
  };
}

describe("arena/projection", () => {
  it("conceals answer keys, upcoming questions, opponent submissions, and unrevealed penalty zones from contestants and spectators", () => {
    const auth = sampleState(false);

    const specView = projectMatchStateForViewer(auth, {
      viewerRole: "spectator",
      mode: "full_broadcast",
    });
    expect(specView.activeQuestion?.correctIndex).toBeUndefined();
    expect(specView.activeQuestion?.explanation).toBeUndefined();
    expect((specView as unknown as { upcomingQuestions?: unknown }).upcomingQuestions).toBeUndefined();
    expect(specView.upcomingQuestionCount).toBe(1);
    expect(specView.submissions.shooter1.selectedIndex).toBeUndefined();
    expect(specView.submissions.shooter1.hasSubmitted).toBe(true);
    expect(specView.penaltyRound?.shooterZone).toBeUndefined();
    expect(specView.penaltyRound?.keeperZone).toBeUndefined();
    expect(specView.penaltyRound?.outcome).toBeNull();
    expect(specView.recentAnimationHistory).toHaveLength(1);

    // Keeper sees own zone if locked, NEVER shooterZone
    const keeperView = projectMatchStateForViewer(auth, {
      viewerRole: "contestant",
      viewerUserId: "keeper1",
      mode: "full_broadcast",
    });
    expect(keeperView.penaltyRound?.shooterZone).toBeUndefined();
    expect(keeperView.penaltyRound?.keeperZone).toBe(4);
    // Keeper sees own submitted quiz choice, NOT shooter1's choice
    expect(keeperView.submissions.keeper1.selectedIndex).toBe(1);
    expect(keeperView.submissions.shooter1.selectedIndex).toBeUndefined();
  });

  it("reveals answers and penalty zones once authoritative reveal flag is true, and strips animations/spoilers for low-data & active replays", () => {
    const auth = sampleState(true);
    const lowDataReplay = projectMatchStateForViewer(auth, {
      viewerRole: "spectator",
      mode: "low_data",
      isReplay: true,
      tournamentStillActive: true,
    });

    expect(lowDataReplay.activeQuestion?.correctIndex).toBe(0);
    expect(lowDataReplay.activeQuestion?.explanation).toContain("confluence");
    expect(lowDataReplay.penaltyRound?.shooterZone).toBe(2);
    expect(lowDataReplay.penaltyRound?.keeperZone).toBe(4);
    expect(lowDataReplay.penaltyRound?.outcome).toBe("goal");
    expect(lowDataReplay.recentAnimationHistory).toBeUndefined();
    expect(lowDataReplay.tournamentBracketSpoiler).toBeUndefined();
  });

  it("enforces configurable broadcast delay, strips host/player-only events, and drops visualHints in low-data mode", () => {
    const events = [
      createArenaEvent({
        matchId: "m-1",
        gameType: "penalty_clash",
        type: "penalty.choices_locked",
        seq: 1,
        occurredAtMs: 1_000,
        visibility: "public",
        idempotencyKey: "k1",
        payload: { shooterZone: 8, keeperZone: 4, revealed: false },
        visualHints: { confettiBurst: true, soundCue: "whistle" },
      }),
      createArenaEvent({
        matchId: "m-1",
        gameType: "penalty_clash",
        type: "goal.scored",
        seq: 2,
        occurredAtMs: 5_000,
        visibility: "public",
        idempotencyKey: "k2",
        payload: { shooterZone: 8, keeperZone: 4, revealed: true },
        visualHints: { confettiBurst: true, soundCue: "goal" },
      }),
      createArenaEvent({
        matchId: "m-1",
        gameType: "penalty_clash",
        type: "commentary.posted",
        seq: 3,
        occurredAtMs: 2_000,
        visibility: "host_only",
        idempotencyKey: "k3",
        payload: { note: "private director cue" },
      }),
    ];

    // At nowMs=7_000 with 4_000ms delay, seq 2 (occurred 5_000 -> visible 9_000) is gated out!
    const lowDataDelayed = filterEventsForSpectator(events, {
      nowMs: 7_000,
      delayMs: 4_000,
      mode: "low_data",
    });
    expect(lowDataDelayed).toHaveLength(1);
    expect(lowDataDelayed[0].seq).toBe(1);
    expect(lowDataDelayed[0].payload.shooterZone).toBeUndefined();
    expect(lowDataDelayed[0].visualHints).toBeUndefined();

    // At nowMs=10_000 in full_broadcast, both public events pass and revealed zones appear
    const fullBroadcast = filterEventsForSpectator(events, {
      nowMs: 10_000,
      delayMs: 4_000,
      mode: "full_broadcast",
    });
    expect(fullBroadcast).toHaveLength(2);
    expect(fullBroadcast[1].payload.shooterZone).toBe(8);
    expect(fullBroadcast[1].visualHints?.confettiBurst).toBe(true);
  });

  it("prevents duplicate submissions on network reconnect via ActionDeduplicator", () => {
    const dedup = new ActionDeduplicator<{ accepted: boolean; points: number }>();
    let executions = 0;

    const first = dedup.run("user1:q2:submit", 1_000, () => {
      executions += 1;
      return { accepted: true, points: 10 };
    });
    const retry = dedup.run("user1:q2:submit", 1_500, () => {
      executions += 1;
      return { accepted: true, points: 10 };
    });

    expect(executions).toBe(1);
    expect(first.deduplicated).toBe(false);
    expect(retry.deduplicated).toBe(true);
    expect(retry.result).toEqual({ accepted: true, points: 10 });
  });
});
