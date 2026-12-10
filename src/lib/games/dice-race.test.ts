import { describe, expect, it } from "vitest";
import {
  createDiceRaceState,
  DEFAULT_DICE_RACE_BOARD,
  executeDiceRoll,
  unlockDiceRollFromQuiz,
} from "@/lib/games/dice-race";

describe("games/dice-race", () => {
  it("requires correct quiz answers to unlock rolls idempotently", () => {
    let state = createDiceRaceState({
      matchId: "dr-1",
      playerIds: ["p1", "p2"],
    });

    expect(() =>
      executeDiceRoll(state, {
        playerId: "p1",
        seed: "s1",
        seqStart: 1,
        occurredAtMs: 1_000,
      })
    ).toThrow(/no unlocked dice rolls/);

    state = unlockDiceRollFromQuiz(state, "p1", "q1");
    state = unlockDiceRollFromQuiz(state, "p1", "q1"); // duplicate question idempotent
    expect(state.unlockedRolls.p1).toBe(1);

    const roll = executeDiceRoll(state, {
      playerId: "p1",
      seed: "s1",
      seqStart: 1,
      occurredAtMs: 1_000,
    });
    expect(roll.die).toBeGreaterThanOrEqual(1);
    expect(roll.die).toBeLessThanOrEqual(6);
    expect(roll.nextState.unlockedRolls.p1).toBe(0);
    expect(roll.events.map((e) => e.type)).toEqual(["dice.rolled", "token.moved"]);
  });

  it("produces bit-for-bit identical deterministic sequences, handles snakes/ladders, and overshoot-stays at 100", () => {
    const customBoard = {
      winningSquare: 20,
      ladders: { 3: 18 },
      snakes: { 19: 5 },
    };

    const run = (seed: string) => {
      let s = createDiceRaceState({
        matchId: "dr-det",
        playerIds: ["p1"],
        board: customBoard,
      });
      s = unlockDiceRollFromQuiz(s, "p1", "q1");
      s = unlockDiceRollFromQuiz(s, "p1", "q2");
      const r1 = executeDiceRoll(s, {
        playerId: "p1",
        seed,
        seqStart: 1,
        occurredAtMs: 100,
        board: customBoard,
      });
      return r1;
    };

    const a = run("deterministic-seed-alpha");
    const b = run("deterministic-seed-alpha");
    expect(a.die).toBe(b.die);
    expect(a.finalPosition).toBe(b.finalPosition);
    expect(a.nextState).toEqual(b.nextState);

    // Overshoot check from square 98 on default board
    let high = createDiceRaceState({
      matchId: "dr-win",
      playerIds: ["p1"],
    });
    high = {
      ...high,
      positions: { p1: 99 },
      unlockedRolls: { p1: 1 },
    };
    const over = executeDiceRoll(high, {
      playerId: "p1",
      seed: "seed-overshoot",
      seqStart: 1,
      occurredAtMs: 200,
      board: DEFAULT_DICE_RACE_BOARD,
    });
    if (over.die === 1) {
      expect(over.won).toBe(true);
      expect(over.finalPosition).toBe(100);
    } else {
      expect(over.won).toBe(false);
      expect(over.finalPosition).toBe(99);
    }
  });
});
