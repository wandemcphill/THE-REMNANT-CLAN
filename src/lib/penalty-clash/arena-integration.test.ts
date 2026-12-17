import { describe, expect, it, vi } from "vitest";
import { DEFAULT_USER_ROSTER } from "@/games/trc-penalty-clash/fixtures/demoFixtures";
import { createArenaHttpHandlers } from "@/lib/arena/http-handlers";
import { ArenaServerService, InMemoryArenaStore, type ArenaMatchRecord } from "@/lib/arena/server-service";
import { buildAiRoster } from "./ai";
import { buildShootoutStartedEvent, initialShootoutEngine } from "./arena-engine";
import { createShootoutState, type ShootoutState } from "./shootout";

vi.mock("@/lib/progression/progression-service", () => ({
  recordVerifiedMatchOutcome: vi.fn(async () => undefined),
}));

const T0 = 1_800_000_000_000;

function humanState(matchId: string, over: Partial<Parameters<typeof createShootoutState>[0]> = {}): ShootoutState {
  return createShootoutState({
    matchId,
    mode: "friend_room",
    ranked: true,
    seed: 4,
    home: { userId: "u1", ai: null, displayName: "One", roster: { ...DEFAULT_USER_ROSTER, teamName: "ONE" } },
    away: { userId: "u2", ai: null, displayName: "Two", roster: { ...DEFAULT_USER_ROSTER, teamId: "t2", teamName: "TWO" } },
    environment: { timeOfDay: "day", season: "summer" },
    ballSkin: "classic_white",
    firstSeat: "home",
    nowMs: T0,
    ...over,
  });
}

async function setup(state: ShootoutState, hooks?: ConstructorParameters<typeof ArenaServerService>[2]) {
  const store = new InMemoryArenaStore();
  const service = new ArenaServerService(store, null, hooks);
  await service.registerMatch({
    matchId: state.matchId,
    status: "live",
    broadcastDelayMs: 0,
    initialEngine: initialShootoutEngine(state),
    initialEvents: [buildShootoutStartedEvent({ state, occurredAtMs: T0 })],
  });
  return { service, store };
}

let n = 0;
const act = (
  service: ArenaServerService,
  matchId: string,
  userId: string,
  zone: number,
  at: number,
) =>
  service.dispatchCommand({
    matchId,
    clientActionId: `a-${++n}`,
    occurredAtMs: at,
    action: { gameType: "penalty_clash", type: "lock_choice", userId, zone: zone as never },
  });

