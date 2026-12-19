import { createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import type { PrizeDistribution } from "@/games/trc-quiz-arena/tournaments/types";

export interface QuizArenaSettingsRecord {
  id: 1;
  tournamentsEnabled: boolean;
  paidEntryEnabled: boolean;
  payoutsEnabled: boolean;
  complianceApproved: boolean;
  allowedJurisdictions: string[];
  platformFeeBps: number;
  defaultResponseDeadlineSeconds: number;
  reconnectGraceSeconds: number;
  spectatorBroadcastDelaySeconds: number;
  updatedBy: string | null;
  updatedAtIso: string;
}

export interface PaidEligibilityRecord {
  userId: string;
  ageVerifiedAtIso: string | null;
  jurisdiction: string;
  jurisdictionOk: boolean;
  kycVerifiedAtIso: string | null;
}

export interface ComplianceCheckResult {
  allowed: boolean;
  code?: string;
  reason?: string;
}

export function defaultQuizArenaSettings(): QuizArenaSettingsRecord {
  return {
    id: 1,
    tournamentsEnabled: true,
    paidEntryEnabled: false,
    payoutsEnabled: false,
    complianceApproved: false,
    allowedJurisdictions: [],
    platformFeeBps: 1000,
    defaultResponseDeadlineSeconds: 30,
    reconnectGraceSeconds: 90,
    spectatorBroadcastDelaySeconds: 0,
    updatedBy: null,
    updatedAtIso: new Date().toISOString(),
  };
}

export function readQuizArenaComplianceEnv(env: Record<string, string | undefined> = process.env) {
  const tournamentsEnabled = env.QUIZ_TOURNAMENTS_ENABLED !== "0";
  const paidEntryEnabled = env.QUIZ_TOURNAMENT_PAID_ENTRY_ENABLED === "1";
  const payoutsEnabled = env.QUIZ_TOURNAMENT_PAYOUTS_ENABLED === "1";
  const complianceApproved = env.QUIZ_TOURNAMENT_COMPLIANCE_APPROVED === "1";
  const allowedJurisdictions = (env.QUIZ_TOURNAMENT_ALLOWED_JURISDICTIONS ?? "")
    .split(",")
    .map((v) => v.trim().toUpperCase())
    .filter(Boolean);
  return {
    tournamentsEnabled,
    paidEntryEnabled,
    payoutsEnabled,
    complianceApproved,
    allowedJurisdictions,
  };
}

/**
 * Strictly fail-closed compliance evaluation before any coin-entry registration or debit.
 */
export function evaluatePaidEntryCompliance(params: {
  settings: QuizArenaSettingsRecord;
  eligibility?: PaidEligibilityRecord | null;
  jurisdiction?: string | null;
  env?: Record<string, string | undefined>;
}): ComplianceCheckResult {
  const envFlags = readQuizArenaComplianceEnv(params.env);
  if (!envFlags.tournamentsEnabled || !params.settings.tournamentsEnabled) {
    return {
      allowed: false,
      code: "TOURNAMENTS_DISABLED",
      reason: "Quiz Arena tournaments are temporarily disabled.",
    };
  }
  if (!envFlags.paidEntryEnabled || !params.settings.paidEntryEnabled) {
    return {
      allowed: false,
      code: "PAID_ENTRY_DISABLED",
      reason:
        "Coin-entry tournaments are not activated yet. Only free tournaments are live pending LSLGA & TRC compliance approval.",
    };
  }
  if (!envFlags.complianceApproved || !params.settings.complianceApproved) {
    return {
      allowed: false,
      code: "COMPLIANCE_UNAPPROVED",
      reason: "Paid tournament participation requires verified regulatory & compliance clearance.",
    };
  }

  const allowedPool =
    envFlags.allowedJurisdictions.length > 0
      ? envFlags.allowedJurisdictions
      : params.settings.allowedJurisdictions.map((j) => j.toUpperCase());

  if (allowedPool.length === 0) {
    return {
      allowed: false,
      code: "JURISDICTION_NOT_CONFIGURED",
      reason: "No approved jurisdictions are enabled for paid entry.",
    };
  }

  const elig = params.eligibility;
  if (!elig || !elig.ageVerifiedAtIso || !elig.kycVerifiedAtIso || !elig.jurisdictionOk) {
    return {
      allowed: false,
      code: "ELIGIBILITY_UNVERIFIED",
      reason: "Account age, KYC, and jurisdiction verification are required for paid tournaments.",
    };
  }

  const userJurisdiction = (params.jurisdiction ?? elig.jurisdiction).trim().toUpperCase();
  if (!userJurisdiction || !allowedPool.includes(userJurisdiction)) {
    return {
      allowed: false,
      code: "JURISDICTION_RESTRICTED",
      reason: `Paid tournament entry is unavailable in jurisdiction ${userJurisdiction || "UNKNOWN"}.`,
    };
  }

  return { allowed: true };
}

export function evaluatePayoutCompliance(params: {
  settings: QuizArenaSettingsRecord;
  env?: Record<string, string | undefined>;
}): ComplianceCheckResult {
  const envFlags = readQuizArenaComplianceEnv(params.env);
  if (!envFlags.paidEntryEnabled || !params.settings.paidEntryEnabled) {
    return { allowed: false, code: "PAID_ENTRY_DISABLED", reason: "Paid tournaments are disabled." };
  }
  if (!envFlags.payoutsEnabled || !params.settings.payoutsEnabled) {
    return { allowed: false, code: "PAYOUTS_DISABLED", reason: "Paid tournament payouts are disabled." };
  }
  if (!envFlags.complianceApproved || !params.settings.complianceApproved) {
    return { allowed: false, code: "COMPLIANCE_UNAPPROVED", reason: "Compliance gate has not approved live payouts." };
  }
  return { allowed: true };
}

// ---------------------------------------------------------------------------
// Cryptographic 6-digit Room Codes, Public Slugs, & Spectator Tokens
// ---------------------------------------------------------------------------

function getPepper(env: Record<string, string | undefined> = process.env): string {
  return (
    env.QUIZ_TOURNAMENT_ROOM_CODE_PEPPER?.trim() ||
    env.SUPABASE_SERVICE_ROLE_KEY?.slice(0, 32) ||
    "trc-quiz-arena-dev-pepper"
  );
}

export function isValidSixDigitCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

/** CSPRNG 6-digit string preserving leading zeros (`"000042"` .. `"999999"`). */
export function generateCSPRNGSixDigitCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function createSixDigitCodeSecret(
  code: string,
  env: Record<string, string | undefined> = process.env
): { salt: string; hash: string } {
  if (!isValidSixDigitCode(code)) {
    throw new Error("Room code must be exactly 6 numeric digits.");
  }
  const salt = randomBytes(16).toString("hex");
  const peppered = createHmac("sha256", getPepper(env)).update(`${salt}:${code}`).digest("hex");
  const derived = scryptSync(peppered, salt, 32).toString("hex");
  return { salt, hash: derived };
}

export function verifySixDigitCodeSecret(
  candidate: string,
  salt: string | null | undefined,
  expectedHash: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): boolean {
  if (!salt || !expectedHash || !isValidSixDigitCode(candidate)) {
    return false;
  }
  const peppered = createHmac("sha256", getPepper(env)).update(`${salt}:${candidate}`).digest("hex");
  const derived = scryptSync(peppered, salt, 32);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  if (derived.length !== expectedBuf.length) return false;
  return timingSafeEqual(derived, expectedBuf);
}

export function generateHighEntropyPublicSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 32) || "trc-room";
  const entropy = randomBytes(6).toString("hex");
  return `${base}-${entropy}`;
}

