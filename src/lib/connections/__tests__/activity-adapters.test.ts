import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  launchConnectionsActivitySession,
  resolveChallengeRedirect,
} from "../activity-adapters";

const mocks = vi.hoisted(() => ({
  boardCreate: vi.fn(),
  boardJoin: vi.fn(),
  whotCreate: vi.fn(),
  whotJoin: vi.fn(),
  ludoCreate: vi.fn(),
  ludoInvite: vi.fn(),
  ludoRespond: vi.fn(),
  tycoonCreate: vi.fn(),
  tycoonJoin: vi.fn(),
  boxingCreate: vi.fn(),
  boxingJoin: vi.fn(),
  serviceRole: vi.fn(),
}));

vi.mock("@/lib/board-games/http", () => ({
  getBoardRuntime: () => ({ games: { createRoom: mocks.boardCreate, joinRoom: mocks.boardJoin } }),
}));
vi.mock("@/lib/whot/http", () => ({
  getWhotRuntime: () => ({ rooms: { createRoom: mocks.whotCreate, join: mocks.whotJoin } }),
}));
vi.mock("@/lib/ludo/http", () => ({
  getLudoRuntime: () => ({ rooms: { create: mocks.ludoCreate, invite: mocks.ludoInvite, respond: mocks.ludoRespond } }),
}));
vi.mock("@/lib/property-tycoon/http", () => ({
  getRuntimeTycoonService: () => ({ createRoom: mocks.tycoonCreate, joinRoom: mocks.tycoonJoin }),
}));
vi.mock("@/lib/boxing/ecosystem-service", () => ({
  getBoxingEcosystemService: () => ({ createRoom: mocks.boxingCreate, joinRoom: mocks.boxingJoin }),
}));
vi.mock("@/lib/automation-auth", () => ({
  createServiceRoleClient: mocks.serviceRole,
}));

