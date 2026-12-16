import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TYCOON_INTENT_TYPES } from "@/lib/games/property-tycoon/types";
import {
  BRIDGE_PROTOCOL,
  FORBIDDEN_PAYLOAD_KEYS,
  GAME_SOURCE,
  HOST_MESSAGE_TYPES,
  HOST_SOURCE,
  TycoonBridgeHost,
  UI_REQUEST_KINDS,
  stripIdentity,
  type GameActionRequest,
  type UiRequestKind,
} from "./bridge-host";

const ORIGIN = "https://trc.example";

function setup(overrides: { nonce?: string; maxPerSecond?: number; now?: () => number } = {}) {
  const posts: { message: Record<string, unknown>; target: string }[] = [];
  const frame = { postMessage: (message: unknown, target: string) => posts.push({ message: message as Record<string, unknown>, target }) };
  const actions: GameActionRequest[] = [];
  const ui: { kind: UiRequestKind; payload: Record<string, unknown> }[] = [];
  const handshake = vi.fn();
  const host = new TycoonBridgeHost({
    frameWindow: () => frame,
    hostOrigin: ORIGIN,
    nonce: overrides.nonce ?? "n".repeat(32),
    now: overrides.now,
    maxPerSecond: overrides.maxPerSecond,
    handlers: { onGameAction: (a) => actions.push(a), onUiRequest: (kind, payload) => ui.push({ kind, payload }), onHandshake: handshake },
  });
  const ev = (data: unknown, over: { origin?: string; source?: unknown } = {}) => ({ origin: over.origin ?? ORIGIN, source: over.source ?? frame, data });
  const msg = (extra: Record<string, unknown>) => ({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, nonce: "n".repeat(32), ...extra });
  return { host, frame, posts, actions, ui, handshake, ev, msg };
}

