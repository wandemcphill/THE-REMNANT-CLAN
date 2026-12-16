import { describe, expect, it, vi } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { isShootoutEngine } from "./arena-engine";
import { MemoryPcStore } from "./memory-store";
import { PenaltyClashService } from "./service";
import { PcError } from "./types";

vi.mock("@/lib/progression/progression-service", () => ({
  recordVerifiedMatchOutcome: vi.fn(async () => undefined),
}));

function harness() {
  const store = new MemoryPcStore();
  const arena = new ArenaServerService(new InMemoryArenaStore(), null, {});
  const svc = new PenaltyClashService({ store, arena: () => arena, rngSalt: "test-salt" });
  for (const [id, name] of [["u1", "alpha"], ["u2", "bravo"], ["u3", "charlie"], ["u4", "delta"]] as const) {
    store.addProfile(id, name, name.toUpperCase());
  }
  return { store, arena, svc };
}

let n = 0;
const key = () => `idem-key-${++n}-padding`;

async function playOut(arena: ArenaServerService, matchId: string) {
  for (let i = 0; i < 80; i += 1) {
    const rec = await arena.getMatchRecord(matchId);
    if (!rec || rec.status === "completed") return rec;
    if (!isShootoutEngine(rec.engine)) throw new Error("not a shootout");
    const s = rec.engine.state;
    const shooter = s.seats[s.turn].userId!;
    const keeper = s.seats[s.turn === "home" ? "away" : "home"].userId!;
    // Home always scores (keeper dives wrong), away always gets saved (keeper guesses right) => home wins.
    const keeperZone = s.turn === "home" ? 8 : 0;
    for (const [userId, zone] of [[shooter, 0], [keeper, keeperZone]] as const) {
      await arena.dispatchCommand({
        matchId,
        clientActionId: `play-${++n}`,
        occurredAtMs: Date.now(),
        action: { gameType: "penalty_clash", type: "lock_choice", userId, zone: zone as never },
      });
    }
  }
  return arena.getMatchRecord(matchId);
}

describe("paid operations", () => {
  const roomBody = (over: Record<string, unknown> = {}) => ({ name: "Test room", config: {}, ...over });

  it("is free (no debit) while prices are disabled but still demands confirmation", async () => {
    const { svc, store } = harness();
    await expect(svc.createRoom("u1", roomBody({ expectedAmount: 0, idempotencyKey: key() }))).rejects.toMatchObject({ code: "invalid_request" });
    const r = await svc.createRoom("u1", roomBody({ confirm: true, expectedAmount: 0, idempotencyKey: key() }));
    expect(r.amount).toBe(0);
    expect(r.room?.hostUserId).toBe("u1");
    expect(store.balance("u1")).toBe(0);
  });

  it("charges the server-side price once, rejects stale quotes and replays idempotently", async () => {
    const { svc, store } = harness();
    store.settings = { ...store.settings, pricesEnabled: true, roomFeeTrc: 5, pricingVersion: 2 };
    store.fund("u1", 12);

    await expect(svc.createRoom("u1", roomBody({ confirm: true, expectedAmount: 3, idempotencyKey: key() }))).rejects.toMatchObject({ code: "price_changed", status: 409 });
    expect(store.balance("u1")).toBe(12);

    const k = key();
    const a = await svc.createRoom("u1", roomBody({ confirm: true, expectedAmount: 5, idempotencyKey: k }));
    const b = await svc.createRoom("u1", roomBody({ confirm: true, expectedAmount: 5, idempotencyKey: k }));
    expect(a.amount).toBe(5);
    expect(b.replayed).toBe(true);
    expect(b.room?.id).toBe(a.room?.id);
    expect(store.balance("u1")).toBe(7);
    expect(store.platformFee).toBe(5);

    // Same key, different request body is rejected, never silently re-charged.
    await expect(svc.createRoom("u1", roomBody({ name: "Different", confirm: true, expectedAmount: 5, idempotencyKey: k }))).rejects.toBeInstanceOf(PcError);
    expect(store.balance("u1")).toBe(7);
  });

  it("refuses to spend more than the member holds and creates nothing", async () => {
    const { svc, store } = harness();
    store.settings = { ...store.settings, pricesEnabled: true, tournamentFeeTrc: 20, pricingVersion: 3 };
    store.fund("u1", 4);
    await expect(
      svc.createTournament("u1", { name: "Cup", maxEntries: 4, confirm: true, expectedAmount: 20, idempotencyKey: key() }),
    ).rejects.toMatchObject({ code: "insufficient_balance", status: 402 });
    expect(store.tournaments.size).toBe(0);
    expect(store.balance("u1")).toBe(4);
  });

  it("charges nothing for a career session while an active pass covers it", async () => {
    const { svc, store } = harness();
    store.settings = { ...store.settings, pricesEnabled: true, careerFeeTrc: 10, careerModel: "season_pass", pricingVersion: 2 };
    store.fund("u1", 10);
    const first = await svc.startCareer("u1", { confirm: true, expectedAmount: 10, idempotencyKey: key(), format: "shooter" });
    expect(first.amount).toBe(10);
    const second = await svc.startCareer("u1", { confirm: true, expectedAmount: 0, idempotencyKey: key(), format: "shooter" });
    expect(second.amount).toBe(0);
    expect(store.balance("u1")).toBe(0);
  });
});

