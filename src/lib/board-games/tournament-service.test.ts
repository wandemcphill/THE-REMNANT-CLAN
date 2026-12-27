import { describe, expect, it } from "vitest";
import { applyCheckersMove } from "@/lib/games/checkers/engine";
import type { CheckersGameState } from "@/lib/games/checkers/types";
import { BoardGameService } from "./service";
import { BoardTournamentService } from "./tournament-service";
import { MemoryBoardStore, MemoryCoinPoster } from "./memory-store";
import { planCheckersTournamentBracket } from "./tournament";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";
const E = "55555555-5555-4555-8555-555555555555";

function harness(balances: Record<string, number> = {}) {
  let now = 1_700_000_000_000;
  const poster = new MemoryCoinPoster();
  for (const [userId, balance] of Object.entries(balances)) {
    poster.setBalance(`user:${userId}:trc_coin`, balance);
  }
  const store = new MemoryBoardStore(poster, now);
  for (const userId of [A, B, C, D, E]) {
    store.profiles.set(userId, {
      userId,
      username: `user_${userId.slice(0, 4)}`,
      displayName: `Player ${userId.slice(0, 4)}`,
      avatarUrl: null,
      rating: 1500,
    });
  }
  const games = new BoardGameService(store, () => now, () => true);
  const tournaments = new BoardTournamentService({
    store,
    games,
    realValue: () => true,
    now: () => now,
  });
  games.setTournamentMatchHandler((boardMatchId) => tournaments.onMatchCompleted(boardMatchId));
  return { store, poster, games, tournaments, advance: (ms: number) => { now += ms; } };
}

function emptyBoard() {
  return Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null));
}

describe("Checkers tournament bracket planning", () => {
  it("plans an 8-slot single-elimination bracket for five entrants and resolves first-round byes", () => {
    const matches = planCheckersTournamentBracket("tournament-5", [A, B, C, D, E]);
    expect(matches).toHaveLength(7);
    expect(matches.filter((match) => match.roundNumber === 1 && match.status === "bye")).toHaveLength(3);
    expect(matches.filter((match) => match.roundNumber === 1 && match.status === "ready")).toHaveLength(1);
    expect(matches.filter((match) => match.roundNumber === 2 && match.status === "ready")).toHaveLength(1);
    expect(matches.find((match) => match.label === "Final")?.status).toBe("pending");
  });

  it("resolves uneven 9-player brackets without creating a one-person playable match", () => {
    const ids = Array.from({ length: 9 }, (_, index) => `0000000${index}-0000-4000-8000-00000000000${index}`);
    const matches = planCheckersTournamentBracket("tournament-9", ids);
    expect(matches).toHaveLength(15);
    expect(matches.every((match) => match.status !== "ready" || (match.slotOneUserId && match.slotTwoUserId))).toBe(true);
    expect(matches.filter((match) => match.status === "bye").length).toBeGreaterThan(0);
  });
});

