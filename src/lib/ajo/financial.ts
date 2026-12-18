/**
 * TRC AJO / ISUSU — Pure Financial Calculation, CSV Safety & Double-Entry Verification Engine
 *
 * Uses integer TRC Coin math with zero invented fiat/NGN conversion rates.
 */

import {
  AjoLedgerTransaction,
  DoubleEntryLeg,
  FlexStatus,
  PayoutShareAllocation,
  PayoutSharingAgreement,
  RescueSeatOption,
} from "./types";

export const TRC_SERVICE_FEE_RATE = 0.03; // 3% of each gross payout pool
export const TRC_SERVICE_FEE_BPS = 300; // 300 bps

export interface PoolCalculation {
  contributionAmountCoins: number;
  participantCount: number;
  grossPoolCoins: number;
  serviceFeeRate: number;
  serviceFeeCoins: number;
  netPayoutCoins: number;
}

/**
 * Computes gross pool, exact 3% TRC service fee, and distributable net payout.
 * Example: 10 members * 10,000 = 100,000 gross -> 3,000 fee -> 97,000 net.
 */
export function calculatePoolBreakdown(
  contributionAmountCoins: number,
  participantCount: number
): PoolCalculation {
  if (!Number.isFinite(contributionAmountCoins) || contributionAmountCoins <= 0) {
    throw new Error("Contribution amount must be a positive number of TRC Coin.");
  }
  if (!Number.isInteger(participantCount) || participantCount < 2 || participantCount > 100) {
    throw new Error("Participant count must be a whole number between 2 and 100.");
  }

  const grossPoolCoins = Math.round(contributionAmountCoins * participantCount * 10000) / 10000;
  const serviceFeeCoins = Math.round(grossPoolCoins * TRC_SERVICE_FEE_BPS) / 10000;
  const netPayoutCoins = Math.round((grossPoolCoins - serviceFeeCoins) * 10000) / 10000;

  return {
    contributionAmountCoins,
    participantCount,
    grossPoolCoins,
    serviceFeeRate: TRC_SERVICE_FEE_RATE,
    serviceFeeCoins,
    netPayoutCoins,
  };
}

/**
 * Validates and calculates payout share allocations for a given period slot
 * honoring accepted Ajo Flex partial and reciprocal agreements.
 * Never allows total distributed coins to exceed netDistributableCoins.
 */
export function calculateFlexPayoutAllocations(
  primaryRecipientUserId: string,
  periodIndex: number,
  netDistributableCoins: number,
  acceptedAgreements: PayoutSharingAgreement[]
): PayoutShareAllocation[] {
  if (!Number.isFinite(netDistributableCoins) || netDistributableCoins <= 0) {
    throw new Error("Net distributable payout must be positive.");
  }

  const sharesByUser = new Map<string, { percentage: number; agreementId?: string }>();
  let cededPercentage = 0;

  for (const ag of acceptedAgreements) {
    if (ag.status !== FlexStatus.ACCEPTED && ag.status !== FlexStatus.SETTLED) continue;

    if (ag.targetPeriodIndex === periodIndex && ag.targetUserId === primaryRecipientUserId) {
      if (ag.requestedPercentOfTarget <= 0 || ag.requestedPercentOfTarget >= 100) {
        throw new Error("Invalid requested Flex share percentage.");
      }
      cededPercentage += ag.requestedPercentOfTarget;
      const existing = sharesByUser.get(ag.requesterUserId);
      sharesByUser.set(ag.requesterUserId, {
        percentage: (existing?.percentage ?? 0) + ag.requestedPercentOfTarget,
        agreementId: ag.id,
      });
    }

    if (
      ag.agreementType === "RECIPROCAL" &&
      ag.requesterPeriodIndex === periodIndex &&
      ag.requesterUserId === primaryRecipientUserId &&
      ag.reciprocalPercentOfRequester > 0
    ) {
      if (ag.reciprocalPercentOfRequester >= 100) {
        throw new Error("Invalid reciprocal Flex share percentage.");
      }
      cededPercentage += ag.reciprocalPercentOfRequester;
      const existing = sharesByUser.get(ag.targetUserId);
      sharesByUser.set(ag.targetUserId, {
        percentage: (existing?.percentage ?? 0) + ag.reciprocalPercentOfRequester,
        agreementId: ag.id,
      });
    }
  }

  if (cededPercentage >= 100) {
    throw new Error(
      `Total ceded Flex share (${cededPercentage}%) would exceed or exhaust available net payout pool.`
    );
  }

  const primaryPercentage = 100 - cededPercentage;
  const allocations: PayoutShareAllocation[] = [];
  let allocatedCoins = 0;

  for (const [userId, info] of sharesByUser.entries()) {
    const coins = Math.floor((netDistributableCoins * info.percentage) / 100);
    allocatedCoins += coins;
    allocations.push({
      recipientUserId: userId,
      percentage: info.percentage,
      amountCoins: coins,
      sourceAgreementId: info.agreementId,
    });
  }

  const primaryCoins = Math.round((netDistributableCoins - allocatedCoins) * 10000) / 10000;
  allocations.unshift({
    recipientUserId: primaryRecipientUserId,
    percentage: primaryPercentage,
    amountCoins: primaryCoins,
  });

  const totalPct = allocations.reduce((sum, a) => sum + a.percentage, 0);
  const totalCoins = Math.round(allocations.reduce((sum, a) => sum + a.amountCoins, 0) * 10000) / 10000;
  if (Math.abs(totalPct - 100) > 0.001 || Math.abs(totalCoins - netDistributableCoins) > 0.01) {
    throw new Error("Payout allocation invariant violation: totals do not match net pool.");
  }

  return allocations;
}

