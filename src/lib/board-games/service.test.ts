import { describe, expect, it, vi } from "vitest";
import { calculatePrizePool, WINNER_TAKES_ALL, validatePrizeFormula } from "./finance";
import { MemoryBoardStore, MemoryCoinPoster } from "./memory-store";
import { BoardGameService } from "./service";
import { getLegalCheckersMoves } from "@/lib/games/checkers/engine";
import type { CheckersGameState } from "@/lib/games/checkers/types";
import type { ScrabbleGameState } from "@/lib/games/scrabble/types";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";
const E = "55555555-5555-4555-8555-555555555555";

function harness(balances: Record<string, number> = {}) {
  let now = 1_700_000_000_000;
  const poster = new MemoryCoinPoster();
  for (const [id, amount] of Object.entries(balances)) poster.setBalance(`user:${id}:trc_coin`, amount);
  const store = new MemoryBoardStore(poster, now);
  for (const id of [A, B, C, D, E]) {
    store.profiles.set(id, {
      userId: id,
      displayName: `Player ${id.slice(0, 4)}`,
      username: `user_${id.slice(0, 4)}`,
      avatarUrl: null,
      rating: 1500,
    });
  }
  const games = new BoardGameService(store, () => now, () => true);
  return {
    games,
    poster,
    store,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("board game prize math", () => {
  it("takes 10% from a 4,000 pool and pays the winner 3,600", () => {
    const prize = calculatePrizePool({ buyInPerPlayer: 1000, participantCount: 4, formula: WINNER_TAKES_ALL, commissionBps: 1000 });
    expect(prize.grossPool).toBe(4000);
    expect(prize.houseCommissionAmount).toBe(400);
    expect(prize.netPrizePool).toBe(3600);
    expect(prize.payouts.first).toBe(3600);
  });

  it("rejects a formula that does not add up to 100", () => {
    const result = validatePrizeFormula({ ...WINNER_TAKES_ALL, firstPlacePercent: 60, secondPlaceEnabled: true, secondPlacePercent: 60 });
    expect(result.valid).toBe(false);
  });
});

describe("board game rooms, escrow, and matches", () => {
  it("filters rooms and keeps private tables off the public list", async () => {
    const { games } = harness({ [A]: 5000, [B]: 5000 });
    const created = await games.createRoom(A, { game: "checkers", name: "Five hundred", ruleset: "english_american", entryFee: 500,
      termsAccepted: true, visibility: "public" });
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.room.turnTimerSeconds).toBe(45);
      expect(created.room.code).toBeNull();
      expect(created.roomView.code).toBeNull();
      const publicDetails = await games.roomDetail(B, created.room.id);
      expect(publicDetails.ok).toBe(true);
      if (publicDetails.ok) expect(publicDetails.room.code).toBeNull();
    }
    await games.createRoom(A, { game: "scrabble", name: "Hidden", ruleset: "standard_english", entryFee: 0,
      termsAccepted: true, visibility: "private" });
    const listed = await games.listRooms({ game: "checkers", wagered: true, minBuyIn: 100, maxBuyIn: 500, available: true, spectators: true });
    expect(listed.map((room) => room.name)).toEqual(["Five hundred"]);
    const hidden = await games.listRooms({ game: "scrabble" });
    expect(hidden).toHaveLength(0);
    const denied = await games.joinRoom(B, "nope");
    expect(denied.ok).toBe(false);
  });

  it("rejects a short balance and does not open a seat", async () => {
    const { games, poster } = harness({ [A]: 50 });
    const created = await games.createRoom(A, { game: "checkers", name: "Too rich", ruleset: "english_american", entryFee: 500, termsAccepted: true, visibility: "public" });
    expect(created.ok).toBe(false);
    if (!created.ok) expect(created.code).toBe("INSUFFICIENT_FUNDS");
    expect(await games.listRooms({})).toHaveLength(0);
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(50);
  });

  it("holds a stake once, refunds a cancel, and pays the verified winner once", async () => {
    const { games, poster } = harness({ [A]: 5000, [B]: 5000 });
    const room = await games.createRoom(A, { game: "checkers", name: "Stakes", ruleset: "english_american", entryFee: 1000,
      termsAccepted: true, visibility: "public", spectatorDelaySeconds: 30, turnTimerSeconds: 120 });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const again = await games.joinRoom(A, room.room.id, undefined, true);
    expect(again.ok).toBe(false);
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(4000);
    const joined = await games.joinRoom(B, room.room.id, undefined, true);
    expect(joined.ok).toBe(true);
    if (!joined.ok || !joined.matchId) return;
    expect(poster.balance(`user:${B}:trc_coin`)).toBe(4000);
    const postsAfterHold = poster.posts;
    const resigned = await games.act(B, joined.matchId, { expectedVersion: 1, clientActionId: "resign-1", kind: "resign" });
    expect(resigned.ok).toBe(true);
    expect(poster.balance(`user:${A}:trc_coin:withdrawable_prize`)).toBe(1800);
    expect(poster.balance( "platform:trc_coin:fee")).toBe(200);
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);
    const repeat = await games.act(B, joined.matchId, { expectedVersion: 1, clientActionId: "resign-2", kind: "resign" });
    expect(repeat.ok).toBe(true);
    expect(poster.posts).toBe(postsAfterHold + 2);
    const board = await games.leaderboard({ game: "checkers", ruleset: "english_american", period: "all_time" });
    expect(board[0]?.userId).toBe(A);
    expect(board[0]?.wins).toBe(1);
  });

  it("refunds a cancelled room in full", async () => {
    const { games, poster } = harness({ [A]: 2000, [B]: 2000 });
    const room = await games.createRoom(A, { game: "scrabble", name: "Cancel me", ruleset: "standard_english", entryFee: 500,
      termsAccepted: true, maxPlayers: 4, visibility: "public" });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    await games.joinRoom(B, room.room.id, undefined, true);
    const cancelled = await games.cancelRoom(A, room.room.id);
    expect(cancelled.ok).toBe(true);
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(2000);
    expect(poster.balance(`user:${B}:trc_coin`)).toBe(2000);
  });

  it("matches Checkers Quick Match across ruleset preferences but keeps wager stakes separate", async () => {
    const { games } = harness({ [A]: 5000, [B]: 5000, [C]: 5000 });
    const first = await games.enqueue(A, { game: "checkers", ruleset: "english_american", entryFee: 500, termsAccepted: true });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.matchId).toBeNull();

    const duplicate = await games.enqueue(A, { game: "checkers", ruleset: "english_american", entryFee: 500, termsAccepted: true });
    expect(duplicate.ok).toBe(false);

    // Quick Match ignores the submitted variant and puts both players on the
    // common English/American ruleset instead of splitting the queue.
    const partner = await games.enqueue(B, { game: "checkers", ruleset: "international_draughts", entryFee: 500, termsAccepted: true });
    expect(partner.ok).toBe(true);
    if (!partner.ok || !partner.matchId) return;
    const snapshot = await games.snapshot(A, partner.matchId);
    expect(snapshot.ok).toBe(true);
    if (snapshot.ok) {
      expect((snapshot.state as CheckersGameState).rulesetId).toBe("english_american");
      expect(snapshot.turnTimerSeconds).toBe(45);
    }

    const otherStake = await games.enqueue(C, { game: "checkers", ruleset: "international_draughts", entryFee: 1000, termsAccepted: true });
    expect(otherStake.ok).toBe(true);
    if (otherStake.ok) expect(otherStake.matchId).toBeNull();
  });

  it("does not refund a queue entry when cancellation races with a successful match", async () => {
    const { games, poster, store } = harness({ [A]: 2000, [B]: 2000 });
    const first = await games.enqueue(A, {
      game: "checkers",
      ruleset: "english_american",
      entryFee: 500,
      termsAccepted: true,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(1500);

    const readActiveTicket = store.activeTicket.bind(store);
    let injectPartner = true;
    store.activeTicket = async (userId) => {
      const staleTicket = await readActiveTicket(userId);
      if (userId === A && injectPartner && staleTicket) {
        injectPartner = false;
        const partner = await games.enqueue(B, {
          game: "checkers",
          ruleset: "english_american",
          entryFee: 500,
          termsAccepted: true,
        });
        expect(partner.ok && partner.matchId).toBeTruthy();
      }
      return staleTicket;
    };

    const cancelled = await games.cancelQueue(A);
    expect(cancelled.ok).toBe(false);
    if (!cancelled.ok) expect(cancelled.code).toBe("QUEUE_MATCHED");

    const ticket = await store.ticketById(first.ticketId);
    expect(ticket?.status).toBe("matched");
    expect(ticket?.matchId).toBeTruthy();
    expect(poster.balance(`user:${A}:trc_coin`)).toBe(1500);
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(1000);
  });

  it("keeps custom Checkers rulesets separate while preserving the selected rules", async () => {
    const { games } = harness();
    const first = await games.enqueue(A, {
      game: "checkers",
      ruleset: "international_draughts",
      entryFee: 0,
      quickMatch: false,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.matchId).toBeNull();

    const otherRules = await games.enqueue(B, {
      game: "checkers",
      ruleset: "english_american",
      entryFee: 0,
      quickMatch: false,
    });
    expect(otherRules.ok).toBe(true);
    if (!otherRules.ok) return;
    expect(otherRules.matchId).toBeNull();

    const partner = await games.enqueue(C, {
      game: "checkers",
      ruleset: "international_draughts",
      entryFee: 0,
      quickMatch: false,
    });
    expect(partner.ok).toBe(true);
    if (!partner.ok || !partner.matchId) return;
    const snapshot = await games.snapshot(A, partner.matchId);
    expect(snapshot.ok).toBe(true);
    if (snapshot.ok) expect((snapshot.state as CheckersGameState).rulesetId).toBe("international_draughts");
  });

  it("retries a queued bucket during status polling so eligible players are not stranded", async () => {
    const { games, store } = harness();
    const realClaimQueue = store.claimQueue.bind(store);
    let attempts = 0;
    store.claimQueue = async (bucketKey, count, matchId, now) => {
      attempts += 1;
      if (attempts <= 2) return [];
      return realClaimQueue(bucketKey, count, matchId, now);
    };

    const first = await games.enqueue(A, { game: "checkers", ruleset: "english_american", entryFee: 0 });
    const second = await games.enqueue(B, { game: "checkers", ruleset: "international_draughts", entryFee: 0 });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.matchId).toBeNull();
    expect(second.matchId).toBeNull();

    const recovered = await games.queueStatus(A, first.ticketId);
    expect(recovered.ok && recovered.ticket?.status).toBe("matched");
    expect(recovered.ok && recovered.ticket?.matchId).toBeTruthy();
    const partner = await games.queueStatus(B, second.ticketId);
    expect(partner.ok && partner.ticket?.status).toBe("matched");
  });

  it("keeps Checkers moves off the global maintenance sweep and auto-plays inline after expiry", async () => {
    const { games, store, advance } = harness();
    const room = await games.createRoom(A, {
      game: "checkers",
      name: "Fast clock test",
      ruleset: "english_american",
      visibility: "public",
      entryFee: 0,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await games.joinRoom(B, room.room.id);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;

    const maintenanceSweep = vi.spyOn(games, "processDue");
    const opening = await games.snapshot(A, joined.matchId);
    expect(opening.ok).toBe(true);
    if (!opening.ok) return;
    expect(maintenanceSweep).not.toHaveBeenCalled();
    const state = opening.state as CheckersGameState;
    const move = getLegalCheckersMoves(state.board, state.currentTurn, state.rulesetId)[0];
    expect(move).toBeTruthy();
    if (!move) return;

    advance(45_000);
    const lateMove = await games.act(A, joined.matchId, {
      expectedVersion: opening.version,
      clientActionId: "late-checkers-move",
      kind: "move",
      from: move.from,
      to: move.to,
      path: move.path,
    });

    expect(maintenanceSweep).not.toHaveBeenCalled();
    expect(lateMove.ok).toBe(false);
    if (!lateMove.ok) expect(lateMove.code).toBe("TURN_EXPIRED");

    const after = await store.match(joined.matchId);
    expect(after?.version).toBe(opening.version + 1);
    expect((after?.state as CheckersGameState).currentTurn).toBe("light");
    expect((after?.state as CheckersGameState).history).toHaveLength(1);
    expect((after?.state as CheckersGameState).history[0].playerId).toBe(A);
  });

  it("shows captured pieces and the opponent's move history to both Checkers players", async () => {
    const { games, store } = harness();
    const room = await games.createRoom(A, {
      game: "checkers",
      name: "Capture visibility",
      ruleset: "english_american",
      visibility: "public",
      entryFee: 0,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await games.joinRoom(B, room.room.id);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;

    const live = await store.match(joined.matchId);
    expect(live).toBeTruthy();
    if (!live) return;
    const state = live.state as CheckersGameState;
    state.board = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null));
    state.board[5][0] = { id: "dark-capturer", color: "dark", isKing: false };
    state.board[4][1] = { id: "light-captured", color: "light", isKing: false };
    state.board[2][7] = { id: "light-survivor", color: "light", isKing: false };
    state.players[0].piecesRemaining = 1;
    state.players[1].piecesRemaining = 2;
    state.players[0].capturesMade = 0;
    state.players[1].capturesMade = 0;
    state.currentTurn = "dark";
    state.turnNumber = 1;
    state.history = [];
    state.lastMove = null;
    await store.insertMatch({ ...live, state });

    const capture = getLegalCheckersMoves(state.board, "dark", state.rulesetId).find((move) => move.captured.length > 0);
    expect(capture).toBeTruthy();
    if (!capture) return;
    const moved = await games.act(A, joined.matchId, {
      expectedVersion: live.version,
      clientActionId: "capture-visible-to-opponent",
      kind: "move",
      from: capture.from,
      to: capture.to,
      path: capture.path,
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    const opponentView = await games.snapshot(B, joined.matchId);
    expect(opponentView.ok).toBe(true);
    if (!opponentView.ok) return;
    const opponentState = opponentView.state as CheckersGameState;
    expect(opponentState.lastMove?.captured).toHaveLength(1);
    expect(opponentState.history[opponentState.history.length - 1]?.captured).toHaveLength(1);
    expect(opponentState.history[opponentState.history.length - 1]?.playerId).toBe(A);
  });

  it("auto-plays a basic legal Checkers move after 45 seconds instead of forfeiting", async () => {
    const { games, store, advance } = harness();
    const room = await games.createRoom(A, {
      game: "checkers",
      name: "Clock test",
      ruleset: "english_american",
      visibility: "public",
      entryFee: 0,
      turnTimerSeconds: 90,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await games.joinRoom(B, room.room.id);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;

    const before = await store.match(joined.matchId);
    expect(before?.turnTimerSeconds).toBe(45);
    advance(44_999);
    const early = await games.processDue();
    expect(early.autoMoves).toBe(0);

    advance(1);
    const timed = await games.processDue();
    expect(timed.autoMoves).toBe(1);
    expect(timed.forfeits).toBe(0);
    const after = await store.match(joined.matchId);
    expect(after?.status).toBe("active");
    expect((after?.state as CheckersGameState).currentTurn).toBe("light");
    expect((after?.state as CheckersGameState).history).toHaveLength(1);
  });

  it("assigns host Dark and enforces each player's turn in multiplayer Checkers", async () => {
    const { games } = harness();
    const room = await games.createRoom(A, {
      game: "checkers",
      name: "Turn order",
      ruleset: "english_american",
      visibility: "public",
      entryFee: 0,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await games.joinRoom(B, room.room.id);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;

    const hostView = await games.snapshot(A, joined.matchId);
    const opponentView = await games.snapshot(B, joined.matchId);
    expect(hostView.ok && opponentView.ok).toBe(true);
    if (!hostView.ok || !opponentView.ok) return;

    const opening = hostView.state as CheckersGameState;
    expect(opening.currentTurn).toBe("dark");
    expect(opening.players.find((player) => player.id === A)?.color).toBe("dark");
    expect(opening.players.find((player) => player.id === B)?.color).toBe("light");

    const darkMove = getLegalCheckersMoves(opening.board, "dark", opening.rulesetId)[0];
    expect(darkMove).toBeTruthy();
    if (!darkMove) return;

    const outOfTurn = await games.act(B, joined.matchId, {
      expectedVersion: hostView.version,
      clientActionId: "light-before-dark",
      kind: "move",
      from: darkMove.from,
      to: darkMove.to,
      path: darkMove.path,
    });
    expect(outOfTurn.ok).toBe(false);

    const hostMove = await games.act(A, joined.matchId, {
      expectedVersion: hostView.version,
      clientActionId: "dark-opening",
      kind: "move",
      from: darkMove.from,
      to: darkMove.to,
      path: darkMove.path,
    });
    expect(hostMove.ok).toBe(true);
    if (!hostMove.ok) return;

    const afterDark = await games.snapshot(B, joined.matchId);
    expect(afterDark.ok).toBe(true);
    if (!afterDark.ok) return;
    const lightState = afterDark.state as CheckersGameState;
    expect(lightState.currentTurn).toBe("light");

    const lightMove = getLegalCheckersMoves(lightState.board, "light", lightState.rulesetId)[0];
    expect(lightMove).toBeTruthy();
    if (!lightMove) return;
    const opponentMove = await games.act(B, joined.matchId, {
      expectedVersion: afterDark.version,
      clientActionId: "light-reply",
      kind: "move",
      from: lightMove.from,
      to: lightMove.to,
      path: lightMove.path,
    });
    expect(opponentMove.ok).toBe(true);
  });

  it("keeps scrabble racks private, rejects illegal checkers moves, and ignores gifts", async () => {
    const { games } = harness();
    const room = await games.createRoom(A, { game: "scrabble", name: "Letters", ruleset: "standard_english", entryFee: 0,
      termsAccepted: true, allowSpectators: true, visibility: "public" });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await games.joinRoom(B, room.room.id, undefined, true);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;
    const watching = await games.snapshot(E, joined.matchId, { spectate: true });
    expect(watching.ok).toBe(true);
    if (!watching.ok) return;
    const seen = watching.state as ScrabbleGameState;
    expect(seen.tileBag).toEqual([]);
    expect(seen.players.every((player) => player.rack.length === 0)).toBe(true);
    expect(seen.players.every((player) => player.rackCount === 7)).toBe(true);

    const checkers = await games.createRoom(C, { game: "checkers", name: "Board", ruleset: "english_american", entryFee: 0, visibility: "public" });
    expect(checkers.ok).toBe(true);
    if (!checkers.ok) return;
    const seated = await games.joinRoom(D, checkers.room.id, undefined, true);
    expect(seated.ok && seated.matchId).toBeTruthy();
    if (!seated.ok || !seated.matchId) return;
    const before = await games.snapshot(C, seated.matchId);
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    expect((before.state as CheckersGameState).allowUndo).toBe(false);
    const illegal = await games.act(C, seated.matchId, { expectedVersion: before.version, clientActionId: "bad", kind: "move", from: { row: 0, col: 0 }, to: { row: 1, col: 1 } });
    expect(illegal.ok).toBe(false);
    const chat = await games.social(C, seated.matchId, { kind: "chat", body: "nice move" });
    expect(chat.ok).toBe(true);
    if (!chat.ok) return;
    expect(chat.version).toBe(before.version);
    const after = await games.snapshot(C, seated.matchId);
    expect(after.ok && after.version).toBe(before.version);
  });

  it("defaults omitted room visibility to public and allows joining without a code", async () => {
    const { games, store } = harness();
    const room = await games.createRoom(A, {
      game: "checkers",
      name: "Open table",
      ruleset: "english_american",
      entryFee: 0,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    expect(room.room.visibility).toBe("public");
    expect(room.room.code).toBeNull();
    expect(room.roomView.code).toBeNull();
    const details = await games.roomDetail(B, room.room.id);
    expect(details.ok).toBe(true);
    if (details.ok) expect(details.room.code).toBeNull();
    const joined = await games.joinRoom(B, room.room.id, undefined, true);
    expect(joined.ok).toBe(true);
    if (!joined.ok || !joined.matchId) return;
    expect(joined.roomView.code).toBeNull();
    const match = await store.match(joined.matchId);
    expect(match?.visibility).toBe("public");
    expect(match?.code).toBeNull();
  });

  it("lets a private room be joined with a code and records no solo result", async () => {
    const { games, store } = harness();
    const room = await games.createRoom(A, { game: "checkers", name: "Quiet", ruleset: "international_draughts", visibility: "private", entryFee: 0 });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    expect(room.room.code).toBeTruthy();
    const blocked = await games.joinRoom(B, room.room.id, undefined, true);
    expect(blocked.ok).toBe(false);
    const joined = await games.joinRoom(B, room.room.id, room.room.code ?? undefined);
    expect(joined.ok).toBe(true);
    if (joined.ok && joined.matchId) {
      const match = await store.match(joined.matchId);
      expect(match?.visibility).toBe("private");
      expect(match?.code).toBe(room.room.code);
    }
    const solo = await games.startSolo("solo-1", { ruleset: "standard_english", difficulty: "beginner" });
    expect(solo.ok).toBe(true);
    if (!solo.ok) return;
    const passed = await games.soloAct("solo-1", { expectedVersion: 1, clientActionId: "pass", kind: "pass" });
    expect(passed.ok).toBe(true);
    if (!passed.ok) return;
    expect(passed.ai?.action).toBeTruthy();
    expect(await store.history("scrabble", null, 0)).toHaveLength(0);
  });

  it("shows a delayed spectator frame and then the move", async () => {
    const { games, advance } = harness({ [A]: 3000, [B]: 3000 });
    const room = await games.createRoom(A, {
      game: "checkers",
      name: "Delay",
      ruleset: "english_american",
      entryFee: 100,
      termsAccepted: true,
      visibility: "public",
      spectatorDelaySeconds: 30,
      turnTimerSeconds: 180,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await games.joinRoom(B, room.room.id, undefined, true);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;
    const opening = await games.snapshot(A, joined.matchId);
    expect(opening.ok).toBe(true);
    if (!opening.ok) return;
    const state = opening.state as CheckersGameState;
    const move = state ? legalOpening(state) : null;
    expect(move).toBeTruthy();
    if (!move) return;
    const played = await games.act(A, joined.matchId, { expectedVersion: opening.version, clientActionId: "m1", kind: "move", from: move.from, to: move.to, path: move.path });
    expect(played.ok).toBe(true);
    const early = await games.snapshot(E, joined.matchId, { spectate: true });
    expect(early.ok).toBe(true);
    if (!early.ok) return;
    expect((early.state as CheckersGameState).turnNumber).toBe(1);
    advance(31_000);
    const later = await games.snapshot(E, joined.matchId, { spectate: true });
    expect(later.ok).toBe(true);
    if (!later.ok) return;
    expect((later.state as CheckersGameState).turnNumber).toBeGreaterThan(1);
  });
});

function legalOpening(state: CheckersGameState): { from: { row: number; col: number }; to: { row: number; col: number }; path: Array<{ row: number; col: number }> } | null {
  const [move] = getLegalCheckersMoves(state.board, state.currentTurn, state.rulesetId);
  if (!move) return null;
  return { from: move.from, to: move.to, path: move.path };
}
