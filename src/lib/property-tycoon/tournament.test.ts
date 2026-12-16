import { describe, expect, it } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { InMemoryRoomStore } from "./memory-store";
import { PropertyTycoonService } from "./service";
import { InMemoryTournamentStore, TournamentService } from "./tournament-service";
import { MAX_ENTRANTS, pickAdvancers, planRound, roundCountFor, tournamentPrizeShares } from "./tournament";

const users = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`);

describe("tournament planning (pure)", () => {
  it("32 entrants: 8 tables advance 2 -> 16, 4 tables advance 1 -> 4, then one final table", () => {
    const ids = users(32);
    const r1 = planRound(ids, 1);
    expect(r1.tables).toHaveLength(8);
    expect(r1.tables.every((t) => t.playerIds.length === 4 && t.advancingCount === 2)).toBe(true);
    expect(new Set(r1.tables.flatMap((t) => t.playerIds)).size).toBe(32);
    const r2 = planRound(ids.slice(0, 16), 2);
    expect(r2.tables).toHaveLength(4);
    expect(r2.tables.every((t) => t.advancingCount === 1)).toBe(true);
    const r3 = planRound(ids.slice(0, 4), 3);
    expect(r3.isFinal).toBe(true);
    expect(r3.tables).toHaveLength(1);
    expect(roundCountFor(32)).toBe(3);
  });

  it("handles awkward sizes without empty/one-player tables and never advances a whole table", () => {
    for (let n = 2; n <= 32; n += 1) {
      const plan = planRound(users(n), 1);
      for (const t of plan.tables) {
        expect(t.playerIds.length).toBeGreaterThanOrEqual(plan.isFinal ? 2 : 2);
        expect(t.advancingCount).toBeGreaterThanOrEqual(1);
        expect(t.advancingCount).toBeLessThan(t.playerIds.length + (plan.isFinal ? 1 : 0));
      }
      expect(new Set(plan.tables.flatMap((t) => t.playerIds)).size).toBe(n);
      expect(roundCountFor(n)).toBeGreaterThanOrEqual(1);
    }
  });

  it("rejects 0/1 and more than 32 entrants", () => {
    expect(() => planRound(users(1), 1)).toThrow();
    expect(() => planRound(users(MAX_ENTRANTS + 1), 1)).toThrow();
  });

  it("prize shares are 55/30/15 for three or more finishers and always sum to 100", () => {
    expect(tournamentPrizeShares(["a", "b", "c", "d"]).map((s) => s.sharePct)).toEqual([55, 30, 15]);
    expect(tournamentPrizeShares(["a", "b"]).reduce((t, s) => t + s.sharePct, 0)).toBe(100);
    expect(pickAdvancers(["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});

describe("tournament orchestration on the arena engine", () => {
  function setup() {
    let t = 1_800_000_000_000;
    let n = 0;
    const rooms = new InMemoryRoomStore();
    const arena = new ArenaServerService(new InMemoryArenaStore());
    const newId = () => `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`;
    const tycoon = new PropertyTycoonService({
      rooms, arena, ledger: null, displayNameFor: async (id) => `P${id.slice(-2)}`, now: () => t, newId,
      newSeed: () => "seed", tokenSecret: "unit-test-secret-0123456789abcdef",
    });
    const store = new InMemoryTournamentStore();
    const svc = new TournamentService({ store, rooms, arena, tycoon, displayNameFor: async (id) => `P${id.slice(-2)}`, now: () => t, newId });
    return { rooms, arena, tycoon, store, svc, advance: (ms: number) => (t += ms) };
  }

  it("only staff create/start, registration caps at maxEntrants, duplicate registration is idempotent", async () => {
    const { svc } = setup();
    expect((await svc.create("u", false, { title: "Open" })).ok).toBe(false);
    const c = await svc.create("staff", true, { title: "Lagos Open", maxEntrants: 3 });
    if (!c.ok) throw new Error("create");
    const [a, b, d, e] = users(4);
    expect((await svc.register(a, c.tournament.id)).ok).toBe(true);
    expect((await svc.register(a, c.tournament.id)).ok && true).toBe(true);
    await svc.register(b, c.tournament.id);
    await svc.register(d, c.tournament.id);
    const full = await svc.register(e, c.tournament.id);
    expect(full.ok === false && full.code).toBe("FULL");
    expect((await svc.start("u", false, c.tournament.id)).ok).toBe(false);
  });

  it("plays a 6-entrant tournament end to end: tables -> advancement -> final -> winner", async () => {
    const { svc, rooms, tycoon, store, advance } = setup();
    const ids = users(6);
    const c = await svc.create("staff", true, { title: "Six Pack Open" });
    if (!c.ok) throw new Error("create");
    for (const id of ids) await svc.register(id, c.tournament.id);
    const started = await svc.start("staff", true, c.tournament.id);
    expect(started.ok && started.tables).toBe(2);

    const playRound = async (round: number) => {
      const tables = (await store.listTables(c.tournament.id)).filter((x) => x.roundNumber === round);
      const tokens: Record<string, string> = {};
      for (const table of tables) {
        for (const uid of table.playerIds) {
          const j = await tycoon.joinRoom(uid, { roomId: table.roomId! });
          if (!j.ok) throw new Error(j.message);
          tokens[uid] = j.session.seatToken;
          await tycoon.setReady(uid, table.roomId!, true);
        }
      }
      await svc.tick(); // all ready -> auto-start
      for (const table of tables) {
        const room = (await rooms.getRoom(table.roomId!))!;
        expect(room.status).toBe("in_progress");
        // everyone except the first player forfeits => first player wins by last survivor
        for (const uid of table.playerIds.slice(1)) {
          const r = await tycoon.submitIntent(uid, room.matchId!, { type: "FORFEIT_MATCH", clientActionId: `f-${uid}`, seatToken: tokens[uid] });
          if (!r.ok) throw new Error(`${r.code} ${r.message}`);
        }
      }
      return svc.tick();
    };

    const r1 = await playRound(1);
    expect(r1.advanced).toBe(1);
    const t1 = await store.getTournament(c.tournament.id);
    expect(t1?.currentRound).toBe(2);
    const final = (await store.listTables(c.tournament.id)).filter((x) => x.roundNumber === 2);
    expect(final).toHaveLength(1);
    expect(final[0].playerIds).toHaveLength(2);

    const r2 = await playRound(2);
    expect(r2.completed).toBe(1);
    const done = await store.getTournament(c.tournament.id);
    expect(done?.status).toBe("completed");
    expect(done?.finalRanking?.[0]).toBeTruthy();
    const entries = await store.listEntries(c.tournament.id);
    expect(entries.filter((e) => e.status === "winner")).toHaveLength(1);
    void advance;
  });

  it("no-show players are dropped after the grace period and a lone present player gets a walkover", async () => {
    const { svc, tycoon, store, advance } = setup();
    const ids = users(2);
    const c = await svc.create("staff", true, { title: "Walkover Cup" });
    if (!c.ok) throw new Error("create");
    for (const id of ids) await svc.register(id, c.tournament.id);
    await svc.start("staff", true, c.tournament.id);
    const table = (await store.listTables(c.tournament.id))[0];
    await tycoon.joinRoom(ids[0], { roomId: table.roomId! });
    await tycoon.setReady(ids[0], table.roomId!, true);
    advance(4 * 60 * 1000);
    await svc.tick();
    const done = await store.getTournament(c.tournament.id);
    expect(done?.status).toBe("completed");
    expect(done?.finalRanking?.[0]).toBe(ids[0]);
  });
});