describe("TycoonBridgeHost handshake", () => {
  it("answers GODOT_READY with HOST_INIT to the exact origin (never a wildcard)", () => {
    const t = setup();
    expect(t.host.handleMessage(t.ev({ source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GODOT_READY" }))).toBe(true);
    expect(t.posts).toHaveLength(1);
    expect(t.posts[0].target).toBe(ORIGIN);
    expect(t.posts[0].target).not.toBe("*");
    expect(t.posts[0].message).toMatchObject({ source: HOST_SOURCE, protocol: BRIDGE_PROTOCOL, type: "HOST_INIT", nonce: "n".repeat(32) });
    expect(t.handshake).toHaveBeenCalled();
  });

  it("re-sends the SAME nonce on retry so a reloaded game recovers (and a second HOST_INIT cannot rebind Godot)", () => {
    const t = setup();
    const ready = { source: GAME_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GODOT_READY" };
    t.host.handleMessage(t.ev(ready));
    t.host.handleMessage(t.ev(ready));
    expect(t.posts.map((p) => p.message.nonce)).toEqual(["n".repeat(32), "n".repeat(32)]);
  });

  it("refuses wildcard / malformed host origins at construction", () => {
    for (const bad of ["*", "", "https://*", "javascript:alert(1)", "https://evil.com/path"]) {
      expect(() => new TycoonBridgeHost({ frameWindow: () => null, hostOrigin: bad, handlers: { onGameAction() {}, onUiRequest() {} } })).toThrow();
    }
  });

  it("generates a long random nonce when none is supplied or a short one is", () => {
    const a = new TycoonBridgeHost({ frameWindow: () => null, hostOrigin: ORIGIN, nonce: "short", handlers: { onGameAction() {}, onUiRequest() {} } });
    const b = new TycoonBridgeHost({ frameWindow: () => null, hostOrigin: ORIGIN, handlers: { onGameAction() {}, onUiRequest() {} } });
    expect(a.nonce.length).toBeGreaterThanOrEqual(16);
    expect(b.nonce.length).toBeGreaterThanOrEqual(16);
    expect(a.nonce).not.toBe(b.nonce);
  });
});

describe("TycoonBridgeHost inbound validation", () => {
  it("drops messages from other windows or other origins", () => {
    const t = setup();
    const m = t.msg({ type: "GAME_ACTION", seq: 1, action: { type: "ROLL_DICE", clientActionId: "a1" } });
    expect(t.host.handleMessage(t.ev(m, { source: {} }))).toBe(false);
    expect(t.host.lastRejectReason).toBe("wrong_source");
    expect(t.host.handleMessage(t.ev(m, { origin: "https://evil.example" }))).toBe(false);
    expect(t.host.lastRejectReason).toBe("wrong_origin");
    expect(t.actions).toHaveLength(0);
  });

  it("drops everything when the iframe is gone", () => {
    const t = setup();
    const host = new TycoonBridgeHost({ frameWindow: () => null, hostOrigin: ORIGIN, handlers: { onGameAction() {}, onUiRequest() {} } });
    expect(host.handleMessage(t.ev({}))).toBe(false);
  });

  it("requires the echoed nonce and a strictly increasing seq", () => {
    const t = setup();
    expect(t.host.handleMessage(t.ev({ ...t.msg({ type: "GAME_ACTION", seq: 1, action: { type: "ROLL_DICE", clientActionId: "a1" } }), nonce: "x".repeat(32) }))).toBe(false);
    expect(t.host.lastRejectReason).toBe("bad_nonce");
    expect(t.host.handleMessage(t.ev(t.msg({ type: "GAME_ACTION", seq: 1, action: { type: "ROLL_DICE", clientActionId: "a1" } })))).toBe(true);
    expect(t.host.handleMessage(t.ev(t.msg({ type: "GAME_ACTION", seq: 1, action: { type: "ROLL_DICE", clientActionId: "a2" } })))).toBe(false);
    expect(t.host.lastRejectReason).toBe("replayed_seq");
    expect(t.actions.map((a) => a.clientActionId)).toEqual(["a1"]);
  });

  it("rejects intents that are not on the allow-list, and bad client action ids", () => {
    const t = setup();
    expect(t.host.handleMessage(t.ev(t.msg({ type: "GAME_ACTION", seq: 1, action: { type: "GIVE_ME_MONEY", clientActionId: "a" } })))).toBe(false);
    expect(t.host.lastRejectReason).toBe("unknown_intent");
    expect(t.host.handleMessage(t.ev(t.msg({ type: "GAME_ACTION", seq: 2, action: { type: "ROLL_DICE", clientActionId: "" } })))).toBe(false);
    expect(t.host.handleMessage(t.ev(t.msg({ type: "GAME_ACTION", seq: 3, action: { type: "ROLL_DICE", clientActionId: "z".repeat(121) } })))).toBe(false);
    expect(t.actions).toHaveLength(0);
  });

  it("accepts every engine intent type", () => {
    const t = setup();
    let seq = 0;
    for (const type of TYCOON_INTENT_TYPES) {
      seq += 1;
      expect(t.host.handleMessage(t.ev(t.msg({ type: "GAME_ACTION", seq, action: { type, clientActionId: `id${seq}` } })))).toBe(true);
    }
    expect(t.actions).toHaveLength(TYCOON_INTENT_TYPES.length);
  });

  it("strips actor / user / seat-token keys at every depth before they reach the API layer", () => {
    const t = setup();
    t.host.handleMessage(
      t.ev(
        t.msg({
          type: "GAME_ACTION",
          seq: 1,
          action: {
            type: "PROPOSE_TRADE",
            clientActionId: "a1",
            payload: { actorId: "attacker", toPlayerId: "p2", offer: { cash: 100, userId: "u1", nested: [{ seatToken: "s", ok: 1 }] }, __proto__: { polluted: true } },
          },
        })
      )
    );
    expect(t.actions[0].payload).toEqual({ toPlayerId: "p2", offer: { cash: 100, nested: [{ ok: 1 }] } });
    expect(JSON.stringify(t.actions[0])).not.toMatch(/attacker|seatToken|userId|actorId/);
  });

  it("allow-lists UI request kinds and sanitizes their payload", () => {
    const t = setup();
    expect(t.host.handleMessage(t.ev(t.msg({ type: "UI_REQUEST", seq: 1, kind: "DROP_TABLES", payload: {} })))).toBe(false);
    expect(t.host.handleMessage(t.ev(t.msg({ type: "UI_REQUEST", seq: 2, kind: "CHAT_SEND", payload: { body: "hi", userId: "x" } })))).toBe(true);
    expect(t.ui).toEqual([{ kind: "CHAT_SEND", payload: { body: "hi" } }]);
    for (const k of UI_REQUEST_KINDS) expect(typeof k).toBe("string");
  });

  it("rejects oversized or non-object payloads", () => {
    const t = setup();
    expect(t.host.handleMessage(t.ev(t.msg({ type: "UI_REQUEST", seq: 1, kind: "CHAT_SEND", payload: { body: "x".repeat(9000) } })))).toBe(false);
    expect(t.host.handleMessage(t.ev(t.msg({ type: "UI_REQUEST", seq: 2, kind: "CHAT_SEND", payload: "str" })))).toBe(false);
    expect(t.host.handleMessage(t.ev("not an object"))).toBe(false);
    expect(t.host.handleMessage(t.ev(null))).toBe(false);
    expect(t.host.handleMessage(t.ev({ source: "OTHER", protocol: BRIDGE_PROTOCOL }))).toBe(false);
    expect(t.host.handleMessage(t.ev({ source: GAME_SOURCE, protocol: "v0", type: "GODOT_READY" }))).toBe(false);
  });

  it("rate-limits a flooding game", () => {
    let now = 1_000_000;
    const t = setup({ maxPerSecond: 5, now: () => now });
    let accepted = 0;
    for (let i = 1; i <= 20; i += 1) {
      if (t.host.handleMessage(t.ev(t.msg({ type: "UI_REQUEST", seq: i, kind: "CHAT_SEND", payload: { body: "x" } })))) accepted += 1;
    }
    expect(accepted).toBe(5);
    now += 1500;
    expect(t.host.handleMessage(t.ev(t.msg({ type: "UI_REQUEST", seq: 21, kind: "CHAT_SEND", payload: { body: "x" } })))).toBe(true);
  });
});

describe("TycoonBridgeHost outbound", () => {
  it("sends typed messages carrying the nonce to the exact origin", () => {
    const t = setup();
    t.host.send("GAME_SNAPSHOT", { schema: "x", snapshotVersion: 3 });
    expect(t.posts[0].target).toBe(ORIGIN);
    expect(t.posts[0].message).toMatchObject({ source: HOST_SOURCE, protocol: BRIDGE_PROTOCOL, type: "GAME_SNAPSHOT", nonce: "n".repeat(32), data: { snapshotVersion: 3 } });
  });
});

describe("stripIdentity", () => {
  it("is depth-limited and does not mutate the input", () => {
    const input = { a: { userId: "u", b: 1 } };
    expect(stripIdentity(input)).toEqual({ a: { b: 1 } });
    expect(input.a.userId).toBe("u");
    let deep: Record<string, unknown> = {};
    const root = deep;
    for (let i = 0; i < 20; i += 1) {
      deep.n = {};
      deep = deep.n as Record<string, unknown>;
    }
    expect(JSON.stringify(stripIdentity(root))).toContain("null");
  });
});

describe("Godot parity", () => {
  const gd = readFileSync(path.join(process.cwd(), "clients/lagos-property-tycoon/scripts/core/bridge_protocol.gd"), "utf8");
  const listOf = (name: string) => {
    const m = gd.match(new RegExp(`const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\]`));
    expect(m, `${name} list in bridge_protocol.gd`).toBeTruthy();
    return [...(m as RegExpMatchArray)[1].matchAll(/"([A-Za-z_]+)"/g)].map((x) => x[1]);
  };

  it("host and game agree on protocol + sources", () => {
    expect(gd).toContain(`const PROTOCOL := "${BRIDGE_PROTOCOL}"`);
    expect(gd).toContain(`const HOST_SOURCE := "${HOST_SOURCE}"`);
    expect(gd).toContain(`const GAME_SOURCE := "${GAME_SOURCE}"`);
  });

  it("identity-key strip list is identical on both sides", () => {
    expect(listOf("FORBIDDEN_PAYLOAD_KEYS").sort()).toEqual([...FORBIDDEN_PAYLOAD_KEYS].sort());
  });

  it("UI request kinds are identical on both sides", () => {
    expect(listOf("UI_REQUEST_KINDS").sort()).toEqual([...UI_REQUEST_KINDS].sort());
  });

  it("host message types match what Godot accepts inbound", () => {
    const inbound = listOf("INBOUND_TYPES").sort();
    expect(inbound).toEqual([...HOST_MESSAGE_TYPES].sort());
  });
});
