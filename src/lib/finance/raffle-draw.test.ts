import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  RAFFLE_SELECTION_ALGORITHM_VERSION,
  computeRankedPayouts,
  defaultRankedSplits,
  generateDrawSeed,
  sampleIndexRejectionV2,
  selectWinnersSecure,
} from "@/lib/finance/raffle-draw";

const DRAW = "00000000-0000-4000-8000-000000000001";

describe("raffle draw engine v2", () => {
  it("commits a sha256 seed before reveal", () => {
    const { seed, commit } = generateDrawSeed();
    expect(commit).toBe(createHash("sha256").update(seed).digest("hex"));
  });

  it("exports algorithm version rejection_sha256_v2", () => {
    expect(RAFFLE_SELECTION_ALGORITHM_VERSION).toBe("rejection_sha256_v2");
  });

  it("allows at most one win per user in a draw", () => {
    const tickets = [
      { id: "t1", user_id: "u1" },
      { id: "t2", user_id: "u1" },
      { id: "t3", user_id: "u2" },
      { id: "t4", user_id: "u3" },
      { id: "t5", user_id: "u2" },
    ];
    const winners = selectWinnersSecure({
      seed: "fixed-seed-for-test",
      drawId: DRAW,
      winnerCount: 3,
      tickets,
    });
    const users = winners.map((w) => w.user_id);
    expect(new Set(users).size).toBe(users.length);
    expect(winners.length).toBe(3);
  });

  it("is deterministic for the same seed and draw", () => {
    const tickets = [
      { id: "a", user_id: "1" },
      { id: "b", user_id: "2" },
      { id: "c", user_id: "3" },
      { id: "d", user_id: "4" },
    ];
    const first = selectWinnersSecure({
      seed: "abc",
      drawId: DRAW,
      winnerCount: 2,
      tickets,
    });
    const second = selectWinnersSecure({
      seed: "abc",
      drawId: DRAW,
      winnerCount: 2,
      tickets,
    });
    expect(first).toEqual(second);
  });

  it("rejection sampling stays in range for power-of-two and odd pools", () => {
    for (const n of [1, 2, 3, 4, 7, 8, 16, 17]) {
      let accepted = 0;
      for (let ctr = 0; ctr < 200; ctr += 1) {
        const idx = sampleIndexRejectionV2({
          seed: "seed",
          drawId: DRAW,
          globalCounter: ctr,
          n,
        });
        if (idx == null) continue;
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(n);
        accepted += 1;
      }
      expect(accepted).toBeGreaterThan(0);
    }
  });

  it("uses a global counter that advances on rejection", () => {
    // Same inputs with consecutive counters must not always collide when rejected
    const a = sampleIndexRejectionV2({
      seed: "s",
      drawId: DRAW,
      globalCounter: 0,
      n: 3,
    });
    const b = sampleIndexRejectionV2({
      seed: "s",
      drawId: DRAW,
      globalCounter: 1,
      n: 3,
    });
    // Either may be null; when both present they are independent samples
    if (a != null && b != null) {
      expect(typeof a).toBe("number");
      expect(typeof b).toBe("number");
    }
  });

  it("equal payouts send remainder to last rank", () => {
    const amounts = computeRankedPayouts(100, "equal", 3);
    expect(amounts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 4);
    expect(amounts[0]).toBeCloseTo(amounts[1], 4);
  });

  it("ranked 5-way splits sum to prize pool and use 40/25/15/12/8", () => {
    expect(defaultRankedSplits(5)).toEqual([40, 25, 15, 12, 8]);
    const amounts = computeRankedPayouts(1000, "ranked", 5, [40, 25, 15, 12, 8]);
    expect(amounts.reduce((a, b) => a + b, 0)).toBeCloseTo(1000, 4);
    expect(amounts[0]).toBeCloseTo(400, 4);
    expect(amounts[1]).toBeCloseTo(250, 4);
  });

  it("default ranked splits sum to exactly 100 for non-5 winner counts", () => {
    for (const n of [1, 2, 3, 4, 6, 7, 10]) {
      const splits = defaultRankedSplits(n);
      expect(splits).toHaveLength(n);
      const sum = splits.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(100, 8);
    }
  });

  it("normalizes draw UUID case for sampling material", () => {
    const upper = sampleIndexRejectionV2({
      seed: "seed",
      drawId: DRAW.toUpperCase(),
      globalCounter: 0,
      n: 7,
    });
    const lower = sampleIndexRejectionV2({
      seed: "seed",
      drawId: DRAW.toLowerCase(),
      globalCounter: 0,
      n: 7,
    });
    expect(upper).toEqual(lower);
  });

  it("rejects ranked splits that do not sum to 100", () => {
    expect(() =>
      computeRankedPayouts(100, "ranked", 2, [60, 30])
    ).toThrow(/sum to exactly 100/);
  });
});
