import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  computeRankedPayouts,
  defaultRankedSplits,
  generateDrawSeed,
  sampleIndexRejection,
  selectWinnersSecure,
} from "@/lib/finance/raffle-draw";

describe("raffle draw engine", () => {
  it("commits a sha256 seed before reveal", () => {
    const { seed, commit } = generateDrawSeed();
    expect(commit).toBe(createHash("sha256").update(seed).digest("hex"));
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
      winnerCount: 3,
      tickets,
    });
    const users = winners.map((w) => w.user_id);
    expect(new Set(users).size).toBe(users.length);
    expect(winners.length).toBe(3);
  });

  it("is deterministic for the same seed", () => {
    const tickets = [
      { id: "a", user_id: "1" },
      { id: "b", user_id: "2" },
      { id: "c", user_id: "3" },
      { id: "d", user_id: "4" },
    ];
    const first = selectWinnersSecure({
      seed: "abc",
      winnerCount: 2,
      tickets,
    });
    const second = selectWinnersSecure({
      seed: "abc",
      winnerCount: 2,
      tickets,
    });
    expect(first).toEqual(second);
  });

  it("rejection sampling stays in range and avoids modulo bias path", () => {
    for (let i = 0; i < 50; i += 1) {
      const idx = sampleIndexRejection("seed", i, 7);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(7);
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

  it("rejects ranked splits that do not sum to 100", () => {
    expect(() =>
      computeRankedPayouts(100, "ranked", 2, [60, 30])
    ).toThrow(/sum to exactly 100/);
  });
});
