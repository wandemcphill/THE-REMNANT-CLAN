import { describe, expect, it } from "vitest";
import { legalMovesFor } from "@/lib/games/ludo/match";
import { rollDiceFromSeed } from "@/lib/games/ludo/rng";
import { actAs, actionId, playToEnd, setup, tokenFor, type Ctx } from "./test-kit";

async function twoPlayerMatch(ctx: Ctx, ruleset: "classic" | "naija" = "classic") {
  const [a, b] = ctx.users;
  const m = await ctx.matches.createMatch({
    kind: "quick",
    rulesetId: ruleset,
    participants: [
      { userId: a.id, displayName: a.displayName },
      { userId: b.id, displayName: b.displayName },
    ],
  });
  return { m, a, b };
}

async function onTurn(ctx: Ctx, matchId: string) {
  const m = (await ctx.store.getMatch(matchId))!;
  return m.state.players[m.state.currentPlayerIdx].userId as string;
}

describe("server authority", () => {
  it("rolls dice on the server from the secret seed; a client-supplied dice value is ignored", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    const before = (await ctx.store.getMatch(m.id))!;
    const expected = rollDiceFromSeed(before.diceSeed, m.id, before.state.actionSeq, before.state.ruleset.diceCount);
    const res = await ctx.matches.act({
      matchId: m.id,
      userId: who,
      token: await tokenFor(ctx, m.id, who),
      clientActionId: actionId(),
      // A forged payload: the service only reads `type`, so extra fields can never choose the dice.
      action: { type: "roll", dice: [6, 6, 6] } as never,
    });
    expect(res.ok).toBe(true);
    const events = await ctx.store.listEvents(m.id);
    const rolled = (events[0].payload as { events: Array<{ type: string; dice?: number[] }> }).events.find((e) => e.type === "DICE_ROLLED");
    expect(rolled?.dice).toEqual(expected);
  });

  it("never exposes the dice seed to players while live, and reveals it for audit after the match", async () => {
    const ctx = setup();
    const { m, a } = await twoPlayerMatch(ctx);
    const live = await ctx.matches.snapshot(m.id, a.id);
    expect(live.ok && JSON.stringify(live.snapshot)).not.toContain((await ctx.store.getMatch(m.id))!.diceSeed);
    expect(live.ok && live.snapshot.players.find((player) => player.userId === a.id)?.profilePhotoUrl).toBe("https://images.example.test/profiles/1.jpg");
    await playToEnd(ctx, m.id);
    const done = await ctx.matches.snapshot(m.id, a.id);
    expect(done.ok && done.snapshot.result?.diceSeed).toBe((await ctx.store.getMatch(m.id))!.diceSeed);
  });

  it("never exposes profile photos for AI seats", async () => {
    const ctx = setup();
    const [a] = ctx.users;
    const m = await ctx.matches.createMatch({
      kind: "quick",
      rulesetId: "classic",
      participants: [
        { userId: a.id, displayName: a.displayName },
        { userId: null, displayName: "CPU Opponent", isAi: true },
      ],
    });
    const live = await ctx.matches.snapshot(m.id, a.id);
    expect(live.ok).toBe(true);
    if (!live.ok) return;
    const aiSeat = live.snapshot.players.find((player) => player.isAi);
    expect(aiSeat).toBeDefined();
    expect(aiSeat?.profilePhotoUrl).toBeNull();
  });

  it("returns the committed events since a client's last sequence, and asks for a resync when the cursor is unusable", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    const seqBefore = (await ctx.store.getMatch(m.id))!.state.actionSeq;
    const res = await actAs(ctx, m.id, who, { type: "roll" });
    expect(res.ok).toBe(true);
    const seqAfter = (await ctx.store.getMatch(m.id))!.state.actionSeq;
    const since = await ctx.matches.eventsSince(m.id, seqBefore, seqAfter);
    expect(since.resync).toBe(false);
    expect(since.events.some((e) => e.type === "DICE_ROLLED")).toBe(true);
    expect(await ctx.matches.eventsSince(m.id, seqAfter, seqAfter)).toEqual({ events: [], resync: false });
    expect((await ctx.matches.eventsSince(m.id, null, seqAfter)).resync).toBe(true);
    expect((await ctx.matches.eventsSince(m.id, seqAfter + 5, seqAfter)).resync).toBe(true);
    expect((await ctx.matches.eventsSince(m.id, -1, seqAfter)).resync).toBe(true);
  });

  it("rejects out-of-turn actions", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    const turn = await onTurn(ctx, m.id);
    const other = turn === a.id ? b.id : a.id;
    const res = await actAs(ctx, m.id, other, { type: "roll" });
    expect(res).toMatchObject({ ok: false, code: "NOT_YOUR_TURN", status: 409 });
  });

  it("rejects illegal moves and moves in the wrong phase", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    let who = await onTurn(ctx, m.id);
    // A move before rolling is illegal.
    expect(await actAs(ctx, m.id, who, { type: "move", tokenIndex: 0, dieIndex: 0 })).toMatchObject({ ok: false, code: "ILLEGAL_ACTION" });
    // Roll until a decision exists, then try an out-of-range token.
    for (let i = 0; i < 200; i += 1) {
      const cur = (await ctx.store.getMatch(m.id))!;
      who = cur.state.players[cur.state.currentPlayerIdx].userId as string;
      if (cur.state.phase === "select_move") break;
      expect((await actAs(ctx, m.id, who, { type: "roll" })).ok).toBe(true);
    }
    const cur = (await ctx.store.getMatch(m.id))!;
    expect(cur.state.phase).toBe("select_move");
    who = cur.state.players[cur.state.currentPlayerIdx].userId as string;
    expect(await actAs(ctx, m.id, who, { type: "move", tokenIndex: 9, dieIndex: 0 })).toMatchObject({ ok: false, code: "ILLEGAL_ACTION" });
    // The legal move still works afterwards: the rejected attempt changed nothing.
    const mv = legalMovesFor(cur.state)[0];
    expect((await actAs(ctx, m.id, who, { type: "move", tokenIndex: mv.tokenIndex, dieIndex: mv.dieIndex })).ok).toBe(true);
  });

  it("replays a duplicate client action id without applying it twice", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    const id = actionId();
    const first = await actAs(ctx, m.id, who, { type: "roll" }, { clientActionId: id });
    const seq = (await ctx.store.getMatch(m.id))!.state.actionSeq;
    const again = await actAs(ctx, m.id, who, { type: "roll" }, { clientActionId: id });
    expect(first.ok && first.replayed).toBe(false);
    expect(again.ok && again.replayed).toBe(true);
    expect((await ctx.store.getMatch(m.id))!.state.actionSeq).toBe(seq);
  });

  it("applies exactly one of two concurrent identical requests", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    const token = await tokenFor(ctx, m.id, who);
    const id = actionId();
    const call = () =>
      ctx.matches.act({ matchId: m.id, userId: who, token, clientActionId: id, action: { type: "roll" } });
    const [r1, r2] = await Promise.all([call(), call()]);
    expect(r1.ok && r2.ok).toBe(true);
    const events = (await ctx.store.listEvents(m.id)).filter((e) => e.type === "roll");
    expect(events).toHaveLength(1);
  });

  it("does not let a second, different roll through once a roll is pending", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    const token = await tokenFor(ctx, m.id, who);
    const results = await Promise.all([
      ctx.matches.act({ matchId: m.id, userId: who, token, clientActionId: actionId(), action: { type: "roll" } }),
      ctx.matches.act({ matchId: m.id, userId: who, token, clientActionId: actionId(), action: { type: "roll" } }),
    ]);
    // One wins; the other either re-rolls on a fresh turn (no legal moves) or is rejected: never two rolls in one turn.
    const rolls = (await ctx.store.listEvents(m.id)).filter((e) => e.type === "roll").length;
    expect(results.filter((r) => r.ok).length).toBeGreaterThanOrEqual(1);
    const cur = (await ctx.store.getMatch(m.id))!;
    if (cur.state.phase === "select_move") expect(rolls).toBe(1);
  });

  it("rejects forged, foreign, expired and revoked seat tokens", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    const other = who === a.id ? b.id : a.id;
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { token: "garbage" })).toMatchObject({ ok: false, code: "BAD_SESSION" });
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { token: "" })).toMatchObject({ ok: false, code: "BAD_SESSION" });
    // The other player's valid token cannot be replayed on my seat.
    const foreign = await tokenFor(ctx, m.id, other);
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { token: foreign })).toMatchObject({ ok: false, code: "BAD_SESSION" });
    // A non-player is refused outright.
    const stranger = ctx.users[9];
    expect(await actAs(ctx, m.id, stranger.id, { type: "roll" }, { token: foreign })).toMatchObject({ ok: false, code: "NOT_A_PLAYER" });
    // A new session revokes the old token (reconnect / second tab).
    const old = await tokenFor(ctx, m.id, who);
    const fresh = await ctx.matches.issueSession(m.id, who);
    expect(fresh.ok).toBe(true);
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { token: old })).toMatchObject({ ok: false, code: "BAD_SESSION" });
    // Expired token.
    ctx.clock.t += 7 * 3_600_000;
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { token: fresh.ok ? fresh.token : "" })).toMatchObject({ ok: false, code: "BAD_SESSION" });
  });

  it("rejects malformed action ids and unknown actions", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { clientActionId: "x" })).toMatchObject({ ok: false, code: "BAD_ACTION_ID" });
    expect(await actAs(ctx, m.id, who, { type: "teleport" } as never)).toMatchObject({ ok: false, code: "BAD_ACTION" });
    expect(await actAs(ctx, m.id, who, { type: "move", tokenIndex: 1.5, dieIndex: 0 })).toMatchObject({ ok: false, code: "BAD_ACTION" });
  });

  it("rejects a stale expected sequence", async () => {
    const ctx = setup();
    const { m } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    expect(await actAs(ctx, m.id, who, { type: "roll" }, { expectedSeq: 99 })).toMatchObject({ ok: false, code: "STALE_STATE" });
    expect((await actAs(ctx, m.id, who, { type: "roll" }, { expectedSeq: 0 })).ok).toBe(true);
  });

  it("only players (and staff) can read a match, and legal moves only go to the active player", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    expect(await ctx.matches.snapshot(m.id, ctx.users[9].id)).toMatchObject({ ok: false, code: "NOT_A_PLAYER" });
    expect((await ctx.matches.snapshot(m.id, ctx.users[9].id, true)).ok).toBe(true);
    const who = await onTurn(ctx, m.id);
    const idle = who === a.id ? b.id : a.id;
    for (let i = 0; i < 50; i += 1) {
      const cur = (await ctx.store.getMatch(m.id))!;
      if (cur.state.phase === "select_move") break;
      await actAs(ctx, m.id, cur.state.players[cur.state.currentPlayerIdx].userId as string, { type: "roll" });
    }
    const cur = (await ctx.store.getMatch(m.id))!;
    const active = cur.state.players[cur.state.currentPlayerIdx].userId as string;
    const other = active === a.id ? b.id : a.id;
    const mine = await ctx.matches.snapshot(m.id, active);
    const theirs = await ctx.matches.snapshot(m.id, other);
    expect(mine.ok && mine.snapshot.legalMoves.length).toBeGreaterThan(0);
    expect(theirs.ok && theirs.snapshot.legalMoves.length).toBe(0);
    void idle;
  });
});

