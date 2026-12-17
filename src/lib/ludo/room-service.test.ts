import { describe, expect, it } from "vitest";
import { LUDO_BURN_ACCOUNT, LUDO_ESCROW_ACCOUNT, LUDO_FEE_ACCOUNT, LUDO_TREASURY_ACCOUNT } from "./ledger";
import { playToEnd, setup, type Ctx } from "./test-kit";

async function lobby(ctx: Ctx, playerCount = 3, extra: Partial<Parameters<Ctx["rooms"]["create"]>[1]> = {}) {
  const [host] = ctx.users;
  const res = await ctx.rooms.create(host.id, { name: "Friday night", rulesetId: "naija", playerCount, ...extra });
  if (!res.ok) throw new Error(`create failed: ${res.code}`);
  return res.view.room;
}

async function fillAndReady(ctx: Ctx, roomId: string, guests: number) {
  const host = ctx.users[0];
  const names = ctx.users.slice(1, 1 + guests).map((u) => u.username);
  const inv = await ctx.rooms.invite(host.id, roomId, names);
  if (!inv.ok) throw new Error(inv.code);
  for (const u of ctx.users.slice(1, 1 + guests)) {
    const acc = await ctx.rooms.respond(u.id, roomId, true);
    if (!acc.ok) throw new Error(`accept failed: ${acc.code}`);
    const rdy = await ctx.rooms.setReady(u.id, roomId, true);
    if (!rdy.ok) throw new Error(`ready failed: ${rdy.code}`);
  }
}

