import { describe, expect, it } from "vitest";
import { planBracket, planBracketForEntrants, seededShuffle } from "./bracket";
import { LUDO_ESCROW_ACCOUNT, LUDO_FEE_ACCOUNT } from "./ledger";
import { actAs, playToEnd, setup, type Ctx } from "./test-kit";
import type { TournamentSize } from "./types";

const START_IN = 10 * 60_000;

async function newTournament(ctx: Ctx, size: TournamentSize, ruleset: "classic" | "naija" = "naija", progression: { tableSize?: number; qualifiersPerTable?: number; finalTableSize?: number } = {}) {
  const organiser = ctx.users[0];
  const res = await ctx.tournaments.create(organiser.id, {
    name: `Cup ${size}`,
    rulesetId: ruleset,
    size,
    startsAtMs: ctx.clock.t + START_IN,
    tableSize: progression.tableSize ?? 4,
    qualifiersPerTable: progression.qualifiersPerTable ?? 1,
    finalTableSize: progression.finalTableSize ?? (size === 16 ? 4 : size === 36 ? 3 : 2),
  });
  if (!res.ok) throw new Error(`create failed: ${res.code}`);
  return res.view.tournament;
}

async function register(ctx: Ctx, tid: string, count: number) {
  const organiser = ctx.users[0];
  const inv = await ctx.tournaments.invite(organiser.id, tid, ctx.users.slice(0, count).map((u) => u.username));
  if (!inv.ok) throw new Error(inv.code);
  for (const u of ctx.users.slice(1, count)) {
    const acc = await ctx.tournaments.respond(u.id, tid, true);
    if (!acc.ok) throw new Error(`accept failed: ${acc.code}`);
  }
}

async function readyTables(ctx: Ctx, tid: string) {
  const tables = await ctx.store.listTables(tid);
  for (const t of tables.filter((x) => x.status === "ready")) {
    for (const id of t.playerIds) {
      const r = await ctx.tournaments.ready(id, tid);
      if (!r.ok) throw new Error(`ready failed ${r.code}`);
    }
  }
}

/** Plays every live table to the end and lets the bracket advance, round after round. */
async function runBracket(ctx: Ctx, tid: string) {
  for (let guard = 0; guard < 20; guard += 1) {
    await readyTables(ctx, tid);
    const live = (await ctx.store.listTables(tid)).filter((t) => t.status === "live" && t.matchId);
    for (const t of live) await playToEnd(ctx, t.matchId!);
    const t = (await ctx.store.getTournament(tid))!;
    if (t.status !== "live") return t;
  }
  throw new Error("bracket did not finish");
}