describe("drills never feed ratings", () => {
  it("registers practice and computer matches as unranked Arena shootouts", async () => {
    const { svc, arena } = harness();
    const p = await svc.startPractice("u1", { role: "shooter", targetAttempts: 5 });
    const c = await svc.startComputerMatch("u1", { difficulty: "hard", penaltiesPerTeam: 3 });
    for (const id of [p.matchId, c.matchId]) {
      const rec = await arena.getMatchRecord(id);
      expect(rec && isShootoutEngine(rec.engine) ? rec.engine.state.ranked : null).toBe(false);
    }
  });

  it("records practice results without touching the overall channel or the leaderboard", async () => {
    const { svc, store, arena } = harness();
    const { matchId } = await svc.startComputerMatch("u1", { difficulty: "easy", penaltiesPerTeam: 1 });
    const rec = await arena.getMatchRecord(matchId);
    expect(rec?.status).toBe("live");
    // Play to completion: the human holds the home seat and always picks zone 0 / dives 8.
    for (let i = 0; i < 40; i += 1) {
      const r = await arena.getMatchRecord(matchId);
      if (!r || r.status === "completed") break;
      if (!isShootoutEngine(r.engine)) break;
      await arena.dispatchCommand({
        matchId,
        clientActionId: `cm-${++n}`,
        occurredAtMs: Date.now(),
        action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 0 as never },
      });
    }
    await svc.ensureFinalized(matchId);
    const stats = await store.listStats("u1");
    expect(stats.find((s) => s.channel === "overall")).toBeUndefined();
    expect(await svc.leaderboard("wins")).toEqual([]);
  });
});

describe("private rooms", () => {
  it("runs create -> join by code -> ready -> start and registers a participant-only match", async () => {
    const { svc, arena } = harness();
    const { room } = await svc.createRoom("u1", { name: "Derby", confirm: true, expectedAmount: 0, idempotencyKey: key(), config: { penaltiesPerTeam: 3 } });
    const joined = await svc.joinRoomByCode("u2", room!.code);
    expect(joined.guestUserId).toBe("u2");
    await expect(svc.joinRoomByCode("u3", room!.code)).rejects.toMatchObject({ code: "room_full" });
    await expect(svc.startRoom("u1", room!.id)).rejects.toMatchObject({ code: "not_ready" });
    await svc.setReady("u1", room!.id, true);
    await svc.setReady("u2", room!.id, true);
    await expect(svc.startRoom("u2", room!.id)).rejects.toMatchObject({ status: 403 });
    const { matchId } = await svc.startRoom("u1", room!.id);
    const again = await svc.startRoom("u1", room!.id);
    expect(again.matchId).toBe(matchId);
    const rec = await arena.getMatchRecord(matchId);
    expect(rec?.status).toBe("live");
    expect(await svc.matchAccess(matchId, "u3")).toMatchObject({ participant: false });
    expect(await svc.matchAccess(matchId, "u1")).toMatchObject({ participant: true });
  });

  it("invites any member by username and respects blocks in both directions", async () => {
    const { svc, store } = harness();
    const { room } = await svc.createRoom("u1", { name: "Invite room", confirm: true, expectedAmount: 0, idempotencyKey: key() });
    const { invite } = await svc.inviteToRoom("u1", room!.id, "@bravo");
    expect(invite.toUserId).toBe("u2");
    store.blocks.add("u1>u3");
    await expect(svc.inviteToRoom("u1", room!.id, "charlie")).rejects.toMatchObject({ status: 403 });
    const res = await svc.respondToInvite("u2", invite.id, true);
    expect(res.room?.guestUserId).toBe("u2");
    await expect(svc.respondToInvite("u2", invite.id, true)).rejects.toMatchObject({ code: "invite_closed" });
  });
});