describe("private rooms (free while paid features are off)", () => {
  it("creates a room with the host seated and no fee while real value is off", async () => {
    const ctx = setup();
    const room = await lobby(ctx);
    expect(room.feeTrc).toBe(0);
    expect(room.feeState).toBe("none");
    expect(room.rulesetVersion).toBe("naija-1.0");
    expect(room.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(await ctx.store.listSeats(room.id)).toHaveLength(1);
  });

  it("validates input", async () => {
    const ctx = setup();
    const h = ctx.users[0].id;
    expect(await ctx.rooms.create(h, { name: "", rulesetId: "classic", playerCount: 2 })).toMatchObject({ ok: false, code: "BAD_NAME" });
    expect(await ctx.rooms.create(h, { name: "<script>", rulesetId: "classic", playerCount: 2 })).toMatchObject({ ok: false, code: "BAD_NAME" });
    expect(await ctx.rooms.create(h, { name: "ok", rulesetId: "ludo" as never, playerCount: 2 })).toMatchObject({ ok: false, code: "BAD_RULESET" });
    expect(await ctx.rooms.create(h, { name: "ok", rulesetId: "classic", playerCount: 9 })).toMatchObject({ ok: false, code: "BAD_PLAYER_COUNT" });
  });

  it("invites by TRC ID (username or user id), reports unknown ids, and limits capacity", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 3);
    const host = ctx.users[0];
    const res = await ctx.rooms.invite(host.id, room.id, ["@player2", ctx.users[2].id, "nobody-here", host.username, "player4"]);
    expect(res.ok && res.invited.sort()).toEqual(["player2", "player3"]);
    expect(res.ok && res.unknown).toEqual(["nobody-here"]);
    expect(res.ok && res.skipped.sort()).toEqual(["player1", "player4"]); // the host themself, and over capacity
  });

  it("only invited users can join, and only the host can invite, start or kick", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 2);
    const [host, g1, g2] = ctx.users;
    expect(await ctx.rooms.respond(g1.id, room.id, true)).toMatchObject({ ok: false, code: "NO_INVITE" });
    expect(await ctx.rooms.invite(g1.id, room.id, [g2.username])).toMatchObject({ ok: false, code: "NOT_HOST" });
    await ctx.rooms.invite(host.id, room.id, [g1.username]);
    expect(await ctx.rooms.start(g1.id, room.id)).toMatchObject({ ok: false, code: "NOT_HOST" });
    expect((await ctx.rooms.respond(g1.id, room.id, true)).ok).toBe(true);
    expect(await ctx.rooms.kick(g1.id, room.id, host.id)).toMatchObject({ ok: false, code: "NOT_HOST" });
    // A stranger cannot even read the room.
    expect(await ctx.rooms.view(room.id, g2.id)).toMatchObject({ ok: false, code: "NOT_IN_ROOM" });
  });

  it("requires everyone to be ready, and starts exactly one match even on a double click", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 3);
    const host = ctx.users[0];
    await ctx.rooms.invite(host.id, room.id, [ctx.users[1].username, ctx.users[2].username]);
    await ctx.rooms.respond(ctx.users[1].id, room.id, true);
    await ctx.rooms.respond(ctx.users[2].id, room.id, true);
    expect(await ctx.rooms.start(host.id, room.id)).toMatchObject({ ok: false, code: "NOT_READY" });
    await ctx.rooms.setReady(ctx.users[1].id, room.id, true);
    await ctx.rooms.setReady(ctx.users[2].id, room.id, true);
    const [s1, s2] = await Promise.all([ctx.rooms.start(host.id, room.id), ctx.rooms.start(host.id, room.id)]);
    expect([s1.ok, s2.ok].filter(Boolean)).toHaveLength(1);
    expect(await ctx.store.listMatches({ roomId: room.id })).toHaveLength(1);
    const view = await ctx.rooms.view(room.id, host.id);
    expect(view.ok && view.view.room.status).toBe("in_progress");
    expect(view.ok && view.view.room.matchId).toBeTruthy();
  });

  it("will not start a short room unless computer fill is on, then fills with the chosen AI level", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 4);
    const host = ctx.users[0];
    expect(await ctx.rooms.start(host.id, room.id)).toMatchObject({ ok: false, code: "ROOM_NOT_FULL" });
    await ctx.rooms.setAiFill(host.id, room.id, true, "hard");
    await fillAndReady(ctx, room.id, 1);
    const started = await ctx.rooms.start(host.id, room.id);
    expect(started.ok).toBe(true);
    const players = await ctx.store.getPlayers((started as { matchId: string }).matchId);
    expect(players).toHaveLength(4);
    expect(players.filter((p) => p.isAi)).toHaveLength(2);
    expect(players.filter((p) => p.isAi).every((p) => p.aiDifficulty === "hard")).toBe(true);
  });

  it("supports leave, kick and re-invite; a left seat can be reused", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 2);
    const [host, g1] = ctx.users;
    await ctx.rooms.invite(host.id, room.id, [g1.username]);
    await ctx.rooms.respond(g1.id, room.id, true);
    expect(await ctx.rooms.leave(g1.id, room.id)).toMatchObject({ ok: true, closed: false });
    expect(await ctx.rooms.respond(g1.id, room.id, true)).toMatchObject({ ok: false, code: "NO_INVITE" });
    await ctx.rooms.invite(host.id, room.id, [g1.username]);
    expect((await ctx.rooms.respond(g1.id, room.id, true)).ok).toBe(true);
    expect((await ctx.rooms.kick(host.id, room.id, g1.id)).ok).toBe(true);
    expect(await ctx.store.listSeats(room.id)).toHaveLength(1);
  });

  it("a guest cannot be in two rooms or a room and a match", async () => {
    const ctx = setup();
    const roomA = await lobby(ctx, 2);
    const [host, g1] = ctx.users;
    await ctx.rooms.invite(host.id, roomA.id, [g1.username]);
    await ctx.rooms.respond(g1.id, roomA.id, true);
    const other = ctx.users[5];
    const roomB = (await ctx.rooms.create(other.id, { name: "Other", rulesetId: "classic", playerCount: 2 }));
    expect(roomB.ok).toBe(true);
    if (roomB.ok) {
      await ctx.rooms.invite(other.id, roomB.view.room.id, [g1.username]);
      expect(await ctx.rooms.respond(g1.id, roomB.view.room.id, true)).toMatchObject({ ok: false, code: "IN_ROOM" });
    }
  });

  it("expires idle lobbies and drops disconnected guests", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 3);
    await fillAndReady(ctx, room.id, 1);
    const settings = await ctx.store.getSettings();
    ctx.clock.t += (settings.reconnectGraceSeconds + 5) * 1000;
    expect((await ctx.rooms.sweep()).dropped).toBe(1);
    expect(await ctx.store.listSeats(room.id)).toHaveLength(1);
    ctx.clock.t += settings.roomTtlMinutes * 60_000;
    expect((await ctx.rooms.sweep()).expired).toBe(1);
    const v = await ctx.rooms.view(room.id, ctx.users[0].id);
    expect(v.ok && v.view.room.status).toBe("expired");
    expect(await ctx.rooms.start(ctx.users[0].id, room.id)).toMatchObject({ ok: false, code: "ROOM_CLOSED" });
  });

  it("offers a rematch to the same players after the match, once", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 2);
    await fillAndReady(ctx, room.id, 1);
    const started = await ctx.rooms.start(ctx.users[0].id, room.id);
    const matchId = (started as { matchId: string }).matchId;
    expect(await ctx.rooms.rematch(ctx.users[0].id, room.id)).toMatchObject({ ok: false, code: "NOT_FINISHED" });
    await playToEnd(ctx, matchId);
    expect((await ctx.rooms.view(room.id, ctx.users[0].id)) as { view: { room: { status: string } } }).toMatchObject({ view: { room: { status: "completed" } } });
    const r1 = await ctx.rooms.rematch(ctx.users[0].id, room.id);
    const r2 = await ctx.rooms.rematch(ctx.users[0].id, room.id);
    expect(r1.ok && r2.ok && r1.view.room.id).toBe(r2.ok ? r2.view.room.id : "");
    expect(r1.ok && r1.view.room.rematchOf).toBe(room.id);
    const invites = await ctx.store.listInvitesForUser(ctx.users[1].id);
    expect(invites).toHaveLength(1);
    expect(await ctx.rooms.rematch(ctx.users[1].id, room.id)).toMatchObject({ ok: false, code: "NOT_HOST" });
  });
});

