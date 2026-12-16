import { colorsForPlayerCount } from "./board";
import { createMatch } from "./match";
import type { LudoColor, LudoState, PlayerConfig, RulesetId } from "./types";

/** Test-only helpers (kept in src so engine and service tests share them). */

export function makePlayers(count: 2 | 3 | 4, ai = false, firstColor: LudoColor = 0): PlayerConfig[] {
  return colorsForPlayerCount(count, firstColor).map((color, i) => ({
    color,
    name: `P${i + 1}`,
    userId: ai ? null : `user-${i + 1}`,
    isAi: ai,
    aiDifficulty: "normal",
  }));
}

export function makeState(rulesetId: RulesetId, count: 2 | 3 | 4 = 4, startingPlayerIdx = 0): LudoState {
  return createMatch({ matchId: "m-test", rulesetId, players: makePlayers(count), startingPlayerIdx });
}

/** Returns a copy of the state with specific token progresses set: `{ [color]: [p0, p1, p2, p3] }`. */
export function withTokens(state: LudoState, tokens: Partial<Record<LudoColor, number[]>>): LudoState {
  const next: LudoState = JSON.parse(JSON.stringify(state));
  for (const [c, arr] of Object.entries(tokens)) next.tokens[Number(c)] = arr as number[];
  return next;
}