describe("Checkers tournament registration, access and prizes", () => {
  it("assigns unique monotonically increasing seeds under concurrent registration", async () => {
    const { tournaments, store } = harness();
    const created = await tournaments.create(A, {
      name: "Concurrent Registration Cup",
      visibility: "public",
      ruleset: "english_american",
      maxEntrants: 8,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await Promise.all([A, B, C, D, E].map((userId) => tournaments.register(userId, created.view.tournament.id)));
    const entries = await store.tournamentEntries(created.view.tournament.id);
    expect(entries).toHaveLength(5);
    expect(entries.map((entry) => entry.seed)).toEqual([1, 2, 3, 4, 5]);
    expect(new Set(entries.map((entry) => entry.seed)).size).toBe(5);
  });

  it("keeps public tournaments code-free and requires a code for private registration", async () => {
    const { tournaments } = harness();
    const publicResult = await tournaments.create(A, {
      name: "Open Clan Cup",
      visibility: "public",
      ruleset: "english_american",
      maxEntrants: 8,
    });
    expect(publicResult.ok).toBe(true);
    if (!publicResult.ok) return;
    expect(publicResult.view.tournament.visibility).toBe("public");
    expect(publicResult.view.tournament.accessCode).toBeNull();
    expect(publicResult.view.accessCode).toBeNull();

    const privateResult = await tournaments.create(A, {
      name: "Private Clan Cup",
      visibility: "private",
      ruleset: "english_american",
      maxEntrants: 8,
    });
    expect(privateResult.ok).toBe(true);
    if (!privateResult.ok) return;
    const code = privateResult.view.accessCode;
    expect(code).toMatch(/^[A-F0-9]{6}$/);

    const denied = await tournaments.register(B, privateResult.view.tournament.id);
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.code).toBe("PRIVATE_TOURNAMENT");

    const accepted = await tournaments.register(B, privateResult.view.tournament.id, code);
    expect(accepted.ok).toBe(true);
  });

  it("recovers bracket progression from a persisted completed Checkers match when its callback was missed", async () => {
    const { store, tournaments } = harness();
    const created = await tournaments.create(A, {
      name: "Callback Recovery Cup",
      visibility: "public",
      ruleset: "english_american",
      maxEntrants: 2,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const id = created.view.tournament.id;
    await tournaments.register(A, id);
    await tournaments.register(B, id);
    const started = await tournaments.start(A, id);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const bracket = await store.tournamentMatches(id);
    const boardMatch = await store.match(bracket[0].boardMatchId!);
    expect(boardMatch).toBeTruthy();
    if (!boardMatch) return;
    const completedState = structuredClone(boardMatch.state) as CheckersGameState;
    completedState.status = "completed";
    completedState.winnerId = A;
    completedState.winnerColor = "dark";
    completedState.isDraw = false;
    completedState.endReason = "Verified fixture result";
    await store.insertMatch({ ...boardMatch, state: completedState, status: "completed", completedAt: Date.now() });

    // No direct onMatchCompleted callback: the durable worker recovers it.
    const due = await tournaments.processDue();
    expect(due.advancedMatches).toBe(1);
    const final = await store.tournament(id);
    expect(final?.status).toBe("completed");
    expect(final?.championUserId).toBe(A);
  });

  it("runs a real 1v1 bracket match and settles the tournament escrow to the verified champion", async () => {
    const { store, poster, games, tournaments } = harness({ [A]: 1000, [B]: 1000 });
    const created = await tournaments.create(A, {
      name: "TRC Checkers Prize Cup",
      visibility: "public",
      ruleset: "english_american",
      entryFee: 100,
      maxEntrants: 2,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const tournamentId = created.view.tournament.id;
    expect(created.view.accessCode).toBeNull();

    const first = await tournaments.register(A, tournamentId);
    const second = await tournaments.register(B, tournamentId);
    expect(first.ok && second.ok).toBe(true);
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(200);

    const started = await tournaments.start(A, tournamentId);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const bracket = await store.tournamentMatches(tournamentId);
    expect(bracket).toHaveLength(1);
    expect(bracket[0].status).toBe("live");
    expect(bracket[0].slotOneUserId).toBe(A);
    expect(bracket[0].slotTwoUserId).toBe(B);

    const boardMatch = await store.match(bracket[0].boardMatchId!);
    expect(boardMatch?.turnTimerSeconds).toBe(15);
    if (!boardMatch) return;
    const state = structuredClone(boardMatch.state) as CheckersGameState;
    state.board = emptyBoard();
    state.board[5][2] = { id: "D1", color: "dark", isKing: false };
    state.board[4][3] = { id: "L1", color: "light", isKing: false };
    state.players[0].piecesRemaining = 1;
    state.players[1].piecesRemaining = 1;
    state.currentTurn = "dark";
    await store.insertMatch({ ...boardMatch, state });

    const result = await games.act(A, boardMatch.id, {
      expectedVersion: boardMatch.version,
      clientActionId: "tournament-final-dark-wins",
      kind: "move",
      from: { row: 5, col: 2 },
      to: { row: 3, col: 4 },
      path: [{ row: 3, col: 4 }],
    });
    expect(result.ok).toBe(true);

    const completed = await store.tournament(tournamentId);
    expect(completed?.status).toBe("completed");
    expect(completed?.championUserId).toBe(A);
    expect(completed?.settlementStatus).toBe("settled");
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);
    expect(poster.balance("platform:trc_coin:fee")).toBe(20);
    expect(poster.balance(`user:${A}:trc_coin:withdrawable_prize`)).toBe(180);

    const entries = await store.tournamentEntries(tournamentId);
    expect(entries.find((entry) => entry.userId === A)?.status).toBe("champion");
    expect(entries.find((entry) => entry.userId === B)?.status).toBe("eliminated");
  });
});
