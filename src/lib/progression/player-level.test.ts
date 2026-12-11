import { describe, expect, it } from "vitest";
import { computeCrossGamePlayerLevel } from "@/lib/progression/player-level";

describe("Cross-game TRC Player Level (0 to 70)", () => {
  it("keeps new or unranked accounts at provisional Level 0 until 3 verified matches", () => {
    const level0 = computeCrossGamePlayerLevel([
      { gameType: "chase", rating: 1650, rd: 280, matchesCompleted: 2, distinctOpponents: 2 },
    ]);
    expect(level0.level).toBe(0);
    expect(level0.isProvisional).toBe(true);

    const level1Plus = computeCrossGamePlayerLevel([
      { gameType: "chase", rating: 1550, rd: 220, matchesCompleted: 3, distinctOpponents: 3 },
    ]);
    expect(level1Plus.level).toBeGreaterThanOrEqual(1);
    expect(level1Plus.isProvisional).toBe(false);
  });

  it("caps single-game players at Level 52 so Level 70 requires multi-game mastery and opponent diversity", () => {
    const singleGameExpert = computeCrossGamePlayerLevel([
      { gameType: "chase", rating: 2350, rd: 45, matchesCompleted: 120, distinctOpponents: 30 },
    ]);
    expect(singleGameExpert.level).toBeLessThanOrEqual(52);
    expect(singleGameExpert.appliedBreadthCap).toBe(true);

    const multiGameMaster = computeCrossGamePlayerLevel([
      { gameType: "chase", rating: 2250, rd: 50, matchesCompleted: 45, distinctOpponents: 20 },
      { gameType: "quiz_arena", rating: 2200, rd: 55, matchesCompleted: 35, distinctOpponents: 18 },
      { gameType: "penalty_clash", rating: 2150, rd: 60, matchesCompleted: 25, distinctOpponents: 12 },
    ]);
    expect(multiGameMaster.level).toBeGreaterThan(52);
    expect(multiGameMaster.level).toBeLessThanOrEqual(70);
  });

  it("never rewards trivial low-confidence farming against 1 opponent", () => {
    const farmer = computeCrossGamePlayerLevel([
      { gameType: "chase", rating: 1800, rd: 290, matchesCompleted: 5, distinctOpponents: 1 },
    ]);
    const diversePlayer = computeCrossGamePlayerLevel([
      { gameType: "chase", rating: 1800, rd: 90, matchesCompleted: 20, distinctOpponents: 12 },
    ]);
    expect(diversePlayer.level).toBeGreaterThan(farmer.level);
  });
});
