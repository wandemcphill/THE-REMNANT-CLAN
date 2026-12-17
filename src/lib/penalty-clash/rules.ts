/**
 * TRC Arena — Penalty Clash: versioned competitive rules configuration.
 *
 * The rules are part of the authoritative match state (`state.rulesVersion`) so a replay or audit
 * can always tell which adjudication rules were used. Cosmetic selections (environment, ball skin,
 * kit, height, skin tone) never appear in this file because they can never change an outcome.
 */

import type { PenaltyZone } from "@/games/trc-penalty-clash/types";

export const PC_RULES_VERSION = "pc-rules-1.0";

export const PC_ZONE_COUNT = 9;
export const PC_MIN_SHOOTERS = 1;
export const PC_MAX_SHOOTERS = 5;
export const PC_MIN_PENALTIES = 1;
export const PC_MAX_PENALTIES = 10;

export interface PcRulesConfig {
  version: string;
  /** Penalties each team takes in the regulation phase before sudden death. */
  penaltiesPerTeam: number;
  /** End regulation early once the trailing team can no longer catch up (FIFA rule). */
  earlyClinch: boolean;
  /** Between-attempt shooter substitutions. */
  allowSubstitutions: boolean;
  maxSubstitutionsPerMatch: number;
  /** How long a seat may take to lock its hidden choice before the server auto-selects. */
  lockTimeoutMs: number;
}

export const DEFAULT_PC_RULES: PcRulesConfig = {
  version: PC_RULES_VERSION,
  penaltiesPerTeam: 5,
  earlyClinch: true,
  allowSubstitutions: true,
  maxSubstitutionsPerMatch: 10,
  lockTimeoutMs: 45_000,
};

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function normalizeRules(input?: Partial<PcRulesConfig> | null): PcRulesConfig {
  const src = input ?? {};
  return {
    version: PC_RULES_VERSION,
    penaltiesPerTeam: clampInt(
      src.penaltiesPerTeam,
      PC_MIN_PENALTIES,
      PC_MAX_PENALTIES,
      DEFAULT_PC_RULES.penaltiesPerTeam,
    ),
    earlyClinch: src.earlyClinch ?? DEFAULT_PC_RULES.earlyClinch,
    allowSubstitutions: src.allowSubstitutions ?? DEFAULT_PC_RULES.allowSubstitutions,
    maxSubstitutionsPerMatch: clampInt(
      src.maxSubstitutionsPerMatch,
      0,
      30,
      DEFAULT_PC_RULES.maxSubstitutionsPerMatch,
    ),
    lockTimeoutMs: clampInt(src.lockTimeoutMs, 10_000, 300_000, DEFAULT_PC_RULES.lockTimeoutMs),
  };
}

export function isValidZone(value: unknown): value is PenaltyZone {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < PC_ZONE_COUNT;
}

/**
 * Default nine-zone adjudication: the goalkeeper saves only by committing to the same zone as the
 * shooter. Extra MISS/POST outcomes are intentionally not implemented here; they would require an
 * approved new rules version.
 */
export function adjudicateZones(shooterZone: PenaltyZone, keeperZone: PenaltyZone): "GOAL" | "SAVE" {
  return shooterZone === keeperZone ? "SAVE" : "GOAL";
}
