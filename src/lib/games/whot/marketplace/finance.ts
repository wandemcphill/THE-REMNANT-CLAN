/**
 * TRC Coin Buy-In, Mandatory 10% House Commission, Prize-Sharing Formula Designer,
 * and Typed Authoritative TRC Wallet Integration Contract (with local demo sandbox).
 *
 * All calculations use exact integer coin units and deterministic remainder allocation.
 */

export const MANDATORY_HOUSE_COMMISSION_BPS = 1000; // Fixed 10.00% (1000 basis points)
export const MANDATORY_HOUSE_COMMISSION_PERCENT = 10;

export type PrizeFormulaPresetId =
  | 'winner_takes_all'
  | 'top_two_80_20'
  | 'top_three_70_20_10'
  | 'custom';

export interface PrizeDistributionFormula {
  presetId: PrizeFormulaPresetId;
  firstPlacePercent: number;
  secondPlaceEnabled: boolean;
  secondPlacePercent: number;
  thirdPlaceEnabled: boolean;
  thirdPlacePercent: number;
}

export interface PrizePoolBreakdown {
  isPaid: boolean;
  buyInPerPlayer: number;
  participantCount: number;
  grossPool: number;
  houseCommissionPercent: number;
  houseCommissionAmount: number;
  netPrizePool: number;
  payouts: {
    first: number;
    second: number;
    third: number;
  };
  totalDistributed: number;
  formula: PrizeDistributionFormula;
}

export interface FormulaValidationResult {
  valid: boolean;
  totalPercent: number;
  errors: string[];
}

export const PRIZE_PRESETS: Readonly<Record<Exclude<PrizeFormulaPresetId, 'custom'>, PrizeDistributionFormula>> = {
  winner_takes_all: {
    presetId: 'winner_takes_all',
    firstPlacePercent: 100,
    secondPlaceEnabled: false,
    secondPlacePercent: 0,
    thirdPlaceEnabled: false,
    thirdPlacePercent: 0,
  },
  top_two_80_20: {
    presetId: 'top_two_80_20',
    firstPlacePercent: 80,
    secondPlaceEnabled: true,
    secondPlacePercent: 20,
    thirdPlaceEnabled: false,
    thirdPlacePercent: 0,
  },
  top_three_70_20_10: {
    presetId: 'top_three_70_20_10',
    firstPlacePercent: 70,
    secondPlaceEnabled: true,
    secondPlacePercent: 20,
    thirdPlaceEnabled: true,
    thirdPlacePercent: 10,
  },
};

export function validatePrizeFormula(
  formula: PrizeDistributionFormula,
  participantCount = 2
): FormulaValidationResult {
  const errors: string[] = [];

  const p1 = formula.firstPlacePercent;
  const p2 = formula.secondPlaceEnabled ? formula.secondPlacePercent : 0;
  const p3 = formula.thirdPlaceEnabled ? formula.thirdPlacePercent : 0;

  if (!Number.isInteger(p1) || p1 <= 0 || p1 > 100) {
    errors.push('First place percentage must be an integer between 1% and 100%.');
  }
  if (formula.secondPlaceEnabled) {
    if (!Number.isInteger(p2) || p2 <= 0 || p2 > 99) {
      errors.push('Second place percentage must be an integer between 1% and 99% when enabled.');
    }
    if (participantCount < 2) {
      errors.push('Second place payout requires at least 2 participants.');
    }
  } else if (formula.secondPlacePercent !== 0) {
    errors.push('Disabled second place position must have 0% share.');
  }

  if (formula.thirdPlaceEnabled) {
    if (!formula.secondPlaceEnabled) {
      errors.push('Second place must be enabled before enabling third place rewards.');
    }
    if (!Number.isInteger(p3) || p3 <= 0 || p3 > 98) {
      errors.push('Third place percentage must be an integer between 1% and 98% when enabled.');
    }
    if (participantCount < 3) {
      errors.push('Third place payout requires at least 3 participants.');
    }
  } else if (formula.thirdPlacePercent !== 0) {
    errors.push('Disabled third place position must have 0% share.');
  }

  if (formula.secondPlaceEnabled && p2 > p1) {
    errors.push('Second place share cannot exceed first place share.');
  }
  if (formula.thirdPlaceEnabled && p3 > p2) {
    errors.push('Third place share cannot exceed second place share.');
  }

  const totalPercent = p1 + p2 + p3;
  if (totalPercent !== 100) {
    errors.push(`Total winner distribution must equal exactly 100% (currently ${totalPercent}%).`);
  }

  return {
    valid: errors.length === 0,
    totalPercent,
    errors,
  };
}

