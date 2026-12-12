/**
 * Clean-room Glicko-2 competitive rating system (MIT / TRC original).
 * Handles head-to-head and multiplayer (2P/3P/4P+) pairwise normalized updates
 * plus anti-boosting repeat-opponent weight decay.
 */

export const RATING_ALGORITHM_VERSION = "trc_glicko2_v1";

export const DEFAULT_GLICKO_RATING = 1500;
export const DEFAULT_GLICKO_RD = 350;
export const DEFAULT_GLICKO_VOLATILITY = 0.06;
export const GLICKO2_TAU = 0.5;
const GLICKO2_SCALE = 173.7178;

export interface PlayerRatingSnapshot {
  rating: number;
  rd: number;
  volatility: number;
}

export interface Glicko2OpponentObservation {
  opponentRating: number;
  opponentRd: number;
  /** 1 = win, 0.5 = tie, 0 = loss */
  score: number;
  /** Pairwise scaling factor (e.g. 1 / (N - 1) * antiBoostWeight). */
  weight?: number;
}

function g(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
}

function E(mu: number, muJ: number, phiJ: number): number {
  return 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)));
}

/**
 * Repeat-opponent weight decay to defeat match-farming / boosting between two
 * accounts within a rolling 24-hour window.
 */
export function computeAntiBoostWeight(
  recentPairMatchesInWindow: number,
  fullWeightCap = 2,
): number {
  const safeCap = Math.max(1, Math.min(20, Math.round(fullWeightCap)));
  if (recentPairMatchesInWindow <= safeCap) return 1.0;
  const over = recentPairMatchesInWindow - safeCap;
  if (over === 1) return 0.75;
  if (over === 2) return 0.4;
  if (over === 3) return 0.15;
  return 0;
}

export function updateGlicko2Rating(
  player: PlayerRatingSnapshot,
  observations: ReadonlyArray<Glicko2OpponentObservation>,
): PlayerRatingSnapshot {
  const mu = (player.rating - DEFAULT_GLICKO_RATING) / GLICKO2_SCALE;
  const phi = Math.max(1e-4, player.rd / GLICKO2_SCALE);
  const sigma = Math.max(1e-4, player.volatility);

  const activeObs = observations.filter(
    (o) => (o.weight ?? 1) > 0 && Number.isFinite(o.score),
  );

  if (activeObs.length === 0) {
    // Inactive / zero-weight match does not arbitrarily inflate rating
    return {
      rating: Number(player.rating.toFixed(3)),
      rd: Number(Math.min(DEFAULT_GLICKO_RD, Math.sqrt(phi * phi + sigma * sigma) * GLICKO2_SCALE).toFixed(3)),
      volatility: Number(sigma.toFixed(6)),
    };
  }

  let vInv = 0;
  let deltaSum = 0;

  for (const obs of activeObs) {
    const w = Math.max(0, Math.min(1, obs.weight ?? 1));
    const muJ = (obs.opponentRating - DEFAULT_GLICKO_RATING) / GLICKO2_SCALE;
    const phiJ = Math.max(1e-4, obs.opponentRd / GLICKO2_SCALE);
    const gPhiJ = g(phiJ);
    const eVal = E(mu, muJ, phiJ);

    vInv += w * gPhiJ * gPhiJ * eVal * (1 - eVal);
    deltaSum += w * gPhiJ * (obs.score - eVal);
  }

  if (vInv <= 1e-12) {
    return { ...player };
  }

  const v = 1 / vInv;
  const delta = v * deltaSum;

  // Iterative volatility update (Illinois method)
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    const phi2 = phi * phi;
    const d2 = delta * delta;
    const num1 = ex * (d2 - phi2 - v - ex);
    const den1 = 2 * Math.pow(phi2 + v + ex, 2);
    return num1 / den1 - (x - a) / (GLICKO2_TAU * GLICKO2_TAU);
  };

  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * GLICKO2_TAU) < 0 && k < 50) {
      k += 1;
    }
    B = a - k * GLICKO2_TAU;
  }

  let fA = f(A);
  let fB = f(B);
  for (let iter = 0; iter < 50 && Math.abs(B - A) > 1e-6; iter += 1) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }
    B = C;
    fB = fC;
  }

  const newSigma = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * deltaSum;

  const finalRating = Math.max(100, Math.min(3500, DEFAULT_GLICKO_RATING + GLICKO2_SCALE * newMu));
  const finalRd = Math.max(30, Math.min(DEFAULT_GLICKO_RD, GLICKO2_SCALE * newPhi));

  return {
    rating: Number(finalRating.toFixed(3)),
    rd: Number(finalRd.toFixed(3)),
    volatility: Number(newSigma.toFixed(6)),
  };
}

export interface MultiplayerStandingInput {
  userId: string;
  /** Lower placement is better (1 = 1st place; ties share placement). */
  placement: number;
  snapshot: PlayerRatingSnapshot;
}

export function computeMultiplayerPairwiseUpdates(input: {
  standings: ReadonlyArray<MultiplayerStandingInput>;
  pairRecentCounts?: ReadonlyMap<string, number>;
  fullWeightCap?: number;
}): Map<string, { next: PlayerRatingSnapshot; appliedWeight: number }> {
  const result = new Map<string, { next: PlayerRatingSnapshot; appliedWeight: number }>();
  const n = input.standings.length;
  if (n < 2) {
    for (const s of input.standings) {
      result.set(s.userId, { next: s.snapshot, appliedWeight: 0 });
    }
    return result;
  }

  const baseScale = 1 / (n - 1);

  for (const player of input.standings) {
    const observations: Glicko2OpponentObservation[] = [];
    let weightAccum = 0;

    for (const opp of input.standings) {
      if (opp.userId === player.userId) continue;
      const key =
        player.userId < opp.userId
          ? `${player.userId}|${opp.userId}`
          : `${opp.userId}|${player.userId}`;
      const recentCount = input.pairRecentCounts?.get(key) ?? 0;
      const antiBoost = computeAntiBoostWeight(recentCount, input.fullWeightCap);
      const weight = baseScale * antiBoost;
      weightAccum += weight;

      const score =
        player.placement < opp.placement
          ? 1
          : player.placement > opp.placement
            ? 0
            : 0.5;

      observations.push({
        opponentRating: opp.snapshot.rating,
        opponentRd: opp.snapshot.rd,
        score,
        weight,
      });
    }

    const avgWeight = Number((weightAccum / (n - 1)).toFixed(4));
    result.set(player.userId, {
      next: updateGlicko2Rating(player.snapshot, observations),
      appliedWeight: avgWeight,
    });
  }

  return result;
}
