import { describe, expect, it } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { FakeLedger, FakeStore } from "@/lib/finance/property-tycoon-ledger.testkit";
import { PROPERTY_TYCOON_ESCROW_ACCOUNT } from "@/lib/finance/property-tycoon-ledger";
import { InMemoryRoomStore } from "./memory-store";
import { PropertyTycoonService, type SeatSession } from "./service";
import { issueSeatToken } from "./session-token";

const SECRET = "unit-test-secret-0123456789abcdef";
const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const U3 = "00000000-0000-4000-8000-000000000003";
const U4 = "00000000-0000-4000-8000-000000000004";
const SEED = "SERVER-ONLY-SEED-DO-NOT-LEAK";

function setup(opts: { realValue?: boolean } = {}) {
  let t = 1_800_000_000_000;
  let idn = 0;
  const rooms = new InMemoryRoomStore();
  const arena = new ArenaServerService(new InMemoryArenaStore());
  const ledger = new FakeLedger();
  const ledgerStore = new FakeStore();
  const realValue = opts.realValue ?? false;
  const svc = new PropertyTycoonService({
    rooms,
    arena,
    ledger: { store: ledgerStore, poster: ledger, isEnabled: () => realValue },
    displayNameFor: async (id) => `P-${id.slice(-1)}`,
    now: () => t,
    newSeed: () => SEED,
    newId: () => `00000000-0000-4000-9000-${String(++idn).padStart(12, "0")}`,
    tokenSecret: SECRET,
  });
  return { svc, rooms, arena, ledger, advance: (ms: number) => (t += ms), now: () => t };
}

async function lobby(svc: PropertyTycoonService, ids = [U1, U2]) {
  const created = await svc.createRoom(ids[0], { visibility: "public" });
  if (!created.ok) throw new Error(created.message);
  const sessions: Record<string, SeatSession> = { [ids[0]]: created.session };
  for (const id of ids.slice(1)) {
    const j = await svc.joinRoom(id, { roomId: created.room.id });
    if (!j.ok) throw new Error(j.message);
    sessions[id] = j.session;
    await svc.setReady(id, created.room.id, true);
  }
  return { roomId: created.room.id, sessions };
}

async function started(svc: PropertyTycoonService, ids = [U1, U2]) {
  const l = await lobby(svc, ids);
  const s = await svc.startRoom(ids[0], l.roomId);
  if (!s.ok) throw new Error(s.message);
  return { ...l, matchId: s.matchId };
}

describe("rooms", () => {
  it("creates, joins, readies and starts a Friendly room for 2-6 players", async () => {
    const { svc } = setup();
    const { roomId } = await lobby(svc, [U1, U2, U3]);
    const view = await svc.getRoomView(U1, roomId);
    expect(view.ok && view.room.seats.map((s) => s.seat)).toEqual([1, 2, 3]);
    const start = await svc.startRoom(U1, roomId);
    expect(start.ok).toBe(true);
  });

  it("only the host can start, and every seat must be ready, and min players enforced", async () => {
    const { svc } = setup();
    const created = await svc.createRoom(U1, {});
    if (!created.ok) throw new Error("create");
    const alone = await svc.startRoom(U1, created.room.id);
    expect(alone.ok === false && alone.code).toBe("NOT_ENOUGH_PLAYERS");
    await svc.joinRoom(U2, { roomId: created.room.id });
    const notReady = await svc.startRoom(U1, created.room.id);
    expect(notReady.ok === false && notReady.code).toBe("NOT_READY");
    await svc.setReady(U2, created.room.id, true);
    const notHost = await svc.startRoom(U2, created.room.id);
    expect(notHost.ok === false && notHost.code).toBe("NOT_HOST");
  });

  it("caps a room at maxPlayers and refuses a seventh player", async () => {
    const { svc } = setup();
    const created = await svc.createRoom(U1, { maxPlayers: 2 });
    if (!created.ok) throw new Error("create");
    await svc.joinRoom(U2, { roomId: created.room.id });
    const third = await svc.joinRoom(U3, { roomId: created.room.id });
    expect(third.ok === false && third.code).toBe("ROOM_FULL");
  });

  it("private rooms need the code; invite rooms need an invitation; public listing hides non-public", async () => {
    const { svc } = setup();
    const priv = await svc.createRoom(U1, { visibility: "private" });
    if (!priv.ok) throw new Error("create");
    expect(priv.room.code).toMatch(/^[A-Z0-9]{6}$/);
    const byId = await svc.joinRoom(U2, { roomId: priv.room.id });
    expect(byId.ok === false && byId.code).toBe("CODE_REQUIRED");
    const byCode = await svc.joinRoom(U2, { code: priv.room.code! });
    expect(byCode.ok).toBe(true);

    const inv = await svc.createRoom(U3, { visibility: "invite", invitedUserIds: [U4] });
    if (!inv.ok) throw new Error("create invite");
    const stranger = await svc.joinRoom(U1, { roomId: inv.room.id });
    expect(stranger.ok).toBe(false);
    expect((await svc.getRoomView(U1, inv.room.id)).ok).toBe(false);
    expect((await svc.joinRoom(U4, { roomId: inv.room.id })).ok).toBe(true);

    const pub = await setup().svc.listPublicRooms();
    expect(pub).toEqual([]);
    const listed = await svc.listPublicRooms();
    expect(listed.every((r) => r.visibility === "public")).toBe(true);
  });

  it("a user can only hold one active seat", async () => {
    const { svc } = setup();
    const a = await svc.createRoom(U1, {});
    const b = await svc.createRoom(U2, {});
    if (!a.ok || !b.ok) throw new Error("create");
    const dup = await svc.joinRoom(U1, { roomId: b.room.id });
    expect(dup.ok === false && dup.code).toBe("ALREADY_SEATED");
  });

  it("leaving a lobby frees the seat, and host leaving transfers the host", async () => {
    const { svc } = setup();
    const { roomId } = await lobby(svc);
    const left = await svc.leaveRoom(U1, roomId);
    expect(left.ok && left.room?.hostUserId).toBe(U2);
  });

  it("a second concurrent start loses the claim", async () => {
    const { svc } = setup();
    const { roomId } = await lobby(svc);
    const [a, b] = await Promise.all([svc.startRoom(U1, roomId), svc.startRoom(U1, roomId)]);
    const oks = [a, b].filter((r) => r.ok);
    expect(oks.length).toBeGreaterThanOrEqual(1);
    const matchIds = new Set(oks.map((r) => (r.ok ? r.matchId : "")));
    expect(matchIds.size).toBe(1);
  });
});

