import { describe, expect, it } from "vitest";
import {
  canSendReaction,
  enqueueFloatingReaction,
  MAX_FLOATING_REACTIONS,
  pruneExpiredReactions,
  QUICK_REACTION_EMOJIS,
} from "./reactions";

describe("floating table reactions", () => {
  it("provides labeled quick reaction options", () => {
    expect(QUICK_REACTION_EMOJIS.length).toBeGreaterThanOrEqual(6);
    for (const opt of QUICK_REACTION_EMOJIS) {
      expect(opt.emoji.length).toBeGreaterThan(0);
      expect(opt.label.length).toBeGreaterThan(0);
    }
  });

  it("spreads rapid reactions across lanes and caps max active particles", () => {
    let queue = [] as ReturnType<typeof enqueueFloatingReaction>["nextQueue"];
    const now = 10_000;

    for (let i = 0; i < MAX_FLOATING_REACTIONS + 5; i++) {
      const res = enqueueFloatingReaction(
        queue,
        { emoji: "🔥", senderName: `Player ${i}`, senderRole: "player" },
        now + i * 50,
        () => 0.5,
      );
      queue = res.nextQueue;
    }

    expect(queue).toHaveLength(MAX_FLOATING_REACTIONS);
    expect(new Set(queue.slice(-4).map((q) => q.lanePercent)).size).toBeGreaterThanOrEqual(3);
  });

  it("prunes expired reactions and enforces cooldown", () => {
    const { nextQueue } = enqueueFloatingReaction(
      [],
      { emoji: "👏", senderName: "Adebayo K.", senderRole: "player" },
      1000,
      () => 0,
    );
    const item = nextQueue[0];
    expect(pruneExpiredReactions(nextQueue, item.expiresAt - 1)).toHaveLength(1);
    expect(pruneExpiredReactions(nextQueue, item.expiresAt)).toHaveLength(0);

    expect(canSendReaction(0, 1000)).toBe(true);
    expect(canSendReaction(1000, 1200, 350)).toBe(false);
    expect(canSendReaction(1000, 1350, 350)).toBe(true);
  });
});
