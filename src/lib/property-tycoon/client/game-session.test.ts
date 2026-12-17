import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TycoonApi } from "./api";
import { TycoonGameSession, type SessionStatus } from "./game-session";

type AnyFn = (...args: never[]) => unknown;

function room(over: Record<string, unknown> = {}) {
  return { id: "room1", code: "ABC123", hostUserId: "u1", visibility: "public", mode: "FRIENDLY", objective: "TIMED_CHAMPIONSHIP", prizeStructure: "WINNER_TAKES_ALL", durationSec: 900, turnTimerSec: 45, entryTrc: 0, minPlayers: 2, maxPlayers: 4, status: "in_progress", matchId: "m1", tournamentId: null, seats: [], ...over };
}

function snap(version: number, over: Record<string, unknown> = {}) {
  return { schema: "trc.property-tycoon.snapshot/1", matchId: "m1", snapshotVersion: version, result: null, ...over };
}

function okSnapshot(version: number, role: "player" | "spectator", events: Array<Record<string, unknown>> = [], highestSeq = 0, over: Record<string, unknown> = {}) {
  return { ok: true as const, snapshot: snap(version, over), events, highestSeq, role, presence: { players: 2, spectators: 1 } };
}

function makeApi(role: "player" | "spectator" = "player") {
  const calls: Record<string, unknown[][]> = {};
  const rec = (name: string, args: unknown[]) => {
    (calls[name] ??= []).push(args);
  };
  const state = {
    snapshots: [okSnapshot(1, role)] as unknown[],
    submit: (() => ({ ok: true, snapshot: snap(2), deduplicated: false, highestSeq: 1 })) as AnyFn,
    reconnect: (() => ({ ok: true, session: { roomId: "room1", seat: 1, seatToken: `tok-${calls.reconnect?.length ?? 0}`, expiresAtMs: 1, bridgeNonce: "x" } })) as AnyFn,
  };
  let snapIdx = 0;
  const api = {
    roomByMatch: async (...a: unknown[]) => (rec("roomByMatch", a), { ok: true, room: room(), viewerIsHost: true, viewerReady: false }),
    snapshot: async (...a: unknown[]) => {
      rec("snapshot", a);
      const s = state.snapshots[Math.min(snapIdx, state.snapshots.length - 1)];
      snapIdx += 1;
      return s;
    },
    reconnect: async (...a: unknown[]) => (rec("reconnect", a), (state.reconnect as () => unknown)()),
    heartbeat: async (...a: unknown[]) => (rec("heartbeat", a), { ok: true, serverTimeMs: 1 }),
    submitAction: async (...a: unknown[]) => (rec("submitAction", a), (state.submit as () => unknown)()),
    topUp: async (...a: unknown[]) => (rec("topUp", a), { ok: true, snapshot: snap(3) }),
    chatRead: async (...a: unknown[]) => (rec("chatRead", a), { ok: true, channel: role === "player" ? "players" : "spectators", messages: [] }),
    chatPost: async (...a: unknown[]) => (rec("chatPost", a), { ok: true, message: {} }),
    setReady: async (...a: unknown[]) => (rec("setReady", a), { ok: true, room: room() }),
    leaveRoom: async (...a: unknown[]) => (rec("leaveRoom", a), { ok: true, room: null }),
    startRoom: async (...a: unknown[]) => (rec("startRoom", a), { ok: true, matchId: "m2", room: room() }),
    createRoom: async (...a: unknown[]) => (rec("createRoom", a), { ok: true, room: room({ id: "room9", status: "lobby", matchId: null }), session: {} }),
    tournament: async () => ({ ok: false, status: 404, code: "NOT_FOUND", error: "x" }),
    registerTournament: async (...a: unknown[]) => (rec("registerTournament", a), { ok: true, entrants: 1 }),
    startTournament: async () => ({ ok: true, round: 1, tables: 1 }),
  };
  return { api: api as unknown as TycoonApi, calls, state };
}