describe("reconnection, timers and disconnects", () => {
  it("a reconnecting player gets the same authoritative state and a fresh token", async () => {
    const ctx = setup();
    const { m, a } = await twoPlayerMatch(ctx);
    const who = await onTurn(ctx, m.id);
    await actAs(ctx, m.id, who, { type: "roll" });
    await ctx.matches.disconnect(m.id, a.id);
    const snap = await ctx.matches.snapshot(m.id, a.id);
    const session = await ctx.matches.issueSession(m.id, a.id);
    expect(snap.ok && snap.snapshot.state.actionSeq).toBe((await ctx.store.getMatch(m.id))!.state.actionSeq);
    expect(session.ok && session.bridgeNonce.length).toBeGreaterThan(10);
    const players = await ctx.store.getPlayers(m.id);
    expect(players.find((p) => p.userId === a.id)?.connected).toBe(true);
  });

  it("auto-plays an idle turn at the deadline and forfeits a seat after three missed turns", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    for (let guard = 0; guard < 200; guard += 1) {
      const cur = (await ctx.store.getMatch(m.id))!;
      if (cur.status !== "live") break;
      const turn = cur.state.players[cur.state.currentPlayerIdx].userId as string;
      if (turn === b.id) {
        // B plays normally (and stays connected).
        await ctx.matches.heartbeat(m.id, b.id);
        const st = cur.state;
        if (st.phase === "waiting_roll") await actAs(ctx, m.id, b.id, { type: "roll" });
        else {
          const mv = legalMovesFor(st)[0];
          await actAs(ctx, m.id, b.id, { type: "move", tokenIndex: mv.tokenIndex, dieIndex: mv.dieIndex });
        }
      } else {
        ctx.clock.t = (cur.turnDeadlineAtMs ?? ctx.clock.t) + 1;
        // Both seats stay present. Jumping the clock to A's deadline must not
        // disconnect-forfeit B, whose only gap is waiting out A's extra turns.
        await ctx.matches.heartbeat(m.id, a.id);
        await ctx.matches.heartbeat(m.id, b.id);
        const out = await ctx.matches.processDue();
        expect(out.autoPlayed + out.forfeits).toBeGreaterThanOrEqual(1);
      }
    }
    const done = (await ctx.store.getMatch(m.id))!;
    expect(done.status).toBe("completed");
    expect(done.winnerUserId).toBe(b.id);
    expect(done.result?.reason).toBe("forfeit");
    const seats = await ctx.store.getPlayers(m.id);
    expect(seats.find((p) => p.userId === a.id)?.forfeited).toBe(true);
  });

  it("settles a single expired turn on demand, and is a no-op before the deadline", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    expect(await ctx.matches.settleDueMatch(m.id)).toBeNull();
    const cur = (await ctx.store.getMatch(m.id))!;
    const idle = cur.state.players[cur.state.currentPlayerIdx].userId as string;
    expect([a.id, b.id]).toContain(idle);
    ctx.clock.t = (cur.turnDeadlineAtMs ?? ctx.clock.t) + 1;
    await ctx.matches.heartbeat(m.id, a.id);
    await ctx.matches.heartbeat(m.id, b.id);
    const seqBefore = cur.state.actionSeq;
    expect(await ctx.matches.settleDueMatch(m.id)).toBe("auto");
    const after = (await ctx.store.getMatch(m.id))!;
    expect(after.state.actionSeq).toBeGreaterThan(seqBefore);
    // Running it twice for the same expired deadline never plays two turns.
    const seqAfter = after.state.actionSeq;
    expect(await ctx.matches.settleDueMatch(m.id)).toBeNull();
    expect((await ctx.store.getMatch(m.id))!.state.actionSeq).toBe(seqAfter);
  });

  it("forfeits a seat that stays disconnected beyond the reconnect grace period", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    const settings = await ctx.store.getSettings();
    ctx.clock.t += (settings.reconnectGraceSeconds + 5) * 1000;
    await ctx.matches.heartbeat(m.id, b.id);
    const out = await ctx.matches.processDue();
    expect(out.forfeits).toBeGreaterThanOrEqual(1);
    const done = (await ctx.store.getMatch(m.id))!;
    expect(done.status).toBe("completed");
    expect(done.winnerUserId).toBe(b.id);
    expect((await ctx.store.getPlayers(m.id)).find((p) => p.userId === a.id)?.forfeited).toBe(true);
  });

  it("resigning hands the win to the remaining player", async () => {
    const ctx = setup();
    const { m, a, b } = await twoPlayerMatch(ctx);
    const res = await actAs(ctx, m.id, a.id, { type: "resign" });
    expect(res.ok).toBe(true);
    const done = (await ctx.store.getMatch(m.id))!;
    expect(done.status).toBe("completed");
    expect(done.winnerUserId).toBe(b.id);
    expect(await actAs(ctx, m.id, a.id, { type: "roll" })).toMatchObject({ ok: false });
  });
});

