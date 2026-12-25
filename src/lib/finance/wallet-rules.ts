import type { TrcMemberCoinClassification } from "@/lib/finance/types";

export const DAILY_BONUS_CLAIM_AMOUNT = 20;
/** @deprecated The daily grant now uses a separate restricted classification. */
export const DAILY_PROMOTIONAL_CLAIM_AMOUNT = DAILY_BONUS_CLAIM_AMOUNT;

export function canGiftFrom(classification: TrcMemberCoinClassification): boolean {
  return classification === "ordinary";
}

export function canUseForEligibleGame(classification: TrcMemberCoinClassification): boolean {
  return classification === "ordinary" || classification === "referral" || classification === "daily_bonus";
}

export function canUseForAjo(classification: TrcMemberCoinClassification): boolean {
  return classification === "ordinary";
}

export function canSellToTrader(classification: TrcMemberCoinClassification): boolean {
  return classification === "withdrawable_prize";
}

export function canEnterRaffle(classification: TrcMemberCoinClassification): boolean {
  return classification === "ordinary" || classification === "promotional";
}

export function canConvertPrizeToOrdinary(
  from: TrcMemberCoinClassification,
  to: TrcMemberCoinClassification
): boolean {
  return from === "withdrawable_prize" && to === "ordinary";
}

/** Gift split calculator using integer bps to avoid float drift. */
export function computeGiftSplit(
  gross: number,
  platformBps: number,
  hostBps: number,
  beneficiaryBps: number
): { platform: number; host: number; beneficiary: number } {
  if (platformBps + hostBps + beneficiaryBps !== 10000) {
    throw new Error("gift split bps must sum to 10000");
  }
  const platform = Math.round((gross * platformBps) / 10000 * 10000) / 10000;
  const host = Math.round((gross * hostBps) / 10000 * 10000) / 10000;
  const beneficiary = Math.round((gross - platform - host) * 10000) / 10000;
  return { platform, host, beneficiary };
}

export const STANDARD_GIFT_SPLIT = {
  platformBps: 3000,
  hostBps: 0,
  beneficiaryBps: 7000,
} as const;

export const HOSTED_GIFT_SPLIT = {
  platformBps: 3000,
  hostBps: 3000,
  beneficiaryBps: 4000,
} as const;
