import { describe, expect, it } from "vitest";
import {
  createRollAndDropState,
  executeHybridDrop,
  executeHybridRoll,
  mapRollToDropOpportunities,
  unlockHybridRollFromQuiz,
} from "@/lib/games/roll-and-drop";

describe("games/roll-and-drop", () => {
  it("maps dice outcomes to drop opportunities & bonus multipliers and executes the two-phase hybrid turn", () => {
    expect(mapRollToDropOpportunities(2)).toEqual({
      die: 2,
      dropCount: 1,
      multiplier: 1,
    });
    expect(mapRollToDropOpportunities(5)).toEqual({
      die: 5,
      dropCount: 2,
      multiplier: 1,
    });
    expect(mapRollToDropOpportunities(6)).toEqual({
      die: 6,
      dropCount: 3,
      multiplier: 2,
    });

    let state = createRollAndDropState({
      matchId: "rd-1",
      playerIds: ["p1", "p2"],
    });
    state = unlockHybridRollFromQuiz(state, "p1", "q1");

    const rolled = executeHybridRoll(state, {
      playerId: "p1",
      seed: "hybrid-seed-1",
      seqStart: 1,
      occurredAtMs: 1_000,
    });
    state = rolled.nextState;
    expect(state.phase).toBe("awaiting_drops");
    expect(state.pendingDropsRemaining).toBe(rolled.mapping.dropCount);
    expect(rolled.events[0].gameType).toBe("roll_and_drop");

    // Wrong player cannot steal drops
    expect(() =>
      executeHybridDrop(state, {
        playerId: "p2",
        laneIndex: 2,
        seqStart: 2,
        occurredAtMs: 1_200,
      })
    ).toThrow(/active roller/);

    // Complete all unlocked drops -> hands turn to p2
    let seq = 2;
    while (state.phase === "awaiting_drops") {
      const dropped = executeHybridDrop(state, {
        playerId: "p1",
        laneIndex: 2,
        seqStart: seq,
        occurredAtMs: 1_500 + seq * 100,
      });
      seq += dropped.events.length;
      state = dropped.nextState;
    }

    expect(state.phase).toBe("awaiting_roll");
    expect(state.activePlayerId).toBe("p2");
    expect(state.pendingDropsRemaining).toBe(0);
  });
});