/**
 * Generates transparent Rescue Seat buyout alternatives without erasing future obligations.
 */
export function calculateRescueSeatOptions(params: {
  paidContributionsCoins: number;
  remainingContributionsCoins: number;
  futureGrossPayoutCoins: number;
  futureNetPayoutCoins: number;
}): RescueSeatOption[] {
  const {
    paidContributionsCoins,
    remainingContributionsCoins,
    futureGrossPayoutCoins,
    futureNetPayoutCoins,
  } = params;

  if (paidContributionsCoins < 0 || remainingContributionsCoins <= 0) {
    throw new Error("Rescue Seat requires positive remaining obligations.");
  }
  if (futureGrossPayoutCoins <= 0 || futureNetPayoutCoins <= 0) {
    throw new Error("Future payout entitlement must be positive.");
  }

  const faceValueSettlement = paidContributionsCoins;
  const feeAdjustedSettlement = Math.max(
    0,
    Math.round(paidContributionsCoins * (1 - TRC_SERVICE_FEE_RATE))
  );
  const incentiveDiscountSettlement = Math.max(0, Math.round(paidContributionsCoins * 0.95));

  const buildOption = (
    id: string,
    label: string,
    settlement: number,
    description: string
  ): RescueSeatOption => {
    const incomingTotalCost = settlement + remainingContributionsCoins;
    return {
      id,
      label,
      settlementToOutgoingCoins: settlement,
      incomingRemainingContributionsCoins: remainingContributionsCoins,
      incomingTotalCostCoins: incomingTotalCost,
      incomingExpectedNetPayoutCoins: futureNetPayoutCoins,
      incomingNetGainOrDeltaCoins: futureNetPayoutCoins - incomingTotalCost,
      outgoingNetRecoveryCoins: settlement,
      description,
    };
  };

  return [
    buildOption(
      "face_value",
      "Full Face-Value Reimbursement",
      faceValueSettlement,
      "Incoming member pays 100% of past contributions directly to the exiting member and assumes all remaining cycles."
    ),
    buildOption(
      "fee_adjusted",
      "Net-Adjusted Buyout (Recommended)",
      feeAdjustedSettlement,
      "Accounts for the 3% TRC Ajo service fee share on paid periods so the incoming member enters at exact par value."
    ),
    buildOption(
      "liquidity_discount",
      "Quick-Exit Liquidity Discount (5%)",
      incentiveDiscountSettlement,
      "Includes a small 5% liquidity incentive for an incoming member willing to step in immediately."
    ),
  ];
}

/**
 * Validates that every double-entry ledger transaction balances debits and credits.
 */
export function assertTransactionBalanced(entries: DoubleEntryLeg[]): {
  debits: number;
  credits: number;
} {
  let debits = 0;
  let credits = 0;
  for (const leg of entries) {
    if (!Number.isFinite(leg.amountCoins) || leg.amountCoins <= 0) {
      throw new Error(`Invalid ledger leg amount: ${leg.amountCoins}`);
    }
    if (leg.direction === "DEBIT") {
      debits += leg.amountCoins;
    } else {
      credits += leg.amountCoins;
    }
  }
  const roundedDebits = Math.round(debits * 10000) / 10000;
  const roundedCredits = Math.round(credits * 10000) / 10000;
  if (roundedDebits !== roundedCredits) {
    throw new Error(
      `Double-entry imbalance: debits (${roundedDebits}) !== credits (${roundedCredits}).`
    );
  }
  return { debits: roundedDebits, credits: roundedCredits };
}

/**
 * Computes global reconciliation sums across recorded Ajo ledger transactions.
 */
export function reconcileLedger(transactions: AjoLedgerTransaction[]): {
  totalDebitsCoins: number;
  totalCreditsCoins: number;
  isBalanced: boolean;
  discrepancyCoins: number;
  totalTrcFeeCollectedCoins: number;
} {
  let totalDebitsCoins = 0;
  let totalCreditsCoins = 0;
  let totalTrcFeeCollectedCoins = 0;

  for (const tx of transactions) {
    for (const leg of tx.entries) {
      if (leg.direction === "DEBIT") {
        totalDebitsCoins += leg.amountCoins;
      } else {
        totalCreditsCoins += leg.amountCoins;
        if (leg.accountType === "TRC_FEE_REVENUE") {
          totalTrcFeeCollectedCoins += leg.amountCoins;
        }
      }
    }
  }

  const discrepancyCoins =
    Math.round((totalDebitsCoins - totalCreditsCoins) * 10000) / 10000;

  return {
    totalDebitsCoins: Math.round(totalDebitsCoins * 10000) / 10000,
    totalCreditsCoins: Math.round(totalCreditsCoins * 10000) / 10000,
    isBalanced: Math.abs(discrepancyCoins) < 0.0001,
    discrepancyCoins,
    totalTrcFeeCollectedCoins: Math.round(totalTrcFeeCollectedCoins * 10000) / 10000,
  };
}

/**
 * CSV Formula-Injection (DDE) Sanitizer: prefixes values starting with =, +, -, @, \t, or \r
 * with an apostrophe so spreadsheets never execute cell formulas.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
