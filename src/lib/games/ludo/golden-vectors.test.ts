import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { colorsForPlayerCount } from "./board";
import { forfeitSeat } from "./match";
import { createInitialState } from "./core";
import { seededRandom } from "./rng";
import { createRulesetConfig, rulesEngineFor } from "./rulesets";
import type { LudoColor, LudoState, PlayerConfig, RulesetId } from "./types";

/**
 * Golden vectors that pin the Godot (GDScript) rules engine to the server TypeScript engine.
 *
 *  - This test regenerates the vectors from the TS engine and fails if the committed file drifted.
 *  - clients/trc-ludo-3d/tests/test_golden_parity.gd replays the same actions in GDScript and compares the
 *    fingerprint hash after every single step (tokens, turn, phase, dice, counters, forfeits, action number)
 *    plus the number of legal moves.
 *
 * Refresh deliberately with:  UPDATE_LUDO_GOLDEN=1 npx vitest run src/lib/games/ludo/golden-vectors.test.ts
 */

const FILE = resolve(__dirname, "../../../../clients/trc-ludo-3d/tests/golden/engine_vectors.json");
const PHASE: Record<string, number> = { waiting_roll: 0, select_move: 1, game_over: 2 };

/** Same text format as LudoEngine.fingerprint() in GDScript. */
export function fingerprint(s: LudoState): string {
  const parts: string[] = [];
  for (let c = 0; c < 4; c += 1) {
    if (s.tokens[c]) parts.push(`t${c}=${s.tokens[c].join(",")}`);
  }
  parts.push(`cur=${s.players[s.currentPlayerIdx].color}`);
  parts.push(`ph=${PHASE[s.phase]}`);
  parts.push(`rem=${s.remainingDice.join(",")}`);
  parts.push(`six=${s.consecutiveSixes}`);
  parts.push(`xr=${s.pendingExtraRoll ? 1 : 0}`);
  parts.push(`turn=${s.turnNumber}`);
  parts.push(`win=${s.winnerColor === null ? -1 : s.winnerColor}`);
  parts.push(`fo=${s.forfeited.join(",")}`);
  parts.push(`seq=${s.actionSeq}`);
  return parts.join(";");
}

const hash = (text: string) => createHash("sha1").update(text).digest("hex").slice(0, 12);

interface Step {
  op: "roll" | "move" | "forfeit";
  /** roll: dice values. */
  d?: number[];
  /** move: token index and die index. */
  t?: number;
  i?: number;
  /** forfeit: colour. */
  c?: number;
  /** sha1(fingerprint) prefix after the step. */
  h: string;
  /** Number of legal moves after the step. */
  l: number;
}

interface Vector {
  name: string;
  ruleset: RulesetId;
  players: number;
  start: number;
  init: string;
  steps: Step[];
}

function buildVector(rulesetId: RulesetId, playerCount: 2 | 3 | 4, seed: number, withForfeit: boolean): Vector {
  const rng = seededRandom(seed);
  const ruleset = createRulesetConfig(rulesetId);
  const colors = colorsForPlayerCount(playerCount, 0);
  const players: PlayerConfig[] = colors.map((color, i) => ({ color, name: `P${i + 1}`, userId: null, isAi: false, aiDifficulty: "normal" as const }));
  const start = Math.floor(rng() * playerCount);
  let state = createInitialState({ matchId: `golden-${rulesetId}-${playerCount}-${seed}`, ruleset, players, startingPlayerIdx: start });
  const engine = rulesEngineFor(rulesetId);
  const steps: Step[] = [];
  const init = hash(fingerprint(state));
  const MAX = 500;
  const forfeitAt = withForfeit && playerCount > 2 ? 60 : -1;

  while (state.phase !== "game_over" && steps.length < MAX) {
    if (steps.length === forfeitAt) {
      const color = players[playerCount - 1].color as LudoColor;
      const out = forfeitSeat(state, color, "resigned");
      state = out.state;
      steps.push({ op: "forfeit", c: color, h: hash(fingerprint(state)), l: engine.legalMoves(state).length });
      continue;
    }
    if (state.phase === "waiting_roll") {
      // Bias towards sixes so releases, bonus rolls and the three-sixes penalty are all exercised.
      const die = () => (rng() < 0.3 ? 6 : 1 + Math.floor(rng() * 6));
      const dice = Array.from({ length: ruleset.diceCount }, die);
      const r = engine.roll(state, dice);
      if (!r.ok) throw new Error(`roll failed ${r.error}`);
      state = r.state;
      steps.push({ op: "roll", d: dice, h: hash(fingerprint(state)), l: engine.legalMoves(state).length });
    } else {
      const legal = engine.legalMoves(state);
      if (legal.length === 0) throw new Error("select_move with no legal moves");
      const mv = legal[Math.floor(rng() * legal.length)];
      const r = engine.applyMove(state, mv.tokenIndex, mv.dieIndex);
      if (!r.ok) throw new Error(`move failed ${r.error}`);
      state = r.state;
      steps.push({ op: "move", t: mv.tokenIndex, i: mv.dieIndex, h: hash(fingerprint(state)), l: engine.legalMoves(state).length });
    }
  }
  return { name: `${rulesetId}-${playerCount}p-seed${seed}${withForfeit ? "-forfeit" : ""}`, ruleset: rulesetId, players: playerCount, start, init, steps };
}

function buildAll(): { version: number; vectors: Vector[] } {
  const vectors: Vector[] = [];
  for (const rid of ["classic", "naija"] as RulesetId[]) {
    for (const n of [2, 3, 4] as const) {
      for (const seed of [101, 202]) vectors.push(buildVector(rid, n, seed + n, false));
      vectors.push(buildVector(rid, n, 303 + n, true));
    }
  }
  return { version: 1, vectors };
}

describe("golden engine vectors (TS <-> Godot parity)", () => {
  const generated = buildAll();

  it("covers every rule family at least once", () => {
    const all = generated.vectors.flatMap((v) => v.steps);
    expect(all.length).toBeGreaterThan(2000);
    expect(generated.vectors.some((v) => v.steps.some((s) => s.op === "forfeit"))).toBe(true);
    expect(generated.vectors.filter((v) => v.steps.length < 500).length).toBeGreaterThan(3); // several full games to a winner
  });

  it("matches the committed vectors used by the Godot parity test", () => {
    const text = `${JSON.stringify(generated)}\n`;
    if (process.env.UPDATE_LUDO_GOLDEN === "1" || !existsSync(FILE)) {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE, text);
    }
    expect(readFileSync(FILE, "utf8").replace(/\r\n/g, "\n")).toBe(text);
  });
});