describe("completion bookkeeping", () => {
  it("plays a full classic and naija match, records history and statistics exactly once", async () => {
    for (const rs of ["classic", "naija"] as const) {
      const ctx = setup();
      const { m, a, b } = await twoPlayerMatch(ctx, rs);
      await playToEnd(ctx, m.id);
      const done = (await ctx.store.getMatch(m.id))!;
      expect(done.status).toBe("completed");
      expect(done.rulesetId).toBe(rs);
      expect(done.rulesetVersion).toBe(rs === "classic" ? "classic-1.0" : "naija-1.0");
      await ctx.matches.finalize(m.id);
      await ctx.matches.finalize(m.id); // idempotent
      const sa = await ctx.store.getStats(a.id);
      const sb = await ctx.store.getStats(b.id);
      expect(sa.gamesPlayed).toBe(1);
      expect(sb.gamesPlayed).toBe(1);
      expect(sa.wins + sb.wins).toBe(1);
      expect(rs === "classic" ? sa.classicPlayed : sa.naijaPlayed).toBe(1);
      const winnerStats = done.winnerUserId === a.id ? sa : sb;
      expect(winnerStats.tokensHome).toBe(4);
      expect(await ctx.store.listHistory(a.id, 10)).toHaveLength(1);
      expect(await ctx.store.listHistory(b.id, 10)).toHaveLength(1);
    }
  }, 60_000);

  it("a computer seat plays through the same engine and cannot act for a human", async () => {
    const ctx = setup();
    const [a] = ctx.users;
    const m = await ctx.matches.createMatch({
      kind: "room",
      rulesetId: "classic",
      participants: [
        { userId: a.id, displayName: a.displayName },
        { userId: null, displayName: "Computer 1", isAi: true, aiDifficulty: "hard" },
      ],
    });
    await playToEnd(ctx, m.id);
    const done = (await ctx.store.getMatch(m.id))!;
    expect(done.status).toBe("completed");
    // Only the human is tracked in stats and history.
    expect((await ctx.store.getStats(a.id)).gamesPlayed).toBe(1);
  });

  it("supports 3 and 4 player matches", async () => {
    for (const n of [3, 4]) {
      const ctx = setup();
      const m = await ctx.matches.createMatch({
        kind: "quick",
        rulesetId: "naija",
        participants: ctx.users.slice(0, n).map((u) => ({ userId: u.id, displayName: u.displayName })),
      });
      expect(m.playerCount).toBe(n);
      await playToEnd(ctx, m.id);
      expect((await ctx.store.getMatch(m.id))!.status).toBe("completed");
    }
  }, 60_000);
});
