import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { generateDrawSeed, selectWinnersSecure } from "@/lib/finance/raffle-draw";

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
});
