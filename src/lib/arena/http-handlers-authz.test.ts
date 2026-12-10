import { describe, expect, it, vi } from "vitest";
import {
  createArenaHttpHandlers,
  type ArenaRequestAuth,
} from "@/lib/arena/http-handlers";
import {
  ArenaServerService,
  InMemoryArenaStore,
} from "@/lib/arena/server-service";

function jsonRequest(body: unknown, url = "http://localhost/api/arena/matches/m-1/actions") {
  return new Request(url, { method: "POST", body: JSON.stringify(body) });
}

describe("arena action authorization (security review regressions)", () => {
  function setup(auth: ArenaRequestAuth) {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const dispatchSpy = vi.spyOn(service, "dispatchCommand");
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => auth,
      serverRngSalt: "test-salt",
      now: () => 1_760_000_005_000,
    });
    return { handlers, dispatchSpy };
  }

  it("rejects a contestant who sets userId to self and playerId to another player", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    const res = await handlers.dispatchAction(
      jsonRequest({
        clientActionId: "c-1",
        action: {
          gameType: "drop_zone",
          type: "drop",
          userId: "u-alpha",
          playerId: "u-beta",
          laneIndex: 0,
        },
      }),
      "m-1"
    );
    expect(res.status).toBe(403);
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("rejects a non-staff contestant sending host-only penalty resolve_round", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    const res = await handlers.dispatchAction(
      jsonRequest({
        clientActionId: "c-2",
        action: { gameType: "penalty_clash", type: "resolve_round", userId: "u-alpha" },
      }),
      "m-1"
    );
    expect(res.status).toBe(403);
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("rejects dice_race actions whose type is not a known engine action (seed bypass)", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    const res = await handlers.dispatchAction(
      jsonRequest({
        clientActionId: "c-3",
        action: {
          gameType: "dice_race",
          type: "anything",
          playerId: "u-alpha",
          seed: "attacker-chosen-seed",
        },
      }),
      "m-1"
    );
    expect(res.status).toBe(400);
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("rejects contestant actions with no actor identifier", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    const res = await handlers.dispatchAction(
      jsonRequest({
        clientActionId: "c-4",
        action: { gameType: "drop_zone", type: "drop", laneIndex: 0 },
      }),
      "m-1"
    );
    expect(res.status).toBe(400);
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("lets a staff user perform host-only resolve_round", async () => {
    const { handlers } = setup({ userId: "staff-1", isStaff: true });
    const res = await handlers.dispatchAction(
      jsonRequest({
        clientActionId: "c-5",
        action: { gameType: "penalty_clash", type: "resolve_round" },
      }),
      "m-missing"
    );
    // Authorized, so the failure (no such match) comes from the service, not the authz gate.
    expect(res.status).toBe(404);
  });

  it("downgrades ?role=contestant to spectator for a user who is not a participant", async () => {
    const captured: string[] = [];
    const service = {
      getMatchRecord: vi.fn(async () => ({
        matchId: "m-1",
        gameType: "quiz_arena",
        status: "live",
        broadcastDelayMs: 0,
        engine: {
          gameType: "quiz_arena",
          state: { participantIds: ["u-alpha", "u-beta"], eliminatedUserIds: [] },
        },
        events: [],
        processedActions: {},
      })),
      getViewerSnapshot: vi.fn(async (input: { viewerRole: string }) => { captured.push(input.viewerRole); return { ok: true }; }),
    };
    const handlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "u-spy", isStaff: false }),
      now: () => 1_760_000_005_000,
    });
    const res = await handlers.getSnapshot(
      new Request("http://localhost/api/arena/matches/m-1/snapshot?role=contestant"),
      "m-1"
    );
    expect(res.status).toBe(200);
    expect(captured[0]).toBe("spectator");
  });

  it("keeps ?role=contestant for a listed participant", async () => {
    const captured: string[] = [];
    const service = {
      getMatchRecord: vi.fn(async () => ({
        matchId: "m-1",
        gameType: "dice_race",
        status: "live",
        broadcastDelayMs: 0,
        engine: {
          gameType: "dice_race",
          state: { playerIds: ["u-alpha", "u-beta"] },
          seq: 1,
        },
        events: [],
        processedActions: {},
      })),
      getViewerSnapshot: vi.fn(async (input: { viewerRole: string }) => { captured.push(input.viewerRole); return { ok: true }; }),
    };
    const handlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "u-alpha", isStaff: false }),
      now: () => 1_760_000_005_000,
    });
    await handlers.getSnapshot(
      new Request("http://localhost/api/arena/matches/m-1/snapshot?role=contestant"),
      "m-1"
    );
    expect(captured[0]).toBe("contestant");
  });
});