describe("room hosting fee (real value on)", () => {
  it("charges the host once; guests play free; the fee settles to revenue/treasury/burn on completion", async () => {
    const ctx = setup({ paid: true });
    await ctx.store.updateSettings({ revenueBps: 7000, treasuryBps: 2000, burnBps: 1000 }, ctx.users[0].id);
    const room = await lobby(ctx, 2);
    expect(room.feeTrc).toBe(5);
    expect(room.feeState).toBe("held");
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(995);
    await fillAndReady(ctx, room.id, 1);
    expect(ctx.coin.walletBal(ctx.users[1].id)).toBe(1000); // guest pays nothing
    const started = await ctx.rooms.start(ctx.users[0].id, room.id);
    const matchId = (started as { matchId: string }).matchId;
    await playToEnd(ctx, matchId);
    await ctx.rooms.sweep();
    await ctx.rooms.sweep(); // idempotent
    expect(ctx.coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
    expect(ctx.coin.bal(LUDO_FEE_ACCOUNT)).toBeCloseTo(3.5, 6);
    expect(ctx.coin.bal(LUDO_TREASURY_ACCOUNT)).toBeCloseTo(1, 6);
    expect(ctx.coin.bal(LUDO_BURN_ACCOUNT)).toBeCloseTo(0.5, 6);
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(995);
    expect((await ctx.store.getRoom(room.id))!.feeState).toBe("settled");
  });

  it("refunds the host when the room is cancelled or expires, per the refund policy", async () => {
    const ctx = setup({ paid: true });
    const a = await lobby(ctx, 2);
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(995);
    const cancelled = await ctx.rooms.cancel(ctx.users[0].id, a.id);
    expect(cancelled).toMatchObject({ ok: true, refunded: "5" });
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1000);
    expect(await ctx.rooms.cancel(ctx.users[0].id, a.id)).toMatchObject({ ok: false, code: "ROOM_CLOSED" });
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1000);

    await ctx.store.updateSettings({ expiryRefundBps: 5000 }, ctx.users[0].id);
    const host2 = ctx.users[3];
    const made = await ctx.rooms.create(host2.id, { name: "Expiring", rulesetId: "classic", playerCount: 2 });
    expect(made.ok).toBe(true);
    ctx.clock.t += 3 * 3_600_000;
    await ctx.rooms.sweep();
    expect(ctx.coin.walletBal(host2.id)).toBeCloseTo(997.5, 6); // half back, half retained as revenue
    expect(ctx.coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
  });

  it("refuses to create a room the host cannot pay for and leaves no charge", async () => {
    const ctx = setup({ paid: true });
    ctx.coin.fund(ctx.users[0].id, 1);
    const res = await ctx.rooms.create(ctx.users[0].id, { name: "Broke", rulesetId: "classic", playerCount: 2 });
    expect(res).toMatchObject({ ok: false, code: "INSUFFICIENT_FUNDS_OR_REJECTED", status: 402 });
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1);
    expect(await ctx.store.listRooms({ status: "lobby" })).toHaveLength(0);
  });

  it("refunds per the abandoned policy when a started match is cancelled", async () => {
    const ctx = setup({ paid: true });
    await ctx.store.updateSettings({ abandonedRefundBps: 10_000 }, ctx.users[0].id);
    const room = await lobby(ctx, 2);
    await fillAndReady(ctx, room.id, 1);
    const started = await ctx.rooms.start(ctx.users[0].id, room.id);
    await ctx.matches.cancelMatch((started as { matchId: string }).matchId, "abandoned");
    await ctx.rooms.sweep();
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1000);
    expect((await ctx.store.getRoom(room.id))!.status).toBe("cancelled");
  });
});

describe("staff cancellation", () => {
  it("adminCancel closes a lobby and a running room match", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 2);
    await fillAndReady(ctx, room.id, 1);
    expect(await ctx.rooms.adminCancel(room.id)).toMatchObject({ ok: true });
    expect((await ctx.store.getRoom(room.id))!.status).toBe("cancelled");
    expect(await ctx.rooms.adminCancel(room.id)).toMatchObject({ ok: false, code: "ROOM_CLOSED" });
    expect(await ctx.rooms.adminCancel("missing")).toMatchObject({ ok: false, code: "ROOM_NOT_FOUND" });
  });

  it("adminCancel abandons a started room match and closes the room", async () => {
    const ctx = setup();
    const room = await lobby(ctx, 2);
    await fillAndReady(ctx, room.id, 1);
    const started = await ctx.rooms.start(ctx.users[0].id, room.id);
    expect(started.ok).toBe(true);
    expect(await ctx.rooms.adminCancel(room.id)).toMatchObject({ ok: true });
    const after = (await ctx.store.getRoom(room.id))!;
    expect(["cancelled", "completed"]).toContain(after.status);
    expect((await ctx.store.getMatch(after.matchId!))!.status).toBe("abandoned");
  });
});
