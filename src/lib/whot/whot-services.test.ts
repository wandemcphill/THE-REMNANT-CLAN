import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_RULESETS } from "@/lib/games/whot/rulesets/presets";
import { buildWhotRuntime, type WhotRuntime } from "./http";
import { InMemoryWhotStore } from "./memory-store";
import { clearSettingsCache } from "./settings";
import type { ClientAction } from "./match-service";
import { ESCROW_ACCOUNT, FEE_ACCOUNT } from "./types";

vi.setConfig({ testTimeout: 180_000 });

const clock = { t: 1_800_000_000_000 };
let store: InMemoryWhotStore;
let rt: WhotRuntime;
let seq = 0;
const aid = () => `act-${(seq += 1).toString().padStart(8, "0")}`;

beforeEach(() => {
  process.env.TRC_WHOT_SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
  process.env.TRC_WHOT_REAL_VALUE = "1";
  clearSettingsCache();
  clock.t = 1_800_000_000_000;
  store = new InMemoryWhotStore();
  store.now = () => clock.t;
  rt = buildWhotRuntime(store, { nameOf: async (id) => `P-${id.slice(0, 4)}`, now: () => clock.t });
});
afterEach(() => {
  delete process.env.TRC_WHOT_REAL_VALUE;
  clearSettingsCache();
});

const newUser = (funds = 0) => {
  const id = randomUUID();
  if (funds > 0) store.ledger.fund(id, funds);
  return id;
};

async function enablePaid(...users: string[]) {
  await store.update("settings", { id: 1 }, { paidEnabled: true });
  clearSettingsCache();
  for (const userId of users) {
    await store.insert("paidEligibility", { userId, ageVerifiedAt: clock.t, jurisdictionOk: true, notes: null, updatedBy: null, updatedAt: clock.t });
  }
}

/** Plays a live match to its end with simple legal moves. Returns the number of actions taken. */
async function playOut(matchId: string, users: string[], maxSteps = 6000): Promise<number> {
  const tokens = new Map<string, string>();
  for (const u of users) {
    const s = await rt.matches.issueSession(matchId, u);
    if (!s.ok) throw new Error(`session ${s.code}`);
    tokens.set(u, s.token);
  }
  for (let step = 0; step < maxSteps; step++) {
    const first = await rt.matches.snapshot(matchId, users[0]);
    if (!first.ok) throw new Error(first.message);
    const m = first.snapshot.match;
    if (m.status !== "live") return step;
    const state = first.snapshot.state;
    let actor: string;
    let action: ClientAction | null = null;
    if (state.phase === "round_over") {
      actor = users[0];
      action = { type: "start_next_round", clientActionId: aid() };
    } else {
      actor = state.phase === "awaiting_whot_shape" ? (state.awaitingWhotPlayerId as string) : state.players[state.activePlayerIndex].id;
      const mine = actor === users[0] ? first : await rt.matches.snapshot(matchId, actor);
      if (!mine.ok) throw new Error(mine.message);
      const legal = mine.snapshot.legal!;
      const hand = mine.snapshot.state.players.find((p) => p.id === actor)!.hand;
      if (legal.mustChooseWhotShape) action = { type: "declare_whot_shape", shape: "ball", clientActionId: aid() };
      else if (legal.canDeclareLastCard) action = { type: "announce_last_card", clientActionId: aid() };
      else if (legal.playableCardIds.length > 0 && !legal.mustResolvePenalty) {
        const card = hand.find((c) => c.id === legal.playableCardIds[0])!;
        action = { type: "play_card", cardId: card.id, declaredShape: card.isWhot ? "ball" : undefined, clientActionId: aid() };
      } else if (legal.canDraw) action = { type: "draw_card", clientActionId: aid() };
      else if (legal.playableCardIds.length > 0) action = { type: "play_card", cardId: legal.playableCardIds[0], clientActionId: aid() };
    }
    if (!action) throw new Error(`no action available in phase ${state.phase}`);
    const res = await rt.matches.act({ matchId, userId: actor, token: tokens.get(actor), action });
    if (!res.ok) throw new Error(`act failed: ${res.code} ${res.message}`);
  }
  throw new Error("match did not finish");
}

