import { describe, expect, it, vi } from "vitest";
import type { MatchSnapshot } from "../match-service";
import type { ApiFailure, MatchViewResponse } from "./api";
import type { GameActionRequest } from "./bridge-host";
import { LudoGameSession, sanitizeSnapshot, seatThemesFor, type SessionStatus } from "./game-session";

const SECRET_TOKEN = "seat-token-secret";
const SEED = "dice-seed-secret";

function snap(seq: number, over: Partial<MatchSnapshot> = {}): MatchSnapshot {
  return {
    matchId: "m1",
    kind: "room",
    rulesetId: "naija",
    rulesetVersion: "naija-1.0",
    status: "live",
    stateVersion: seq,
    state: {
      matchId: "m1",
      actionSeq: seq,
      phase: "waiting_roll",
      players: [
        { color: 0, name: "Ada", userId: "user-ada", isAi: false },
        { color: 2, name: "Bola", userId: "user-bola", isAi: false },
      ],
    } as unknown as MatchSnapshot["state"],
    players: [
      { seat: 0, color: 0, userId: "user-ada", displayName: "Ada", profilePhotoUrl: null, isAi: false, connected: true, forfeited: false },
      { seat: 1, color: 2, userId: "user-bola", displayName: "Bola", profilePhotoUrl: null, isAi: false, connected: true, forfeited: false },
    ],
    yourSeat: 0,
    yourColor: 0,
    yourTurn: true,
    legalMoves: [],
    turnDeadlineAtMs: null,
    serverTimeMs: 1,
    roomId: "room-1",
    tournamentId: null,
    winnerUserId: null,
    result: null,
    ...over,
  };
}

function view(s: MatchSnapshot, events: unknown[] = [], resync = true): { ok: true } & MatchViewResponse {
  return {
    ok: true,
    snapshot: s,
    events: events as MatchViewResponse["events"],
    resync,
    loadouts: { "user-ada": { tokens: "marble" }, "user-bola": { tokens: "neon" } },
    themes: [{ id: "marble", name: "Marble", kind: "tokens", palette: { red: "#ff0000" } }],
  };
}

const fail = (status: number, code: string, error = code): ApiFailure => ({ ok: false, status, code, error });

function bodyOf(fn: { mock: { calls: unknown[][] } }, i: number) {
  return fn.mock.calls[i]![1] as { action: unknown; clientActionId: string };
}

function setup(opts: { match?: (since: number | null) => unknown; act?: ReturnType<typeof vi.fn> } = {}) {
  const sent: Array<{ type: string; data: Record<string, unknown> }> = [];
  const statuses: SessionStatus[] = [];
  const navigate = vi.fn();
  const api = {
    match: vi.fn(async (_id: string, since: number | null) => (opts.match ? opts.match(since) : view(snap(1)))),
    reconnect: vi.fn(async () => ({ ok: true as const, token: SECRET_TOKEN, expiresAtMs: 9e12, seat: 0, color: 0, bridgeNonce: "n" })),
    heartbeat: vi.fn(async () => ({ ok: true as const, serverTimeMs: 1 })),
    disconnect: vi.fn(async () => ({ ok: true as const })),
    act: opts.act ?? vi.fn(),
    roomAction: vi.fn(async () => ({ ok: true as const })),
    queueJoin: vi.fn(async () => ({ ok: true as const, status: { state: "idle" as const } })),
  };
  const session = new LudoGameSession({
    matchId: "m1",
    api: api as never,
    send: (type, data) => (sent.push({ type, data: data as Record<string, unknown> }), true),
    navigate,
    onStatus: (s) => statuses.push(s),
    setTimeoutFn: () => 0, // polling loops are driven manually in tests
    clearTimeoutFn: () => undefined,
  });
  return { api, session, sent, statuses, navigate };
}

const req = (type: GameActionRequest["type"], payload: Record<string, unknown> = {}, id = "g1700000_1_12345"): GameActionRequest => ({ type, clientActionId: id, payload });