describe("bracket planner", () => {
  it("supports default winner-advances brackets and automatic byes", () => {
    const shapes = {
      8: [2, 1],
      16: [4, 1],
      32: [8, 2, 1],
      36: [9, 3, 1],
    } as const;
    for (const size of [8, 16, 32, 36] as const) {
      const plan = planBracket(size);
      const rounds = [...new Set(plan.map((p) => p.roundNumber))];
      expect(rounds.map((r) => plan.filter((p) => p.roundNumber === r).length)).toEqual([...shapes[size]]);
      expect(plan.every((p) => p.seatsExpected >= 2 && p.seatsExpected <= 4)).toBe(true);
      expect(plan.filter((p) => p.isFinal)).toHaveLength(1);
      expect(plan.find((p) => p.isFinal)?.seatsExpected).toBe(({ 8: 2, 16: 4, 32: 2, 36: 3 } as const)[size]);
      expect(plan.filter((p) => p.roundNumber === 1).reduce((a, p) => a + p.seatsExpected, 0)).toBe(size);
      for (const p of plan.filter((x) => x.roundNumber > 1)) {
        const prevCount = plan.filter((x) => x.roundNumber === p.roundNumber - 1).length;
        expect(p.feeders).toEqual(Array.from({ length: prevCount }, (_, i) => i + 1));
      }
    }
    expect(() => planBracket(12 as never)).toThrow();
    expect(() => planBracket(8, 2, 1, 3)).toThrow();
    expect(planBracket(36).filter((p) => p.roundNumber === 1)).toHaveLength(9);
  });

  it("plans configurable two-qualifier progression to a final four", () => {
    const plan = planBracket(36, 4, 2, 4);
    const rounds = [...new Set(plan.map((p) => p.roundNumber))];
    const roundPlans = rounds.map((round) => plan.filter((p) => p.roundNumber === round));
    expect(roundPlans.map((round) => round.length)).toEqual([9, 5, 3, 2, 1]);
    expect(roundPlans.map((round) => round.reduce((sum, table) => sum + table.seatsExpected, 0))).toEqual([36, 18, 10, 6, 4]);
    expect(roundPlans.at(-1)?.[0]).toMatchObject({ isFinal: true, seatsExpected: 4 });
  });

  it("falls back to a smaller viable final when no-shows leave an odd number", () => {
    const plan = planBracketForEntrants(5, 2, 1, 4);
    const firstRound = plan.filter((table) => table.roundNumber === 1 && !table.isFinal);
    expect(firstRound.map((table) => table.seatsExpected)).toEqual([2, 2, 1]);
    expect(plan.find((table) => table.isFinal)?.seatsExpected).toBe(3);
  });

  it("supports 36-player two-person heats without singleton tables being played", () => {
    const plan = planBracket(36, 2, 1, 2);
    const rounds = [...new Set(plan.map((p) => p.roundNumber))];
    expect(rounds.map((round) => plan.filter((p) => p.roundNumber === round).length)).toEqual([18, 9, 5, 3, 2, 1]);
    expect(plan.filter((p) => p.seatsExpected === 1).every((p) => !p.isFinal)).toBe(true);
  });

  it("shuffles deterministically per tournament", () => {
    const ids = Array.from({ length: 16 }, (_, i) => `u${i}`);
    expect(seededShuffle(ids, "t1")).toEqual(seededShuffle(ids, "t1"));
    expect(seededShuffle(ids, "t1")).not.toEqual(seededShuffle(ids, "t2"));
    expect([...seededShuffle(ids, "t1")].sort()).toEqual([...ids].sort());
  });
});

describe("tournament registration", () => {
  it("only offers the configured sizes and a sensible start time", async () => {
    const ctx = setup();
    const o = ctx.users[0].id;
    const base = { name: "Cup", rulesetId: "naija" as const, startsAtMs: ctx.clock.t + START_IN };
    expect(await ctx.tournaments.create(o, { ...base, size: 12 })).toMatchObject({ ok: false, code: "BAD_SIZE" });
    expect(await ctx.tournaments.create(o, { ...base, size: 8, startsAtMs: ctx.clock.t + 1000 })).toMatchObject({ ok: false, code: "BAD_START" });
    expect(await ctx.tournaments.create(o, { ...base, size: 8, name: "" })).toMatchObject({ ok: false, code: "BAD_NAME" });
    expect(await ctx.tournaments.create(o, { ...base, size: 8, tableSize: 5 })).toMatchObject({ ok: false, code: "BAD_TABLE_SIZE" });
    expect(await ctx.tournaments.create(o, { ...base, size: 8, tableSize: 2, qualifiersPerTable: 2 })).toMatchObject({ ok: false, code: "BAD_QUALIFIERS" });
    await ctx.store.updateSettings({ tournamentSizes: [8] }, o);
    expect(await ctx.tournaments.create(o, { ...base, size: 16 })).toMatchObject({ ok: false, code: "BAD_SIZE" });
  });

  it("invites by TRC ID, never exceeds the size, and honours accept/decline/withdraw", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    const o = ctx.users[0];
    const res = await ctx.tournaments.invite(o.id, t.id, [...ctx.users.slice(0, 12).map((u) => u.username), "ghost"]);
    expect(res.ok && res.invited).toHaveLength(8);
    expect(res.ok && res.unknown).toEqual(["ghost"]);
    expect(res.ok && res.skipped).toHaveLength(4);
    expect(await ctx.tournaments.respond(ctx.users[1].id, t.id, false)).toMatchObject({ ok: true, declined: true });
    // The declined slot frees up for someone else.
    const again = await ctx.tournaments.invite(o.id, t.id, [ctx.users[10].username]);
    expect(again.ok && again.invited).toEqual(["player11"]);
    expect(await ctx.tournaments.respond(ctx.users[2].id, t.id, true)).toMatchObject({ ok: true });
    expect(await ctx.tournaments.withdraw(ctx.users[2].id, t.id)).toMatchObject({ ok: true, withdrawn: true });
    // A non-organiser cannot invite, a stranger cannot read.
    expect(await ctx.tournaments.invite(ctx.users[3].id, t.id, [ctx.users[20].username])).toMatchObject({ ok: false, code: "NOT_ORGANISER" });
    expect(await ctx.tournaments.view(t.id, ctx.users[30].id)).toMatchObject({ ok: false, code: "NOT_IN_TOURNAMENT" });
  });

  it("cannot launch until the bracket is full", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    await register(ctx, t.id, 6);
    expect(await ctx.tournaments.launch(ctx.users[0].id, t.id)).toMatchObject({ ok: false, code: "NOT_FULL" });
  });

  it("cancels an unfilled tournament at its start time", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    await register(ctx, t.id, 5);
    ctx.clock.t += START_IN + 1000;
    expect((await ctx.tournaments.sweep()).cancelled).toBe(1);
    expect((await ctx.store.getTournament(t.id))!.status).toBe("cancelled");
  });
});

