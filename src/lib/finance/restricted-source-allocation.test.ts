import { describe, expect, it } from "vitest";
import { allocateProportionally } from "./restricted-source-allocation";

describe("restricted-source allocation", () => {
  it("allocates whole coins without losing or creating commission coins", () => {
    expect(allocateProportionally(1, [5, 5, 0])).toEqual([1, 0, 0]);
    expect(allocateProportionally(7, [5, 3, 2])).toEqual([4, 2, 1]);
  });

  it("allocates four-decimal TRC amounts exactly", () => {
    const shares = allocateProportionally(0.0001, [1, 1, 1], 10_000);
    expect(shares).toEqual([0.0001, 0, 0]);
    expect(shares.reduce((sum, amount) => sum + amount, 0)).toBe(0.0001);
  });

  it("keeps restricted payouts inside the winners' actual prize amounts", () => {
    const restricted = allocateProportionally(9, [9]);
    const dailyBonus = allocateProportionally(4, restricted);
    const referral = restricted.map((amount, i) => amount - dailyBonus[i]);
    expect(dailyBonus[0]).toBe(4);
    expect(referral[0]).toBe(5);
    expect(dailyBonus[0] + referral[0]).toBe(9);
  });

  it("rejects invalid totals and weights", () => {
    expect(() => allocateProportionally(-1, [1])).toThrow(/non-negative/);
    expect(() => allocateProportionally(1, [0])).toThrow(/positive weight/);
    expect(() => allocateProportionally(1, [Number.NaN])).toThrow(/finite and non-negative/);
  });
});
