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
    // Conflicting actor fields are rejected before the caller-authorisation check.
    expect(res.status).toBe(400);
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
it("rejects a non-string playerId alongside userId=self (actor smuggling)", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    const res = await handlers.dispatchAction(
      jsonRequest({
        clientActionId: "c-6",
        action: { gameType: "dice_race", type: "roll", userId: "u-alpha", playerId: ["u-beta"] },
      }),
      "m-1"
    );
    expect(res.status).toBe(400);
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("returns 400 (not 500) for prototype-key gameType values", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    for (const gameType of ["constructor", "toString", "__proto__"]) {
      const res = await handlers.dispatchAction(
        jsonRequest({ clientActionId: "c-7", action: { gameType, type: "roll", playerId: "u-alpha" } }),
        "m-1"
      );
      expect(res.status).toBe(400);
    }
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-object action", async () => {
    const { handlers } = setup({ userId: "u-alpha", isStaff: false });
    const res = await handlers.dispatchAction(
      jsonRequest({ clientActionId: "c-8", action: "roll" }),
      "m-1"
    );
    expect(res.status).toBe(400);
  });

  it("keeps ?role=contestant for a drop_zone participant (scores keys)", async () => {
    const captured: string[] = [];
    const service = {
      getMatchRecord: vi.fn(async () => ({
        matchId: "m-1",
        gameType: "drop_zone",
        status: "live",
        broadcastDelayMs: 0,
        engine: {
          gameType: "drop_zone",
          state: {
            mode: "public",
            seats: [
              { playerId: "u-alpha", isComputer: false },
              { playerId: "u-beta", isComputer: false },
            ],
          },
          seq: 1,
        },
        events: [],
        processedActions: {},
      })),
      getViewerSnapshot: vi.fn(async (input: { viewerRole: string }) => {
        captured.push(input.viewerRole);
        return { ok: true };
      }),
    };
    const handlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "u-beta", isStaff: false }),
      now: () => 1_760_000_005_000,
    });
    await handlers.getSnapshot(
      new Request("http://localhost/api/arena/matches/m-1/snapshot?role=contestant"),
      "m-1"
    );
    expect(captured[0]).toBe("contestant");
  });

  it("downgrades a staff participant from ?role=host to contestant so staff cannot peek at answers", async () => {
    const captured: string[] = [];
    const service = {
      getMatchRecord: vi.fn(async () => ({
        matchId: "m-1",
        gameType: "quiz_arena",
        status: "live",
        broadcastDelayMs: 0,
        engine: {
          gameType: "quiz_arena",
          state: { participantIds: ["staff-player", "u-beta"], eliminatedUserIds: [] },
        },
        events: [],
        processedActions: {},
      })),
      getViewerSnapshot: vi.fn(async (input: { viewerRole: string }) => {
        captured.push(input.viewerRole);
        return { snapshot: { status: "live" }, deltaEvents: [], highestSeq: 1 };
      }),
    };
    const handlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "staff-player", isStaff: true }),
      now: () => 1_760_000_005_000,
    });
    const res = await handlers.getSnapshot(
      new Request("http://localhost/api/arena/matches/m-1/snapshot?role=host"),
      "m-1"
    );
    expect(res.status).toBe(200);
    expect(captured[0]).toBe("contestant");
    const body = (await res.json()) as {
      resolvedViewerRole?: string;
      isParticipant?: boolean;
    };
    expect(body.resolvedViewerRole).toBe("contestant");
    expect(body.isParticipant).toBe(true);
  });

  it("blocks non-participants from quiz_arena force_timeout while allowing participants", async () => {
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
      dispatchCommand: vi.fn(async () => ({
        deduplicated: false,
        highestSeq: 2,
        status: "live",
        emittedEvents: [],
      })),
    };

    const outsiderHandlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "u-outsider", isStaff: false }),
      serverRngSalt: "test-salt",
    });
    const denied = await outsiderHandlers.dispatchAction(
      jsonRequest({
        clientActionId: "ft-1",
        action: { gameType: "quiz_arena", type: "force_timeout", userId: "u-outsider" },
      }),
      "m-1"
    );
    expect(denied.status).toBe(403);
    expect(service.dispatchCommand).not.toHaveBeenCalled();

    const playerHandlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "u-alpha", isStaff: false }),
      serverRngSalt: "test-salt",
    });
    const allowed = await playerHandlers.dispatchAction(
      jsonRequest({
        clientActionId: "ft-2",
        action: { gameType: "quiz_arena", type: "force_timeout", userId: "u-alpha" },
      }),
      "m-1"
    );
    expect(allowed.status).toBe(200);
    expect(service.dispatchCommand).toHaveBeenCalledTimes(1);
  });

  it("blocks non-participants from chase force_timeout", async () => {
    const service = {
      getMatchRecord: vi.fn(async () => ({
        matchId: "m-chase",
        gameType: "chase",
        status: "live",
        broadcastDelayMs: 0,
        engine: {
          gameType: "chase",
          state: { participantIds: ["u-alpha", "u-beta"], eliminatedUserIds: [] },
        },
        events: [],
        processedActions: {},
      })),
      dispatchCommand: vi.fn(async () => ({
        deduplicated: false,
        highestSeq: 2,
        status: "live",
        emittedEvents: [],
      })),
    };
    const outsiderHandlers = createArenaHttpHandlers({
      service: service as unknown as ArenaServerService,
      resolveAuth: async () => ({ userId: "u-outsider", isStaff: false }),
      serverRngSalt: "test-salt",
    });
    const denied = await outsiderHandlers.dispatchAction(
      jsonRequest({
        clientActionId: "ft-chase-1",
        action: { gameType: "chase", type: "force_timeout", userId: "u-outsider" },
      }),
      "m-chase"
    );
    expect(denied.status).toBe(403);
    expect(service.dispatchCommand).not.toHaveBeenCalled();
  });

  it("blocks non-staff from host-only lifecycle actions and startMatch", async () => {
    const { handlers, dispatchSpy } = setup({ userId: "u-alpha", isStaff: false });
    const hostActions = [
      { gameType: "penalty_clash", type: "next_round" },
      { gameType: "drop_zone", type: "complete_match" },
      { gameType: "roll_and_drop", type: "complete_match" },
      { gameType: "quiz_game_show", type: "eliminate_lowest" },
      { gameType: "dice_race", type: "unlock_roll", playerId: "u-alpha" },
    ];
    for (const [idx, action] of hostActions.entries()) {
      const res = await handlers.dispatchAction(
        jsonRequest({ clientActionId: `host-deny-${idx}`, action }),
        "m-1"
      );
      expect(res.status).toBe(403);
    }
    expect(dispatchSpy).not.toHaveBeenCalled();

    const startRes = await handlers.startMatch(
      new Request("http://localhost/api/arena/matches/m-1/start", { method: "POST" }),
      "m-1"
    );
    expect(startRes.status).toBe(403);
  });
});