describe("tournament play", () => {
  it("launches a 36-player tournament into nine four-player heats with a valid final path", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 36);
    await register(ctx, t.id, 36);
    const launched = await ctx.tournaments.launch(ctx.users[0].id, t.id);
    expect(launched.ok).toBe(true);
    const tables = await ctx.store.listTables(t.id);
    const roundCounts = [1].map((round) => tables.filter((table) => table.roundNumber === round).length);
    expect(roundCounts).toEqual([9]);
    const firstRound = tables.filter((table) => table.roundNumber === 1);
    expect(firstRound.every((table) => table.playerIds.length === 4)).toBe(true);
    expect(new Set(firstRound.flatMap((table) => table.playerIds)).size).toBe(36);
    expect(tables.some((table) => table.isFinal)).toBe(false); // Later rounds are created from actual qualifiers.
  });

  it("keeps pre-migration tournaments on their existing pre-generated bracket path", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    await ctx.store.updateTournament(t.id, { progressionVersion: 0 });
    await register(ctx, t.id, 8);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();
    const tables = await ctx.store.listTables(t.id);
    expect(tables).toHaveLength(3);
    expect(tables.filter((table) => table.roundNumber === 1)).toHaveLength(2);
    expect(tables.find((table) => table.roundNumber === 2)?.status).toBe("pending");
  });

  it("runs an 8-player bracket: 2 tables of 4, then a final, advancing only from completed matches", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    expect(t.progressionVersion).toBe(1);
    await register(ctx, t.id, 8);
    // Countdown and scheduled launch.
    const early = await ctx.tournaments.view(t.id, ctx.users[1].id);
    expect(early.ok && early.view.countdownMs).toBe(START_IN);
    expect((await ctx.tournaments.sweep()).launched).toBe(0);
    ctx.clock.t += START_IN;
    expect((await ctx.tournaments.sweep()).launched).toBe(1);

    let tables = await ctx.store.listTables(t.id);
    expect(tables.map((x) => [x.roundNumber, x.status, x.playerIds.length])).toEqual([[1, "ready", 4], [1, "ready", 4]]);
    // Seats are unique across the bracket.
    const seated = tables.flatMap((x) => x.playerIds);
    expect(new Set(seated).size).toBe(8);

    // Round 1: each table needs all four players ready.
    const first = tables[0];
    for (const id of first.playerIds.slice(0, 3)) await ctx.tournaments.ready(id, t.id);
    expect((await ctx.store.getTable(first.id))!.status).toBe("ready");
    await ctx.tournaments.ready(first.playerIds[3], t.id);
    expect((await ctx.store.getTable(first.id))!.status).toBe("live");

    // A forged "completed" hint for a match that is still live must not advance anything.
    const liveMatch = (await ctx.store.getMatch((await ctx.store.getTable(first.id))!.matchId!))!;
    await ctx.tournaments.onMatchEnded({ ...liveMatch, status: "completed", winnerUserId: first.playerIds[0] });
    expect((await ctx.store.getTable(first.id))!.status).toBe("live");

    const champion = await runBracket(ctx, t.id);
    expect(champion.status).toBe("completed");
    tables = await ctx.store.listTables(t.id);
    const r1 = tables.filter((x) => x.roundNumber === 1);
    const final = tables.find((x) => x.isFinal)!;
    expect(r1.every((x) => x.status === "completed" && x.winnerUserId)).toBe(true);
    expect(final.playerIds.sort()).toEqual(r1.map((x) => x.winnerUserId as string).sort());
    expect(final.winnerUserId).toBe(champion.championUserId);
    // Each table winner is the verified winner of that table's own match.
    for (const x of tables) expect((await ctx.store.getMatch(x.matchId!))!.winnerUserId).toBe(x.winnerUserId);
    const entries = await ctx.store.listEntries(t.id);
    expect(entries.filter((e) => e.status === "champion")).toHaveLength(1);
    expect(entries.filter((e) => e.status === "eliminated")).toHaveLength(7);
    expect((await ctx.store.getStats(champion.championUserId!)).tournamentsWon).toBe(1);
  }, 60_000);

  it("advances the configured top two verified finishers from each four-player heat", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8, "naija", { tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 });
    expect(t.tableSize).toBe(4);
    expect(t.qualifiersPerTable).toBe(2);
    expect(t.finalTableSize).toBe(4);
    await register(ctx, t.id, 8);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();

    const finished = await runBracket(ctx, t.id);
    expect(finished.status).toBe("completed");
    const tables = await ctx.store.listTables(t.id);
    const heats = tables.filter((table) => table.roundNumber === 1);
    const final = tables.find((table) => table.isFinal)!;
    expect(heats).toHaveLength(2);
    expect(heats.every((table) => table.qualifierUserIds.length === 2)).toBe(true);

    for (const heat of heats) {
      const match = (await ctx.store.getMatch(heat.matchId!))!;
      const players = await ctx.store.getPlayers(match.id);
      const verified = match.state.finishOrder
        .map((color) => players.find((player) => player.color === color)?.userId)
        .filter((id): id is string => Boolean(id));
      expect(heat.qualifierUserIds).toEqual(verified.slice(0, 2));
      expect(heat.winnerUserId).toBe(verified[0]);
    }
    expect(final.playerIds.sort()).toEqual(heats.flatMap((table) => table.qualifierUserIds).sort());
    expect(final.qualifierUserIds).toHaveLength(2);
    expect(final.winnerUserId).toBe(finished.championUserId);
  }, 120_000);

  it("replans from five actual qualifiers after no-shows and still reaches a final", async () => {
    const ctx = setup({ userCount: 16 });
    const t = await newTournament(ctx, 16, "naija", { tableSize: 2, qualifiersPerTable: 1, finalTableSize: 4 });
    await register(ctx, t.id, 16);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();

    const firstRound = (await ctx.store.listTables(t.id)).filter((table) => table.roundNumber === 1);
    expect(firstRound).toHaveLength(8);
    for (const table of firstRound.slice(0, 5)) {
      for (const userId of table.playerIds) {
        const ready = await ctx.tournaments.ready(userId, t.id);
        if (!ready.ok) throw new Error("ready failed: " + ready.code);
      }
    }

    const settings = await ctx.store.getSettings();
    ctx.clock.t += (settings.tournamentReadyGraceSeconds + 1) * 1000;
    await ctx.tournaments.sweep();
    await runBracket(ctx, t.id);

    const allTables = await ctx.store.listTables(t.id);
    const secondRound = allTables.filter((table) => table.roundNumber === 2);
    expect(secondRound).toHaveLength(3);
    expect(secondRound.filter((table) => table.playerIds.length === 2)).toHaveLength(2);
    expect(secondRound.filter((table) => table.playerIds.length === 1 && table.status === "completed")).toHaveLength(1);
    const final = allTables.find((table) => table.isFinal)!;
    expect(final.playerIds).toHaveLength(3); // The requested final four was unreachable after three first-round no-shows.
    expect((await ctx.store.getTournament(t.id))!.status).toBe("completed");
  }, 180_000);

  it("runs 16 and 32 player brackets to a single champion", async () => {
    for (const size of [16, 32] as const) {
      const ctx = setup();
      const t = await newTournament(ctx, size, "classic");
      await register(ctx, t.id, size);
      ctx.clock.t += START_IN;
      await ctx.tournaments.sweep();
      const finished = await runBracket(ctx, t.id);
      expect(finished.status).toBe("completed");
      const tables = await ctx.store.listTables(t.id);
      const rounds = [...new Set(tables.map((x) => x.roundNumber))].length;
      expect(rounds).toBe(size === 32 ? 3 : 2);
      expect(tables.every((x) => x.status === "completed")).toBe(true);
      expect((await ctx.store.listEntries(t.id)).filter((e) => e.status === "champion")).toHaveLength(1);
      // No player ever sat at more than one table in the same round.
      for (const r of [...new Set(tables.map((x) => x.roundNumber))]) {
        const ids = tables.filter((x) => x.roundNumber === r).flatMap((x) => x.playerIds);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  }, 180_000);

  it("handles no-shows: late tables start with whoever is ready, a lone player wins by walkover", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    await register(ctx, t.id, 8);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();
    const [t1, t2] = (await ctx.store.listTables(t.id)).filter((x) => x.roundNumber === 1);
    await ctx.tournaments.ready(t1.playerIds[0], t.id);
    await ctx.tournaments.ready(t1.playerIds[1], t.id);
    await ctx.tournaments.ready(t2.playerIds[0], t.id); // only one ready at the second table
    const settings = await ctx.store.getSettings();
    ctx.clock.t += (settings.tournamentReadyGraceSeconds + 1) * 1000;
    await ctx.tournaments.sweep();

    const a = (await ctx.store.getTable(t1.id))!;
    expect(a.status).toBe("live");
    expect(a.playerIds).toEqual(t1.playerIds.slice(0, 2));
    const b = (await ctx.store.getTable(t2.id))!;
    expect(b.status).toBe("completed");
    expect(b.winnerUserId).toBe(t2.playerIds[0]); // walkover
    const entries = await ctx.store.listEntries(t.id);
    expect(entries.filter((e) => e.status === "no_show")).toHaveLength(5);

    // The 2-player match finishes and the final is built from the walkover winner and the match winner.
    await playToEnd(ctx, a.matchId!);
    const final = (await ctx.store.listTables(t.id)).find((x) => x.isFinal)!;
    expect(final.status).toBe("ready");
    expect(final.playerIds).toHaveLength(2);
    expect(final.playerIds).toContain(t2.playerIds[0]);
  }, 60_000);

  it("forfeits count: a player who resigns mid-table cannot win it", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    await register(ctx, t.id, 8);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();
    await readyTables(ctx, t.id);
    const tbl = (await ctx.store.listTables(t.id)).find((x) => x.status === "live")!;
    const quitter = tbl.playerIds[0];
    await actAs(ctx, tbl.matchId!, quitter, { type: "resign" });
    await playToEnd(ctx, tbl.matchId!);
    const done = (await ctx.store.getTable(tbl.id))!;
    expect(done.status).toBe("completed");
    expect(done.winnerUserId).not.toBe(quitter);
    expect((await ctx.store.getEntry(t.id, quitter))!.status).toBe("eliminated");
  }, 60_000);

  it("lets tournament members watch other tables read-only, and keeps outsiders out", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 8);
    await register(ctx, t.id, 8);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();
    await readyTables(ctx, t.id);
    const tables = (await ctx.store.listTables(t.id)).filter((x) => x.roundNumber === 1);
    const watcher = tables[0].playerIds[0];
    const other = tables[1];
    const snap = await ctx.matches.snapshot(other.matchId!, watcher);
    expect(snap.ok && snap.snapshot.yourSeat).toBeNull();
    expect(snap.ok && snap.snapshot.legalMoves).toEqual([]);
    expect(await ctx.matches.snapshot(other.matchId!, ctx.users[30].id)).toMatchObject({ ok: false, code: "NOT_A_PLAYER" });
    // A spectator cannot act.
    expect(await actAs(ctx, other.matchId!, watcher, { type: "roll" }, { token: "x" })).toMatchObject({ ok: false });
  });
});