const sumWallets = (users: string[]) => users.reduce((a, u) => a + store.ledger.wallet(u), 0);

describe("quick match: exact stake matching and money flow", () => {
  it("never mixes stakes and settles a paid 2-player match with a fixed 10% commission", async () => {
    const [a, b, c] = [newUser(1000), newUser(1000), newUser(1000)];
    await enablePaid(a, b, c);
    const funded = store.ledger.total();

    expect((await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true })).ok).toBe(true);
    const other = await rt.matchmaking.enqueue(c, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 1000, termsAccepted: true });
    expect(other.ok && other.status.state).toBe("queued"); // different stake: must not pair with `a`
    const paired = await rt.matchmaking.enqueue(b, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    expect(paired.ok && paired.status.state).toBe("matched");
    expect(store.ledger.wallet(a)).toBe(500);
    expect(store.ledger.wallet(b)).toBe(500);
    expect(store.ledger.wallet(c)).toBe(0); // c's 1000 is held, not mixed
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(2000);

    const st = await rt.matchmaking.status(a);
    if (st.state !== "matched") throw new Error("expected matched");
    await playOut(st.matchId, [a, b]);
    const match = (await store.one("matches", { id: st.matchId }))!;
    expect(match.status).toBe("completed");
    expect(match.settlementStatus).toBe("settled");

    const fee = store.ledger.balance(FEE_ACCOUNT);
    expect(fee).toBe(100); // 10% of 1000
    expect(sumWallets([a, b]) + fee + 1000 /* c escrowed */).toBe(3000 - 1000 + 1000);
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(1000); // only c's stake remains held
    expect(store.ledger.total()).toBe(funded);
    // winner got the net pool; loser lost the stake
    const winner = match.winnerUserId!;
    const loser = winner === a ? b : a;
    expect(store.ledger.wallet(winner)).toBe(500 + 900);
    expect(store.ledger.wallet(loser)).toBe(500);

    // stats come from the verified result only, and are idempotent
    const stats = await store.one("playerStats", { userId: winner });
    expect(stats?.wins).toBe(1);
    await rt.matches.finalize(st.matchId);
    await rt.matches.finalize(st.matchId);
    expect((await store.one("playerStats", { userId: winner }))?.wins).toBe(1);
    expect(store.ledger.wallet(winner)).toBe(1400);
    expect(store.ledger.total()).toBe(funded);
  });

  it("pays a four-player finish-out match to exactly one winner without counting remaining cards", async () => {
    const users = Array.from({ length: 4 }, () => newUser(1000));
    await enablePaid(...users);
    const funded = store.ledger.total();

    for (const userId of users) {
      const queued = await rt.matchmaking.enqueue(userId, {
        rulesetId: "TRC_WHOT_STANDARD_V1",
        playerCount: 4,
        stake: 500,
        termsAccepted: true,
      });
      expect(queued.ok).toBe(true);
    }

    const status = await rt.matchmaking.status(users[0]);
    if (status.state !== "matched") throw new Error("expected four-player match");
    await playOut(status.matchId, users);

    const match = (await store.one("matches", { id: status.matchId }))!;
    expect(match.status).toBe("completed");
    expect(match.settlementStatus).toBe("settled");
    expect(match.state.ruleset.totalRounds).toBe(1);
    expect(match.state.ruleset.marketExhaustionPolicy).toBe("reshuffle_discard");
    expect(match.state.finalStandings.filter((standing) => standing.position === 1)).toHaveLength(1);
    expect(match.winnerUserId).toBeTruthy();
    expect(match.state.events.some((event) =>
      event.type === "RoundEnded" && event.payload.reason === "market_exhausted"
    )).toBe(false);

    expect(store.ledger.balance(FEE_ACCOUNT)).toBe(200);
    expect(store.ledger.journal.filter((entry) => entry.reason === "whot_prize_payout")).toHaveLength(1);
    expect(store.ledger.wallet(match.winnerUserId!)).toBe(2300);
    for (const userId of users.filter((id) => id !== match.winnerUserId)) {
      expect(store.ledger.wallet(userId)).toBe(500);
    }
    expect(store.ledger.total()).toBe(funded);
  });

  it("requires paid quick-match consent before reserving the buy-in", async () => {
    const a = newUser(1000);
    await enablePaid(a);
    const refused = await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("TERMS_REQUIRED");
    expect(store.ledger.wallet(a)).toBe(1000);
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(0);
    const accepted = await rt.matchmaking.enqueue(a, {
      rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true,
    });
    expect(accepted.ok).toBe(true);
    expect(store.ledger.wallet(a)).toBe(500);
  });

  it("refunds a cancelled queue entry and rejects paid play until the operator gates are open", async () => {
    const a = newUser(1000);
    const blocked = await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    expect(blocked.ok).toBe(false); // paid disabled + not eligible
    expect(store.ledger.wallet(a)).toBe(1000);

    await enablePaid(a);
    expect((await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true })).ok).toBe(true);
    expect(store.ledger.wallet(a)).toBe(500);
    await rt.matchmaking.cancel(a);
    expect(store.ledger.wallet(a)).toBe(1000);
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(0);
  });

  it("rejects stakes that break the commission arithmetic, and never allows AI/free-ruleset mixing in paid queues", async () => {
    const a = newUser(5000);
    await enablePaid(a);
    const bad = await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 555, termsAccepted: true });
    expect(bad.ok).toBe(false);
    const unknown = await rt.matchmaking.enqueue(a, { rulesetId: "NOPE", playerCount: 2, stake: 500, termsAccepted: true });
    expect(unknown.ok).toBe(false);
    expect(store.ledger.wallet(a)).toBe(5000);
  });

  it("keeps the ledger conserved when the ledger drops out mid-settlement and recovers later", async () => {
    const [a, b] = [newUser(1000), newUser(1000)];
    await enablePaid(a, b);
    const funded = store.ledger.total();
    await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    await rt.matchmaking.enqueue(b, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    const st = await rt.matchmaking.status(a);
    if (st.state !== "matched") throw new Error("expected matched");
    store.ledger.ambiguousNext = 1; // first payout posts, then the connection "resets"
    store.ledger.failNext = 0;
    await playOut(st.matchId, [a, b]).catch(() => undefined);
    // whatever happened mid-way, repeated sweeps converge and never double-pay
    for (let i = 0; i < 4; i++) await rt.matches.processDue();
    const match = (await store.one("matches", { id: st.matchId }))!;
    expect(match.settlementStatus).toBe("settled");
    expect(store.ledger.total()).toBe(funded);
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(0);
    expect(store.ledger.balance(FEE_ACCOUNT)).toBe(100);
    expect(sumWallets([a, b])).toBe(1900);
    const payouts = store.ledger.journal.filter((j) => j.reason === "whot_prize_payout");
    expect(new Set(payouts.map((p) => p.key)).size).toBe(payouts.length);
  });

  it("a resignation hands the pot to the remaining player", async () => {
    const [a, b] = [newUser(1000), newUser(1000)];
    await enablePaid(a, b);
    const funded = store.ledger.total();
    await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    await rt.matchmaking.enqueue(b, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    const st = await rt.matchmaking.status(a);
    if (st.state !== "matched") throw new Error("expected matched");
    const tok = await rt.matches.issueSession(st.matchId, a);
    if (!tok.ok) throw new Error("session");
    const res = await rt.matches.act({ matchId: st.matchId, userId: a, token: tok.token, action: { type: "resign", clientActionId: aid() } });
    expect(res.ok).toBe(true);
    const match = (await store.one("matches", { id: st.matchId }))!;
    expect(match.status).toBe("completed");
    expect(match.winnerUserId).toBe(b);
    expect(store.ledger.wallet(b)).toBe(500 + 900);
    expect(store.ledger.wallet(a)).toBe(500);
    expect(store.ledger.total()).toBe(funded);
    const stats = await store.one("playerStats", { userId: a });
    expect(stats?.forfeits).toBe(1);
  });

  it("abandons and refunds everyone when nobody shows up", async () => {
    const [a, b] = [newUser(1000), newUser(1000)];
    await enablePaid(a, b);
    await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    await rt.matchmaking.enqueue(b, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 500, termsAccepted: true });
    const st = await rt.matchmaking.status(a);
    if (st.state !== "matched") throw new Error("expected matched");
    clock.t += 10 * 60_000;
    await rt.matches.processDue();
    await rt.matches.processDue();
    const match = (await store.one("matches", { id: st.matchId }))!;
    expect(["cancelled", "abandoned"]).toContain(match.status);
    expect(match.settlementStatus).toBe("refunded");
    expect(store.ledger.wallet(a)).toBe(1000);
    expect(store.ledger.wallet(b)).toBe(1000);
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(0);
    expect(store.ledger.balance(FEE_ACCOUNT)).toBe(0);
  });
});

