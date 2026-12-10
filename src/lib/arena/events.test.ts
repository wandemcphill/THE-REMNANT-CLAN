import { describe, expect, it } from "vitest";
import { createArenaEvent, dedupeAndOrderEvents } from "@/lib/arena/events";

describe("arena/events", () => {
  it("creates monotonically sequenced envelopes with visibility delay", () => {
    const evt = createArenaEvent({
      matchId: "m-1",
      tournamentId: "t-1",
      gameType: "quiz_arena",
      type: "question.presented",
      seq: 3,
      occurredAtMs: 1_000,
      broadcastDelayMs: 5_000,
      idempotencyKey: "m-1:q3",
      payload: { questionId: "q3" },
      visualHints: { animationPreset: "slide-in", soundCue: "chime" },
    });

    expect(evt.eventId).toMatch(/^evt_[0-9a-f]{24}$/);
    expect(evt.visibleAtMs).toBe(6_000);
    expect(evt.visibility).toBe("public");
    expect(evt.visualHints?.soundCue).toBe("chime");
  });

  it("deduplicates eventId/idempotencyKey/seq and detects reconnect sequence gaps", () => {
    const e1 = createArenaEvent({
      matchId: "m-1",
      gameType: "dice_race",
      type: "match.started",
      seq: 1,
      occurredAtMs: 100,
      idempotencyKey: "k1",
      payload: {},
    });
    const e1DupIdem = createArenaEvent({
      eventId: "custom-dup",
      matchId: "m-1",
      gameType: "dice_race",
      type: "match.started",
      seq: 2,
      occurredAtMs: 101,
      idempotencyKey: "k1",
      payload: {},
    });
    const e4 = createArenaEvent({
      matchId: "m-1",
      gameType: "dice_race",
      type: "dice.rolled",
      seq: 4,
      occurredAtMs: 400,
      idempotencyKey: "k4",
      payload: { die: 6 },
    });

    const out = dedupeAndOrderEvents([e4, e1, e1DupIdem], 0);
    expect(out.events.map((e) => e.seq)).toEqual([1, 4]);
    expect(out.duplicateCount).toBe(1);
    expect(out.missingSeqRanges).toEqual([{ fromSeq: 2, toSeq: 3 }]);
    expect(out.highestSeq).toBe(4);
  });

  it("rejects invalid sequence numbers or empty matchId", () => {
    expect(() =>
      createArenaEvent({
        matchId: "",
        gameType: "quiz_arena",
        type: "match.started",
        seq: 1,
        occurredAtMs: 0,
        idempotencyKey: "k",
        payload: {},
      })
    ).toThrow(/matchId/);
    expect(() =>
      createArenaEvent({
        matchId: "m-1",
        gameType: "quiz_arena",
        type: "match.started",
        seq: 0,
        occurredAtMs: 0,
        idempotencyKey: "k",
        payload: {},
      })
    ).toThrow(/seq/);
  });
});