describe("tournament fees (real value on)", () => {
  it("charges only the organiser, once; entrants play free; the fee settles when a champion is crowned", async () => {
    const ctx = setup({ paid: true });
    const t = await newTournament(ctx, 8);
    expect(t.feeTrc).toBe(50);
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(950);
    await register(ctx, t.id, 8);
    for (const u of ctx.users.slice(1, 8)) expect(ctx.coin.walletBal(u.id)).toBe(1000);
    ctx.clock.t += START_IN;
    await ctx.tournaments.sweep();
    const done = await runBracket(ctx, t.id);
    expect(done.status).toBe("completed");
    await ctx.tournaments.sweep();
    await ctx.tournaments.sweep();
    expect(ctx.coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
    expect(ctx.coin.bal(LUDO_FEE_ACCOUNT)).toBe(50);
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(950);
    for (const u of ctx.users.slice(1, 8)) expect(ctx.coin.walletBal(u.id)).toBe(1000);
    expect((await ctx.store.getTournament(t.id))!.feeState).toBe("settled");
    // No prize or wagering postings exist: only hold and settle.
    expect([...ctx.coin.txns.values()].map((x) => x.input.reason).sort()).toEqual(["ludo_fee_hold", "ludo_fee_settle"]);
  }, 60_000);

  it("refunds the organiser if the tournament is cancelled or never fills", async () => {
    const ctx = setup({ paid: true });
    const a = await newTournament(ctx, 8);
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(950);
    expect(await ctx.tournaments.cancel(ctx.users[0].id, a.id)).toMatchObject({ ok: true, refunded: "50" });
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1000);

    const b = await newTournament(ctx, 8);
    await register(ctx, b.id, 3);
    ctx.clock.t += START_IN + 1;
    await ctx.tournaments.sweep();
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1000);
    expect(ctx.coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
  });

  it("is free while paid features are off", async () => {
    const ctx = setup();
    const t = await newTournament(ctx, 16);
    expect(t.feeTrc).toBe(0);
    expect(t.feeState).toBe("none");
  });
});

describe("staff cancellation", () => {
  it("adminCancel closes a registering tournament and refuses a started one", async () => {
    const ctx = setup({ userCount: 8 });
    const t = await newTournament(ctx, 8);
    expect(await ctx.tournaments.adminCancel(t.id)).toMatchObject({ ok: true });
    expect((await ctx.store.getTournament(t.id))!.status).toBe("cancelled");
    expect(await ctx.tournaments.adminCancel(t.id)).toMatchObject({ ok: false, code: "ALREADY_STARTED" });
    expect(await ctx.tournaments.adminCancel("missing")).toMatchObject({ ok: false, code: "TOURNAMENT_NOT_FOUND" });
  });
});