function makeSession(role: "player" | "spectator" = "player", realValueEnabled = false) {
  const { api, calls, state } = makeApi(role);
  const sent: { type: string; data: Record<string, unknown> }[] = [];
  const nav: string[] = [];
  const statuses: SessionStatus[] = [];
  const session = new TycoonGameSession({
    matchId: "m1",
    api,
    realValueEnabled,
    send: (type, data) => (sent.push({ type, data: data as Record<string, unknown> }), true),
    navigate: (h) => nav.push(h),
    onStatus: (s) => statuses.push(s),
  });
  return { session, calls, state, sent, nav, statuses };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("TycoonGameSession startup", () => {
  it("a player gets exactly one seat token even when the game handshakes mid-start", async () => {
    const t = makeSession("player");
    const start = t.session.start();
    t.session.onGameReady();
    await start;
    await vi.advanceTimersByTimeAsync(0);
    expect(t.calls.reconnect).toHaveLength(1);
    t.session.stop();
  });

  it("pushes a snapshot but does NOT replay the historical event backlog on first load", async () => {
    const t = makeSession("player");
    t.state.snapshots = [okSnapshot(1, "player", [{ seq: 1, kind: "DICE_ROLLED" }, { seq: 2, kind: "PLAYER_MOVED" }], 2)];
    await t.session.start();
    t.session.onGameReady();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent.filter((m) => m.type === "PUBLIC_EVENT")).toHaveLength(0);
    expect(t.sent.some((m) => m.type === "GAME_SNAPSHOT")).toBe(true);
    t.session.stop();
  });

  it("spectators never request a seat token and cannot send intents", async () => {
    const t = makeSession("spectator");
    await t.session.start();
    expect(t.calls.reconnect ?? []).toHaveLength(0);
    await t.session.handleGameAction({ type: "ROLL_DICE", clientActionId: "a1", payload: {} });
    expect(t.calls.submitAction ?? []).toHaveLength(0);
    expect(t.sent.find((m) => m.type === "ACTION_RESULT")?.data).toMatchObject({ ok: false, code: "NOT_A_PLAYER", clientActionId: "a1" });
    t.session.stop();
  });

  it("surfaces a clear error when the match is missing or private", async () => {
    const { api } = makeApi();
    (api as unknown as { roomByMatch: AnyFn }).roomByMatch = (async () => ({ ok: false, status: 404, code: "NOT_FOUND", error: "Match not found" })) as AnyFn;
    const statuses: SessionStatus[] = [];
    const s = new TycoonGameSession({ matchId: "m1", api, realValueEnabled: false, send: () => true, navigate: () => {}, onStatus: (x) => statuses.push(x) });
    await s.start();
    expect(statuses.at(-1)?.phase).toBe("error");
  });
});

describe("TycoonGameSession polling", () => {
  it("forwards only NEW events, before the snapshot that follows them", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.session.onGameReady();
    await vi.advanceTimersByTimeAsync(0);
    t.sent.length = 0;
    t.state.snapshots = [okSnapshot(2, "player", [{ seq: 5, kind: "DICE_ROLLED" }, { seq: 6, kind: "PLAYER_MOVED" }], 6)];
    await vi.advanceTimersByTimeAsync(1600);
    const order = t.sent.map((m) => m.type);
    expect(order.indexOf("PUBLIC_EVENT")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("PUBLIC_EVENT")).toBeLessThan(order.indexOf("GAME_SNAPSHOT"));
    expect(t.sent.filter((m) => m.type === "PUBLIC_EVENT").map((m) => m.data.seq)).toEqual([5, 6]);
    t.session.stop();
  });

  it("does not re-push an unchanged snapshot", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.session.onGameReady();
    await vi.advanceTimersByTimeAsync(0);
    t.sent.length = 0;
    await vi.advanceTimersByTimeAsync(5000);
    expect(t.sent.filter((m) => m.type === "GAME_SNAPSHOT")).toHaveLength(0);
    t.session.stop();
  });

  it("goes to reconnecting on network failure, backs off, and recovers", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.state.snapshots = [{ ok: false, status: 0, code: "NETWORK", error: "Network error" }, { ok: false, status: 0, code: "NETWORK", error: "Network error" }, okSnapshot(2, "player")];
    await vi.advanceTimersByTimeAsync(1600);
    expect(t.statuses.at(-1)?.phase).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(t.statuses.at(-1)?.phase).toBe("live");
    t.session.stop();
  });

  it("marks the session ended when the engine reports a result", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.state.snapshots = [okSnapshot(9, "player", [], 3, { result: { winnerId: "u1" } })];
    await vi.advanceTimersByTimeAsync(1600);
    expect(t.statuses.at(-1)).toMatchObject({ phase: "ended", completed: true });
    t.session.stop();
  });

  it("stop() cancels every timer", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.session.stop();
    const before = (t.calls.snapshot ?? []).length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect((t.calls.snapshot ?? []).length).toBe(before);
  });
});

