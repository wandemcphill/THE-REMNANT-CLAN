import { describe, expect, it, vi } from "vitest";
import {
  BRIDGE_PROTOCOL,
  FORBIDDEN_PAYLOAD_KEYS,
  GAME_SOURCE,
  HOST_SOURCE,
  LUDO_INTENT_TYPES,
  LudoBridgeHost,
  UI_REQUEST_KINDS,
  stripIdentity,
  type BridgeHandlers,
} from "./bridge-host";

const ORIGIN = "https://trc.example";

function setup(over: { maxPerSecond?: number; now?: () => number } = {}) {
  const posted: Array<{ message: Record<string, unknown>; origin: string }> = [];
  const frame = { postMessage: (message: unknown, origin: string) => posted.push({ message: message as Record<string, unknown>, origin }) };
  const handlers = { onGameAction: vi.fn(), onUiRequest: vi.fn(), onHandshake: vi.fn() } satisfies BridgeHandlers;
  const host = new LudoBridgeHost({
    frameWindow: () => frame,
    hostOrigin: ORIGIN,
    handlers,
    initData: () => ({ mode: "online", ownedThemeIds: ["marble"] }),
    initialSettings: { muted: false },
    ...over,
  });
  const fromGame = (data: unknown, o: { origin?: string; source?: unknown } = {}) =>
    host.handleMessage({ origin: o.origin ?? ORIGIN, source: o.source ?? frame, data });
  const ready = () => fromGame({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GODOT_READY" });
  let seq = 0;
  const action = (type: string, payload: unknown = {}, id = "g1700000_1_12345") =>
    fromGame({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, nonce: host.nonce, seq: ++seq, type: "GAME_ACTION", action: { type, clientActionId: id, payload } });
  const ui = (kind: string, payload: unknown = {}) =>
    fromGame({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, nonce: host.nonce, seq: ++seq, type: "UI_REQUEST", kind, payload });
  return { host, frame, handlers, posted, fromGame, ready, action, ui };
}

describe("handshake", () => {
  it("answers GODOT_READY with HOST_INIT carrying the nonce, init data and settings, to the exact origin", () => {
    const { host, ready, posted, handlers } = setup();
    expect(ready()).toBe(true);
    expect(posted).toHaveLength(1);
    expect(posted[0].origin).toBe(ORIGIN);
    expect(posted[0].origin).not.toBe("*");
    expect(posted[0].message).toMatchObject({ source: HOST_SOURCE, protocol: BRIDGE_PROTOCOL, type: "HOST_INIT", nonce: host.nonce });
    expect((posted[0].message.data as Record<string, unknown>).ownedThemeIds).toEqual(["marble"]);
    expect((posted[0].message.data as Record<string, unknown>).settings).toEqual({ muted: false });
    expect(handlers.onHandshake).toHaveBeenCalledTimes(1);
  });

  it("refuses wildcard and non-http origins at construction", () => {
    for (const bad of ["*", "", "javascript:alert(1)", "https://x.com/path"]) {
      expect(() => new LudoBridgeHost({ frameWindow: () => null, hostOrigin: bad, handlers: { onGameAction: vi.fn(), onUiRequest: vi.fn() } })).toThrow();
    }
  });
});

describe("inbound checks", () => {
  it("drops messages from another window or origin", () => {
    const { fromGame, handlers } = setup();
    expect(fromGame({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GODOT_READY" }, { source: {} })).toBe(false);
    expect(fromGame({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GODOT_READY" }, { origin: "https://evil.example" })).toBe(false);
    expect(handlers.onHandshake).not.toHaveBeenCalled();
  });

  it("requires the nonce, a strictly increasing seq, and the right source/protocol", () => {
    const { host, fromGame, handlers } = setup();
    expect(fromGame({ source: "x", protocol: BRIDGE_PROTOCOL, type: "GODOT_READY" })).toBe(false);
    expect(fromGame({ source: GAME_SOURCE, protocol: "other/1", type: "GODOT_READY" })).toBe(false);
    const base = { source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GAME_ACTION", action: { type: "REQUEST_ROLL", clientActionId: "abcdefgh12", payload: {} } };
    expect(fromGame({ ...base, nonce: "wrong", seq: 1 })).toBe(false);
    expect(fromGame({ ...base, nonce: host.nonce, seq: 5 })).toBe(true);
    expect(fromGame({ ...base, nonce: host.nonce, seq: 5 })).toBe(false); // replay
    expect(fromGame({ ...base, nonce: host.nonce, seq: 4 })).toBe(false); // going backwards
    expect(fromGame({ ...base, nonce: host.nonce, seq: 6 })).toBe(true);
    expect(handlers.onGameAction).toHaveBeenCalledTimes(2);
  });

  it("rate limits a flooding game", () => {
    const { action, handlers } = setup({ maxPerSecond: 3, now: () => 1_000 });
    const results = Array.from({ length: 6 }, (_, i) => action("REQUEST_ROLL", {}, `abcdefgh${i}0`));
    expect(results.filter(Boolean)).toHaveLength(3);
    expect(handlers.onGameAction).toHaveBeenCalledTimes(3);
  });
});

describe("intents", () => {
  it("allows only roll, move and resign", () => {
    const { action, handlers } = setup();
    for (const t of LUDO_INTENT_TYPES) expect(action(t)).toBe(true);
    expect(handlers.onGameAction).toHaveBeenCalledTimes(LUDO_INTENT_TYPES.length);
  });

  it("has no way to send dice, results, balances or purchases", () => {
    const { action, handlers } = setup();
    for (const t of ["SET_DICE", "ROLL_DICE", "GRANT_COINS", "BUY_THEME", "REPORT_RESULT", "ADMIN"]) expect(action(t, { dice: [6, 6] })).toBe(false);
    expect(handlers.onGameAction).not.toHaveBeenCalled();
  });

  it("rejects malformed action ids before they reach the API", () => {
    const { action, handlers } = setup();
    expect(action("REQUEST_ROLL", {}, "short")).toBe(false);
    expect(action("REQUEST_ROLL", {}, "has spaces in it!")).toBe(false);
    expect(action("REQUEST_ROLL", {}, "x".repeat(65))).toBe(false);
    expect(handlers.onGameAction).not.toHaveBeenCalled();
  });

  it("strips identity and token keys at every depth", () => {
    const { action, handlers } = setup();
    action("SELECT_MOVE", { tokenIndex: 1, dieIndex: 0, userId: "u1", seatToken: "t", nested: { actorId: "a", ok: 1, deeper: [{ playerId: "p", keep: true }] } });
    const got = handlers.onGameAction.mock.calls[0][0].payload as Record<string, unknown>;
    expect(got).toEqual({ tokenIndex: 1, dieIndex: 0, nested: { ok: 1, deeper: [{ keep: true }] } });
  });

  it("rejects oversized and non-object payloads", () => {
    const { action } = setup();
    expect(action("SELECT_MOVE", "nope")).toBe(false);
    expect(action("SELECT_MOVE", { blob: "x".repeat(9000) })).toBe(false);
  });
});

describe("ui requests", () => {
  it("allows the listed kinds only", () => {
    const { ui, handlers } = setup();
    for (const k of UI_REQUEST_KINDS) expect(ui(k, k === "LEAVE_MATCH" ? { destination: "auto" } : {})).toBe(true);
    expect(ui("WIRE_MONEY")).toBe(false);
    expect(ui("CHAT_SEND")).toBe(false);
    expect(handlers.onUiRequest).toHaveBeenCalledTimes(UI_REQUEST_KINDS.length);
  });
});

describe("outbound", () => {
  it("never posts to a wildcard origin and keeps the settings current", () => {
    const { host, posted, ready } = setup();
    host.updateSettings({ muted: true });
    ready();
    host.send("SETTINGS_UPDATE", { muted: true });
    host.send("MATCH_SNAPSHOT", { snapshot: {} });
    host.send("ACTION_RESULT", { ok: false });
    expect(posted.every((p) => p.origin === ORIGIN)).toBe(true);
    expect((posted[0].message.data as { settings: unknown }).settings).toEqual({ muted: true });
  });

  it("returns false when there is no frame", () => {
    const host = new LudoBridgeHost({ frameWindow: () => null, hostOrigin: ORIGIN, handlers: { onGameAction: vi.fn(), onUiRequest: vi.fn() } });
    expect(host.send("MATCH_SNAPSHOT", {})).toBe(false);
  });
});

describe("parity with the GDScript protocol", () => {
  it("forbids the same identity keys", () => {
    expect([...FORBIDDEN_PAYLOAD_KEYS].sort()).toEqual(
      ["actorId", "actor_id", "playerId", "player_id", "seatToken", "seat_token", "sessionToken", "session_token", "userId", "user_id"].sort()
    );
    expect(stripIdentity({ userId: 1, a: { seat_token: 2, b: 3 } })).toEqual({ a: { b: 3 } });
  });
});
