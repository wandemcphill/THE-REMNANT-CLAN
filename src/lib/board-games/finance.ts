/**
 * Integer TRC Coin prize math for Scrabble and Checkers.
 * Commission basis points come from the game's settings row (default 1,000 = 10%).
 * This does not mint coins and does not use Whot's fixed commission constant.
 */

export type PrizePresetId = "winner_takes_all" | "top_two_80_20" | "top_three_70_20_10" | "custom";

export interface PrizeFormula {
  presetId: PrizePresetId;
  firstPlacePercent: number;
  secondPlaceEnabled: boolean;
  secondPlacePercent: number;
  thirdPlaceEnabled: boolean;
  thirdPlacePercent: number;
}

export interface PrizePool {
  isPaid: boolean;
  buyInPerPlayer: number;
  participantCount: number;
  grossPool: number;
  commissionBps: number;
  houseCommissionAmount: number;
  netPrizePool: number;
  payouts: { first: number; second: number; third: number };
  totalDistributed: number;
  formula: PrizeFormula;
}

export const WINNER_TAKES_ALL: PrizeFormula = {
  presetId: "winner_takes_all",
  firstPlacePercent: 100,
  secondPlaceEnabled: false,
  secondPlacePercent: 0,
  thirdPlaceEnabled: false,
  thirdPlacePercent: 0,
};

export const TOP_TWO_80_20: PrizeFormula = {
  presetId: "top_two_80_20",
  firstPlacePercent: 80,
  secondPlaceEnabled: true,
  secondPlacePercent: 20,
  thirdPlaceEnabled: false,
  thirdPlacePercent: 0,
};

export function validatePrizeFormula(formula: PrizeFormula, participantCount = 2): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const p1 = formula.firstPlacePercent;
  const p2 = formula.secondPlaceEnabled ? formula.secondPlacePercent : 0;
  const p3 = formula.thirdPlaceEnabled ? formula.thirdPlacePercent : 0;
  if (!Number.isInteger(p1) || p1 <= 0 || p1 > 100) errors.push("First place must be an integer from 1 to 100.");
  if (formula.secondPlaceEnabled) {
    if (!Number.isInteger(p2) || p2 <= 0 || p2 > 99) errors.push("Second place must be an integer from 1 to 99.");
    if (participantCount < 2) errors.push("Second place needs at least 2 players.");
  } else if (formula.secondPlacePercent !== 0) errors.push("Disabled second place must be 0%.");
  if (formula.thirdPlaceEnabled) {
    if (!formula.secondPlaceEnabled) errors.push("Enable second place before third place.");
    if (!Number.isInteger(p3) || p3 <= 0 || p3 > 98) errors.push("Third place must be an integer from 1 to 98.");
    if (participantCount < 3) errors.push("Third place needs at least 3 players.");
  } else if (formula.thirdPlacePercent !== 0) errors.push("Disabled third place must be 0%.");
  if (formula.secondPlaceEnabled && p2 > p1) errors.push("Second place cannot exceed first place.");
  if (formula.thirdPlaceEnabled && p3 > p2) errors.push("Third place cannot exceed second place.");
  if (p1 + p2 + p3 !== 100) errors.push(`Shares must add up to 100% (currently ${p1 + p2 + p3}%).`);
  return { valid: errors.length === 0, errors };
}

export function calculatePrizePool(input: {
  buyInPerPlayer: number;
  participantCount: number;
  formula: PrizeFormula;
  commissionBps: number;
}): PrizePool {
  const buyIn = Math.max(0, Math.floor(input.buyInPerPlayer));
  const count = Math.max(0, Math.floor(input.participantCount));
  const bps = Math.max(0, Math.floor(input.commissionBps));
  const check = validatePrizeFormula(input.formula, Math.max(count, 2));
  if (!check.valid) throw new Error(check.errors.join(" "));
  if (buyIn === 0 || count === 0) {
    return {
      isPaid: false,
      buyInPerPlayer: 0,
      participantCount: count,
      grossPool: 0,
      commissionBps: 0,
      houseCommissionAmount: 0,
      netPrizePool: 0,
      payouts: { first: 0, second: 0, third: 0 },
      totalDistributed: 0,
      formula: input.formula,
    };
  }
  const grossPool = buyIn * count;
  const houseCommissionAmount = Math.floor((grossPool * bps) / 10_000);
  const netPrizePool = grossPool - houseCommissionAmount;
  const shares = [
    { key: "first" as const, pct: input.formula.firstPlacePercent, priority: 3 },
    { key: "second" as const, pct: input.formula.secondPlaceEnabled ? input.formula.secondPlacePercent : 0, priority: 2 },
    { key: "third" as const, pct: input.formula.thirdPlaceEnabled ? input.formula.thirdPlacePercent : 0, priority: 1 },
  ];
  const raw = shares.map((s) => {
    const exact = netPrizePool * s.pct;
    return { ...s, floored: Math.floor(exact / 100), remainder: exact % 100 };
  });
  let leftover = netPrizePool - raw.reduce((sum, row) => sum + row.floored, 0);
  const order = raw.filter((row) => row.pct > 0).sort((a, b) => (b.remainder !== a.remainder ? b.remainder - a.remainder : b.priority - a.priority));
  let cursor = 0;
  while (leftover > 0 && order.length > 0) {
    order[cursor % order.length].floored += 1;
    leftover -= 1;
    cursor += 1;
  }
  const payouts = {
    first: raw.find((row) => row.key === "first")!.floored,
    second: raw.find((row) => row.key === "second")!.floored,
    third: raw.find((row) => row.key === "third")!.floored,
  };
  return {
    isPaid: true,
    buyInPerPlayer: buyIn,
    participantCount: count,
    grossPool,
    commissionBps: bps,
    houseCommissionAmount,
    netPrizePool,
    payouts,
    totalDistributed: payouts.first + payouts.second + payouts.third,
    formula: input.formula,
  };
}

export function allocatePayouts(
  prize: PrizePool,
  ranking: ReadonlyArray<{ userId: string; position: number; forfeited?: boolean }>,
): Map<string, number> {
  const ordered = ranking.slice().sort((a, b) => a.position - b.position);
  const slots = [prize.payouts.first, prize.payouts.second, prize.payouts.third];
  const out = new Map<string, number>();
  let rolled = 0;
  ordered.forEach((player, index) => {
    const amount = slots[index] ?? 0;
    if (amount <= 0) return;
    if (index > 0 && player.forfeited) rolled += amount;
    else out.set(player.userId, (out.get(player.userId) ?? 0) + amount);
  });
  const first = ordered[0];
  if (first && rolled > 0 && !first.forfeited) out.set(first.userId, (out.get(first.userId) ?? 0) + rolled);
  return out;
}
