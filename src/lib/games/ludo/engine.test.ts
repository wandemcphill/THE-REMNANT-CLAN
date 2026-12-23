import { describe, expect, it } from "vitest";
import { colorsForPlayerCount, outerTrackIndex, OUTER_TRACK_GRID } from "./board";
import { applyAction, createMatch, forfeitSeat, legalMovesFor } from "./match";
import { classicEngine } from "./classic-engine";
import { naijaEngine } from "./naija-engine";
import { createClassicConfig, createNaijaConfig, createRulesetConfig, rulesEngineFor } from "./rulesets";
import { makePlayers, makeState, withTokens } from "./test-helpers";
import type { LudoState } from "./types";

const roll = (s: LudoState, dice: number[]) => {
  const r = rulesEngineFor(s.ruleset.rulesetId).roll(s, dice);
  if (!r.ok) throw new Error(`roll failed: ${r.error}`);
  return r;
};
const move = (s: LudoState, tokenIndex: number, dieIndex = 0) => {
  const r = rulesEngineFor(s.ruleset.rulesetId).applyMove(s, tokenIndex, dieIndex);
  if (!r.ok) throw new Error(`move failed: ${r.error}`);
  return r;
};

describe("board geometry", () => {
  it("has 52 unique outer squares and unique start squares", () => {
    expect(OUTER_TRACK_GRID).toHaveLength(52);
    expect(new Set(OUTER_TRACK_GRID.map((p) => p.join(","))).size).toBe(52);
    expect([0, 1, 2, 3].map((c) => outerTrackIndex(c as 0, 0))).toEqual([0, 13, 26, 39]);
  });
  it("seats 2 players opposite and 3/4 players clockwise", () => {
    expect(colorsForPlayerCount(2)).toEqual([0, 2]);
    expect(colorsForPlayerCount(3)).toEqual([0, 1, 2]);
    expect(colorsForPlayerCount(4)).toEqual([0, 1, 2, 3]);
  });
});

describe("rulesets", () => {
  it("records ruleset id and version and keeps rulesets independent", () => {
    const c = createRulesetConfig("classic");
    const n = createRulesetConfig("naija");
    expect([c.version, n.version]).toEqual(["classic-1.0", "naija-1.0"]);
    expect(c.diceCount).toBe(1);
    expect(n.diceCount).toBe(2);
    expect(n.safeSquares).toEqual([]);
    expect(n.enableBlocks).toBe(false);
    expect(classicEngine).not.toBe(naijaEngine);
    expect(makeState("naija").ruleset.version).toBe("naija-1.0");
  });
  it("rejects invalid safe squares in overrides", () => {
    expect(() => createClassicConfig({ safeSquares: [99] })).toThrow();
  });
  it("makes classic rules configurable", () => {
    const cfg = createClassicConfig({ safeSquares: [], enableBlocks: false, threeSixesPenalty: false, extraRollOnCapture: true });
    expect(cfg.safeSquares).toEqual([]);
    expect(cfg.enableBlocks).toBe(false);
    expect(cfg.threeSixesPenalty).toBe(false);
  });
});