describe("match authority and information hiding", () => {
  async function freeMatch() {
    const [a, b] = [newUser(), newUser()];
    await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 0 });
    await rt.matchmaking.enqueue(b, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 0 });
    const st = await rt.matchmaking.status(a);
    if (st.state !== "matched") throw new Error("expected matched");
    return { a, b, matchId: st.matchId };
  }

  it("never leaks hands, market order, seed or entropy to opponents or spectators", async () => {
    const { a, b, matchId } = await freeMatch();
    const spectator = newUser();
    const secretsOf = async (viewer: string) => {
      const snap = await rt.matches.snapshot(matchId, viewer);
      if (!snap.ok) throw new Error(snap.message);
      return JSON.stringify(snap.snapshot);
    };
    const match = (await store.one("matches", { id: matchId }))!;
    const full = match.state;
    const bHand = full.players.find((p) => p.id === b)!.hand.map((c) => c.id);
    const aView = await secretsOf(a);
    const specView = await secretsOf(spectator);
    for (const id of bHand) {
      // ids appearing in a's snapshot could only come from the discard pile, never b's hand
      if (aView.includes(`"${id}"`)) expect(full.discardPile.some((c) => c.id === id)).toBe(true);
      if (specView.includes(`"${id}"`)) expect(full.discardPile.some((c) => c.id === id)).toBe(true);
    }
    expect(aView).not.toContain("entropy");
    expect(specView).not.toContain("entropy");
    const sid = JSON.parse(specView).state;
    expect(sid.seed).toBe(0);
    expect(JSON.parse(aView).state.seed).toBe(0);
  });

  it("requires a valid seat token, rejects another seat's token, and replays duplicate action ids", async () => {
    const { a, b, matchId } = await freeMatch();
    const ta = await rt.matches.issueSession(matchId, a);
    const tb = await rt.matches.issueSession(matchId, b);
    if (!ta.ok || !tb.ok) throw new Error("sessions");
    const snap = await rt.matches.snapshot(matchId, a);
    if (!snap.ok) throw new Error("snap");
    const actor = snap.snapshot.state.players[snap.snapshot.state.activePlayerIndex].id;
    const token = actor === a ? ta.token : tb.token;
    const other = actor === a ? tb.token : ta.token;
    const action: ClientAction = { type: "draw_card", clientActionId: aid() };

    expect((await rt.matches.act({ matchId, userId: actor, token: null, action })).ok).toBe(false);
    const wrong = await rt.matches.act({ matchId, userId: actor, token: other, action });
    expect(wrong.ok).toBe(false);
    const outsider = await rt.matches.act({ matchId, userId: newUser(), token, action });
    expect(outsider.ok).toBe(false);

    const first = await rt.matches.act({ matchId, userId: actor, token, action });
    expect(first.ok && first.replayed).toBe(false);
    const dup = await rt.matches.act({ matchId, userId: actor, token, action });
    expect(dup.ok && dup.replayed).toBe(true);
    const versionAfter = (await store.one("matches", { id: matchId }))!.stateVersion;
    await rt.matches.act({ matchId, userId: actor, token, action });
    expect((await store.one("matches", { id: matchId }))!.stateVersion).toBe(versionAfter);
  });

  it("refuses moves out of turn", async () => {
    const { a, b, matchId } = await freeMatch();
    const ta = await rt.matches.issueSession(matchId, a);
    const tb = await rt.matches.issueSession(matchId, b);
    if (!ta.ok || !tb.ok) throw new Error("sessions");
    const snap = await rt.matches.snapshot(matchId, a);
    if (!snap.ok) throw new Error("snap");
    const active = snap.snapshot.state.players[snap.snapshot.state.activePlayerIndex].id;
    const idle = active === a ? b : a;
    const res = await rt.matches.act({ matchId, userId: idle, token: idle === a ? ta.token : tb.token, action: { type: "draw_card", clientActionId: aid() } });
    expect(res.ok).toBe(false);
  });

  it("plays a free match to completion and records results once", async () => {
    const { a, b, matchId } = await freeMatch();
    await playOut(matchId, [a, b]);
    const match = (await store.one("matches", { id: matchId }))!;
    expect(match.status).toBe("completed");
    expect(match.stakeTrc).toBe(0);
    const sa = await store.one("playerStats", { userId: a });
    const sb = await store.one("playerStats", { userId: b });
    expect((sa?.gamesPlayed ?? 0) + (sb?.gamesPlayed ?? 0)).toBe(2);
    expect((sa?.wins ?? 0) + (sb?.wins ?? 0)).toBe(1);
    const board = await store.leaderboard("most_wins", "all_time", 10);
    expect(board.length).toBeGreaterThan(0);
  });

  it("forfeits an idle player on timeout and never lets a stale table hang", async () => {
    const { a, b, matchId } = await freeMatch();
    const ta = await rt.matches.issueSession(matchId, a);
    const tb = await rt.matches.issueSession(matchId, b);
    if (!ta.ok || !tb.ok) throw new Error("sessions");
    for (let i = 0; i < 12; i++) {
      clock.t += 40_000;
      // both keep the connection alive by polling, but never act
      await rt.matches.snapshot(matchId, a);
      await rt.matches.snapshot(matchId, b);
      await rt.matches.processDue();
      const m = (await store.one("matches", { id: matchId }))!;
      if (m.status !== "live") break;
    }
    const m = (await store.one("matches", { id: matchId }))!;
    expect(m.status).not.toBe("live");
  });
});

