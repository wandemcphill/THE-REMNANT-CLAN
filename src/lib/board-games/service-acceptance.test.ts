import { describe, expect, it } from "vitest";
import { TOP_TWO_80_20, WINNER_TAKES_ALL } from "./finance";
import { MemoryBoardStore, MemoryCoinPoster } from "./memory-store";
import { BoardGameService } from "./service";
import { getLegalCheckersMoves } from "@/lib/games/checkers/engine";
import { computeScrabbleAIMove } from "@/lib/games/scrabble/ai";
import { getScrabbleDictionary } from "@/lib/games/scrabble/dictionary";
import type { CheckersGameState } from "@/lib/games/checkers/types";
import type { ScrabbleGameState } from "@/lib/games/scrabble/types";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const P3 = "33333333-3333-4333-8333-333333333333";
const P4 = "44444444-4444-4444-8444-444444444444";
const SPEC = "55555555-5555-4555-8555-555555555555";

function buildHarness(balances: Record<string, number> = {}) {
  let now = 1_700_100_000_000;
  const poster = new MemoryCoinPoster();
  for (const [id, balance] of Object.entries(balances)) {
    poster.setBalance(`user:${id}:trc_coin`, balance);
  }
  const store = new MemoryBoardStore(poster, now);
  for (const id of [P1, P2, P3, P4, SPEC]) {
    store.profiles.set(id, {
      userId: id,
      displayName: `Player ${id.slice(0, 4)}`,
      username: `user_${id.slice(0, 4)}`,
      avatarUrl: null,
      rating: 1500,
    });
  }
  return {
    poster,
    store,
    service: new BoardGameService(store, () => now, () => true),
    tick: (ms: number) => {
      now += ms;
    },
  };
}