describe("Classic Ludo", () => {
  it("only releases a token on a six", () => {
    const s = makeState("classic");
    const r = roll(s, [3]);
    expect(r.legalMoves).toHaveLength(0);
    expect(r.state.currentPlayerIdx).toBe(1);
    const r6 = roll(s, [6]);
    expect(r6.legalMoves).toHaveLength(4);
    expect(r6.legalMoves.every((m) => m.isRelease)).toBe(true);
  });

  it("grants an extra roll after a six and keeps the same player", () => {
    const s = roll(makeState("classic"), [6]).state;
    const after = move(s, 0).state;
    expect(after.phase).toBe("waiting_roll");
    expect(after.currentPlayerIdx).toBe(0);
    expect(after.tokens[0][0]).toBe(0);
  });

  it("applies the three-sixes penalty and ends the turn", () => {
    let s = withTokens(makeState("classic"), { 0: [0, -1, -1, -1] });
    s = move(roll(s, [6]).state, 0).state; // 6
    s = move(roll(s, [6]).state, 0).state; // 6 (6th square)
    const third = roll(s, [6]);
    expect(third.events.some((e) => e.type === "THREE_SIXES_PENALTY")).toBe(true);
    expect(third.state.currentPlayerIdx).toBe(1);
    expect(third.state.consecutiveSixes).toBe(0);
    expect(third.state.tokens[0][0]).toBe(12); // third six was not played
  });

  it("does not apply the penalty when configured off", () => {
    const players = makePlayers(2);
    let s = createMatch({ matchId: "x", ruleset: createClassicConfig({ threeSixesPenalty: false }), players });
    s = withTokens(s, { 0: [0, -1, -1, -1] });
    s = move(roll(s, [6]).state, 0).state;
    s = move(roll(s, [6]).state, 0).state;
    const third = roll(s, [6]);
    expect(third.events.some((e) => e.type === "THREE_SIXES_PENALTY")).toBe(false);
    expect(third.state.phase).toBe("select_move");
  });

  it("captures an unprotected opponent, sends it to base and the capturer stays on the square", () => {
    // Red token at 3 + die 2 -> square index 5; Green progress 44 is also on index 5.
    let s = withTokens(makeState("classic"), { 0: [3, -1, -1, -1], 1: [44, -1, -1, -1] });
    s = roll(s, [2]).state;
    const r = move(s, 0);
    expect(r.state.tokens[0][0]).toBe(5);
    expect(r.state.tokens[1][0]).toBe(-1);
    expect(r.events.find((e) => e.type === "TOKEN_CAPTURED")).toBeTruthy();
    expect(r.state.currentPlayerIdx).toBe(1);
  });

  it("does not capture on a safe square and lets tokens share it", () => {
    // Index 8 is a classic safe square; Green progress 47 is on index 8; Red 6 + 2 -> index 8.
    let s = withTokens(makeState("classic"), { 0: [6, -1, -1, -1], 1: [47, -1, -1, -1] });
    s = roll(s, [2]).state;
    const r = move(s, 0);
    expect(r.state.tokens[0][0]).toBe(8);
    expect(r.state.tokens[1][0]).toBe(47);
    expect(r.events.some((e) => e.type === "TOKEN_CAPTURED")).toBe(false);
  });

  it("an opponent block cannot be landed on or passed", () => {
    const s0 = withTokens(makeState("classic"), { 0: [3, -1, -1, -1], 1: [44, 44, -1, -1] });
    const landing = roll(s0, [2]); // would land on the block at index 5
    expect(landing.legalMoves).toHaveLength(0);
    const passing = roll(s0, [3]); // would pass the block
    expect(passing.legalMoves).toHaveLength(0);
    const before = roll(s0, [1]);
    expect(before.legalMoves).toHaveLength(1);
  });

  it("blocks the opponent start square against release", () => {
    const s = withTokens(makeState("classic"), { 1: [39, 39, -1, -1] }); // Green tokens on Red's start (index 0)
    expect(roll(s, [6]).legalMoves).toHaveLength(0);
  });

  it("requires the exact roll to finish", () => {
    let s = withTokens(makeState("classic"), { 0: [53, -1, -1, -1] });
    expect(roll(s, [4]).legalMoves).toHaveLength(0);
    s = roll(s, [3]).state;
    const r = move(s, 0);
    expect(r.state.tokens[0][0]).toBe(56);
    expect(r.events.some((e) => e.type === "TOKEN_FINISHED")).toBe(true);
  });

  it("wins when the fourth token reaches home", () => {
    let s = withTokens(makeState("classic"), { 0: [56, 56, 56, 55] });
    s = roll(s, [1]).state;
    const r = move(s, 3);
    expect(r.state.phase).toBe("game_over");
    expect(r.state.winnerColor).toBe(0);
    expect(r.events.some((e) => e.type === "GAME_OVER")).toBe(true);
    expect(rulesEngineFor("classic").roll(r.state, [3])).toEqual({ ok: false, error: "GAME_OVER" });
  });

  it("rotates turns through 2, 3 and 4 players", () => {
    for (const n of [2, 3, 4] as const) {
      let s = makeState("classic", n);
      const seen: number[] = [];
      for (let i = 0; i < n; i += 1) {
        seen.push(s.players[s.currentPlayerIdx].color);
        s = roll(s, [1]).state; // no six: pass
      }
      expect(seen).toEqual(colorsForPlayerCount(n));
      expect(s.currentPlayerIdx).toBe(0);
    }
  });

  it("rejects wrong-phase actions, bad dice and illegal moves", () => {
    const s = makeState("classic");
    expect(classicEngine.applyMove(s, 0, 0)).toEqual({ ok: false, error: "NOT_SELECT_MOVE" });
    expect(classicEngine.roll(s, [7])).toEqual({ ok: false, error: "INVALID_DICE" });
    expect(classicEngine.roll(s, [1, 2])).toEqual({ ok: false, error: "INVALID_DICE" });
    const rolled = roll(s, [6]).state;
    expect(classicEngine.roll(rolled, [3])).toEqual({ ok: false, error: "NOT_WAITING_ROLL" });
    expect(classicEngine.applyMove(rolled, 0, 1)).toEqual({ ok: false, error: "ILLEGAL_MOVE" });
    const noRelease = withTokens(rolled, { 0: [-1, -1, -1, -1] });
    expect(classicEngine.applyMove(noRelease, 9, 0)).toEqual({ ok: false, error: "ILLEGAL_MOVE" });
  });
});