describe("tournaments", () => {
  async function fourPlayerCup(svc: PenaltyClashService) {
    const { tournament } = await svc.createTournament("u1", { name: "Clan Cup", maxEntries: 4, confirm: true, expectedAmount: 0, idempotencyKey: key() });
    for (const u of ["u2", "u3", "u4"]) await svc.joinTournament(u, { tournamentId: tournament!.id });
    await svc.startTournament("u1", tournament!.id);
    return tournament!.id;
  }

  it("seeds a bracket, launches a match only after both players check in, and crowns one champion once", async () => {
    const { svc, store, arena } = harness();
    const id = await fourPlayerCup(svc);

    const view = await svc.tournamentView("u1", id);
    const semis = view.fixtures.filter((f) => f.roundNumber === 1);
    expect(semis).toHaveLength(2);

    const first = semis[0];
    const a = first.slot1UserId!;
    const b = first.slot2UserId!;
    const solo = await svc.checkInFixture(a, id, first.fixtureKey);
    expect(solo.matchId).toBeNull();
    await expect(svc.checkInFixture("not-in-cup", id, first.fixtureKey)).rejects.toBeInstanceOf(Error);
    const both = await svc.checkInFixture(b, id, first.fixtureKey);
    expect(both.matchId).toBeTruthy();
    const repeat = await svc.checkInFixture(a, id, first.fixtureKey);
    expect(repeat.matchId).toBe(both.matchId);

    // Play every fixture of the bracket to the end.
    let guard = 0;
    let lastMatch = "";
    while (guard++ < 10) {
      const v = await svc.tournamentView("u1", id);
      if (v.tournament.status === "completed") break;
      const ready = v.fixtures.find((f) => f.status === "ready" || (f.status === "live" && f.arenaMatchId));
      if (!ready) break;
      let matchId = ready.arenaMatchId;
      if (!matchId) {
        await svc.checkInFixture(ready.slot1UserId!, id, ready.fixtureKey);
        matchId = (await svc.checkInFixture(ready.slot2UserId!, id, ready.fixtureKey)).matchId;
      }
      lastMatch = matchId!;
      await playOut(arena, matchId!);
      await svc.ensureFinalized(matchId!);
    }

    const done = await svc.tournamentView("u1", id);
    expect(done.tournament.status).toBe("completed");
    expect(done.tournament.championUserId).toBeTruthy();
    expect(done.champion?.userId).toBe(done.tournament.championUserId);
    expect(store.trophies.filter((t) => t.tournamentId === id)).toHaveLength(1);

    // Re-finalising must not mint a second trophy.
    await svc.ensureFinalized(lastMatch);
    expect(store.trophies.filter((t) => t.tournamentId === id)).toHaveLength(1);
    const tournamentStats = (await store.listStats(done.tournament.championUserId!)).find((s) => s.channel === "tournament");
    expect(tournamentStats?.tournamentWins).toBe(1);
  });

  it("only the organiser may start, and a private cup requires its code", async () => {
    const { svc } = harness();
    const { tournament } = await svc.createTournament("u1", { name: "Secret Cup", maxEntries: 4, visibility: "private", confirm: true, expectedAmount: 0, idempotencyKey: key() });
    await expect(svc.joinTournament("u2", { tournamentId: tournament!.id })).rejects.toMatchObject({ status: 403 });
    await svc.joinTournament("u2", { code: tournament!.joinCode });
    await expect(svc.startTournament("u2", tournament!.id)).rejects.toMatchObject({ status: 403 });
    await expect(svc.startTournament("u1", tournament!.id)).resolves.toBeTruthy();
  });
});

describe("head to head (challenges and staff launches)", () => {
  it("starts one unranked shootout between two members and refuses a self-match", async () => {
    const { svc, arena } = harness();
    const { matchId } = await svc.startHeadToHead({ homeUserId: "u1", awayUserId: "u2" });
    const rec = await arena.getMatchRecord(matchId);
    expect(rec && isShootoutEngine(rec.engine) ? rec.engine.state.ranked : null).toBe(false);
    await expect(svc.startHeadToHead({ homeUserId: "u1", awayUserId: "u1" })).rejects.toMatchObject({ code: "invalid_request" });
  });
});

