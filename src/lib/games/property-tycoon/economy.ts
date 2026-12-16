import { createHash } from "node:crypto";
import {
  DEVELOPMENT_TIERS,
  MAX_LEVEL,
  PROPERTY_BY_ID,
  TOURNAMENT,
  UTILITY_BY_ID,
} from "./catalogue";
import type {
  PrizeStructure,
  PropertyRuntime,
  StandingRow,
  TycoonPlayer,
  TycoonState,
} from "./types";

export const MORTGAGE_RATE = 0.5;
export const UNMORTGAGE_RATE = 0.55;
export const SELL_BUILDING_RATE = 0.5;

export function developmentCost(propertyId: string, currentLevel: number): number {
  const meta = PROPERTY_BY_ID[propertyId];
  if (!meta) return 0;
  return Math.round(meta.development_cost * (1 + currentLevel * 0.35));
}

export function mortgageValue(propertyId: string): number {
  return Math.round((PROPERTY_BY_ID[propertyId]?.purchase_value ?? 0) * MORTGAGE_RATE);
}

export function unmortgageCost(propertyId: string): number {
  return Math.round((PROPERTY_BY_ID[propertyId]?.purchase_value ?? 0) * UNMORTGAGE_RATE);
}

export function sellBuildingValue(propertyId: string, level: number): number {
  // Refund half of what the topmost tier cost to build.
  return Math.round(developmentCost(propertyId, Math.max(0, level - 1)) * SELL_BUILDING_RATE);
}

export function calculateRent(propertyId: string, prop: PropertyRuntime): number {
  const meta = PROPERTY_BY_ID[propertyId];
  if (!meta || prop.mortgaged) return 0;
  const tier = DEVELOPMENT_TIERS[Math.min(prop.level, MAX_LEVEL)];
  let rent = meta.base_rent * (tier?.rent_multiplier ?? 1);
  let bonusPct = 0;
  for (const u of prop.utilities) bonusPct += UTILITY_BY_ID[u]?.rent_bonus_pct ?? 0;
  rent = Math.round(rent * (1 + bonusPct / 100));
  return rent;
}

export function ownedPropertyIds(state: TycoonState, playerId: string): string[] {
  return Object.entries(state.properties)
    .filter(([, p]) => p.ownerId === playerId)
    .map(([id]) => id);
}

export function playerDebt(player: TycoonPlayer): number {
  return player.pendingDebt?.amount ?? 0;
}

export interface Valuation {
  propertyValue: number;
  buildingValue: number;
}

export function valuePlayerAssets(state: TycoonState, playerId: string): Valuation {
  let propertyValue = 0;
  let buildingValue = 0;
  for (const id of ownedPropertyIds(state, playerId)) {
    const meta = PROPERTY_BY_ID[id];
    const prop = state.properties[id];
    if (!meta || !prop) continue;
    propertyValue += prop.mortgaged ? Math.round(meta.purchase_value * MORTGAGE_RATE) : meta.purchase_value;
    buildingValue += DEVELOPMENT_TIERS[prop.level]?.valuation_bonus ?? 0;
    for (const u of prop.utilities) buildingValue += Math.round((UTILITY_BY_ID[u]?.cost ?? 0) * 0.8);
  }
  return { propertyValue, buildingValue };
}

export function computeStandings(state: TycoonState): StandingRow[] {
  const rows = state.players.map((pl) => {
    const v = valuePlayerAssets(state, pl.id);
    const debt = playerDebt(pl);
    return {
      playerId: pl.id,
      name: pl.name,
      cash: pl.cash,
      propertyValue: v.propertyValue,
      buildingValue: v.buildingValue,
      debt,
      netWorth: pl.cash + v.propertyValue + v.buildingValue - debt,
      isBankrupt: pl.isBankrupt,
      eliminatedOrder: pl.eliminatedOrder,
      seat: pl.seat,
    };
  });
  rows.sort((a, b) => {
    if (a.isBankrupt !== b.isBankrupt) return a.isBankrupt ? 1 : -1;
    if (a.isBankrupt && b.isBankrupt) {
      // Later elimination ranks higher.
      return (b.eliminatedOrder ?? 0) - (a.eliminatedOrder ?? 0);
    }
    if (b.netWorth !== a.netWorth) return b.netWorth - a.netWorth;
    if (b.cash !== a.cash) return b.cash - a.cash;
    return a.seat - b.seat;
  });
  return rows.map((r, i) => ({
    rank: i + 1,
    playerId: r.playerId,
    name: r.name,
    cash: r.cash,
    propertyValue: r.propertyValue,
    buildingValue: r.buildingValue,
    debt: r.debt,
    netWorth: r.netWorth,
    isBankrupt: r.isBankrupt,
  }));
}

/** Prize shares in whole percent, renormalised to the number of ranked players. Sum is always 100. */
export function computePrizeShares(
  structure: PrizeStructure,
  rankedPlayerIds: string[],
): { playerId: string; rank: number; sharePct: number }[] {
  if (rankedPlayerIds.length === 0) return [];
  if (structure === "WINNER_TAKES_ALL" || rankedPlayerIds.length === 1) {
    return [{ playerId: rankedPlayerIds[0], rank: 1, sharePct: 100 }];
  }
  const places = Math.min(3, rankedPlayerIds.length);
  const base = TOURNAMENT.prize_distribution.slice(0, places).map((p) => p.share_pct);
  const total = base.reduce((a, b) => a + b, 0);
  const shares = base.map((s) => Math.floor((s / total) * 100));
  shares[0] += 100 - shares.reduce((a, b) => a + b, 0);
  return shares.map((sharePct, i) => ({ playerId: rankedPlayerIds[i], rank: i + 1, sharePct }));
}

/**
 * Deterministic hash over the public, outcome-relevant core of the state. Clients echo it back
 * so desyncs are detectable; it contains no secrets (the RNG seed is excluded).
 */
export function computeStateHash(state: TycoonState): string {
  const core = {
    v: state.version,
    r: state.round,
    s: state.status,
    tp: state.turnPhase,
    cp: state.currentPlayerId,
    p: state.players.map((p) => [
      p.id,
      p.tileIndex,
      p.cash,
      p.prison?.prisonId ?? null,
      p.skipTurns,
      p.isBankrupt,
      p.pendingDebt?.amount ?? 0,
    ]),
    pr: Object.entries(state.properties)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, p]) => [id, p.ownerId, p.level, p.utilities.length, p.mortgaged]),
    t: state.traffic.map((z) => [z.zoneId, z.untilRound]),
    ev: state.activeEvent?.instanceId ?? null,
    pa: state.pause.status,
    b: state.bank,
  };
  return `ptt_${createHash("sha256").update(JSON.stringify(core)).digest("hex").slice(0, 16)}`;
}
