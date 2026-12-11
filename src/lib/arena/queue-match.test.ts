import { describe, expect, it } from "vitest";
import {
  buildQueuedQuizMatch,
  claimKeepsEveryTicket,
  groupForUser,
  SERVER_QUEUE_RATING,
} from "@/lib/arena/queue-match";

describe("queue matchmaking", () => {
  it("matches two waiting members and leaves a lone member queued", () => {
    const tickets = [
      { userId: "a", rating: SERVER_QUEUE_RATING, mode: "duel_1v1" as const, collectionId: "global", enqueuedAtMs: 1_000 },
      { userId: "b", rating: SERVER_QUEUE_RATING, mode: "duel_1v1" as const, collectionId: "global", enqueuedAtMs: 1_100 },
      { userId: "c", rating: SERVER_QUEUE_RATING, mode: "three_player" as const, collectionId: "global", enqueuedAtMs: 1_200 },
    ];
    expect(groupForUser(tickets, "a", 2_000)?.participantIds.sort()).toEqual(["a", "b"]);
    expect(groupForUser(tickets, "c", 2_000)).toBeNull();
  });

  it("refuses a claim when any ticket timestamp changed", () => {
    const waiting = [
      { userId: "a", enqueuedAtMs: 1_000 },
      { userId: "b", enqueuedAtMs: 1_100 },
    ];
    expect(
      claimKeepsEveryTicket(waiting, [
        { userId: "a", enqueuedAtMs: 1_000 },
        { userId: "b", enqueuedAtMs: 9_999 },
      ])
    ).toBe(false);
    expect(
      claimKeepsEveryTicket(waiting, [
        { userId: "a", enqueuedAtMs: 1_000 },
        { userId: "b", enqueuedAtMs: 1_100 },
      ])
    ).toBe(true);
  });

  it("refuses to build a match without the server RNG salt", () => {
    expect(() =>
      buildQueuedQuizMatch({
        mode: "duel_1v1",
        participantIds: ["a", "b"],
        serverRngSalt: "  ",
        nowMs: 1_000,
        matchId: "11111111-1111-4111-8111-111111111111",
      })
    ).toThrow(/TRC_ARENA_RNG_SALT/);
  });

  it("seeds the quiz from the server salt and the matched members", () => {
    const built = buildQueuedQuizMatch({
      mode: "duel_1v1",
      participantIds: ["a", "b"],
      serverRngSalt: "salt-1",
      nowMs: 5_000,
      matchId: "11111111-1111-4111-8111-111111111111",
    });
    expect(built.initialEngine.gameType).toBe("quiz_arena");
    if (built.initialEngine.gameType !== "quiz_arena") return;
    expect(built.initialEngine.state.participantIds).toEqual(["a", "b"]);
    expect(built.initialEngine.state.questions.length).toBe(5);
    expect(built.initialEvents.length).toBeGreaterThan(0);
  });
});