describe("snapshot hand-off", () => {
  it("sends Godot a snapshot with no user ids, no seat token and no dice seed", async () => {
    const { session, sent } = setup({
      match: () => view(snap(3, { status: "completed", winnerUserId: "user-ada", result: { winnerColor: 0, winnerUserId: "user-ada", diceSeed: SEED, reason: "completed" } })),
    });
    await session.start();
    const msg = sent.find((m) => m.type === "MATCH_SNAPSHOT")!;
    const text = JSON.stringify(msg.data);
    expect(text).not.toContain("user-ada");
    expect(text).not.toContain("user-bola");
    expect(text).not.toContain(SEED);
    expect(text).not.toContain(SECRET_TOKEN);
    expect((msg.data.snapshot as { result: Record<string, unknown> }).result).toMatchObject({ winnerColor: 0, reason: "completed" });
    expect(msg.data.seatThemes).toEqual({ "0": { tokens: "marble" }, "2": { tokens: "neon" } });
    expect(msg.data.resync).toBe(true);
  });

  it("does not resend an unchanged snapshot, and resends when seat connectivity changes", async () => {
    let n = 0;
    const { session, sent } = setup({
      match: () => {
        n += 1;
        return n < 3 ? view(snap(1), [], false) : view(snap(1, { players: snap(1).players.map((p, i) => (i === 1 ? { ...p, connected: false } : p)) }), [], false);
      },
    });
    await session.start();
    await session.pollSnapshot(false);
    expect(sent.filter((m) => m.type === "MATCH_SNAPSHOT")).toHaveLength(1);
    await session.pollSnapshot(false);
    expect(sent.filter((m) => m.type === "MATCH_SNAPSHOT")).toHaveLength(2);
  });

  it("asks the server only for events after its last sequence", async () => {
    const { api, session } = setup({ match: () => view(snap(4), [], false) });
    await session.start();
    await session.pollSnapshot(false);
    expect(api.match.mock.calls.map((c) => c[1])).toEqual([null, 4]);
  });

  it("reports an unreachable match as an error and stops", async () => {
    const { session, statuses } = setup({ match: () => fail(404, "MATCH_NOT_FOUND") });
    await session.start();
    expect(statuses.at(-1)?.phase).toBe("error");
  });

  it("marks the match ended on completion", async () => {
    const { session } = setup({ match: () => view(snap(9, { status: "completed" })) });
    await session.start();
    expect(session.currentStatus).toMatchObject({ phase: "ended", completed: true });
  });
});

describe("intents", () => {
  it("relays a roll with the host-held seat token and expected sequence, then pushes the new snapshot and events", async () => {
    const act = vi.fn(async () => ({ ok: true as const, snapshot: snap(2), replayed: false, events: [{ type: "DICE_ROLLED", dice: [3, 4] }], resync: false }));
    const { session, sent, api } = setup({ act });
    await session.start();
    await session.handleGameAction(req("REQUEST_ROLL", { expectedSeq: 1, userId: "forged" }));
    expect(act).toHaveBeenCalledWith("m1", { clientActionId: "g1700000_1_12345", action: { type: "roll" }, expectedSeq: 1 }, SECRET_TOKEN);
    expect(api.reconnect).toHaveBeenCalledTimes(1);
    const snapshots = sent.filter((m) => m.type === "MATCH_SNAPSHOT");
    expect(snapshots.at(-1)?.data.events).toEqual([{ type: "DICE_ROLLED", dice: [3, 4] }]);
    expect(snapshots.at(-1)?.data.resync).toBe(false);
    expect(sent.at(-1)).toMatchObject({ type: "ACTION_RESULT", data: { ok: true } });
    expect(JSON.stringify(sent)).not.toContain(SECRET_TOKEN);
  });

  it("maps a move and rejects a malformed one without calling the API", async () => {
    const act = vi.fn(async () => ({ ok: true as const, snapshot: snap(2), replayed: false, events: [], resync: false }));
    const { session, sent } = setup({ act });
    await session.start();
    await session.handleGameAction(req("SELECT_MOVE", { tokenIndex: 2, dieIndex: 1 }));
    expect(bodyOf(act, 0).action).toEqual({ type: "move", tokenIndex: 2, dieIndex: 1 });
    await session.handleGameAction(req("SELECT_MOVE", { tokenIndex: "x" }, "g1700000_2_12345"));
    expect(act).toHaveBeenCalledTimes(1);
    expect(sent.at(-1)).toMatchObject({ type: "ACTION_RESULT", data: { ok: false, code: "BAD_ACTION" } });
  });

  it("surfaces a server rejection to Godot and never claims success", async () => {
    const act = vi.fn(async () => fail(409, "NOT_YOUR_TURN", "It is not your turn"));
    const { session, sent } = setup({ act });
    await session.start();
    const before = sent.filter((m) => m.type === "MATCH_SNAPSHOT").length;
    await session.handleGameAction(req("REQUEST_ROLL"));
    expect(sent.at(-1)).toMatchObject({ type: "ACTION_RESULT", data: { ok: false, code: "NOT_YOUR_TURN" } });
    expect(sent.filter((m) => m.type === "MATCH_SNAPSHOT")).toHaveLength(before);
  });

  it("refreshes a stale view after STALE_STATE", async () => {
    const act = vi.fn(async () => fail(409, "STALE_STATE"));
    const { session, sent, api } = setup({ act });
    await session.start();
    await session.handleGameAction(req("REQUEST_ROLL", { expectedSeq: 0 }));
    expect(api.match.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(sent.some((m) => m.type === "ACTION_RESULT" && m.data.code === "STALE_STATE")).toBe(true);
  });

  it("refreshes a rejected seat token once and retries with the same client action id", async () => {
    let calls = 0;
    const act = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? fail(401, "BAD_SESSION") : { ok: true as const, snapshot: snap(2), replayed: false, events: [], resync: false };
    });
    const { session, api } = setup({ act });
    await session.start();
    await session.handleGameAction(req("REQUEST_ROLL"));
    expect(api.reconnect).toHaveBeenCalledTimes(2);
    expect(act).toHaveBeenCalledTimes(2);
    expect(bodyOf(act, 0).clientActionId).toBe(bodyOf(act, 1).clientActionId);
  });

  it("does not let a spectator act", async () => {
    const act = vi.fn();
    const { session, sent, api } = setup({ act, match: () => view(snap(1, { yourSeat: null, yourColor: null, yourTurn: false })) });
    await session.start();
    await session.handleGameAction(req("REQUEST_ROLL"));
    expect(act).not.toHaveBeenCalled();
    expect(api.reconnect).not.toHaveBeenCalled();
    expect(sent.at(-1)).toMatchObject({ type: "ACTION_RESULT", data: { ok: false, code: "NOT_A_PLAYER" } });
  });
});

