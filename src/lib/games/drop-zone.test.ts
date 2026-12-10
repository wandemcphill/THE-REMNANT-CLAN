import { describe, expect, it } from "vitest";
import {
  awardDropZoneTokens,
  createDropZoneState,
  executeTokenDrop,
} from "@/lib/games/drop-zone";

describe("games/drop-zone", () => {
  it("runs a deterministic 2D coin-pusher simulation gated by quiz tokens", () => {
    let s1 = createDropZoneState({ matchId: "dz-1", playerIds: ["p1", "p2"] });
    let s2 = createDropZoneState({ matchId: "dz-1", playerIds: ["p1", "p2"] });

    expect(() =>
      executeTokenDrop(s1, {
        playerId: "p1",
        laneIndex: 2,
        seqStart: 1,
        occurredAtMs: 100,
      })
    ).toThrow(/no Drop Zone tokens/);

    s1 = awardDropZoneTokens(s1, "p1", "q1", 2);
    s1 = awardDropZoneTokens(s1, "p1", "q1", 2); // idempotent
    s2 = awardDropZoneTokens(s2, "p1", "q1", 2);
    expect(s1.tokensByPlayer.p1).toBe(2);

    const dropA = executeTokenDrop(s1, {
      playerId: "p1",
      laneIndex: 2,
      seqStart: 1,
      occurredAtMs: 1_000,
    });
    const dropB = executeTokenDrop(s2, {
      playerId: "p1",
      laneIndex: 2,
      seqStart: 1,
      occurredAtMs: 1_000,
    });

    // Identical replay on server & spectators
    expect(dropA.nextState).toEqual(dropB.nextState);
    expect(dropA.coinsPushedOff).toBe(dropB.coinsPushedOff);
    expect(dropA.events.map((e) => e.type)).toEqual([
      "drop.token_landed",
      "score.updated",
    ]);

    // Trigger subsequent drops across power sweep phases to push coins off ledge
    let cur = dropA.nextState;
    cur = awardDropZoneTokens(cur, "p1", "q2", 4);
    let totalOff = dropA.coinsPushedOff;
    for (let i = 0; i < 4; i += 1) {
      const res = executeTokenDrop(cur, {
        playerId: "p1",
        laneIndex: 2,
        seqStart: 10 + i * 2,
        occurredAtMs: 2_000 + i * 500,
      });
      cur = res.nextState;
      totalOff += res.coinsPushedOff;
    }
    expect(totalOff).toBeGreaterThan(0);
    expect(cur.scores.p1).toBeGreaterThan(0);
  });
});