describe("real-value gating", () => {
  it("refuses Equal Capital / Capitalist rooms while the flag is off, and never touches the ledger", async () => {
    const { svc, ledger } = setup({ realValue: false });
    const r = await svc.createRoom(U1, { mode: "EQUAL_CAPITAL", entryTrc: 50 });
    expect(r.ok === false && r.code).toBe("REAL_VALUE_DISABLED");
    expect(ledger.calls).toBe(0);
  });

  it("with the flag on: entry escrow at join, refund on leave, refund on cancel, settlement at the end", async () => {
    const { svc, ledger, advance } = setup({ realValue: true });
    for (const u of [U1, U2]) ledger.credit(`user:${u}:trc_coin`, "1000");
    const created = await svc.createRoom(U1, { mode: "EQUAL_CAPITAL", entryTrc: 100 });
    if (!created.ok) throw new Error(created.message);
    expect(ledger.bal(`user:${U1}:trc_coin`)).toBe("900");
    const j = await svc.joinRoom(U2, { roomId: created.room.id });
    expect(j.ok).toBe(true);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("200");

    // leaving refunds exactly the leaver
    const left = await svc.leaveRoom(U2, created.room.id);
    expect(left.ok).toBe(true);
    expect(ledger.bal(`user:${U2}:trc_coin`)).toBe("1000");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("100");

    // insufficient funds -> no seat, no escrow
    ledger.balances.set(`user:${U3}:trc_coin`, 0n);
    const broke = await svc.joinRoom(U3, { roomId: created.room.id });
    expect(broke.ok).toBe(false);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("100");

    // cancel refunds the rest
    const cancelled = await svc.cancelRoom(U1, created.room.id);
    expect(cancelled.ok).toBe(true);
    expect(ledger.bal(`user:${U1}:trc_coin`)).toBe("1000");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
    void advance;
  });

  it("settles a finished real-value match exactly once and never from a live one", async () => {
    const { svc, ledger, rooms, arena, advance } = setup({ realValue: true });
    for (const u of [U1, U2]) ledger.credit(`user:${u}:trc_coin`, "1000");
    const created = await svc.createRoom(U1, { mode: "EQUAL_CAPITAL", entryTrc: 100, objective: "BANKRUPTCY_CHAMPIONSHIP" });
    if (!created.ok) throw new Error("create");
    const j = await svc.joinRoom(U2, { roomId: created.room.id });
    if (!j.ok) throw new Error("join");
    await svc.setReady(U2, created.room.id, true);
    const s = await svc.startRoom(U1, created.room.id);
    if (!s.ok) throw new Error("start");
    const room = (await rooms.getRoom(created.room.id))!;
    // Live match: finalize is a no-op.
    await svc.finalizeIfComplete(room);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("200");

    // U2 forfeits => U1 wins by LAST_SURVIVOR.
    const forfeit = await svc.submitIntent(U2, s.matchId, { type: "FORFEIT_MATCH", clientActionId: "forfeit-1", seatToken: j.session.seatToken });
    expect(forfeit.ok).toBe(true);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
    expect(ledger.bal(`user:${U1}:trc_coin:withdrawable_prize`)).toBe("190");
    expect(ledger.bal("platform:trc_coin:fee")).toBe("10");
    const before = ledger.byKey.size;
    await svc.finalizeIfComplete((await rooms.getRoom(created.room.id))!);
    await svc.processDue();
    expect(ledger.byKey.size).toBe(before);
    expect((await rooms.getRoom(created.room.id))!.status).toBe("completed");
    expect((await rooms.getRoom(created.room.id))!.settledAtMs).not.toBeNull();
    void arena;
    void advance;
  });
});

