/**
 * Canonical raffle pool math for combined ticket + sponsorship gross.
 * fee = round(gross × bps / 10000, 4); prize = gross − fee.
 * Incremental postings use fee_delta = new_fee − prior_fee so cumulative fee
 * equals fee(gross), not the sum of independently rounded slice fees.
 */

export function raffleFeeOnGross(
  gross: number | string,
  feeBps: number,
  scale = 4
): number {
  const g = Number(gross);
  if (!Number.isFinite(g) || g < 0) {
    throw new Error("gross must be a non-negative number");
  }
  if (!Number.isFinite(feeBps) || feeBps < 0 || feeBps > 5000) {
    throw new Error("fee bps out of allowed range");
  }
  const factor = 10 ** scale;
  return Math.round((g * feeBps) / 10000 * factor) / factor;
}

export function raffleNetPrize(gross: number | string, feeBps: number): number {
  const g = Number(gross);
  return Number((g - raffleFeeOnGross(g, feeBps)).toFixed(4));
}

export function raffleIncrementalAllocation(input: {
  priorGross: number;
  contribution: number;
  priorFeePosted: number;
  feeBps: number;
}): {
  newGross: number;
  targetFee: number;
  feeDelta: number;
  prizeDelta: number;
  newPrizePool: number;
} {
  const contribution = Number(input.contribution);
  if (!Number.isFinite(contribution) || contribution <= 0) {
    throw new Error("contribution must be positive");
  }
  const newGross = Number((input.priorGross + contribution).toFixed(4));
  const targetFee = raffleFeeOnGross(newGross, input.feeBps);
  const feeDelta = Number((targetFee - input.priorFeePosted).toFixed(4));
  const prizeDelta = Number((contribution - feeDelta).toFixed(4));
  const newPrizePool = Number(
    (input.priorGross - input.priorFeePosted + prizeDelta).toFixed(4)
  );
  // newPrizePool = newGross - targetFee
  const check = Number((newGross - targetFee).toFixed(4));
  if (check !== newPrizePool) {
    // Prefer identity against target fee
    return {
      newGross,
      targetFee,
      feeDelta,
      prizeDelta,
      newPrizePool: check,
    };
  }
  return { newGross, targetFee, feeDelta, prizeDelta, newPrizePool };
}

/** Spec example: 100_000 tickets + 100_000 sponsorship at 10% → fee 20_000, net 180_000 */
export const RAFFLE_POOL_SPEC_EXAMPLE = {
  ticketProceeds: 100_000,
  sponsorship: 100_000,
  feeBps: 1000,
  expectedGross: 200_000,
  expectedFee: 20_000,
  expectedNet: 180_000,
} as const;