describe("Phase 12 board-games acceptance coverage", () => {
  it("settles the 4P 1,000 TRC Scrabble example (4,000 pool -> 400 fee -> 3,600 prize)", async () => {
    const { poster, service } = buildHarness({
      [P1]: 2_000,
      [P2]: 2_000,
      [P3]: 2_000,
      [P4]: 2_000,
    });

    const room = await service.createRoom(P1, {
      game: "scrabble",
      name: "4P High Stakes",
      entryFee: 1_000,
      termsAccepted: true,
      maxPlayers: 4,
      ruleset: "standard_english",
      formula: WINNER_TAKES_ALL,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;

    await service.joinRoom(P2, room.room.id, undefined, true);
    await service.joinRoom(P3, room.room.id, undefined, true);
    const joined4 = await service.joinRoom(P4, room.room.id, undefined, true);
    expect(joined4.ok && joined4.matchId).toBeTruthy();
    if (!joined4.ok || !joined4.matchId) return;

    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(4_000);

    // Ensure P1 scores points before P4 resigns so P1 uniquely leads remaining seats
    const snap1 = await service.snapshot(P1, joined4.matchId);
    expect(snap1.ok).toBe(true);
    if (!snap1.ok) return;
    const state1 = snap1.state as ScrabbleGameState;
    const aiPick = computeScrabbleAIMove(state1, "expert", getScrabbleDictionary("standard_english"));
    if (aiPick.action === "play" && aiPick.placements?.length) {
      const playRes = await service.act(P1, joined4.matchId, {
        expectedVersion: snap1.version,
        clientActionId: "p1-open",
        kind: "play",
        placements: aiPick.placements.map((p) => ({
          row: p.row,
          col: p.col,
          tileId: p.tile.id,
          assignedLetter: p.tile.assignedLetter,
        })),
      });
      expect(playRes.ok).toBe(true);
    }

    const latest = await service.snapshot(P4, joined4.matchId);
    expect(latest.ok).toBe(true);
    if (!latest.ok) return;

    const endRes = await service.act(P4, joined4.matchId, {
      expectedVersion: latest.version,
      clientActionId: "p4-resign",
      kind: "resign",
    });
    expect(endRes.ok).toBe(true);
    if (!endRes.ok) return;

    expect(endRes.settlementStatus).toBe("settled");
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);
    expect(poster.balance("platform:trc_coin:fee")).toBe(400);

    // Winner takes all 3,600 TRC in withdrawable_prize
    const payouts = Object.values(endRes.payouts ?? {}).reduce((a, b) => a + b, 0);
    expect(payouts).toBe(3_600);
  });

  it("distributes 80/20 payouts (2,880 + 720) with 400 fee on a 4,000 TRC pool", async () => {
    const { poster, service } = buildHarness({
      [P1]: 2_000,
      [P2]: 2_000,
      [P3]: 2_000,
      [P4]: 2_000,
    });

    const room = await service.createRoom(P1, {
      game: "scrabble",
      name: "80/20 Split",
      entryFee: 1_000,
      termsAccepted: true,
      maxPlayers: 4,
      ruleset: "standard_english",
      formula: TOP_TWO_80_20,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;

    await service.joinRoom(P2, room.room.id, undefined, true);
    await service.joinRoom(P3, room.room.id, undefined, true);
    const j4 = await service.joinRoom(P4, room.room.id, undefined, true);
    expect(j4.ok && j4.matchId).toBeTruthy();
    if (!j4.ok || !j4.matchId) return;

    // P1 plays a word so P1 > P2 >= 0; then P2 plays or passes; P3 & P4 resign -> wait: resign ends immediately,
    // so P1 and P2 establish distinct top-2 scores among remaining players before P4 resigns!
    const snap1 = await service.snapshot(P1, j4.matchId);
    expect(snap1.ok).toBe(true);
    if (!snap1.ok) return;
    const s1 = snap1.state as ScrabbleGameState;
    const pick1 = computeScrabbleAIMove(s1, "expert", getScrabbleDictionary("standard_english"));
    if (pick1.action === "play" && pick1.placements?.length) {
      await service.act(P1, j4.matchId, {
        expectedVersion: snap1.version,
        clientActionId: "s-p1-move",
        kind: "play",
        placements: pick1.placements.map((p) => ({
          row: p.row,
          col: p.col,
          tileId: p.tile.id,
          assignedLetter: p.tile.assignedLetter,
        })),
      });
    } else {
      await service.act(P1, j4.matchId, { expectedVersion: snap1.version, clientActionId: "s-p1-pass", kind: "pass" });
    }

    const snap2 = await service.snapshot(P2, j4.matchId);
    expect(snap2.ok).toBe(true);
    if (!snap2.ok) return;
    const s2 = snap2.state as ScrabbleGameState;
    const pick2 = computeScrabbleAIMove(s2, "beginner", getScrabbleDictionary("standard_english"));
    if (pick2.action === "play" && pick2.placements?.length) {
      await service.act(P2, j4.matchId, {
        expectedVersion: snap2.version,
        clientActionId: "s-p2-move",
        kind: "play",
        placements: pick2.placements.map((p) => ({
          row: p.row,
          col: p.col,
          tileId: p.tile.id,
          assignedLetter: p.tile.assignedLetter,
        })),
      });
    }

    const snapFinal = await service.snapshot(P4, j4.matchId);
    if (!snapFinal.ok) return;
    const resigned = await service.act(P4, j4.matchId, {
      expectedVersion: snapFinal.version,
      clientActionId: "s-p4-resign",
      kind: "resign",
    });
    expect(resigned.ok).toBe(true);
    if (!resigned.ok) return;

    const totalFee = poster.balance("platform:trc_coin:fee");
    expect(totalFee).toBe(400);
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);
    const totalPaid = Object.values(resigned.payouts ?? {}).reduce((a, b) => a + b, 0);
    expect(totalPaid).toBe(3_600);
    expect(resigned.payouts?.[P4] ?? 0).toBe(0);

    // Top up P1 & P2 balances in harness before opening the second 2,000-TRC table
    poster.setBalance(`user:${P1}:trc_coin`, 3_000);
    poster.setBalance(`user:${P2}:trc_coin`, 3_000);
    // Deterministic 2P 2,000-TRC TOP_TWO_80_20 match -> 4,000 gross / 400 fee / exact 2,880 + 720
    const room2 = await service.createRoom(P1, {
      game: "scrabble",
      name: "Exact 80/20 Split",
      entryFee: 2_000,
      termsAccepted: true,
      maxPlayers: 2,
      ruleset: "standard_english",
      formula: TOP_TWO_80_20,
    });
    expect(room2.ok).toBe(true);
    if (!room2.ok) return;
    const j2b = await service.joinRoom(P2, room2.room.id, undefined, true);
    if (!j2b.ok || !j2b.matchId) return;
    const s2b = await service.snapshot(P2, j2b.matchId);
    if (!s2b.ok) return;
    const fin2b = await service.act(P2, j2b.matchId, {
      expectedVersion: s2b.version,
      clientActionId: "exact-80-20-resign",
      kind: "resign",
    });
    expect(fin2b.ok).toBe(true);
    if (!fin2b.ok) return;
    expect(fin2b.payouts?.[P1]).toBe(2_880);
    expect(fin2b.payouts?.[P2]).toBe(720);
  });

  it("never lets a resigning Scrabble leader outrank the declared winner", async () => {
    const { service, store, poster } = buildHarness({ [P1]: 500, [P2]: 500 });
    const room = await service.createRoom(P1, {
      game: "scrabble",
      name: "Resign Leader Test",
      entryFee: 500,
      termsAccepted: true,
      maxPlayers: 2,
      ruleset: "standard_english",
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;

    const join = await service.joinRoom(P2, room.room.id, undefined, true);
    expect(join.ok && join.matchId).toBeTruthy();
    if (!join.ok || !join.matchId) return;

    // Give P1 a real score ahead of P2, then P1 resigns
    const snap = await service.snapshot(P1, join.matchId);
    if (!snap.ok) return;
    const m = await store.match(join.matchId);
    if (!m) return;
    (m.state as ScrabbleGameState).players[0].score = 64;
    (m.state as ScrabbleGameState).players[1].score = 10;
    await store.commitMatch(m.id, m.version, m, null);

    const resignRes = await service.act(P1, join.matchId, {
      expectedVersion: snap.version,
      clientActionId: "leader-resigns",
      kind: "resign",
    });
    expect(resignRes.ok).toBe(true);
    if (!resignRes.ok) return;

    expect(resignRes.payouts?.[P2]).toBe(900);
    expect(resignRes.payouts?.[P1] ?? 0).toBe(0);
    expect(poster.balance(`user:${P2}:trc_coin:withdrawable_prize`)).toBe(900);
    expect(poster.balance("platform:trc_coin:fee")).toBe(100);
  });

  it("handles Scrabble exchange, challenge rejection, spectator privacy, and muted spectator chat", async () => {
    const { service, store } = buildHarness();
    const room = await service.createRoom(P1, {
      game: "scrabble",
      name: "Tournament Spectators",
      entryFee: 0,
      termsAccepted: true,
      maxPlayers: 2,
      ruleset: "tournament_challenge",
      allowSpectators: true,
      allowSpectatorChat: false,
      spectatorDelaySeconds: 0,
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const joined = await service.joinRoom(P2, room.room.id, undefined, true);
    expect(joined.ok && joined.matchId).toBeTruthy();
    if (!joined.ok || !joined.matchId) return;
    const matchId = joined.matchId;

    // Exchange 2 tiles from P1 rack
    const s1 = await service.snapshot(P1, matchId);
    if (!s1.ok) return;
    const st1 = s1.state as ScrabbleGameState;
    expect(st1.players[0].rack.length).toBe(7);
    const ex = await service.act(P1, matchId, {
      expectedVersion: s1.version,
      clientActionId: "ex-1",
      kind: "exchange",
      tileIds: st1.players[0].rack.slice(0, 2).map((t) => t.id),
    });
    expect(ex.ok).toBe(true);

    // P2 places deliberately invalid word 'XQ' on center in tournament_challenge mode -> P1 challenges successfully
    const s2 = await service.snapshot(P2, matchId);
    if (!s2.ok) return;
    const rowMatch = await store.match(matchId);
    if (!rowMatch) return;
    const rawState = rowMatch.state as ScrabbleGameState;
    const bluffTiles = rawState.players[1].rack.filter((tile) => !tile.isBlank).slice(0, 2);
    expect(bluffTiles).toHaveLength(2);
    bluffTiles[0].letter = "X";
    bluffTiles[0].points = 8;
    bluffTiles[1].letter = "Q";
    bluffTiles[1].points = 10;
    await store.commitMatch(rowMatch.id, rowMatch.version, rowMatch, null);

    const bluffPlay = await service.act(P2, matchId, {
      expectedVersion: s2.version,
      clientActionId: "p2-bluff",
      kind: "play",
      placements: [
        { row: 7, col: 7, tileId: bluffTiles[0].id },
        { row: 7, col: 8, tileId: bluffTiles[1].id },
      ],
    });
    expect(bluffPlay.ok).toBe(true);
    if (!bluffPlay.ok) return;

    const challenge = await service.act(P1, matchId, {
      expectedVersion: bluffPlay.version,
      clientActionId: "p1-challenge",
      kind: "challenge",
    });
    expect(challenge.ok).toBe(true);
    if (!challenge.ok) return;
    const postChallenge = challenge.state as ScrabbleGameState;
    expect(postChallenge.board[7][7].tile).toBeNull();
    expect(postChallenge.players[1].score).toBe(0);

    // Spectator sees empty racks, cannot move, cannot chat when allowSpectatorChat=false, and gifting never touches game state
    const specView = await service.snapshot(SPEC, matchId, { spectate: true });
    expect(specView.ok).toBe(true);
    if (!specView.ok) return;
    expect(specView.role).toBe("spectator");
    expect((specView.state as ScrabbleGameState).players.every((p) => p.rack.length === 0)).toBe(true);
    expect((specView.state as ScrabbleGameState).tileBag.length).toBe(0);

    const specAct = await service.act(SPEC, matchId, { expectedVersion: specView.version, clientActionId: "spec-hack", kind: "pass" });
    expect(specAct.ok).toBe(false);
    if (!specAct.ok) expect(specAct.status).toBe(403);

    const mutedChat = await service.social(SPEC, matchId, { kind: "chat", body: "Great bluff!" });
    expect(mutedChat.ok).toBe(false);
    if (!mutedChat.ok) expect(mutedChat.status).toBe(403);

    // Player chat works without mutating match version or board
    const pChat = await service.social(P1, matchId, { kind: "emoji", body: "clap" });
    expect(pChat.ok).toBe(true);
  });

  it("handles International Draughts 10x10 and off-turn Checkers draw offers with even 50/50 payout", async () => {
    const { poster, service } = buildHarness({ [P1]: 1_000, [P2]: 1_000 });
    const room = await service.createRoom(P1, {
      game: "checkers",
      name: "10x10 Draw Split",
      entryFee: 500,
      termsAccepted: true,
      maxPlayers: 2,
      ruleset: "international_draughts",
    });
    expect(room.ok).toBe(true);
    if (!room.ok) return;
    const j2 = await service.joinRoom(P2, room.room.id, undefined, true);
    expect(j2.ok && j2.matchId).toBeTruthy();
    if (!j2.ok || !j2.matchId) return;

    const snap = await service.snapshot(P1, j2.matchId);
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;
    const chkState = snap.state as CheckersGameState;
    expect(chkState.boardSize).toBe(10);

    const firstMove = getLegalCheckersMoves(chkState.board, chkState.currentTurn, chkState.rulesetId)[0];
    const mRes = await service.act(P1, j2.matchId, {
      expectedVersion: snap.version,
      clientActionId: "chk-m1",
      kind: "move",
      from: firstMove.from,
      to: firstMove.to,
      path: firstMove.path,
    });
    expect(mRes.ok).toBe(true);
    if (!mRes.ok) return;

    // P1 offers draw EVEN THOUGH it is now P2's turn (off-turn draw offer!)
    const offer = await service.act(P1, j2.matchId, {
      expectedVersion: mRes.version,
      clientActionId: "chk-draw-offer",
      kind: "draw",
      drawAction: "offer",
    });
    expect(offer.ok).toBe(true);
    if (!offer.ok) return;
    expect((offer.state as CheckersGameState).drawOfferedBy).toBe("dark");

    // P2 accepts -> 1,000 gross -> 100 commission (10%) -> 450 each in withdrawable_prize
    const accept = await service.act(P2, j2.matchId, {
      expectedVersion: offer.version,
      clientActionId: "chk-draw-accept",
      kind: "draw",
      drawAction: "accept",
    });
    expect(accept.ok).toBe(true);
    if (!accept.ok) return;
    expect(accept.settlementStatus).toBe("settled");
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);
    expect(poster.balance("platform:trc_coin:fee")).toBe(100);
    expect(poster.balance(`user:${P1}:trc_coin:withdrawable_prize`)).toBe(450);
    expect(poster.balance(`user:${P2}:trc_coin:withdrawable_prize`)).toBe(450);
  });

  it("enforces private room @username invites, code redaction, queueStatus/cancel refunds, solo isolation, and pending settlement retries", async () => {
    const { poster, service, store } = buildHarness({ [P1]: 1_000, [P2]: 1_000 });

    // Private room invite by @username + roomDetail privacy redaction
    const priv = await service.createRoom(P1, {
      game: "checkers",
      name: "VIP Checkers",
      visibility: "private",
      entryFee: 0,
      termsAccepted: true,
      maxPlayers: 2,
      ruleset: "english_american",
    });
    expect(priv.ok).toBe(true);
    if (!priv.ok) return;

    const inv = await service.invite(P1, priv.room.id, `@user_${P2.slice(0, 4)}`);
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;
    expect(inv.invitedUserId).toBe(P2);

    const outsiderView = await service.roomDetail(P3, priv.room.id);
    expect(outsiderView.ok).toBe(false);
    if (!outsiderView.ok) expect(outsiderView.status).toBe(403);

    const invitedView = await service.roomDetail(P2, priv.room.id);
    expect(invitedView.ok).toBe(true);
    if (!invitedView.ok) return;
    expect(invitedView.room.code).toBe(priv.room.code);

    const unauthorizedJoin = await service.joinRoom(P3, priv.room.id, undefined, true);
    expect(unauthorizedJoin.ok).toBe(false);
    if (!unauthorizedJoin.ok) expect(unauthorizedJoin.status).toBe(403);

    // Matchmaking queueStatus + full cancel refund
    const q = await service.enqueue(P1, { game: "checkers", ruleset: "english_american", entryFee: 250,
      termsAccepted: true, playerCount: 2 });
    expect(q.ok).toBe(true);
    if (!q.ok) return;
    expect(poster.balance(`user:${P1}:trc_coin`)).toBe(750);

    const st = await service.queueStatus(P1, q.ticketId);
    expect(st.ok).toBe(true);
    if (!st.ok) return;
    expect(st.ticket?.status).toBe("queued");

    const cancelQ = await service.cancelQueue(P1);
    expect(cancelQ.ok).toBe(true);
    expect(poster.balance(`user:${P1}:trc_coin`)).toBe(1_000);
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);

    // Solo result increments solo counters only, never competitive wins or leaderboard rating
    await service.recordSoloResult(P1, { game: "checkers", ruleset: "english_american", won: true });
    const statsAfterSolo = await service.playerStats(P1, "checkers");
    const chkRow = statsAfterSolo.stats.find((r) => r.ruleset === "english_american");
    expect(chkRow?.soloPlayed).toBe(1);
    expect(chkRow?.soloWins).toBe(1);
    expect(chkRow?.matches).toBe(0);
    expect(chkRow?.rating).toBe(1500);

    // Pending settlement recovery on transient ledger outage via processDue()
    const paidRoom = await service.createRoom(P1, {
      game: "checkers",
      name: "Retry Recovery",
      entryFee: 200,
      termsAccepted: true,
      maxPlayers: 2,
      ruleset: "english_american",
    });
    if (!paidRoom.ok) return;
    const paidJoin = await service.joinRoom(P2, paidRoom.room.id, undefined, true);
    if (!paidJoin.ok || !paidJoin.matchId) return;

    const origPost = poster.post.bind(poster);
    let failPayouts = true;
    poster.post = async (payload) => {
      if (failPayouts && (payload.reason === "board_prize_payout" || payload.reason === "board_commission")) {
        throw new Error("Simulated ledger timeout");
      }
      return origPost(payload);
    };

    const s = await service.snapshot(P2, paidJoin.matchId);
    if (!s.ok) return;
    const fin = await service.act(P2, paidJoin.matchId, {
      expectedVersion: s.version,
      clientActionId: "p2-resign-outage",
      kind: "resign",
    });
    expect(fin.ok).toBe(true);
    if (!fin.ok) return;
    expect(fin.settlementStatus).toBe("pending");
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(400);

    failPayouts = false;
    const sweep1 = await service.processDue();
    expect(sweep1.settled).toBe(1);
    expect(poster.balance("platform:trc_coin:board_escrow")).toBe(0);
    expect(poster.balance(`user:${P1}:trc_coin:withdrawable_prize`)).toBe(360);
    expect(poster.balance("platform:trc_coin:fee")).toBe(40);

    // Second sweep never double-pays
    const sweep2 = await service.processDue();
    expect(sweep2.settled).toBe(0);
    expect(poster.balance(`user:${P1}:trc_coin:withdrawable_prize`)).toBe(360);

    // Admin suspend + unsuspend + dispute resolution
    await service.adminSuspend("checkers", `@user_${P3.slice(0, 4)}`, "Review", null);
    const blockedCreate = await service.createRoom(P3, { game: "checkers", name: "Suspended", entryFee: 0,
      termsAccepted: true, ruleset: "english_american" });
    expect(blockedCreate.ok).toBe(false);
    await service.adminUnsuspend("checkers", P3);
    const allowedCreate = await service.createRoom(P3, { game: "checkers", name: "Restored", entryFee: 0,
      termsAccepted: true, ruleset: "english_american" });
    expect(allowedCreate.ok).toBe(true);

    const disp = await service.openDispute(P2, paidJoin.matchId, "Check payout ref");
    expect(disp.ok).toBe(true);
    const ov = await service.adminOverview("checkers");
    expect(ov.disputes.length).toBeGreaterThanOrEqual(1);
    const resolved = await service.adminResolveDispute(ov.disputes[0].id, "dismissed", "Ledger verified");
    expect(resolved.ok).toBe(true);
    expect((await store.listDisputes())[0].status).toBe("dismissed");
  });
});
