import { describe, expect, it } from "vitest";
import { chooseMove } from "./ai";
import { applyAction, legalMovesFor, runComputerTurns } from "./match";
import { seededRandom } from "./rng";
import { makePlayers, makeState, withTokens } from "./test-helpers";
import type { Difficulty, LudoState, RulesetId } from "./types";
import { createMatch } from "./match";

function aiMatch(ruleset: RulesetId, count: 2 | 3 | 4, difficulties: Difficulty[], id = "ai-m") {
  const players = makePlayers(count, true).map((p, i) => ({ ...p, aiDifficulty: difficulties[i % difficulties.length] }));
  return createMatch({ matchId: id, rulesetId: ruleset, players });
}

function assertInvariants(s: LudoState) {
  for (const p of s.players) {
    expect(s.tokens[p.color]).toHaveLength(4);
    for (const prog of s.tokens[p.color]) {
      expect(prog).toBeGreaterThanOrEqual(-1);
      expect(prog).toBeLessThanOrEqual(56);
    }
  }
}

describe("computer opponents", () => {
  for (const ruleset of ["classic", "naija"] as const) {
    for (const count of [2, 3, 4] as const) {
      it(`completes ${ruleset} games with ${count} computer players using only legal moves`, () => {
        for (let g = 0; g < 8; g += 1) {
          const seed = `seed-${ruleset}-${count}-${g}`;
          const state0 = aiMatch(ruleset, count, ["easy", "normal", "hard"], `m-${g}`);
          const { state, steps } = runComputerTurns(state0, seed, seededRandom(g + 1), 4000);
          expect(steps).toBeLessThan(4000);
          expect(state.phase).toBe("game_over");
          expect(state.winnerColor).not.toBeNull();
          assertInvariants(state);
          const winnerTokens = state.tokens[state.winnerColor as number];
          expect(winnerTokens.every((p) => p === 56)).toBe(true);
        }
      });
    }
  }

  it("is deterministic for the same seed and rng seed", () => {
    const a = runComputerTurns(aiMatch("naija", 4, ["normal"]), "s", seededRandom(7), 4000).state;
    const b = runComputerTurns(aiMatch("naija", 4, ["normal"]), "s", seededRandom(7), 4000).state;
    expect(a).toEqual(b);
  });

  it("always returns one of the engine's legal moves at every decision", () => {
    for (const ruleset of ["classic", "naija"] as const) {
      let s = aiMatch(ruleset, 4, ["easy", "normal", "hard"], "legal-check");
      const rng = seededRandom(3);
      for (let i = 0; i < 1500 && s.phase !== "game_over"; i += 1) {
        if (s.phase === "waiting_roll") {
          const r = applyAction(s, { type: "roll" }, "legal-seed");
          if (!r.ok) throw new Error(r.error);
          s = r.state;
          continue;
        }
        const legal = legalMovesFor(s);
        const mv = chooseMove(s, s.players[s.currentPlayerIdx].aiDifficulty, rng);
        expect(mv).not.toBeNull();
        expect(legal.some((m) => m.tokenIndex === mv!.tokenIndex && m.dieIndex === mv!.dieIndex)).toBe(true);
        const r = applyAction(s, { type: "move", tokenIndex: mv!.tokenIndex, dieIndex: mv!.dieIndex }, "legal-seed");
        if (!r.ok) throw new Error(r.error);
        s = r.state;
      }
    }
  });

  it("prioritises a reasonable capture and a finishing move on Normal and Hard", () => {
    // Classic: Red can capture (token 0) or just advance (token 1).
    let s = withTokens(makeState("classic"), { 0: [3, 20, -1, -1], 1: [44, -1, -1, -1] });
    const r = applyAction(s, { type: "roll" }, "x");
    expect(r.ok).toBe(true);
    // Force dice 2 deterministically through the engine directly.
    s = withTokens(makeState("classic"), { 0: [3, 20, -1, -1], 1: [44, -1, -1, -1] });
    const forced = (s2: LudoState) => ({ ...s2, phase: "select_move" as const, rolledDice: [2], remainingDice: [2] });
    const state = forced(s);
    for (const d of ["normal", "hard"] as const) {
      const mv = chooseMove(state, d, seededRandom(1))!;
      expect(mv.tokenIndex).toBe(0);
      expect(mv.wouldCapture).toBe(true);
    }
    const finishState = forced(withTokens(makeState("classic"), { 0: [54, 20, -1, -1] }));
    for (const d of ["normal", "hard"] as const) {
      expect(chooseMove(finishState, d, seededRandom(1))!.isFinish).toBe(true);
    }
  });

  it("releases tokens when it can (easy tends to, normal/hard always value release)", () => {
    const base = withTokens(makeState("classic"), { 0: [-1, 30, -1, -1] });
    const state = { ...base, phase: "select_move" as const, rolledDice: [6], remainingDice: [6] };
    const mv = chooseMove(state, "hard", seededRandom(2))!;
    expect(mv.isRelease).toBe(true);
  });

  it("Hard beats Easy over repeated seeded games (strategy difference)", () => {
    let hardWins = 0;
    const games = 60;
    for (let g = 0; g < games; g += 1) {
      const players = makePlayers(2, true).map((p, i) => ({ ...p, aiDifficulty: (i === 0 ? "hard" : "easy") as Difficulty }));
      const start = createMatch({ matchId: `hv-${g}`, rulesetId: g % 2 ? "naija" : "classic", players, startingPlayerIdx: g % 2 });
      const end = runComputerTurns(start, `hv-seed-${g}`, seededRandom(g + 100), 6000).state;
      if (end.winnerColor === 0) hardWins += 1;
    }
    expect(hardWins).toBeGreaterThan(games * 0.55);
  });

  it("never receives the dice seed (type-level and runtime contract)", () => {
    expect(chooseMove.length).toBe(3);
  });
});