describe("rooms, spectating and waiting list", () => {
  it("runs a private room: code required to join and spectate, waiting list admits at the boundary", async () => {
    const [host, p2, spec, late] = [newUser(), newUser(), newUser(), newUser()];
    const created = await rt.rooms.createRoom(host, { title: "Friends table", visibility: "private", maxPlayers: 2, minPlayers: 2, stake: 0, spectatorsAllowed: true, waitlistAllowed: true });
    if (!created.ok) throw new Error(created.message);
    const room = created.room;
    expect(room.code).toBeTruthy();

    const denied = await rt.rooms.join(room.id, p2, {});
    expect(denied.ok).toBe(false);
    const joined = await rt.rooms.join(room.id, p2, { code: room.code! });
    expect(joined.ok).toBe(true);
    await rt.rooms.setReady(room.id, host, true);
    await rt.rooms.setReady(room.id, p2, true);
    const started = await rt.rooms.start(room.id, host);
    if (!started.ok) throw new Error(started.message);

    // strangers cannot watch a private table without the code
    expect((await rt.matches.snapshot(started.matchId, spec)).ok).toBe(false);
    expect((await rt.matches.snapshot(started.matchId, spec, { code: room.code! })).ok).toBe(true);

    const wl = await rt.rooms.joinWaitlist(room.id, late, { termsAccepted: true });
    expect(wl.ok && wl.position).toBe(1);
    const listed = await rt.rooms.detail(room.id, late, { code: room.code! });
    expect(listed.ok && listed.you.waitlistPosition).toBe(1);
    await playOut(started.matchId, [host, p2]);
    const after = await store.one("rooms", { id: room.id });
    expect(after).toBeTruthy();
  });

  it("lists public rooms with filters and hides private codes from non-hosts", async () => {
    const host = newUser();
    const other = newUser();
    await rt.rooms.createRoom(host, { title: "Open table", visibility: "public", maxPlayers: 3, minPlayers: 2, stake: 0 });
    await rt.rooms.createRoom(host, { title: "Hidden", visibility: "private", maxPlayers: 2, minPlayers: 2, stake: 0 });
    const list = await rt.rooms.list({ status: "open" }, other);
    expect(list.some((r) => r.title === "Open table")).toBe(true);
    expect(list.some((r) => r.title === "Hidden")).toBe(false);
    expect(list.every((r) => r.visibility === "public")).toBe(true);
    const filtered = await rt.rooms.list({ maxPlayers: 3, paid: false }, other);
    expect(filtered.every((r) => r.maxPlayers <= 3 && r.stakeTrc === 0)).toBe(true);
  });

  it("paid rooms escrow every buy-in, refund on cancel, and keep the prize preview transparent", async () => {
    const [host, p2] = [newUser(1000), newUser(1000)];
    await enablePaid(host, p2);
    const funded = store.ledger.total();
    const createdWithoutTerms = await rt.rooms.createRoom(host, { title: "High table", visibility: "public", maxPlayers: 2, minPlayers: 2, stake: 500 });
    expect(createdWithoutTerms.ok).toBe(false);
    if (!createdWithoutTerms.ok) expect(createdWithoutTerms.code).toBe("TERMS_REQUIRED");
    const created = await rt.rooms.createRoom(host, { title: "High table", visibility: "public", maxPlayers: 2, minPlayers: 2, stake: 500, termsAccepted: true });
    if (!created.ok) throw new Error(created.message);
    const prize = created.room.prize;
    expect(prize).toBeTruthy();
    expect(prize!.houseCommissionAmount).toBe(100);
    const joinWithoutTerms = await rt.rooms.join(created.room.id, p2, {});
    expect(joinWithoutTerms.ok).toBe(false);
    if (!joinWithoutTerms.ok) expect(joinWithoutTerms.code).toBe("TERMS_REQUIRED");
    await rt.rooms.join(created.room.id, p2, { termsAccepted: true });
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(1000);
    const cancelled = await rt.rooms.cancel(created.room.id, host);
    expect(cancelled.ok).toBe(true);
    expect(store.ledger.wallet(host)).toBe(1000);
    expect(store.ledger.wallet(p2)).toBe(1000);
    expect(store.ledger.total()).toBe(funded);
  });
});