const base = {
  challengerId: "00000000-0000-4000-8000-000000000001",
  recipientId: "00000000-0000-4000-8000-000000000002",
  token: "challenge-token",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.boardCreate.mockResolvedValue({ ok: true, room: { id: "board-room", code: "B0ARD1" } });
  mocks.boardJoin.mockResolvedValue({ ok: true });
  mocks.whotCreate.mockResolvedValue({ ok: true, room: { id: "whot-room", code: "WHOT22" } });
  mocks.whotJoin.mockResolvedValue({ ok: true });
  mocks.ludoCreate.mockResolvedValue({ ok: true, view: { room: { id: "ludo-room" } } });
  mocks.ludoInvite.mockResolvedValue({ ok: true, invited: ["recipient"] });
  mocks.ludoRespond.mockResolvedValue({ ok: true, view: { room: { id: "ludo-room" } } });
  mocks.tycoonCreate.mockResolvedValue({ ok: true, room: { id: "tycoon-room", code: "TYCOON" } });
  mocks.tycoonJoin.mockResolvedValue({ ok: true });
  mocks.boxingCreate.mockResolvedValue({ id: "boxing-room" });
  mocks.boxingJoin.mockResolvedValue({ id: "boxing-room", status: "live" });

  const query = (result: unknown) => {
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = () => q;
    q.limit = () => q;
    q.maybeSingle = async () => result;
    return q;
  };
  const lookupResults = [
    { data: { id: "fighter-red" }, error: null },
    { data: { id: "fighter-blue" }, error: null },
  ];
  let index = 0;
  mocks.serviceRole.mockReturnValue({
    from: () => query(lookupResults[index++]),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Connections activity adapters", () => {
  it.each(["scrabble", "checkers"] as const)("creates and seats both players for %s", async (gameType) => {
    const result = await launchConnectionsActivitySession({
      ...base,
      gameType,
      mode: gameType === "scrabble" ? "standard_english" : "english_american",
    });
    expect(mocks.boardCreate).toHaveBeenCalledWith(base.challengerId, expect.objectContaining({
      game: gameType,
      visibility: "private",
      entryFee: 0,
      maxPlayers: 2,
    }));
    expect(mocks.boardJoin).toHaveBeenCalledWith(base.recipientId, "board-room", "B0ARD1");
    expect(result).toEqual({
      arenaMatchId: null,
      redirectTo: "/games/" + gameType + "/rooms/board-room",
    });
  });

  it.each([
    ["CLASSIC_WHOT_V1", "CLASSIC_WHOT_V1"],
    ["TRC_LAGOS_BLITZ_V1", "TRC_LAGOS_BLITZ_V1"],
  ])("uses a registered WHOT preset (%s) and seats the recipient", async (mode, expectedRuleset) => {
    const result = await launchConnectionsActivitySession({ ...base, gameType: "whot", mode });
    expect(mocks.whotCreate).toHaveBeenCalledWith(base.challengerId, expect.objectContaining({
      rulesetId: expectedRuleset,
      maxPlayers: 2,
      stake: 0,
      visibility: "private",
    }));
    expect(mocks.whotJoin).toHaveBeenCalledWith("whot-room", base.recipientId, { code: "WHOT22" });
    expect(result?.redirectTo).toBe("/games/whot-arena/rooms/whot-room");
    expect(result?.arenaMatchId).toBeNull();
  });

  it.each([
    ["classic_2p", "classic"],
    ["naija_2p", "naija"],
  ])("creates a %s Ludo room and completes the invited player's seat", async (mode, rulesetId) => {
    const result = await launchConnectionsActivitySession({ ...base, gameType: "ludo", mode });
    expect(mocks.ludoCreate).toHaveBeenCalledWith(base.challengerId, expect.objectContaining({
      rulesetId,
      playerCount: 2,
      aiFill: false,
    }));
    expect(mocks.ludoInvite).toHaveBeenCalledWith(base.challengerId, "ludo-room", [base.recipientId]);
    expect(mocks.ludoRespond).toHaveBeenCalledWith(base.recipientId, "ludo-room", true);
    expect(result?.redirectTo).toBe("/ludo/room/ludo-room");
  });

  it("does not report a Ludo session as launched when the invite cannot be sent", async () => {
    mocks.ludoInvite.mockResolvedValue({ ok: false, message: "invite failed" });
    await expect(
      launchConnectionsActivitySession({ ...base, gameType: "ludo", mode: "classic_2p" }),
    ).rejects.toThrow("invite failed");
    expect(mocks.ludoRespond).not.toHaveBeenCalled();
  });

  it("creates and seats both players in a friendly Property Tycoon room", async () => {
    const result = await launchConnectionsActivitySession({ ...base, gameType: "property_tycoon", mode: "friendly_2p" });
    expect(mocks.tycoonCreate).toHaveBeenCalledWith(base.challengerId, expect.objectContaining({
      visibility: "private",
      mode: "FRIENDLY",
      minPlayers: 2,
      maxPlayers: 2,
      entryTrc: 0,
    }));
    expect(mocks.tycoonJoin).toHaveBeenCalledWith(base.recipientId, { roomId: "tycoon-room", code: "TYCOON" });
    expect(result?.redirectTo).toBe("/property-tycoon/room/tycoon-room");
  });

  it("creates the Boxing room and seats the invited fighter before returning its room route", async () => {
    const result = await launchConnectionsActivitySession({ ...base, gameType: "boxing", mode: "pvp_duel" });
    expect(mocks.boxingCreate).toHaveBeenCalledWith(expect.objectContaining({
      userId: base.challengerId,
      fighterId: "fighter-red",
      roomMode: "practice",
      visibility: "private",
    }));
    expect(mocks.boxingJoin).toHaveBeenCalledWith({
      userId: base.recipientId,
      roomId: "boxing-room",
      fighterId: "fighter-blue",
    });
    expect(result).toEqual({
      arenaMatchId: null,
      redirectTo: "/boxing/rooms/boxing-room",
    });
  });

  it("fails the Boxing launch if the invited fighter cannot be seated", async () => {
    mocks.boxingJoin.mockRejectedValue(new Error("Both corners filled."));
    await expect(
      launchConnectionsActivitySession({ ...base, gameType: "boxing", mode: "pvp_duel" }),
    ).rejects.toThrow("Both corners filled.");
  });

  it("never routes native Boxing rooms through the Arena foreign-key match route", () => {
    expect(resolveChallengeRedirect({
      gameType: "boxing",
      mode: "pvp_duel",
      arenaMatchId: "boxing-room-id",
      token: base.token,
    })).toBe("/boxing/rooms/boxing-room-id");
  });
});