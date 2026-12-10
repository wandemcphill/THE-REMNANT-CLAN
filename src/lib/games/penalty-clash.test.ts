import { describe, expect, it } from "vitest";
import {
  assignPenaltyRolesFromQuiz,
  createPenaltyRound,
  GOAL_GRID,
  lockPenaltyChoice,
  PADI_SHOOTER_89_STAGE,
  padiZoneCenter,
  type PenaltyZone,
  resolvePenaltyRound,
  resolvePenaltyShot,
  toPadiShooterRendererCue,
} from "@/lib/games/penalty-clash";

describe("games/penalty-clash (PaDi Shooter 89 integration spike)", () => {
  it("evaluates all 81 (9x9) shooter/keeper zone combinations with strictly on-target outcomes", () => {
    let saves = 0;
    let goals = 0;
    for (let s = 0 as PenaltyZone; s <= 8; s = (s + 1) as PenaltyZone) {
      for (let k = 0 as PenaltyZone; k <= 8; k = (k + 1) as PenaltyZone) {
        const res = resolvePenaltyShot({ shooterZone: s, keeperZone: k });
        expect(["goal", "save"]).toContain(res.outcome);
        if (s === k) {
          expect(res.outcome).toBe("save");
          saves += 1;
        } else {
          expect(res.outcome).toBe("goal");
          goals += 1;
        }
      }
    }
    expect(saves).toBe(9);
    expect(goals).toBe(72);
  });

  it("enforces center-shot rules: center hold saves, moving away from center concedes goal", () => {
    const centerSave = resolvePenaltyShot({
      shooterZone: GOAL_GRID.centerZone,
      keeperZone: GOAL_GRID.centerZone,
    });
    expect(centerSave.outcome).toBe("save");
    expect(centerSave.isCenterShot).toBe(true);
    expect(centerSave.keeperHeldCenter).toBe(true);

    for (const awayZone of [0, 1, 2, 3, 5, 6, 7, 8] as PenaltyZone[]) {
      const centerGoal = resolvePenaltyShot({
        shooterZone: GOAL_GRID.centerZone,
        keeperZone: awayZone,
      });
      expect(centerGoal.outcome).toBe("goal");
      expect(centerGoal.keeperHeldCenter).toBe(false);
    }
  });

  it("assigns roles from quiz speed/accuracy and skips penalty when both are wrong", () => {
    const bothWrong = assignPenaltyRolesFromQuiz({
      playerA: { userId: "u1", isCorrect: false, elapsedMs: 1200 },
      playerB: { userId: "u2", isCorrect: false, elapsedMs: 1500 },
    });
    expect(bothWrong).toEqual({
      status: "no_penalty",
      nextAction: "present_next_question",
      reason: "both_wrong",
    });

    const bothRightFastestShoots = assignPenaltyRolesFromQuiz({
      playerA: { userId: "u1", isCorrect: true, elapsedMs: 2400 },
      playerB: { userId: "u2", isCorrect: true, elapsedMs: 1850 },
    });
    expect(bothRightFastestShoots).toEqual({
      status: "roles_assigned",
      shooterId: "u2",
      keeperId: "u1",
      reason: "both_correct_fastest_shoots",
    });

    const singleCorrect = assignPenaltyRolesFromQuiz({
      playerA: { userId: "u1", isCorrect: true, elapsedMs: 5000 },
      playerB: { userId: "u2", isCorrect: false, elapsedMs: 800 },
    });
    expect(singleCorrect).toEqual({
      status: "roles_assigned",
      shooterId: "u1",
      keeperId: "u2",
      reason: "single_correct_shoots",
    });
  });

  it("locks hidden choices, maps cues onto PaDi Shooter 89 800x600 goal coordinates, and honors low-data mode", () => {
    let round = createPenaltyRound({
      matchId: "pc-1",
      round: 1,
      shooterId: "u1",
      keeperId: "u2",
    });
    round = lockPenaltyChoice(round, "u1", 0); // top-left
    round = lockPenaltyChoice(round, "u2", 8); // bottom-right

    const full = resolvePenaltyRound(round, {
      seqStart: 1,
      occurredAtMs: 5_000,
      lowDataMode: false,
    });
    expect(full.nextState.outcome).toBe("goal");
    expect(full.events.map((e) => e.type)).toEqual([
      "penalty.choices_locked",
      "goal.scored",
    ]);
    expect(full.rendererCue.stage).toEqual(PADI_SHOOTER_89_STAGE);
    expect(full.rendererCue.ballTo).toEqual(padiZoneCenter(0));
    // All ball targets strictly remain inside goal bounds
    expect(full.rendererCue.ballTo.x).toBeGreaterThanOrEqual(PADI_SHOOTER_89_STAGE.GOAL.x);
    expect(full.rendererCue.ballTo.x).toBeLessThanOrEqual(
      PADI_SHOOTER_89_STAGE.GOAL.x + PADI_SHOOTER_89_STAGE.GOAL.w
    );
    expect(full.rendererCue.confettiBurst).toBe(true);
    expect(full.rendererCue.netBurstParticles).toBe(22);

    const lowDataCue = toPadiShooterRendererCue(
      { outcome: "goal", shooterZone: 0, keeperZone: 8 },
      true
    );
    expect(lowDataCue.confettiBurst).toBe(false);
    expect(lowDataCue.netBurstParticles).toBe(0);
    expect(lowDataCue.soundCue).toBeNull();
  });
});