describe("Naija Ludo", () => {
  it("releases on a six on either die and allows both dice on the same token", () => {
    let s = roll(makeState("naija"), [3, 6]).state;
    expect(s.phase).toBe("select_move");
    const releases = legalMovesFor(s).filter((m) => m.isRelease);
    expect(releases.length).toBeGreaterThan(0);
    s = move(s, 0, 1).state; // release with the six (die index 1)
    expect(s.tokens[0][0]).toBe(0);
    expect(s.remainingDice).toEqual([3]);
    s = move(s, 0, 0).state; // same token uses the other die
    expect(s.tokens[0][0]).toBe(3);
    expect(s.currentPlayerIdx).toBe(1);
  });

  it("allows the two dice to move different tokens", () => {
    let s = withTokens(makeState("naija"), { 0: [10, 20, -1, -1] });
    s = roll(s, [4, 2]).state;
    s = move(s, 0, 0).state;
    s = move(s, 1, 0).state;
    expect(s.tokens[0].slice(0, 2)).toEqual([14, 22]);
  });

  it("forfeits a die that cannot be used", () => {
    let s = withTokens(makeState("naija"), { 0: [10, -1, -1, -1] });
    s = roll(s, [3, 4]).state;
    const r = move(s, 0, 0); // die 3 -> 13; die 4 still usable
    expect(r.state.phase).toBe("select_move");
    const done = move(r.state, 0, 0);
    expect(done.state.currentPlayerIdx).toBe(1);

    let t = withTokens(makeState("naija"), { 0: [54, -1, -1, -1] });
    t = roll(t, [2, 5]).state; // only the 2 can be used (exact finish); 5 is forfeited
    const fin = move(t, 0, 0);
    expect(fin.events.some((e) => e.type === "DICE_FORFEITED")).toBe(true);
    expect(fin.state.currentPlayerIdx).toBe(1);
  });

  it("forfeits the whole roll when no die has a legal move", () => {
    const r = roll(makeState("naija"), [2, 3]);
    expect(r.legalMoves).toHaveLength(0);
    expect(r.events.some((e) => e.type === "NO_LEGAL_MOVES")).toBe(true);
    expect(r.state.currentPlayerIdx).toBe(1);
  });

  it("double six grants another throw, including repeated double sixes", () => {
    let s = roll(makeState("naija"), [6, 6]).state;
    s = move(s, 0, 0).state;
    s = move(s, 1, 0).state;
    expect(s.phase).toBe("waiting_roll");
    expect(s.currentPlayerIdx).toBe(0);
    const again = roll(s, [6, 6]);
    expect(again.events.some((e) => e.type === "DOUBLE_SIX_BONUS")).toBe(true);
  });

  it("a single six does not grant another throw", () => {
    let s = roll(makeState("naija"), [6, 1]).state;
    s = move(s, 0, 0).state;
    s = move(s, 0, 0).state;
    expect(s.currentPlayerIdx).toBe(1);
  });

  it("has no safe squares and no blocks", () => {
    // Green token pair sits on index 5 (progress 44). Red lands exactly there and captures, no block.
    let s = withTokens(makeState("naija"), { 0: [3, 10, -1, -1], 1: [44, 44, -1, -1] });
    s = roll(s, [2, 1]).state;
    const moves = legalMovesFor(s);
    expect(moves.some((m) => m.tokenIndex === 0 && m.dieValue === 2 && m.wouldCapture)).toBe(true);
    const r = move(s, 0, 0);
    expect(r.state.tokens[1].slice(0, 2)).toEqual([-1, -1]);
  });

  it("a capture sends the victim to base and the capturing token straight to its own home", () => {
    let s = withTokens(makeState("naija"), { 0: [3, 10, -1, -1], 1: [44, -1, -1, -1] });
    s = roll(s, [2, 1]).state;
    const r = move(s, 0, 0);
    expect(r.state.tokens[1][0]).toBe(-1);
    expect(r.state.tokens[0][0]).toBe(56);
    const cap = r.events.find((e) => e.type === "TOKEN_CAPTURED");
    expect(cap && cap.type === "TOKEN_CAPTURED" && cap.capturerGoesHome).toBe(true);
  });

  it("passing an opponent does not capture", () => {
    let s = withTokens(makeState("naija"), { 0: [5, -1, -1, -1], 1: [47, -1, -1, -1] }); // Green on index 8
    s = roll(s, [4, 1]).state;
    s = move(s, 0, 0).state; // 5 -> 9, passing index 8
    expect(s.tokens[1][0]).toBe(47);
    expect(s.tokens[0][0]).toBe(9);
  });

  it("processes a capture at every legal landing, including the first landing of a two-dice sequence", () => {
    // Red at 5, dice [2,4]. Green on index 7 (progress 46). Moving the 2 first would capture, but
    // the rules require both dice to be used when a sequence exists, so only the legal ordering remains.
    let s = withTokens(makeState("naija"), { 0: [5, -1, -1, -1], 1: [46, -1, -1, -1] });
    s = roll(s, [2, 4]).state;
    const moves = legalMovesFor(s);
    // Capturing with die 2 sends the token home and leaves die 4 unusable (1 die); the 4-first
    // ordering lands on 9 then 11 and uses both dice, so the capturing move is not offered.
    expect(moves.every((m) => !m.wouldCapture)).toBe(true);
    // Second landing capture: Green on index 11 (progress 50). After the 4 (-> 9) the 2 lands on 11.
    let t = withTokens(makeState("naija"), { 0: [5, -1, -1, -1], 1: [50, -1, -1, -1] });
    t = roll(t, [2, 4]).state;
    t = move(t, 0, 1).state; // die 4 -> 9
    const r = move(t, 0, 0); // die 2 -> 11 captures at the intermediate/second landing
    expect(r.state.tokens[1][0]).toBe(-1);
    expect(r.state.tokens[0][0]).toBe(56);
  });

  it("enforces using both dice when a sequence exists (capture-first would waste a die)", () => {
    let s = withTokens(makeState("naija"), { 0: [5, -1, -1, -1], 1: [47, -1, -1, -1] }); // Green idx 8
    s = roll(s, [3, 2]).state;
    const moves = legalMovesFor(s);
    expect(moves.map((m) => m.dieValue)).toEqual([2]); // die 3 would capture-and-go-home leaving the 2 unusable
    const looser = createMatch({
      matchId: "x",
      ruleset: createNaijaConfig({ mustUseAllDice: false }),
      players: makePlayers(4),
    });
    let t = withTokens(looser, { 0: [5, -1, -1, -1], 1: [47, -1, -1, -1] });
    t = roll(t, [3, 2]).state;
    expect(legalMovesFor(t).map((m) => m.dieValue).sort()).toEqual([2, 3]);
  });

  it("captures an occupant when releasing onto an occupied start square", () => {
    // Green progress 39 is on Red's start square (index 0).
    let s = withTokens(makeState("naija"), { 1: [39, -1, -1, -1] });
    s = roll(s, [6, 2]).state;
    const releaseMove = legalMovesFor(s).find((m) => m.isRelease)!;
    expect(releaseMove.wouldCapture).toBe(true);
    const r = move(s, releaseMove.tokenIndex, releaseMove.dieIndex);
    expect(r.state.tokens[1][0]).toBe(-1);
    expect(r.state.tokens[0][releaseMove.tokenIndex]).toBe(56);
    expect(r.events.some((e) => e.type === "TOKEN_CAPTURED")).toBe(true);
    expect(r.events.some((e) => e.type === "TOKEN_FINISHED")).toBe(true);
  });

  it("requires exact movement to finish and wins on the fourth token", () => {
    let s = withTokens(makeState("naija"), { 0: [56, 56, 56, 54] });
    expect(roll(s, [3, 4]).legalMoves).toHaveLength(0);
    s = roll(s, [2, 1]).state;
    const r = move(s, 3, 0);
    expect(r.state.winnerColor).toBe(0);
    expect(r.state.phase).toBe("game_over");
  });

  it("a capturing token that completes the fourth token wins the game", () => {
    let s = withTokens(makeState("naija"), { 0: [56, 56, 56, 3], 1: [44, -1, -1, -1] });
    s = roll(s, [2, 5]).state;
    const r = move(s, 3, 0);
    expect(r.state.winnerColor).toBe(0);
  });
});