/**
 * Deterministic integer-coin prize calculation with fixed 10% house commission
 * and deterministic largest-remainder allocation (first-place tie-break) so
 * payouts ALWAYS sum exactly to netPrizePool and never exceed it.
 */
export function calculatePrizePool(params: {
  buyInPerPlayer: number;
  participantCount: number;
  formula: PrizeDistributionFormula;
}): PrizePoolBreakdown {
  const buyIn = Math.max(0, Math.floor(params.buyInPerPlayer));
  const count = Math.max(0, Math.floor(params.participantCount));
  const isPaid = buyIn > 0;
  const formulaValidation = validatePrizeFormula(params.formula, Math.max(count, 2));
  if (!formulaValidation.valid) {
    throw new Error(`Invalid prize distribution formula: ${formulaValidation.errors.join(' ')}`);
  }

  if (!isPaid || count === 0) {
    return {
      isPaid: false,
      buyInPerPlayer: 0,
      participantCount: count,
      grossPool: 0,
      houseCommissionPercent: 0,
      houseCommissionAmount: 0,
      netPrizePool: 0,
      payouts: { first: 0, second: 0, third: 0 },
      totalDistributed: 0,
      formula: params.formula,
    };
  }

  const rate = MANDATORY_HOUSE_COMMISSION_PERCENT; // fixed: no caller, room creator or admin can change it
  const grossPool = buyIn * count;
  // Exact floor for house commission in integer coin units
  const houseCommissionAmount = Math.floor((grossPool * rate) / 100);
  const netPrizePool = grossPool - houseCommissionAmount;

  const shares: { key: 'first' | 'second' | 'third'; pct: number; priority: number }[] = [
    { key: 'first', pct: params.formula.firstPlacePercent, priority: 3 },
    {
      key: 'second',
      pct: params.formula.secondPlaceEnabled ? params.formula.secondPlacePercent : 0,
      priority: 2,
    },
    {
      key: 'third',
      pct: params.formula.thirdPlaceEnabled ? params.formula.thirdPlacePercent : 0,
      priority: 1,
    },
  ];

  // Deterministic largest-remainder method
  const raw = shares.map((s) => {
    const exactNum = netPrizePool * s.pct;
    const floored = Math.floor(exactNum / 100);
    const remainder = exactNum % 100;
    return { ...s, floored, remainder };
  });

  let allocated = raw.reduce((acc, r) => acc + r.floored, 0);
  let leftover = netPrizePool - allocated;

  const eligibleForRemainder = raw
    .filter((r) => r.pct > 0)
    .sort((a, b) => (b.remainder !== a.remainder ? b.remainder - a.remainder : b.priority - a.priority));

  let cursor = 0;
  while (leftover > 0 && eligibleForRemainder.length > 0) {
    eligibleForRemainder[cursor % eligibleForRemainder.length].floored += 1;
    leftover -= 1;
    cursor += 1;
  }

  const payouts = {
    first: raw.find((r) => r.key === 'first')!.floored,
    second: raw.find((r) => r.key === 'second')!.floored,
    third: raw.find((r) => r.key === 'third')!.floored,
  };
  const totalDistributed = payouts.first + payouts.second + payouts.third;

  return {
    isPaid: true,
    buyInPerPlayer: buyIn,
    participantCount: count,
    grossPool,
    houseCommissionPercent: rate,
    houseCommissionAmount,
    netPrizePool,
    payouts,
    totalDistributed,
    formula: params.formula,
  };
}