export function generateCSPRNGSpectateToken(): string {
  return `spec_${randomBytes(18).toString("base64url")}`;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// ---------------------------------------------------------------------------
// Integer Smallest-Unit Coin Pool, Commission & Payout Math
// ---------------------------------------------------------------------------

export interface CoinPoolBreakdown {
  entryFeeCoins: number;
  confirmedEntries: number;
  grossPoolCoins: number;
  platformFeeBps: number;
  platformFeeCoins: number;
  netPrizePoolCoins: number;
  payoutsByRank: Array<{
    rank: number;
    label: string;
    percentage: number;
    coins: number;
  }>;
}

export function validatePrizeDistributionTiers(dist: PrizeDistribution): {
  valid: boolean;
  error?: string;
} {
  if (!dist || !Array.isArray(dist.tiers) || dist.tiers.length === 0) {
    return { valid: false, error: "At least one payout tier is required." };
  }
  let sum = 0;
  for (const tier of dist.tiers) {
    if (!Number.isInteger(tier.percentage) || tier.percentage < 0 || tier.percentage > 100) {
      return { valid: false, error: `Invalid integer percentage for ${tier.label}.` };
    }
    sum += tier.percentage;
  }
  if (sum !== 100) {
    return { valid: false, error: `Prize distribution must equal 100% (currently ${sum}%).` };
  }
  return { valid: true };
}

/**
 * Exact integer arithmetic for tournament prize pool accounting:
 *   gross_pool = entryFeeCoins * confirmedEntries
 *   platform_fee = floor(gross_pool * platform_fee_bps / 10000)
 *   net_prize_pool = gross_pool - platform_fee
 *   winner payouts split net_prize_pool cleanly with rounding remainder given to rank 1.
 */
export function calculateIntegerPrizePool(params: {
  entryFeeCoins: number;
  confirmedEntries: number;
  platformFeeBps: number;
  distribution: PrizeDistribution;
}): CoinPoolBreakdown {
  const tierCheck = validatePrizeDistributionTiers(params.distribution);
  if (!tierCheck.valid) {
    throw new Error(tierCheck.error);
  }
  const fee = Math.max(0, Math.floor(params.entryFeeCoins));
  const entries = Math.max(0, Math.floor(params.confirmedEntries));
  const bps = Math.max(0, Math.min(5000, Math.floor(params.platformFeeBps)));

  const grossPoolCoins = fee * entries;
  const platformFeeCoins = Math.floor((grossPoolCoins * bps) / 10000);
  const netPrizePoolCoins = grossPoolCoins - platformFeeCoins;

  const tiers = [...params.distribution.tiers].sort((a, b) => a.rank - b.rank);
  let distributed = 0;
  const rawPayouts = tiers.map((tier) => {
    const coins = Math.floor((netPrizePoolCoins * tier.percentage) / 100);
    distributed += coins;
    return {
      rank: tier.rank,
      label: tier.label,
      percentage: tier.percentage,
      coins,
    };
  });

  const remainder = netPrizePoolCoins - distributed;
  if (remainder > 0 && rawPayouts.length > 0 && netPrizePoolCoins > 0) {
    const firstPositive = rawPayouts.find((p) => p.percentage > 0) ?? rawPayouts[0];
    firstPositive.coins += remainder;
  }

  return {
    entryFeeCoins: fee,
    confirmedEntries: entries,
    grossPoolCoins,
    platformFeeBps: bps,
    platformFeeCoins,
    netPrizePoolCoins,
    payoutsByRank: rawPayouts,
  };
}