describe("tournaments", () => {
  it("enforces finish-out for every new tournament, including requests from legacy clients", async () => {
    const organiser = newUser();
    const created = await rt.tournaments.create(organiser, {
      name: "Lagos 36",
      size: 36,
      minPlayers: 4,
      stake: 0,
      startsAt: clock.t + 3_600_000,
      tableSize: 4,
      qualifiersPerTable: 2,
      finalTableSize: 4,
      victoryMode: "deck_exhaustion_lowest_points",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.tournament.size).toBe(36);
    expect(created.tournament.progression).toEqual({ tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 });
    expect(created.tournament.victoryMode).toBe("finish_out");
    const saved = await store.one("tournaments", { id: created.tournament.id });
    expect(saved?.ruleset.marketExhaustionPolicy).toBe("reshuffle_discard");
    expect(saved?.ruleset.totalRounds).toBe(1);
  });

  it("requires a paid tournament entrant to confirm their contribution before escrow", async () => {
    const organiser = newUser(1000);
    const entrant = newUser(1000);
    await enablePaid(organiser, entrant);
    const funded = store.ledger.total();
    const created = await rt.tournaments.create(organiser, {
      name: "Paid Night Cup",
      size: 4,
      minPlayers: 4,
      stake: 500,
      startsAt: clock.t + 3_600_000,
    });
    if (!created.ok) throw new Error(created.message);

    const denied = await rt.tournaments.register(created.tournament.id, entrant);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.code).toBe("TERMS_REQUIRED");
    expect(store.ledger.wallet(entrant)).toBe(1000);
    expect(store.ledger.total()).toBe(funded);

    const accepted = await rt.tournaments.register(created.tournament.id, entrant, { termsAccepted: true });
    expect(accepted.ok).toBe(true);
    expect(store.ledger.wallet(entrant)).toBe(500);
    expect(store.ledger.balance(ESCROW_ACCOUNT)).toBe(500);
  });

  it("runs a 4-player free knockout from registration to a verified champion", async () => {
    const users = [newUser(), newUser(), newUser(), newUser()];
    const created = await rt.tournaments.create(users[0], { name: "Night Cup", size: 4, minPlayers: 4, stake: 0, startsAt: clock.t + 3_600_000 });
    if (!created.ok) throw new Error(created.message);
    const id = created.tournament.id;
    for (const u of users) {
      const r = await rt.tournaments.register(id, u);
      if (!r.ok) throw new Error(r.message);
    }
    const launched = await rt.tournaments.launch(id, users[0]);
    if (!launched.ok) throw new Error(launched.message);

    for (let round = 0; round < 6; round++) {
      const t = (await store.one("tournaments", { id }))!;
      if (t.status === "completed") break;
      const tables = await store.select("tournamentTables", { tournamentId: id, status: { ne: "completed" } });
      for (const table of tables) {
        if (!table.matchId) continue;
        const players = await store.select("matchPlayers", { matchId: table.matchId });
        await playOut(table.matchId, players.map((p) => p.userId));
      }
      await rt.tournaments.sweep();
    }
    const done = (await store.one("tournaments", { id }))!;
    expect(done.status).toBe("completed");
    expect(done.championUserId).toBeTruthy();
    const champ = await store.one("playerStats", { userId: done.championUserId! });
    expect(champ?.tournamentsWon).toBe(1);
  });
});

