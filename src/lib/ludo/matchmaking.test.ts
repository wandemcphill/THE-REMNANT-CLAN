import { describe, expect, it } from "vitest";
import { setup } from "./test-kit";

describe("free public matchmaking", () => {
  it("queues one player, then matches when the bucket fills", async () => {
    const ctx = setup();
    const [a, b] = ctx.users;
    const first = await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 2 });
    expect(first.ok && first.status.state).toBe("queued");
    const second = await ctx.mm.join(b.id, { rulesetId: "classic", playerCount: 2 });
    expect(second.ok && second.status.state).toBe("matched");
    const match = (await ctx.store.findActiveMatchForUser(a.id))!;
    expect(match.kind).toBe("quick");
    expect((await ctx.store.getPlayers(match.id)).map((p) => p.userId).sort()).toEqual([a.id, b.id].sort());
    const st = await ctx.mm.status(a.id);
    expect(st.ok && st.status).toMatchObject({ state: "matched", matchId: match.id });
  });

  it("never mixes rulesets or player counts", async () => {
    const ctx = setup();
    const u = ctx.users;
    await ctx.mm.join(u[0].id, { rulesetId: "classic", playerCount: 2 });
    await ctx.mm.join(u[1].id, { rulesetId: "naija", playerCount: 2 });
    await ctx.mm.join(u[2].id, { rulesetId: "classic", playerCount: 3 });
    await ctx.mm.join(u[3].id, { rulesetId: "naija", playerCount: 4 });
    expect(await ctx.store.listMatches({ status: "live" })).toHaveLength(0);
    for (const id of [u[0], u[1], u[2], u[3]]) {
      const s = await ctx.mm.status(id.id);
      expect(s.ok && s.status.state).toBe("queued");
    }
    // A second classic-2 player pairs only with the classic-2 waiter.
    await ctx.mm.join(u[4].id, { rulesetId: "classic", playerCount: 2 });
    const matches = await ctx.store.listMatches({ status: "live" });
    expect(matches).toHaveLength(1);
    expect(matches[0].rulesetId).toBe("classic");
    expect(matches[0].playerCount).toBe(2);
    expect((await ctx.store.getPlayers(matches[0].id)).map((p) => p.userId).sort()).toEqual([u[0].id, u[4].id].sort());
  });

  it("assigns each player to exactly one match under heavy concurrency", async () => {
    const ctx = setup({ userCount: 24 });
    await Promise.all(ctx.users.map((u) => ctx.mm.join(u.id, { rulesetId: "naija", playerCount: 4 })));
    // Extra polls (what real clients do) must not create duplicates either.
    await Promise.all(ctx.users.map((u) => ctx.mm.status(u.id)));
    const live = await ctx.store.listMatches({ status: "live", limit: 100 });
    expect(live).toHaveLength(6);
    const seen = new Set<string>();
    for (const m of live) {
      for (const p of await ctx.store.getPlayers(m.id)) {
        expect(seen.has(p.userId as string)).toBe(false);
        seen.add(p.userId as string);
      }
    }
    expect(seen.size).toBe(24);
  });

  it("allows only one active ticket per player and rejects a second queue", async () => {
    const ctx = setup();
    const [a] = ctx.users;
    await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 2 });
    const same = await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 2 });
    expect(same.ok).toBe(true); // idempotent re-join
    const other = await ctx.mm.join(a.id, { rulesetId: "naija", playerCount: 2 });
    expect(other).toMatchObject({ ok: false, code: "ALREADY_QUEUED" });
    expect([...ctx.store.tickets.values()].filter((t) => t.userId === a.id && t.status === "queued")).toHaveLength(1);
  });

  it("supports cancel and expires abandoned tickets", async () => {
    const ctx = setup();
    const [a, b] = ctx.users;
    await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 2 });
    expect(await ctx.mm.cancel(a.id)).toMatchObject({ ok: true, cancelled: true });
    await ctx.mm.join(b.id, { rulesetId: "classic", playerCount: 2 });
    expect(await ctx.store.listMatches({ status: "live" })).toHaveLength(0);
    ctx.clock.t += 10 * 60_000;
    expect((await ctx.mm.sweep()).expired).toBe(1);
    const s = await ctx.mm.status(b.id);
    expect(s.ok && s.status.state).toBe("idle");
  });

  it("validates input, honours admin ruleset switches and suspensions, and charges nothing", async () => {
    const ctx = setup({ paid: true });
    const [a, b] = ctx.users;
    expect(await ctx.mm.join(a.id, { rulesetId: "chess" as never, playerCount: 2 })).toMatchObject({ ok: false, code: "BAD_RULESET" });
    expect(await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 7 })).toMatchObject({ ok: false, code: "BAD_PLAYER_COUNT" });
    await ctx.store.updateSettings({ naijaEnabled: false }, a.id);
    expect(await ctx.mm.join(a.id, { rulesetId: "naija", playerCount: 2 })).toMatchObject({ ok: false, code: "RULESET_DISABLED" });
    await ctx.store.setSuspension({ userId: b.id, reason: "test", suspendedBy: a.id, suspendedAtMs: ctx.clock.t, untilAtMs: null });
    expect(await ctx.mm.join(b.id, { rulesetId: "classic", playerCount: 2 })).toMatchObject({ ok: false, code: "SUSPENDED" });
    await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 2 });
    expect(ctx.coin.calls).toBe(0); // quick play is free: the ledger is never touched
    expect(ctx.coin.walletBal(a.id)).toBe(1000);
  });

  it("puts players back in the queue if match creation fails after a claim", async () => {
    const ctx = setup();
    const [a, b] = ctx.users;
    const original = ctx.matches.createMatch.bind(ctx.matches);
    let fail = true;
    ctx.matches.createMatch = (async (input: Parameters<typeof original>[0]) => {
      if (fail) {
        fail = false;
        throw new Error("boom");
      }
      return original(input);
    }) as typeof ctx.matches.createMatch;
    const quiet = console.error;
    console.error = () => {};
    try {
      await ctx.mm.join(a.id, { rulesetId: "classic", playerCount: 2 });
      await ctx.mm.join(b.id, { rulesetId: "classic", playerCount: 2 });
    } finally {
      console.error = quiet;
    }
    for (const u of [a, b]) {
      const s = await ctx.mm.status(u.id);
      expect(s.ok && (s.status.state === "matched" || s.status.state === "queued")).toBe(true);
    }
    // The retry on the next poll builds the match.
    await ctx.mm.status(a.id);
    expect(await ctx.store.listMatches({ status: "live" })).toHaveLength(1);
  });
});