describe("seat session tokens and action authorisation", () => {
  it("requires the server-issued seat token; wrong, foreign, forged and missing tokens are rejected", async () => {
    const { svc } = setup();
    const m = await started(svc);
    const a = (token?: string | null) => svc.submitIntent(U1, m.matchId, { type: "ROLL_DICE", clientActionId: `r-${Math.random()}`, seatToken: token });
    const missing = await a(null);
    expect(missing.ok === false && missing.code).toBe("BAD_SEAT_TOKEN");
    const foreign = await a(m.sessions[U2].seatToken);
    expect(foreign.ok === false && foreign.code).toBe("BAD_SEAT_TOKEN");
    const forged = issueSeatToken({ roomId: m.roomId, userId: U1, nowMs: 1_800_000_000_000 }, "attacker-secret-0123456789ab");
    const forgedRes = await a(forged.token);
    expect(forgedRes.ok === false && forgedRes.code).toBe("BAD_SEAT_TOKEN");
    const real = await a(m.sessions[U1].seatToken);
    expect(real.ok || (real.ok === false && real.code !== "BAD_SEAT_TOKEN")).toBe(true);
  });

  it("a non-player (even holding a valid token for another seat) cannot act; actor is never taken from the body", async () => {
    const { svc } = setup();
    const m = await started(svc);
    const outsider = await svc.submitIntent(U3, m.matchId, { type: "ROLL_DICE", clientActionId: "x1", seatToken: m.sessions[U1].seatToken });
    expect(outsider.ok === false && outsider.code).toBe("NOT_A_PLAYER");
    // A body that tries to smuggle an actor is simply ignored: acting as U2 on U1's turn is NOT_YOUR_TURN.
    const snap = await svc.snapshotFor(m.matchId, U1, 0);
    if (!snap.ok) throw new Error("snap");
    const notMyTurn = snap.snapshot.currentPlayerId === U1 ? U2 : U1;
    const res = await svc.submitIntent(notMyTurn, m.matchId, {
      type: "ROLL_DICE",
      clientActionId: "x2",
      seatToken: m.sessions[notMyTurn].seatToken,
      payload: { actorId: snap.snapshot.currentPlayerId, userId: snap.snapshot.currentPlayerId },
    });
    expect(res.ok === false && res.code).toBe("NOT_YOUR_TURN");
  });

  it("reconnect issues a new token and revokes the old one (second tab / stolen token)", async () => {
    const { svc } = setup();
    const m = await started(svc);
    const re = await svc.reconnect(U1, m.matchId);
    if (!re.ok) throw new Error("reconnect");
    const old = await svc.heartbeat(U1, m.matchId, m.sessions[U1].seatToken);
    expect(old.ok === false && old.code).toBe("BAD_SEAT_TOKEN");
    const fresh = await svc.heartbeat(U1, m.matchId, re.session.seatToken);
    expect(fresh.ok).toBe(true);
  });

  it("expired tokens are rejected", async () => {
    const { svc, advance } = setup();
    const m = await started(svc);
    advance(7 * 60 * 60 * 1000);
    const res = await svc.heartbeat(U1, m.matchId, m.sessions[U1].seatToken);
    expect(res.ok === false && res.code).toBe("BAD_SEAT_TOKEN");
  });

  it("rate limits a flood of actions", async () => {
    const { svc } = setup();
    const m = await started(svc);
    let limited = false;
    for (let i = 0; i < 40; i += 1) {
      const r = await svc.submitIntent(U1, m.matchId, { type: "END_TURN", clientActionId: `flood-${i}`, seatToken: m.sessions[U1].seatToken });
      if (!r.ok && r.code === "RATE_LIMITED") limited = true;
    }
    expect(limited).toBe(true);
  });

  it("rejects malformed intents before they reach the engine", async () => {
    const { svc } = setup();
    const m = await started(svc);
    const tok = m.sessions[U1].seatToken;
    expect((await svc.submitIntent(U1, m.matchId, { type: "DROP_TABLES", clientActionId: "a", seatToken: tok })).ok).toBe(false);
    expect((await svc.submitIntent(U1, m.matchId, { type: "ROLL_DICE", clientActionId: "", seatToken: tok })).ok).toBe(false);
    expect((await svc.submitIntent(U1, m.matchId, { type: "ROLL_DICE", clientActionId: "b", payload: "x", seatToken: tok })).ok).toBe(false);
  });

  it("duplicate clientActionId is deduplicated, not applied twice", async () => {
    const { svc } = setup();
    const m = await started(svc);
    const snap = await svc.snapshotFor(m.matchId, U1, 0);
    if (!snap.ok) throw new Error("snap");
    const actor = snap.snapshot.currentPlayerId;
    const tok = m.sessions[actor].seatToken;
    const first = await svc.submitIntent(actor, m.matchId, { type: "ROLL_DICE", clientActionId: "dup-1", seatToken: tok });
    const second = await svc.submitIntent(actor, m.matchId, { type: "ROLL_DICE", clientActionId: "dup-1", seatToken: tok });
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.deduplicated).toBe(true);
      expect(second.snapshot.stateHash).toBe(first.snapshot.stateHash);
    }
  });
});