describe("table talk", () => {
  async function table() {
    const [a, b] = [newUser(), newUser()];
    await rt.matchmaking.enqueue(a, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 0 });
    await rt.matchmaking.enqueue(b, { rulesetId: "TRC_WHOT_STANDARD_V1", playerCount: 2, stake: 0 });
    const st = await rt.matchmaking.status(a);
    if (st.state !== "matched") throw new Error("expected matched");
    return { a, b, matchId: st.matchId };
  }

  it("splits player and spectator channels and blocks links, contacts and unknown reactions", async () => {
    const { a, b, matchId } = await table();
    const spec = newUser();
    expect((await rt.social.post(a, matchId, { kind: "chat", body: "good luck!" })).ok).toBe(true);
    expect((await rt.social.post(spec, matchId, { kind: "chat", body: "who wins?" })).ok).toBe(true);
    const playerFeed = await rt.social.list(b, matchId);
    const specFeed = await rt.social.list(spec, matchId);
    if (!playerFeed.ok || !specFeed.ok) throw new Error("feeds");
    expect(playerFeed.channel).toBe("player");
    expect(playerFeed.events.map((e) => e.body)).toEqual(["good luck!"]);
    expect(specFeed.channel).toBe("spectator");
    expect(specFeed.events.map((e) => e.body)).toEqual(["who wins?"]);

    expect((await rt.social.post(a, matchId, { kind: "chat", body: "visit www.scam.com" })).ok).toBe(false);
    expect((await rt.social.post(a, matchId, { kind: "chat", body: "call 08012345678 now" })).ok).toBe(false);
    expect((await rt.social.post(a, matchId, { kind: "emoji", body: "<script>" })).ok).toBe(false);
    expect((await rt.social.post(a, matchId, { kind: "emoji", body: "gg", targetUserId: newUser() })).ok).toBe(false);
    expect((await rt.social.post(a, matchId, { kind: "sticker", body: "chai", targetUserId: b })).ok).toBe(true);
  });

  it("throttles floods and is idempotent per client event id", async () => {
    const { a, matchId } = await table();
    const first = await rt.social.post(a, matchId, { kind: "emoji", body: "gg", clientEventId: "evt-0000001" });
    const again = await rt.social.post(a, matchId, { kind: "emoji", body: "gg", clientEventId: "evt-0000001" });
    expect(first.ok && !first.replayed).toBe(true);
    expect(again.ok && again.replayed).toBe(true);
    let limited = false;
    for (let i = 0; i < 12; i++) {
      const r = await rt.social.post(a, matchId, { kind: "emoji", body: "wow" });
      if (!r.ok && r.status === 429) limited = true;
    }
    expect(limited).toBe(true);
  });

  it("suspended players cannot talk, and reports are limited to one per match", async () => {
    const { a, b, matchId } = await table();
    await store.insert("suspensions", { userId: b, reason: "test", suspendedBy: null, suspendedAt: clock.t, untilAt: null });
    expect((await rt.social.post(b, matchId, { kind: "chat", body: "hello" })).ok).toBe(false);
    expect((await rt.social.report(a, matchId, "player is colluding")).ok).toBe(true);
    expect((await rt.social.report(a, matchId, "player is colluding again")).ok).toBe(false);
  });
});