describe("Penalty Clash shootout inside the unified Arena", () => {
  it("runs a full match through the Arena coordinator with ordered, idempotent events", async () => {
    const { service } = await setup(humanState("pc-full"));
    let t = T0 + 1000;
    // Home always shoots zone 0, away always dives 8 => 5 goals vs away's shots saved on 3
    for (let i = 0; i < 6; i += 1) {
      await act(service, "pc-full", "u1", 0, t++);
      await act(service, "pc-full", "u2", 8, t++);
      const rec = await service.getMatchRecord("pc-full");
      if (rec?.status === "completed") break;
      await act(service, "pc-full", "u2", 3, t++);
      await act(service, "pc-full", "u1", 3, t++);
      if ((await service.getMatchRecord("pc-full"))?.status === "completed") break;
    }
    const rec = (await service.getMatchRecord("pc-full")) as ArenaMatchRecord;
    expect(rec.status).toBe("completed");
    const seqs = rec.events.map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);
    expect(rec.events.filter((e) => e.type === "winner.confirmed")).toHaveLength(1);
    expect(rec.events.some((e) => e.type === "goal.scored")).toBe(true);
    expect(rec.events.some((e) => e.type === "shot.saved")).toBe(true);
  });

  it("deduplicates a replayed clientActionId and rejects stale double-locks", async () => {
    const { service } = await setup(humanState("pc-dup"));
    const first = await service.dispatchCommand({
      matchId: "pc-dup",
      clientActionId: "same",
      occurredAtMs: T0 + 10,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 1 as never },
    });
    const again = await service.dispatchCommand({
      matchId: "pc-dup",
      clientActionId: "same",
      occurredAtMs: T0 + 11,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 1 as never },
    });
    expect(first.deduplicated).toBe(false);
    expect(again.deduplicated).toBe(true);
    await expect(act(service, "pc-dup", "u1", 2, T0 + 12)).rejects.toThrow(/already locked/i);
    await expect(act(service, "pc-dup", "stranger", 2, T0 + 13)).rejects.toThrow(/not a participant/i);
  });

  it("never leaks hidden picks in snapshots or event payloads", async () => {
    const { service } = await setup(humanState("pc-priv"));
    await act(service, "pc-priv", "u1", 6, T0 + 20);
    const asOpponent = await service.getViewerSnapshot({
      matchId: "pc-priv",
      nowMs: T0 + 21,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u2",
    });
    const asSpectator = await service.getViewerSnapshot({
      matchId: "pc-priv",
      nowMs: T0 + 21,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    const asSelf = await service.getViewerSnapshot({
      matchId: "pc-priv",
      nowMs: T0 + 21,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u1",
    });
    expect(asSelf.snapshot.penaltyShootout?.current?.myZone).toBe(6);
    expect(asOpponent.snapshot.penaltyShootout?.current?.myZone).toBeNull();
    expect(asSpectator.snapshot.penaltyShootout?.current?.myZone).toBeNull();
    expect(asOpponent.snapshot.penaltyShootout?.current?.shooterLocked).toBe(true);
    for (const view of [asOpponent, asSpectator]) {
      const json = JSON.stringify(view);
      expect(json).not.toContain('"pending"');
      expect(json).not.toContain('"seed"');
      for (const evt of view.deltaEvents) {
        expect(JSON.stringify(evt.payload)).not.toMatch(/Zone/);
      }
    }
  });

  it("closes an overdue attempt server-side with auto-selected picks and lets the match continue", async () => {
    const state = humanState("pc-timeout");
    const { service } = await setup(state);
    const late = T0 + state.rules.lockTimeoutMs + 5_000;
    const snap = await service.getViewerSnapshot({
      matchId: "pc-timeout",
      nowMs: late,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u2",
    });
    expect(snap.snapshot.penaltyShootout?.attempts.length).toBeGreaterThanOrEqual(1);
    expect(snap.snapshot.penaltyShootout?.attempts[0].autoSelected).toBe(true);
    // a second poll at the same time is idempotent: no extra attempts are fabricated
    const snap2 = await service.getViewerSnapshot({
      matchId: "pc-timeout",
      nowMs: late,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u2",
    });
    expect(snap2.snapshot.penaltyShootout?.attempts.length).toBe(snap.snapshot.penaltyShootout?.attempts.length);
  });

  it("fires the completion hook once and only rates decided human-vs-human ranked matches", async () => {
    const { recordVerifiedMatchOutcome } = await import("@/lib/progression/progression-service");
    vi.mocked(recordVerifiedMatchOutcome).mockClear();
    const onMatchCompleted = vi.fn(async () => undefined);

    // Forfeit => completed but NOT rated
    const forfeitState = humanState("pc-forfeit");
    const a = await setup(forfeitState, { onMatchCompleted });
    await a.service.dispatchCommand({
      matchId: "pc-forfeit",
      clientActionId: "ff",
      occurredAtMs: T0 + 5,
      action: { gameType: "penalty_clash", type: "forfeit", userId: "u2" },
    });
    expect(onMatchCompleted).toHaveBeenCalledTimes(1);
    expect(recordVerifiedMatchOutcome).not.toHaveBeenCalled();

    // Computer opponent => never rated even when ranked flag is mistakenly true
    const ai = createShootoutState({
      matchId: "pc-ai",
      mode: "computer",
      ranked: true,
      seed: 9,
      home: { userId: "u1", ai: null, displayName: "One", roster: DEFAULT_USER_ROSTER },
      away: { userId: null, ai: "easy", displayName: "CPU", roster: buildAiRoster({ difficulty: "easy", shooterCount: 3, seed: 9 }) },
      environment: { timeOfDay: "night", season: "winter" },
      ballSkin: "classic_white",
      firstSeat: "home",
      nowMs: T0,
    });
    const b = await setup(ai, { onMatchCompleted });
    await b.service.dispatchCommand({
      matchId: "pc-ai",
      clientActionId: "ff-ai",
      occurredAtMs: T0 + 5,
      action: { gameType: "penalty_clash", type: "forfeit", userId: "u1" },
    });
    expect(recordVerifiedMatchOutcome).not.toHaveBeenCalled();

    // Decided ranked human match => rated exactly once
    const rated = humanState("pc-rated", { rules: { penaltiesPerTeam: 1, earlyClinch: false } });
    const c = await setup(rated, { onMatchCompleted });
    await act(c.service, "pc-rated", "u1", 0, T0 + 10);
    await act(c.service, "pc-rated", "u2", 8, T0 + 11);
    await act(c.service, "pc-rated", "u2", 3, T0 + 12);
    await act(c.service, "pc-rated", "u1", 3, T0 + 13);
    expect((await c.service.getMatchRecord("pc-rated"))?.status).toBe("completed");
    expect(recordVerifiedMatchOutcome).toHaveBeenCalledTimes(1);
    const call = vi.mocked(recordVerifiedMatchOutcome).mock.calls[0][0] as { gameType: string; isRanked: boolean };
    expect(call).toMatchObject({ gameType: "penalty_clash", isRanked: true });
  });

  it("http layer: staff cannot lock a hidden pick on behalf of a participant", async () => {
    const state = humanState("pc-http");
    const { service } = await setup(state);
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: "staff-1", isStaff: true }),
      now: () => T0 + 50,
    });
    const res = await handlers.dispatchAction(
      new Request("http://x/api/arena/matches/pc-http/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "staff-try",
          action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 4 },
        }),
      }),
      "pc-http",
    );
    expect(res.status).toBe(403);
    const rec = await service.getMatchRecord("pc-http");
    expect(rec?.events.some((e) => e.type === "penalty.choice_locked")).toBe(false);
  });
});