describe("forfeits and match flow", () => {
  it("skips forfeited seats and awards the last seat by forfeit", () => {
    const s = makeState("classic", 3);
    const f1 = forfeitSeat(s, 1, "no_show");
    expect(f1.state.forfeited).toEqual([1]);
    let next = roll(f1.state, [1]).state;
    expect(next.players[next.currentPlayerIdx].color).toBe(2);
    next = roll(next, [1]).state;
    expect(next.players[next.currentPlayerIdx].color).toBe(0);
    const f2 = forfeitSeat(f1.state, 2, "no_show");
    expect(f2.state.phase).toBe("game_over");
    expect(f2.state.winnerColor).toBe(0);
    expect(f2.events.some((e) => e.type === "GAME_OVER")).toBe(true);
  });

  it("does not forfeit a player who already finished a tournament placement match", () => {
    const base = makeState("classic", 3);
    base.tournamentPlacementMode = true;
    const finished = withTokens(base, { 0: [56, 56, 56, 56] });
    finished.finishOrder = [0];
    const result = forfeitSeat(finished, 0, "disconnected");
    expect(result.state.forfeited).toEqual([]);
    expect(result.state.finishOrder).toEqual([0]);
    expect(result.events).toHaveLength(0);
  });
  it("is a no-op to forfeit twice or after game over", () => {
    const s = makeState("classic", 2);
    const f = forfeitSeat(s, 2, "x");
    expect(f.state.phase).toBe("game_over");
    expect(forfeitSeat(f.state, 0, "x").events).toHaveLength(0);
  });

  it("derives dice from the server seed and replays idempotently", () => {
    const s = makeState("naija");
    const a = applyAction(s, { type: "roll" }, "seed-1");
    const b = applyAction(s, { type: "roll" }, "seed-1");
    const c = applyAction(s, { type: "roll" }, "seed-2");
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (a.ok && b.ok) expect(a.state.rolledDice).toEqual(b.state.rolledDice);
  });
});