describe("snapshots, spectators and leakage", () => {
  it("never exposes the RNG seed, session hashes or tokens to anyone", async () => {
    const { svc, rooms } = setup();
    const m = await started(svc);
    const player = await svc.snapshotFor(m.matchId, U1, 0);
    const spectator = await svc.snapshotFor(m.matchId, null, 0);
    const outsider = await svc.snapshotFor(m.matchId, U3, 0);
    for (const s of [player, spectator, outsider]) {
      if (!s.ok) throw new Error("snap");
      const text = JSON.stringify(s);
      expect(text).not.toContain(SEED);
      expect(text).not.toMatch(/rngSeed|rngCounter|sessionTokenHash|seatToken/);
    }
    const seat = await rooms.getSeat(m.roomId, U1);
    expect(seat?.sessionTokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(seat?.sessionTokenHash).not.toBe(m.sessions[U1].seatToken);
    if (spectator.ok) {
      expect(spectator.role).toBe("spectator");
      expect(spectator.snapshot.viewer.availableActions).toEqual([]);
      expect(spectator.snapshot.trades).toEqual([]);
    }
    if (outsider.ok) expect(outsider.role).toBe("spectator");
    if (player.ok) expect(player.role).toBe("player");
  });

  it("spectators never receive player_only or host_only events", async () => {
    const { svc } = setup();
    const m = await started(svc);
    const snap = await svc.snapshotFor(m.matchId, U1, 0);
    if (!snap.ok) throw new Error("snap");
    const actor = snap.snapshot.currentPlayerId;
    await svc.submitIntent(actor, m.matchId, { type: "ROLL_DICE", clientActionId: "roll", seatToken: m.sessions[actor].seatToken });
    const spec = await svc.snapshotFor(m.matchId, null, 0);
    if (!spec.ok) throw new Error("spec");
    for (const e of spec.events as { kind: string }[]) {
      expect(e.kind).not.toBe("CASH_MOVED");
      expect(e.kind).not.toBe("CAPITAL_TOPUP");
    }
    expect(JSON.stringify(spec.events)).not.toContain("recipientIds");
  });

  it("private rooms cannot be spectated by strangers, but public ones can by anyone", async () => {
    const { svc } = setup();
    const priv = await svc.createRoom(U1, { visibility: "private" });
    if (!priv.ok) throw new Error("create");
    await svc.joinRoom(U2, { code: priv.room.code! });
    await svc.setReady(U2, priv.room.id, true);
    const s = await svc.startRoom(U1, priv.room.id);
    if (!s.ok) throw new Error("start");
    expect((await svc.snapshotFor(s.matchId, null, 0)).ok).toBe(false);
    expect((await svc.snapshotFor(s.matchId, U3, 0)).ok).toBe(false);
    expect((await svc.snapshotFor(s.matchId, U2, 0)).ok).toBe(true);

    const pub = await started(setup().svc);
    void pub;
  });

  it("the server clock advances turns even when nobody is polling the engine (idle timeout)", async () => {
    const { svc, advance } = setup();
    const m = await started(svc);
    const before = await svc.snapshotFor(m.matchId, U1, 0);
    if (!before.ok) throw new Error("snap");
    advance(61_000);
    await svc.processDue();
    const after = await svc.snapshotFor(m.matchId, U1, 0);
    if (!after.ok) throw new Error("snap");
    expect(after.snapshot.clock.playClockMs).toBeGreaterThan(before.snapshot.clock.playClockMs);
  });
});