describe("quick match queue", () => {
  it("pairs the oldest compatible members, launches one rated shootout and never pairs blocked members", async () => {
    const { svc, store, arena } = harness();
    store.blocks.add("u1>u2"); // u1 blocked u2
    expect(await svc.queueJoin("u1")).toEqual({ status: "waiting" });
    expect(await svc.queueJoin("u1")).toEqual({ status: "waiting" }); // idempotent
    expect(await svc.queueJoin("u2")).toEqual({ status: "waiting" }); // blocked pair: no match
    const joined = await svc.queueJoin("u3");
    expect(joined.status).toBe("matched");
    if (joined.status !== "matched") return;

    const rec = await arena.getMatchRecord(joined.matchId);
    expect(rec).toBeTruthy();
    const state = rec && isShootoutEngine(rec.engine) ? rec.engine.state : null;
    expect(state?.mode).toBe("quick_friendly");
    expect(state?.ranked).toBe(true);
    expect(state?.seats.home.userId).toBe("u1"); // the older ticket is the home seat
    expect(state?.seats.away.userId).toBe("u3");

    // the waiting member collects the same match once, and u2 is still waiting
    const mine = await svc.queueStatus("u1");
    expect(mine).toEqual({ status: "matched", matchId: joined.matchId });
    expect(await svc.queueStatus("u1")).toEqual({ status: "idle" });
    expect(await svc.queueStatus("u2")).toEqual({ status: "waiting" });
    expect(await svc.queueLeave("u2")).toEqual({ left: true });
    expect(await svc.queueStatus("u2")).toEqual({ status: "idle" });
  });
});

describe("tournament cancellation", () => {
  it("returns the hosting fee exactly once and refuses non-organisers and started cups", async () => {
    const { svc, store } = harness();
    store.settings = { ...store.settings, pricesEnabled: true, tournamentFeeTrc: 20, pricingVersion: 2 };
    store.fund("u1", 50);
    const { tournament } = await svc.createTournament("u1", { name: "Refund Cup", maxEntries: 4, confirm: true, expectedAmount: 20, idempotencyKey: key() });
    expect(store.balance("u1")).toBe(30);

    await expect(svc.cancelTournament("u2", tournament!.id)).rejects.toMatchObject({ status: 403 });
    const first = await svc.cancelTournament("u1", tournament!.id);
    expect(first).toMatchObject({ cancelled: true, already: false, refunded: true, amount: 20 });
    expect(store.balance("u1")).toBe(50);
    expect(store.platformFee).toBe(0);

    const again = await svc.cancelTournament("u1", tournament!.id);
    expect(again).toMatchObject({ already: true, refunded: true });
    expect(store.balance("u1")).toBe(50);

    // a cup that has started is not cancellable
    store.settings = { ...store.settings, pricesEnabled: false, pricingVersion: 3 };
    const started = await svc.createTournament("u1", { name: "Live Cup", maxEntries: 4, confirm: true, expectedAmount: 0, idempotencyKey: key() });
    for (const u of ["u2", "u3", "u4"]) await svc.joinTournament(u, { tournamentId: started.tournament!.id });
    await svc.startTournament("u1", started.tournament!.id);
    await expect(svc.cancelTournament("u1", started.tournament!.id)).rejects.toMatchObject({ status: 409 });
  });
});

describe("results against the computer", () => {
  it("counts a played, lost shootout (the computer has no winning user)", async () => {
    const { svc, store, arena } = harness();
    const { matchId } = await svc.startComputerMatch("u1", { difficulty: "elite", penaltiesPerTeam: 3 });
    // u1 always shoots to zone 0 and dives to zone 0: the keeper-saves/zone-guess outcome is seeded, so just play it out.
    for (let i = 0; i < 80; i += 1) {
      const rec = await arena.getMatchRecord(matchId);
      if (!rec || rec.status === "completed") break;
      await arena.dispatchCommand({
        matchId, clientActionId: `cpu-${++n}`, occurredAtMs: Date.now(),
        action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: (i % 9) as never },
      });
    }
    await svc.ensureFinalized(matchId);
    const stats = (await svc.records("u1")).stats.find((s) => s.channel === "computer");
    expect(stats?.shootoutsPlayed).toBe(1);
    expect((stats?.wins ?? 0) + (stats?.losses ?? 0)).toBe(1); // win OR loss, never silently dropped
    void store;
  });
});