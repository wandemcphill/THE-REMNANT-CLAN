import type {
  EntryPaymentPreview,
  PrizeDistribution,
  PrizeSplitPreset,
  PrizeSplitTier,
  TournamentEntryType,
} from './types';

/**
 * Operator-controlled platform commission rate.
 * Organizers CANNOT edit this percentage, cannot take a custom cut,
 * and cannot withdraw prize funds.
 */
export const PLATFORM_COMMISSION_PERCENT = 10;

export const MIN_COIN_ENTRY_FEE = 50;
export const MAX_COIN_ENTRY_FEE = 10000;

export const DEMO_ENTRY_DISCLAIMER =
  'DEMO PREVIEW ONLY — Simulated TRC Coins. Real paid entry, wallet deductions, and payouts are inactive until TRC backend activation.';

export function getPresetPrizeTiers(preset: PrizeSplitPreset): PrizeSplitTier[] {
  switch (preset) {
    case 'WINNER_TAKES_ALL':
      return [{ rank: 1, label: '1st Place (Champion)', percentage: 100 }];
    case 'TOP_2':
      return [
        { rank: 1, label: '1st Place (Champion)', percentage: 70 },
        { rank: 2, label: '2nd Place (Runner-Up)', percentage: 30 },
      ];
    case 'TOP_3':
      return [
        { rank: 1, label: '1st Place (Champion)', percentage: 60 },
        { rank: 2, label: '2nd Place (Runner-Up)', percentage: 25 },
        { rank: 3, label: '3rd Place', percentage: 15 },
      ];
    case 'CUSTOM':
      return [
        { rank: 1, label: '1st Place (Champion)', percentage: 50 },
        { rank: 2, label: '2nd Place (Runner-Up)', percentage: 30 },
        { rank: 3, label: '3rd Place', percentage: 20 },
      ];
  }
}

export function validatePrizeDistribution(
  distribution: PrizeDistribution
): { valid: boolean; totalPercent: number; error: string | null } {
  if (!Array.isArray(distribution.tiers) || distribution.tiers.length === 0) {
    return {
      valid: false,
      totalPercent: 0,
      error: 'At least one prize rank must be configured.',
    };
  }

  let total = 0;
  for (const tier of distribution.tiers) {
    if (!Number.isFinite(tier.percentage) || tier.percentage < 0) {
      return {
        valid: false,
        totalPercent: total,
        error: `Prize share for ${tier.label} must be 0% or higher.`,
      };
    }
    total += tier.percentage;
  }

  const rounded = Math.round(total * 100) / 100;
  if (Math.abs(rounded - 100) > 0.001) {
    return {
      valid: false,
      totalPercent: rounded,
      error: `Prize distribution shares must total exactly 100% (currently ${rounded}%).`,
    };
  }

  const positiveRanks = distribution.tiers.filter((t) => t.percentage > 0);
  if (positiveRanks.length === 0) {
    return {
      valid: false,
      totalPercent: rounded,
      error: 'At least one placement must receive a positive share.',
    };
  }

  return { valid: true, totalPercent: 100, error: null };
}

export function calculateEntryPaymentPreview(params: {
  entryType: TournamentEntryType;
  entryFeeCoins: number;
  registeredCount: number;
  maxCapacity: number;
  prizeDistribution: PrizeDistribution;
}): EntryPaymentPreview {
  const {
    entryType,
    entryFeeCoins,
    registeredCount,
    maxCapacity,
    prizeDistribution,
  } = params;

  const safeFee =
    entryType === 'COIN_ENTRY'
      ? Math.max(0, Math.round(entryFeeCoins))
      : 0;
  const safeRegistered = Math.max(0, Math.floor(registeredCount));
  const safeMax = Math.max(safeRegistered, Math.floor(maxCapacity));

  const grossPoolCoins = safeFee * safeRegistered;
  const projectedFullGrossCoins = safeFee * safeMax;

  const platformCommissionCoins = Math.round(
    (grossPoolCoins * PLATFORM_COMMISSION_PERCENT) / 100
  );
  const netPrizePoolCoins = Math.max(0, grossPoolCoins - platformCommissionCoins);

  const projectedFullCommission = Math.round(
    (projectedFullGrossCoins * PLATFORM_COMMISSION_PERCENT) / 100
  );
  const projectedFullNetCoins = Math.max(
    0,
    projectedFullGrossCoins - projectedFullCommission
  );

  // Allocate net prize pool using exact integer rounding; assign remainder to 1st place
  const tiers = prizeDistribution.tiers.filter((t) => t.percentage > 0);
  let allocated = 0;
  const payoutsByRank = tiers.map((tier) => {
    const coins = Math.floor((netPrizePoolCoins * tier.percentage) / 100);
    allocated += coins;
    return {
      rank: tier.rank,
      label: tier.label,
      percentage: tier.percentage,
      estimatedCoins: coins,
    };
  });

  if (payoutsByRank.length > 0 && netPrizePoolCoins > allocated) {
    payoutsByRank[0].estimatedCoins += netPrizePoolCoins - allocated;
  }

  return {
    entryType,
    entryFeeCoins: safeFee,
    grossPoolCoins,
    projectedFullGrossCoins,
    platformCommissionPercent: PLATFORM_COMMISSION_PERCENT,
    platformCommissionCoins,
    netPrizePoolCoins,
    projectedFullNetCoins,
    payoutsByRank,
    isSimulatedPreview: true,
    disclaimer: DEMO_ENTRY_DISCLAIMER,
  };
}
