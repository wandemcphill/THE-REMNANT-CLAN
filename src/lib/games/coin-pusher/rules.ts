import type { CoinTypeDefinition, DropControlMode } from "./types";
import { DEMO_COIN_TYPES } from "./engine/config";

/** Sentinel seat. It is not a profile and must never receive a TRC coin payout. */
export const DROP_ZONE_COMPUTER_ID = "drop-zone-computer";

export function isDropZoneComputer(playerId: string): boolean {
  return playerId === DROP_ZONE_COMPUTER_ID;
}

export interface CoinPusherRules {
  dropsPerTurn: number;
  /** Completed turns each seated player receives before the match ends. */
  rounds: number;
  dropControlMode: DropControlMode;
  fixedDropSlots: number;
  maxPlayers: number;
  /** Seconds for one forward-and-back pusher stroke. */
  pusherCycleSeconds: number;
  coinTypes: CoinTypeDefinition[];
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export const DEFAULT_COIN_PUSHER_RULES: CoinPusherRules = {
  dropsPerTurn: 3,
  rounds: 3,
  dropControlMode: "moving_indicator",
  fixedDropSlots: 5,
  maxPlayers: 2,
  pusherCycleSeconds: 3.8,
  coinTypes: Object.values(DEMO_COIN_TYPES).map((coin) => ({
    ...coin,
    dimensions: { ...coin.dimensions },
    material: { ...coin.material },
  })),
};

/**
 * Member play always uses the server defaults. Staff may override drop allowances,
 * pusher timing, and the point value of a known coin type. Dimensions stay on the
 * studio catalog so the solver and the 3D cabinet describe the same machine.
 */
export function resolveCoinPusherRules(override?: unknown): CoinPusherRules {
  const base = DEFAULT_COIN_PUSHER_RULES;
  if (!override || typeof override !== "object") {
    return {
      ...base,
      coinTypes: base.coinTypes.map((coin) => ({
        ...coin,
        dimensions: { ...coin.dimensions },
        material: { ...coin.material },
      })),
    };
  }
  const raw = override as Record<string, unknown>;
  const mode =
    raw.dropControlMode === "fixed_slots" || raw.dropControlMode === "moving_indicator"
      ? raw.dropControlMode
      : base.dropControlMode;
  return {
    dropsPerTurn: clampInt(raw.dropsPerTurn, 1, 8, base.dropsPerTurn),
    rounds: clampInt(raw.rounds, 1, 12, base.rounds),
    dropControlMode: mode,
    fixedDropSlots: clampInt(raw.fixedDropSlots, 2, 9, base.fixedDropSlots),
    maxPlayers: 2,
    pusherCycleSeconds: clampNumber(raw.pusherCycleSeconds, 2, 8, base.pusherCycleSeconds),
    coinTypes: sanitizeCoinTypes(raw.coinTypes) ?? base.coinTypes.map((coin) => ({
      ...coin,
      dimensions: { ...coin.dimensions },
      material: { ...coin.material },
    })),
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeCoinTypes(input: unknown): CoinTypeDefinition[] | null {
  if (!Array.isArray(input) || input.length === 0) return null;
  const next: CoinTypeDefinition[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object") continue;
    const coinType = String((row as { coinType?: unknown }).coinType ?? "");
    const base = DEMO_COIN_TYPES[coinType];
    if (!base) continue;
    const pointValue = Number((row as { pointValue?: unknown }).pointValue);
    if (!Number.isInteger(pointValue) || pointValue < 0 || pointValue > 1000) continue;
    const labelRaw = (row as { label?: unknown }).label;
    next.push({
      ...base,
      pointValue,
      label: typeof labelRaw === "string" && labelRaw.trim() ? labelRaw.trim().slice(0, 40) : base.label,
      dimensions: { ...base.dimensions },
      material: { ...base.material },
    });
  }
  const ids = new Set(next.map((coin) => coin.coinType));
  if (!ids.has("bronze") || !ids.has("silver") || !ids.has("gold") || !ids.has("emerald")) {
    return null;
  }
  return next;
}

export function coinCatalogFromRules(rules: CoinPusherRules): Record<string, CoinTypeDefinition> {
  return Object.fromEntries(rules.coinTypes.map((coin) => [coin.coinType, coin]));
}

export function dropZonePlayEnabled(): boolean {
  return process.env.TRC_DROP_ZONE_ENABLED !== "0";
}