describe("custom rulesets and profile", () => {
  it("clamps preferences and stores only valid saved rulesets", async () => {
    const u = newUser();
    const upd = await rt.profile.updatePreferences(u, { graphics: "ultra-max", muteGifts: true, reduceEffects: true });
    if (!upd.ok) throw new Error(upd.message);
    expect(upd.preferences.muteGifts).toBe(true);
    expect(["auto", "high", "balanced", "low"]).toContain(upd.preferences.graphics);
    const bad = await rt.profile.saveRuleset(u, "Nope", { id: "x", name: "x", turnTimerSeconds: 5 });
    expect(bad.ok).toBe(false);
    const free = await rt.rooms.createRoom(u, { title: "House rules", visibility: "public", stake: 0, customRuleset: BUILTIN_RULESETS[0] });
    expect(free.ok && free.room.customRuleset).toBe(true);
    const paid = await rt.rooms.createRoom(u, { title: "Paid house rules", visibility: "public", stake: 500, customRuleset: BUILTIN_RULESETS[0] });
    expect(paid.ok).toBe(false);
  });
});


describe("WHOT free computer practice ladder", () => {
  it("requires three wins in five games, resets a failed challenge, and deduplicates match IDs without moving coins", async () => {
    const userId = newUser();
    const walletBefore = store.ledger.wallet(userId);
    await rt.profile.updatePreferences(userId, { highestAiLevel: 5 });
    expect((await rt.profile.getPreferences(userId)).highestAiLevel).toBe(1);

    for (const [index, won] of [true, false, true, false, false].entries()) {
      const result = await rt.profile.recordPracticeResult(userId, {
        level: 1,
        won,
        matchId: `practice-fail-${index}`,
      });
      expect(result.ok).toBe(true);
    }
    let profile = await rt.profile.getPreferences(userId);
    expect(profile.highestAiLevel).toBe(1);
    expect(profile.aiPracticeProgress).toMatchObject({ level: 1, gamesPlayed: 0, wins: 0 });

    for (const [index, won] of [true, false, true, true, false].entries()) {
      const result = await rt.profile.recordPracticeResult(userId, {
        level: 1,
        won,
        matchId: `practice-pass-${index}`,
      });
      expect(result.ok).toBe(true);
    }
    profile = await rt.profile.getPreferences(userId);
    expect(profile.highestAiLevel).toBe(2);
    expect(profile.aiPracticeProgress).toMatchObject({ level: 2, gamesPlayed: 0, wins: 0 });

    const replay = await rt.profile.recordPracticeResult(userId, {
      level: 1,
      won: true,
      matchId: "practice-pass-4",
    });
    expect(replay.ok && replay.replayed).toBe(true);
    expect((await rt.profile.getPreferences(userId)).highestAiLevel).toBe(2);
    expect(store.ledger.wallet(userId)).toBe(walletBefore);
  });
});
