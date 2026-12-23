import { CLASSIC_VERSION, NAIJA_VERSION, createClassicConfig, createNaijaConfig } from "@/lib/games/ludo/rulesets";
import type { RulesetConfig, RulesetId } from "@/lib/games/ludo/types";
import type { LudoSettings } from "./types";

export function defaultLudoSettings(nowMs = Date.now()): LudoSettings {
  return {
    enabled: true,
    classicEnabled: true,
    naijaEnabled: true,
    roomFeeTrc: { "2": 5, "3": 8, "4": 10 },
    tournamentFeeTrc: { "8": 50, "16": 90, "32": 160, "36": 0 },
    tournamentSizes: [8, 16, 32, 36],
    revenueBps: 10_000,
    treasuryBps: 0,
    burnBps: 0,
    cancelRefundBps: 10_000,
    expiryRefundBps: 10_000,
    abandonedRefundBps: 0,
    rentalDurationsDays: [7, 30],
    roomTtlMinutes: 120,
    queueTtlSeconds: 120,
    turnTimerSeconds: 45,
    reconnectGraceSeconds: 90,
    tournamentReadyGraceSeconds: 180,
    classicOverrides: {},
    naijaOverrides: {},
    updatedBy: null,
    updatedAtMs: nowMs,
  };
}

const BPS_FIELDS = ["revenueBps", "treasuryBps", "burnBps", "cancelRefundBps", "expiryRefundBps", "abandonedRefundBps"] as const;
const INT_RANGES: Record<string, [number, number]> = {
  roomTtlMinutes: [10, 1440],
  queueTtlSeconds: [15, 1800],
  turnTimerSeconds: [10, 300],
  reconnectGraceSeconds: [10, 900],
  tournamentReadyGraceSeconds: [30, 3600],
};
const CLASSIC_OVERRIDE_BOOLS = new Set(["extraRollOnSix", "threeSixesPenalty", "enableBlocks", "extraRollOnCapture"]);
const NAIJA_OVERRIDE_BOOLS = new Set(["extraRollOnDoubleSix", "mustUseAllDice"]);

/** Returns an error message or null. Never mutates. */
export function validateSettingsPatch(current: LudoSettings, patch: Partial<LudoSettings>): string | null {
  const next = { ...current, ...patch };
  for (const f of BPS_FIELDS) {
    const v = next[f];
    if (!Number.isInteger(v) || v < 0 || v > 10_000) return `${f} must be an integer between 0 and 10000`;
  }
  if (next.revenueBps + next.treasuryBps + next.burnBps !== 10_000) {
    return "revenueBps + treasuryBps + burnBps must total 10000";
  }
  for (const [f, [lo, hi]] of Object.entries(INT_RANGES)) {
    const v = (next as unknown as Record<string, number>)[f];
    if (!Number.isInteger(v) || v < lo || v > hi) return `${f} must be an integer between ${lo} and ${hi}`;
  }
  for (const [name, table] of [
    ["roomFeeTrc", next.roomFeeTrc],
    ["tournamentFeeTrc", next.tournamentFeeTrc],
  ] as const) {
    for (const [k, v] of Object.entries(table)) {
      if (!/^\d+$/.test(k) || typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100_000) {
        return `${name} entries must map a size to a fee between 0 and 100000`;
      }
    }
  }
  if (!next.tournamentSizes.every((s) => s === 8 || s === 16 || s === 32 || s === 36)) return "tournamentSizes may only contain 8, 16, 32, 36";
  if (!next.rentalDurationsDays.every((d) => Number.isInteger(d) && d > 0 && d <= 365)) return "rentalDurationsDays must be 1..365";
  for (const [k, v] of Object.entries(next.classicOverrides)) {
    if (k === "safeSquares") {
      if (!Array.isArray(v) || !v.every((n) => Number.isInteger(n) && n >= 0 && n < 52)) return "classicOverrides.safeSquares must be indexes 0..51";
    } else if (!CLASSIC_OVERRIDE_BOOLS.has(k) || typeof v !== "boolean") {
      return `classicOverrides.${k} is not an allowed rule override`;
    }
  }
  for (const [k, v] of Object.entries(next.naijaOverrides)) {
    if (!NAIJA_OVERRIDE_BOOLS.has(k) || typeof v !== "boolean") return `naijaOverrides.${k} is not an allowed rule override`;
  }
  return null;
}

/** Fee (TRC) for hosting a room of this size; 0 when not configured. */
export function roomFeeFor(settings: LudoSettings, playerCount: number): number {
  return settings.roomFeeTrc[String(playerCount)] ?? 0;
}

export function tournamentFeeFor(settings: LudoSettings, size: number): number {
  return settings.tournamentFeeTrc[String(size)] ?? 0;
}

export function rulesetEnabled(settings: LudoSettings, id: RulesetId): boolean {
  return settings.enabled && (id === "classic" ? settings.classicEnabled : settings.naijaEnabled);
}

export function rulesetVersionFor(id: RulesetId): string {
  return id === "classic" ? CLASSIC_VERSION : NAIJA_VERSION;
}

/** The rules a match uses: engine defaults plus the (validated) admin overrides. */
export function rulesetConfigFor(settings: LudoSettings, id: RulesetId): RulesetConfig {
  return id === "classic"
    ? createClassicConfig(settings.classicOverrides as Parameters<typeof createClassicConfig>[0])
    : createNaijaConfig(settings.naijaOverrides as Parameters<typeof createNaijaConfig>[0]);
}