describe("ui requests", () => {
  it("routes LEAVE_MATCH to the room, the tournament, the shop or the hub", async () => {
    const a = setup({ match: () => view(snap(1, { roomId: "r9", tournamentId: null })) });
    await a.session.start();
    await a.session.handleUiRequest("LEAVE_MATCH", { destination: "auto" });
    expect(a.navigate).toHaveBeenLastCalledWith("/ludo/room/r9");
    await a.session.handleUiRequest("LEAVE_MATCH", { destination: "themes" });
    expect(a.navigate).toHaveBeenLastCalledWith("/ludo?tab=themes");

    const b = setup({ match: () => view(snap(1, { roomId: null, tournamentId: "t7", kind: "tournament" })) });
    await b.session.start();
    await b.session.handleUiRequest("LEAVE_MATCH", { destination: "auto" });
    expect(b.navigate).toHaveBeenLastCalledWith("/ludo/tournament/t7");

    const c = setup({ match: () => view(snap(1, { roomId: null, kind: "quick" })) });
    await c.session.start();
    await c.session.handleUiRequest("LEAVE_MATCH", { destination: "auto" });
    expect(c.navigate).toHaveBeenLastCalledWith("/ludo");
  });

  it("requeues the same ruleset and size for a quick-match rematch", async () => {
    const { session, api, navigate } = setup({ match: () => view(snap(1, { roomId: null, kind: "quick" })) });
    await session.start();
    await session.handleUiRequest("REMATCH", {});
    expect(api.queueJoin).toHaveBeenCalledWith("naija", 2);
    expect(navigate).toHaveBeenLastCalledWith("/ludo?tab=quick");
  });

  it("leaving the page starts the grace timer but is not a resignation", async () => {
    const act = vi.fn();
    const { session, api } = setup({ act });
    await session.start();
    session.stop();
    expect(api.disconnect).toHaveBeenCalledWith("m1");
    expect(act).not.toHaveBeenCalled();
  });
});

describe("helpers", () => {
  it("sanitizeSnapshot never mutates its input", () => {
    const s = snap(1, { winnerUserId: "user-ada" });
    sanitizeSnapshot(s);
    expect(s.winnerUserId).toBe("user-ada");
    expect(s.players[0].userId).toBe("user-ada");
  });
  it("seatThemesFor skips seats with no loadout", () => {
    expect(seatThemesFor(snap(1), { "user-ada": { board: "classic" } })).toEqual({ "0": { board: "classic" } });
  });
});
