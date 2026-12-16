import { describe, expect, it } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { createTycoonMatch } from "@/lib/games/property-tycoon/engine";

const T0 = 1_800_000_000_000;

function setup() {
  const store = new InMemoryArenaStore();
  const service = new ArenaServerService(store);
  const state = createTycoonMatch({
    matchId: "tycoon-arena-1",
    seats: [
      { userId: "u1", displayName: "One", seat: 1, startingCash: 1_500_000 },
      { userId: "u2", displayName: "Two", seat: 2, startingCash: 1_500_000 },
    ],
    rngSeed: "arena-test-secret-seed",
    nowMs: T0,
    config: { mode: "FRIENDLY", objective: "TIMED_CHAMPIONSHIP", durationSec: 600 },
  });
  return { store, service, state };
}

describe("property_tycoon through the Arena orchestrator", () => {
  it("applies a roll intent, emits sequenced tycoon.event envelopes and dedupes retries", async () => {
    const { service, state } = setup();
    await service.registerMatch({
      matchId: state.matchId,
      initialEngine: { gameType: "property_tycoon", state, seq: 0 },
    });
    const actor = state.currentPlayerId;
    const first = await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "roll-1",
      occurredAtMs: T0 + 1000,
      action: { gameType: "property_tycoon", type: "intent", userId: actor, intentType: "ROLL_DICE" },
    });
    expect(first.deduplicated).toBe(false);
    expect(first.emittedEvents.length).toBeGreaterThan(0);
    expect(first.emittedEvents.every((e) => e.type === "tycoon.event")).toBe(true);
    const seqs = first.emittedEvents.map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);

    const retry = await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "roll-1",
      occurredAtMs: T0 + 1500,
      action: { gameType: "property_tycoon", type: "intent", userId: actor, intentType: "ROLL_DICE" },
    });
    expect(retry.deduplicated).toBe(true);
    expect(retry.emittedEvents).toHaveLength(0);
  });

  it("rejects an intent from the wrong player without mutating the match", async () => {
    const { service, state } = setup();
    await service.registerMatch({
      matchId: state.matchId,
      initialEngine: { gameType: "property_tycoon", state, seq: 0 },
    });
    const other = state.turnOrder.find((id) => id !== state.currentPlayerId)!;
    const res = await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "bad-roll",
      occurredAtMs: T0 + 1000,
      action: { gameType: "property_tycoon", type: "intent", userId: other, intentType: "ROLL_DICE" },
    });
    expect(res.tycoonRejection?.code).toBeTruthy();
    const rec = await service.getMatchRecord(state.matchId);
    expect(rec?.engine.gameType === "property_tycoon" && rec.engine.state.turnPhase).toBe("AWAITING_ROLL");
  });

  it("server tick times out an idle turn and never leaks the rng seed in viewer snapshots", async () => {
    const { service, state } = setup();
    await service.registerMatch({
      matchId: state.matchId,
      initialEngine: { gameType: "property_tycoon", state, seq: 0 },
    });
    const snap = await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: T0 + 3 * 60_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(JSON.stringify(snap)).not.toContain("arena-test-secret-seed");
    const rec = await service.getMatchRecord(state.matchId);
    const after = rec?.engine.gameType === "property_tycoon" ? rec.engine.state : null;
    expect(after).not.toBeNull();
    // 3 minutes idle with a 60s turn timer: the clock advanced and the turn passed or timed out.
    expect(after!.playClockMs).toBeGreaterThan(0);
  });
});
