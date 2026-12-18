import { afterEach, describe, expect, it } from "vitest";
import { getRuntimeArenaService } from "@/lib/arena/http-handlers";
import { createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import { DROP_ZONE_COMPUTER_ID } from "@/lib/games/coin-pusher/rules";

const arenaRuntimeGlobal = globalThis as typeof globalThis & {
  __trcArenaRehearsalService?: unknown;
};

describe("shared rehearsal arena store", () => {
  const previousRehearsal = process.env.TRC_ARENA_REHEARSAL_MODE;
  const previousDb = process.env.TRC_ARENA_DB_ENABLED;

  afterEach(() => {
    if (previousRehearsal === undefined) delete process.env.TRC_ARENA_REHEARSAL_MODE;
    else process.env.TRC_ARENA_REHEARSAL_MODE = previousRehearsal;
    if (previousDb === undefined) delete process.env.TRC_ARENA_DB_ENABLED;
    else process.env.TRC_ARENA_DB_ENABLED = previousDb;
    delete arenaRuntimeGlobal.__trcArenaRehearsalService;
  });

  it("returns the same Drop Zone table from a later service lookup", async () => {
    process.env.TRC_ARENA_DB_ENABLED = "0";
    process.env.TRC_ARENA_REHEARSAL_MODE = "1";
    delete arenaRuntimeGlobal.__trcArenaRehearsalService;

    const state = createCoinPusherMatch({
      matchId: "shared-dz",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
        {
          playerId: DROP_ZONE_COMPUTER_ID,
          displayName: "NEXUS-9",
          initials: "N9",
          accentColor: "#10B981",
          isComputer: true,
          difficulty: "normal",
        },
      ],
    });
    const first = getRuntimeArenaService();
    await first.registerMatch({
      matchId: "shared-dz",
      status: "live",
      broadcastDelayMs: 0,
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });

    const second = getRuntimeArenaService();
    const record = await second.getMatchRecord("shared-dz");
    expect(second).toBe(first);
    expect(record?.engine.gameType).toBe("drop_zone");
    if (record?.engine.gameType === "drop_zone") {
      expect(record.engine.state.board.coins.length).toBeGreaterThan(0);
      expect(record.engine.state.seats.map((seat) => seat.displayName)).toEqual(["Ada", "NEXUS-9"]);
    }
  });
});