describe("TycoonGameSession intents", () => {
  it("relays a player intent with the HOST-held seat token and no actor field", async () => {
    const t = makeSession("player");
    await t.session.start();
    await t.session.handleGameAction({ type: "ROLL_DICE", clientActionId: "a1", payload: { note: "x" } });
    const call = t.calls.submitAction[0] as [string, Record<string, unknown>, string];
    expect(call[0]).toBe("m1");
    expect(call[1]).toEqual({ type: "ROLL_DICE", clientActionId: "a1", payload: { note: "x" } });
    expect(call[2]).toBe("tok-1");
    expect(JSON.stringify(call[1])).not.toMatch(/actor|userId|playerId/i);
    expect(t.sent.find((m) => m.type === "ACTION_RESULT")?.data).toMatchObject({ ok: true, clientActionId: "a1" });
    t.session.stop();
  });

  it("reports a server rejection to the game instead of pretending it worked", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.state.submit = (() => ({ ok: false, status: 422, code: "NOT_YOUR_TURN", error: "It is not your turn." })) as AnyFn;
    await t.session.handleGameAction({ type: "ROLL_DICE", clientActionId: "a2", payload: {} });
    expect(t.sent.find((m) => m.type === "ACTION_RESULT")?.data).toMatchObject({ ok: false, code: "NOT_YOUR_TURN", message: "It is not your turn.", clientActionId: "a2" });
    t.session.stop();
  });

  it("refreshes an expired seat token exactly once and retries", async () => {
    const t = makeSession("player");
    await t.session.start();
    let n = 0;
    t.state.submit = (() => (n++ === 0 ? { ok: false, status: 403, code: "SEAT_TOKEN_INVALID", error: "bad token" } : { ok: true, snapshot: snap(4), deduplicated: false, highestSeq: 1 })) as AnyFn;
    await t.session.handleGameAction({ type: "END_TURN", clientActionId: "a3", payload: {} });
    expect(t.calls.reconnect).toHaveLength(2); // initial + refresh
    expect(t.calls.submitAction).toHaveLength(2);
    expect((t.calls.submitAction[1] as unknown[])[2]).toBe("tok-2");
    expect(t.sent.filter((m) => m.type === "ACTION_RESULT").at(-1)?.data).toMatchObject({ ok: true });
    t.session.stop();
  });

  it("does not loop forever when the token keeps failing", async () => {
    const t = makeSession("player");
    await t.session.start();
    t.state.submit = (() => ({ ok: false, status: 403, code: "SEAT_TOKEN_INVALID", error: "bad token" })) as AnyFn;
    await t.session.handleGameAction({ type: "END_TURN", clientActionId: "a4", payload: {} });
    expect(t.calls.submitAction).toHaveLength(2);
    expect(t.sent.filter((m) => m.type === "ACTION_RESULT").at(-1)?.data).toMatchObject({ ok: false });
    t.session.stop();
  });
});

describe("TycoonGameSession UI requests", () => {
  it("never calls the top-up API while real-value modes are off (no money can move)", async () => {
    const t = makeSession("player", false);
    await t.session.start();
    await t.session.handleUiRequest("TOPUP_REQUEST", { packId: "pack_a" });
    expect(t.calls.topUp ?? []).toHaveLength(0);
    expect(t.sent.find((m) => m.type === "ACTION_RESULT")?.data).toMatchObject({ ok: false, code: "REAL_VALUE_DISABLED" });
    expect(String(t.sent.find((m) => m.type === "ACTION_RESULT")?.data.message)).toMatch(/No TRC Coin was moved/);
    t.session.stop();
  });

  it("top-up sends a fresh requestId per click when enabled", async () => {
    const t = makeSession("player", true);
    await t.session.start();
    await t.session.handleUiRequest("TOPUP_REQUEST", { packId: "pack_a" });
    await t.session.handleUiRequest("TOPUP_REQUEST", { packId: "pack_a" });
    const ids = (t.calls.topUp as [string, { packId: string; requestId: string }, string][]).map((c) => c[1].requestId);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((id) => /^[A-Za-z0-9_-]{8,64}$/.test(id))).toBe(true);
    t.session.stop();
  });

  it("exit_match only navigates: it is not a forfeit", async () => {
    const t = makeSession("player");
    await t.session.start();
    await t.session.handleUiRequest("ROOM_ACTION", { action: "exit_match" });
    expect(t.nav).toEqual(["/property-tycoon"]);
    expect(t.calls.leaveRoom ?? []).toHaveLength(0);
    expect(t.calls.submitAction ?? []).toHaveLength(0);
    t.session.stop();
  });

  it("room start/create navigate to the server-returned ids", async () => {
    const t = makeSession("player");
    await t.session.start();
    await t.session.handleUiRequest("ROOM_ACTION", { action: "start" });
    await t.session.handleUiRequest("ROOM_ACTION", { action: "create", mode: "FRIENDLY", visibility: "public", maxPlayers: 4, entryTrc: 0 });
    expect(t.nav).toEqual(["/property-tycoon/m2", "/property-tycoon/room/room9"]);
    t.session.stop();
  });

  it("chat goes to the chat route with no channel (the server decides it)", async () => {
    const t = makeSession("spectator");
    await t.session.start();
    await t.session.handleUiRequest("CHAT_SEND", { body: "hello" });
    expect(t.calls.chatPost[0]).toEqual(["m1", "hello", undefined]);
    t.session.stop();
  });

  it("forwards a stickerId from the game to the chat route", async () => {
    const t = makeSession("player");
    await t.session.start();
    await t.session.handleUiRequest("CHAT_SEND", { body: "", stickerId: "sticker-1" });
    expect(t.calls.chatPost[0]).toEqual(["m1", "", "sticker-1"]);
    t.session.stop();
  });

  it("tournament actions need a tournament room", async () => {
    const t = makeSession("player");
    await t.session.start();
    await t.session.handleUiRequest("TOURNAMENT_ACTION", { action: "register" });
    expect(t.calls.registerTournament ?? []).toHaveLength(0);
    expect(t.sent.find((m) => m.type === "ACTION_RESULT")?.data).toMatchObject({ ok: false, code: "NO_TOURNAMENT" });
    t.session.stop();
  });
});
