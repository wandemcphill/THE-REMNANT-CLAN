import { describe, expect, it } from "vitest";
import {
  computeAntiBoostWeight,
  computeMultiplayerPairwiseUpdates,
  DEFAULT_GLICKO_RD,
  DEFAULT_GLICKO_RATING,
  DEFAULT_GLICKO_VOLATILITY,
  updateGlicko2Rating,
} from "@/lib/progression/glicko2";

describe("Glicko-2 progression math", () => {
  it("increases winner rating and decreases loser rating in head-to-head play while shrinking RD", () => {
    const baseline = {
      rating: DEFAULT_GLICKO_RATING,
      rd: DEFAULT_GLICKO_RD,
      volatility: DEFAULT_GLICKO_VOLATILITY,
    };

    const winnerNext = updateGlicko2Rating(baseline, [
      { opponentRating: 1500, opponentRd: 200, score: 1, weight: 1 },
    ]);
    const loserNext = updateGlicko2Rating(baseline, [
      { opponentRating: 1500, opponentRd: 200, score: 0, weight: 1 },
    ]);

    expect(winnerNext.rating).toBeGreaterThan(1500);
    expect(loserNext.rating).toBeLessThan(1500);
    expect(winnerNext.rd).toBeLessThan(DEFAULT_GLICKO_RD);
    expect(loserNext.rd).toBeLessThan(DEFAULT_GLICKO_RD);
  });

  it("handles 4-player multiplayer standings fairly with 1/(N-1) normalization", () => {
    const base = { rating: 1500, rd: 250, volatility: 0.06 };
    const updates = computeMultiplayerPairwiseUpdates({
      standings: [
        { userId: "p1", placement: 1, snapshot: base },
        { userId: "p2", placement: 2, snapshot: base },
        { userId: "p3", placement: 3, snapshot: base },
        { userId: "p4", placement: 4, snapshot: base },
      ],
    });

    const r1 = updates.get("p1")!.next.rating;
    const r2 = updates.get("p2")!.next.rating;
    const r3 = updates.get("p3")!.next.rating;
    const r4 = updates.get("p4")!.next.rating;

    expect(r1).toBeGreaterThan(r2);
    expect(r2).toBeGreaterThan(r3);
    expect(r3).toBeGreaterThan(r4);
  });

  it("decays rating gains to zero under repeat-opponent boosting", () => {
    expect(computeAntiBoostWeight(0)).toBe(1);
    expect(computeAntiBoostWeight(3)).toBe(0.75);
    expect(computeAntiBoostWeight(6)).toBe(0);
    expect(computeAntiBoostWeight(4, 4)).toBe(1);
    expect(computeAntiBoostWeight(5, 4)).toBe(0.75);

    const base = { rating: 1500, rd: 200, volatility: 0.06 };
    const pairCounts = new Map([["a|b", 8]]);
    const updates = computeMultiplayerPairwiseUpdates({
      standings: [
        { userId: "a", placement: 1, snapshot: base },
        { userId: "b", placement: 2, snapshot: base },
      ],
      pairRecentCounts: pairCounts,
    });

    expect(updates.get("a")!.appliedWeight).toBe(0);
    expect(updates.get("a")!.next.rating).toBe(1500);
    expect(updates.get("b")!.next.rating).toBe(1500);
  });
});
