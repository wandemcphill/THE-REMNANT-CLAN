import { CLASSIC_SAFE_SQUARES } from "./board";
import type { RulesEngine, RulesetConfig, RulesetId } from "./types";
import { classicEngine } from "./classic-engine";
import { naijaEngine } from "./naija-engine";

export const CLASSIC_VERSION = "classic-1.0";
export const NAIJA_VERSION = "naija-1.0";

/** Overrides an operator may apply to a ruleset (admin-configurable). Core identity fields cannot be overridden. */
export interface ClassicOverrides {
  safeSquares?: number[];
  enableBlocks?: boolean;
  extraRollOnSix?: boolean;
  threeSixesPenalty?: boolean;
  extraRollOnCapture?: boolean;
}

export interface NaijaOverrides {
  extraRollOnDoubleSix?: boolean;
  mustUseAllDice?: boolean;
}

export function createClassicConfig(overrides: ClassicOverrides = {}): RulesetConfig {
  const safe = overrides.safeSquares ?? [...CLASSIC_SAFE_SQUARES];
  if (!safe.every((n) => Number.isInteger(n) && n >= 0 && n < 52)) throw new Error("Invalid safe square index");
  return {
    rulesetId: "classic",
    version: CLASSIC_VERSION,
    displayName: "Classic Ludo (1 Die)",
    diceCount: 1,
    releaseValues: [6],
    extraRollOnSix: overrides.extraRollOnSix ?? true,
    extraRollOnDoubleSix: false,
    threeSixesPenalty: overrides.threeSixesPenalty ?? true,
    safeSquares: Array.from(new Set(safe)).sort((a, b) => a - b),
    enableBlocks: overrides.enableBlocks ?? true,
    captureSendsCapturerHome: false,
    extraRollOnCapture: overrides.extraRollOnCapture ?? false,
    exactHomeFinish: true,
    captureOnStartEntry: false,
    mustUseAllDice: false,
  };
}

export function createNaijaConfig(overrides: NaijaOverrides = {}): RulesetConfig {
  return {
    rulesetId: "naija",
    version: NAIJA_VERSION,
    displayName: "Naija Ludo (2 Dice)",
    diceCount: 2,
    releaseValues: [6],
    extraRollOnSix: false,
    extraRollOnDoubleSix: overrides.extraRollOnDoubleSix ?? true,
    threeSixesPenalty: false,
    safeSquares: [],
    enableBlocks: false,
    captureSendsCapturerHome: true,
    extraRollOnCapture: false,
    exactHomeFinish: true,
    captureOnStartEntry: true,
    mustUseAllDice: overrides.mustUseAllDice ?? true,
  };
}

export function createRulesetConfig(id: RulesetId): RulesetConfig {
  return id === "naija" ? createNaijaConfig() : createClassicConfig();
}

export function isRulesetId(v: unknown): v is RulesetId {
  return v === "classic" || v === "naija";
}

export function rulesEngineFor(id: RulesetId): RulesEngine {
  return id === "naija" ? naijaEngine : classicEngine;
}
