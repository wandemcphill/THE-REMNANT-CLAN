/**
 * TRC AJO / ISUSU — Pure Domain Rules Engine
 *
 * Covers:
 * - Agreed room maturity thresholds (New 0, Established 1–2, Proven 3, Trusted 4–5, Longstanding 6+)
 * - Frequency normalization (30-day equivalent) & Higher-Value Exception
 * - Yellow & Red restriction enforcement
 * - Two-phase precommitted, unbiased (32-bit rejection sampling) payout rotation
 * - Turn swap conflict detection
 */

import { createHash, randomBytes } from "node:crypto";
import {
  AjoRoom,
  AllocationAuditRecord,
  ContributionFrequency,
  EligibilityEvaluation,
  PublicUserProfile,
  RestrictionSeverity,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  SwapStatus,
  TurnSwapRequest,
} from "./types";

export const AJO_ROTATION_ALGORITHM = "trc-ajo-unbiased-fy-sha256-v2";

/**
 * Computes room maturity level from verified clean completed cycles:
 * - New: 0 completed cycles
 * - Established: 1–2 completed cycles
 * - Proven: 3 completed cycles
 * - Trusted: 4–5 completed cycles
 * - Longstanding: 6+ completed cycles
 */
export function computeRoomMaturityLevel(
  cleanCompletedCycles: number,
  hasUnresolvedObligations = false
): RoomMaturityLevel {
  const effectiveCycles = hasUnresolvedObligations
    ? Math.max(0, cleanCompletedCycles - 1)
    : cleanCompletedCycles;

  if (effectiveCycles <= 0) return RoomMaturityLevel.NEW;
  if (effectiveCycles <= 2) return RoomMaturityLevel.ESTABLISHED;
  if (effectiveCycles === 3) return RoomMaturityLevel.PROVEN;
  if (effectiveCycles <= 5) return RoomMaturityLevel.TRUSTED;
  return RoomMaturityLevel.LONGSTANDING;
}

export function getRoomMaturityLabel(level: RoomMaturityLevel): string {
  switch (level) {
    case RoomMaturityLevel.NEW:
      return "New Room";
    case RoomMaturityLevel.ESTABLISHED:
      return "Established";
    case RoomMaturityLevel.PROVEN:
      return "Proven";
    case RoomMaturityLevel.TRUSTED:
      return "Trusted";
    case RoomMaturityLevel.LONGSTANDING:
      return "Longstanding";
  }
}

export function getRequiredCompletedCyclesForRoom(roomCompletedCycles: number): number {
  if (roomCompletedCycles <= 2) return 0;
  if (roomCompletedCycles === 3) return 1;
  if (roomCompletedCycles <= 5) return 3;
  if (roomCompletedCycles <= 8) return 4;
  return 5;
}

export function normalizeToMonthlyCommitmentCoins(
  amountCoins: number,
  frequency: ContributionFrequency,
  customIntervalDays?: number
): number {
  if (amountCoins <= 0) return 0;
  let periodDays: number;
  switch (frequency) {
    case ContributionFrequency.DAILY:
      periodDays = 1;
      break;
    case ContributionFrequency.WEEKLY:
      periodDays = 7;
      break;
    case ContributionFrequency.BIWEEKLY:
      periodDays = 14;
      break;
    case ContributionFrequency.MONTHLY:
      periodDays = 30;
      break;
    case ContributionFrequency.CUSTOM:
      periodDays = Math.max(1, customIntervalDays ?? 30);
      break;
  }
  return Math.round((amountCoins * 30) / periodDays);
}

export function computeYellowRestrictionCeiling(previousCommitmentCoins: number): number {
  return Math.max(1000, Math.floor(previousCommitmentCoins * 0.3));
}

export const AJO_SLOT_ROTATION_ALGORITHM = "trc-ajo-slot-fy-sha256-v3";

export function evaluateEntryQualification(params: {
  user: PublicUserProfile;
  room: AjoRoom;
  currentOccupiedSlots: number;
  alreadyMemberInCycle: boolean;
  availableWalletCoins: number;
  allowMultipleSlots?: boolean;
  viewerSlotCount?: number;
}): EligibilityEvaluation {
  const {
    user,
    room,
    currentOccupiedSlots,
    alreadyMemberInCycle,
    availableWalletCoins,
    allowMultipleSlots = true,
  } = params;
  const reasons: string[] = [];

  const requiredCycles = getRequiredCompletedCyclesForRoom(room.reputation.completedCycles);
  const userCycles = user.reputation.completedCyclesCount;

  const normalizedTargetMonthly = normalizeToMonthlyCommitmentCoins(
    room.contributionAmountCoins,
    room.frequency,
    room.customIntervalDays
  );

  let normalizedUserHighestMonthly = 0;
  if (user.reputation.completedHistory.length > 0) {
    for (const rec of user.reputation.completedHistory) {
      if (!rec.cleanCompletion) continue;
      const rate = normalizeToMonthlyCommitmentCoins(
        rec.contributionAmountCoins,
        rec.frequency,
        rec.customIntervalDays
      );
      if (rate > normalizedUserHighestMonthly) {
        normalizedUserHighestMonthly = rate;
      }
    }
  } else if (
    user.reputation.highestCompletedAmountCoins > 0 &&
    user.reputation.highestCompletedFrequency &&
    user.reputation.completedCyclesCount > 0
  ) {
    normalizedUserHighestMonthly = normalizeToMonthlyCommitmentCoins(
      user.reputation.highestCompletedAmountCoins,
      user.reputation.highestCompletedFrequency,
      user.reputation.highestCompletedCustomDays
    );
  }

  const baseResult = {
    roomId: room.id,
    userId: user.id,
    requiredCompletedCycles: requiredCycles,
    userCompletedCycles: userCycles,
    qualifiedViaHigherValueException: false,
    normalizedTargetMonthlyCoins: normalizedTargetMonthly,
    normalizedUserHighestMonthlyCoins: normalizedUserHighestMonthly,
  };

  if (!allowMultipleSlots && alreadyMemberInCycle) {
    return {
      ...baseResult,
      eligible: false,
      blockingCode: "ALREADY_MEMBER",
      reasons: [
        "You already hold one position in this legacy room cycle. Legacy cycles allow one seat per member.",
      ],
    };
  }

  if (room.recruitmentStatus !== RoomRecruitmentStatus.RECRUITING) {
    return {
      ...baseResult,
      eligible: false,
      blockingCode: "ROOM_NOT_RECRUITING",
      reasons: ["This room is not currently open for recruitment."],
    };
  }

  if (currentOccupiedSlots >= room.maxParticipants) {
    return {
      ...baseResult,
      eligible: false,
      blockingCode: "ROOM_FULL",
      reasons: ["All positions in this room cycle are currently filled."],
    };
  }

  if (!user.verification.verified) {
    return {
      ...baseResult,
      eligible: false,
      blockingCode: "UNVERIFIED",
      reasons: [
        "TRC identity verification is required before joining an Ajo room. Existing TRC / Connections verification is recognized automatically.",
      ],
    };
  }

  const activeRed = user.activeRestrictions.find(
    (r) => r.active && r.severity === RestrictionSeverity.RED
  );
  if (activeRed || user.reputation.unresolvedObligationsCoins > 0) {
    return {
      ...baseResult,
      eligible: false,
      blockingCode: "RED_RESTRICTION",
      reasons: [
        `Active Red Marker (Unresolved Ajo Default): new Ajo participation is restricted until the unresolved obligation (${(
          activeRed?.unresolvedAmountCoins ?? user.reputation.unresolvedObligationsCoins
        ).toLocaleString()} TRC Coin) is settled or cleared through appeal.`,
      ],
    };
  }

  const activeYellows = user.activeRestrictions.filter(
    (r) =>
      r.active &&
      r.severity === RestrictionSeverity.YELLOW &&
      r.maxAllowedContributionCoins !== null
  );
  if (activeYellows.length > 0) {
    const strictCeiling = Math.min(
      ...activeYellows.map((r) => r.maxAllowedContributionCoins as number)
    );
    if (room.contributionAmountCoins > strictCeiling) {
      return {
        ...baseResult,
        eligible: false,
        blockingCode: "YELLOW_CEILING_EXCEEDED",
        reasons: [
          `Active Yellow Marker limits your maximum contribution per period to ${strictCeiling.toLocaleString()} TRC Coin. This room requires ${room.contributionAmountCoins.toLocaleString()} TRC Coin. Complete a smaller Ajo cleanly to raise your ceiling.`,
        ],
      };
    }
    reasons.push(
      `Within active Yellow Marker ceiling (limit ${strictCeiling.toLocaleString()} TRC Coin per period).`
    );
  }

  let qualifiedViaHigherValueException = false;
  if (userCycles < requiredCycles) {
    if (
      userCycles >= 1 &&
      normalizedUserHighestMonthly >= normalizedTargetMonthly &&
      normalizedUserHighestMonthly > 0
    ) {
      qualifiedViaHigherValueException = true;
      reasons.push(
        `Qualified via Higher-Value Experience Exception: your verified completed periodic rate (${normalizedUserHighestMonthly.toLocaleString()} TRC Coin / 30d eq.) meets or exceeds this room's rate (${normalizedTargetMonthly.toLocaleString()} TRC Coin / 30d eq.).`
      );
    } else {
      return {
        ...baseResult,
        eligible: false,
        blockingCode: "INSUFFICIENT_CYCLE_HISTORY",
        reasons: [
          `This ${getRoomMaturityLabel(room.reputation.maturityLevel)} room (${room.reputation.completedCycles} completed cycles) requires at least ${requiredCycles} completed Ajo cycle(s). You currently have ${userCycles} completed cycle(s).`,
          normalizedUserHighestMonthly > 0
            ? `Higher-Value Experience Exception not met: your verified highest normalized rate (${normalizedUserHighestMonthly.toLocaleString()} TRC Coin / 30d eq.) is below this room's normalized rate (${normalizedTargetMonthly.toLocaleString()} TRC Coin / 30d eq.).`
            : "Complete a higher-value verified cycle or build completed Ajo cycles to unlock this maturity tier.",
        ],
      };
    }
  } else {
    reasons.push(
      requiredCycles === 0
        ? "Open entry room: no prior completed Ajo cycles required."
        : `Meets room maturity threshold (${userCycles} completed cycles >= ${requiredCycles} required).`
    );
  }

  if (availableWalletCoins < room.contributionAmountCoins) {
    return {
      ...baseResult,
      eligible: false,
      qualifiedViaHigherValueException,
      blockingCode: "INSUFFICIENT_BALANCE",
      reasons: [
        `Insufficient TRC Coin balance (${availableWalletCoins.toLocaleString()} TRC Coin available; ${room.contributionAmountCoins.toLocaleString()} TRC Coin required to reserve this seat). Fund via TRC P2P Traders or transfer winnings in Wallet.`,
      ],
    };
  }

  return {
    ...baseResult,
    eligible: true,
    qualifiedViaHigherValueException,
    blockingCode: null,
    reasons: [
      ...reasons,
      "All automated verification, trust, and TRC Coin wallet checks passed cleanly.",
    ],
  };
}

/**
 * Generates an independently timestamped SHA-256 precommitment before final-slot entropy
 * is revealed so an operator cannot rerun draws silently until a favorite member wins.
 */
export function createCyclePrecommitment(
  cycleId: string,
  createdAtIso = new Date().toISOString()
): {
  secretHex: string;
  precommitmentHash: string;
  precommitmentCreatedAt: string;
} {
  const truncatedIso = new Date(createdAtIso).toISOString();
  const secretHex = randomBytes(32).toString("hex");
  const precommitmentHash = createHash("sha256")
    .update(`${cycleId}|${secretHex}|${truncatedIso}`)
    .digest("hex");
  return {
    secretHex,
    precommitmentHash,
    precommitmentCreatedAt: truncatedIso,
  };
}

/**
 * Deterministic unbiased Fisher-Yates shuffle matching SQL `private.ajo_unbiased_shuffle`.
 * Uses 32-bit rejection sampling (threshold = floor(2^32 / range) * range) so modulo bias is zero.
 */
export function unbiasedShuffleWithSeed(userIds: string[], seedHex: string): string[] {
  const arr = [...userIds].sort((a, b) => a.localeCompare(b));
  let counter = 0;

  for (let i = arr.length - 1; i > 0; i--) {
    const range = i + 1;
    const limit = Math.floor(0x100000000 / range) * range;
    let u32: number;
    do {
      const digest = createHash("sha256").update(`${seedHex}:${counter}`).digest();
      counter += 1;
      u32 = digest.readUInt32BE(0);
    } while (u32 >= limit);

    const j = u32 % range;
    if (j !== i) {
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  return arr;
}

/**
 * Executes two-phase verifiable payout rotation when final member fills the cycle.
 * Combines precommitted server secret with final-slot client entropy & sorted participant IDs.
 */
export function generateVerifiablePayoutRotation(params: {
  cycleId: string;
  roomId: string;
  cycleNumber: number;
  memberUserIds: string[];
  precommitment?: {
    secretHex: string;
    precommitmentHash: string;
    precommitmentCreatedAt: string;
  };
  clientEntropy?: string;
}): AllocationAuditRecord {
  const {
    cycleId,
    roomId,
    cycleNumber,
    memberUserIds,
    precommitment = createCyclePrecommitment(cycleId),
    clientEntropy = randomBytes(16).toString("hex"),
  } = params;

  if (memberUserIds.length < 2) {
    throw new Error("At least 2 members are required to lock a cycle rotation.");
  }

  const expectedPrecommit = createHash("sha256")
    .update(
      `${cycleId}|${precommitment.secretHex}|${new Date(
        precommitment.precommitmentCreatedAt
      ).toISOString()}`
    )
    .digest("hex");

  if (expectedPrecommit !== precommitment.precommitmentHash) {
    throw new Error("Precommitment verification failed before reveal.");
  }

  const sorted = [...memberUserIds].sort((a, b) => a.localeCompare(b));
  const combinedSeed = createHash("sha256")
    .update(`${precommitment.secretHex}|${clientEntropy}|${sorted.join(",")}|${cycleId}`)
    .digest("hex");

  const resultingOrderUserIds = unbiasedShuffleWithSeed(sorted, combinedSeed);
  const commitmentHash = createHash("sha256")
    .update(
      `${precommitment.precommitmentHash}|${combinedSeed}|${resultingOrderUserIds.join(",")}`
    )
    .digest("hex");

  return {
    cycleId,
    roomId,
    cycleNumber,
    precommitmentHash: precommitment.precommitmentHash,
    precommitmentCreatedAt: precommitment.precommitmentCreatedAt,
    allocatedAt: new Date().toISOString(),
    entropySource: precommitment.secretHex,
    clientEntropy,
    algorithm: AJO_ROTATION_ALGORITHM,
    commitmentHash,
    resultingOrderUserIds,
  };
}

/**
 * Allows any auditor or member to independently verify that an allocated cycle rotation
 * matches its sealed precommitment, revealed entropy, and unbiased shuffle order.
 */
export function verifyCycleRotationProof(audit: AllocationAuditRecord): boolean {
  const expectedPrecommit = createHash("sha256")
    .update(
      `${audit.cycleId}|${audit.entropySource}|${new Date(
        audit.precommitmentCreatedAt
      ).toISOString()}`
    )
    .digest("hex");

  if (expectedPrecommit !== audit.precommitmentHash) {
    return false;
  }

  const sorted = [...audit.resultingOrderUserIds].sort((a, b) => a.localeCompare(b));
  const combinedSeed = createHash("sha256")
    .update(`${audit.entropySource}|${audit.clientEntropy}|${sorted.join(",")}|${audit.cycleId}`)
    .digest("hex");

  const replayedOrder = unbiasedShuffleWithSeed(sorted, combinedSeed);
  if (replayedOrder.join(",") !== audit.resultingOrderUserIds.join(",")) {
    return false;
  }

  const expectedFinalHash = createHash("sha256")
    .update(`${audit.precommitmentHash}|${combinedSeed}|${replayedOrder.join(",")}`)
    .digest("hex");

  return expectedFinalHash === audit.commitmentHash;
}

export function detectSwapConflict(params: {
  requesterUserId: string;
  targetUserId: string;
  requesterOriginalPeriod: number;
  targetOriginalPeriod: number;
  existingSwaps: TurnSwapRequest[];
}): string | null {
  const activeStatuses = new Set([SwapStatus.PENDING, SwapStatus.COUNTERED]);
  for (const sw of params.existingSwaps) {
    if (!activeStatuses.has(sw.status)) continue;
    const touchesPeriods =
      sw.requesterOriginalPeriod === params.requesterOriginalPeriod ||
      sw.targetOriginalPeriod === params.requesterOriginalPeriod ||
      sw.requesterOriginalPeriod === params.targetOriginalPeriod ||
      sw.targetOriginalPeriod === params.targetOriginalPeriod;
    if (touchesPeriods) {
      return `Conflicting active swap request (${sw.id}) already involves one of these payout periods.`;
    }
  }
  return null;
}

export function sanitizeVerificationForUi<T extends { opaqueProviderRef?: string | null }>(
  ref: T
): Omit<T, "opaqueProviderRef"> {
  const { opaqueProviderRef: _omitted, ...safe } = ref;
  void _omitted;
  return safe;
}


/**
 * Slot-based rotation foundation. A slot, not an account, is the unit of
 * allocation: one verified member may own several independently funded slots.
 * The owner map is committed alongside the shuffled slot IDs so a proof cannot
 * silently reassign a slot to a different account.
 */
export interface AjoSlotAllocationProof {
  cycleId: string;
  roomId: string;
  cycleNumber: number;
  precommitmentHash: string;
  precommitmentCreatedAt: string;
  allocatedAt: string;
  entropySource: string;
  clientEntropy: string;
  algorithm: string;
  commitmentHash: string;
  slotOwners: Array<{ slotId: string; ownerUserId: string }>;
  resultingOrderSlotIds: string[];
}

export function generateVerifiableSlotRotation(params: {
  cycleId: string;
  roomId: string;
  cycleNumber: number;
  slots: Array<{ slotId: string; ownerUserId: string }>;
  precommitment?: {
    secretHex: string;
    precommitmentHash: string;
    precommitmentCreatedAt: string;
  };
  clientEntropy?: string;
}): AjoSlotAllocationProof {
  const {
    cycleId, roomId, cycleNumber, slots,
    precommitment = createCyclePrecommitment(cycleId),
    clientEntropy = randomBytes(16).toString("hex"),
  } = params;

  if (slots.length < 2) throw new Error("At least 2 funded slots are required.");
  if (slots.some(s =>
    typeof s.slotId !== "string" ||
    typeof s.ownerUserId !== "string" ||
    !s.slotId.trim() ||
    !s.ownerUserId.trim() ||
    s.slotId !== s.slotId.trim() ||
    s.ownerUserId !== s.ownerUserId.trim()
  )) {
    throw new Error("Every slot must have a trimmed, non-empty slot ID and owner.");
  }
  const slotIds = slots.map(s => s.slotId);
  if (new Set(slotIds).size !== slotIds.length) {
    throw new Error("Slot IDs must be unique within a cycle.");
  }

  const expectedPrecommit = createHash("sha256")
    .update(`${cycleId}|${precommitment.secretHex}|${new Date(precommitment.precommitmentCreatedAt).toISOString()}`)
    .digest("hex");
  if (expectedPrecommit !== precommitment.precommitmentHash) {
    throw new Error("Precommitment verification failed before reveal.");
  }

  const slotOwners = [...slots].sort((a, b) => a.slotId.localeCompare(b.slotId));
  const canonicalSlots = slotOwners.map(s => `${s.slotId}:${s.ownerUserId}`);
  const combinedSeed = createHash("sha256")
    .update(`${precommitment.secretHex}|${clientEntropy}|${canonicalSlots.join(",")}|${cycleId}`)
    .digest("hex");
  const resultingOrderSlotIds = unbiasedShuffleWithSeed(
    slotOwners.map(s => s.slotId), combinedSeed
  );
  const commitmentHash = createHash("sha256")
    .update(`${precommitment.precommitmentHash}|${combinedSeed}|${canonicalSlots.join(",")}|${resultingOrderSlotIds.join(",")}`)
    .digest("hex");

  return {
    cycleId, roomId, cycleNumber,
    precommitmentHash: precommitment.precommitmentHash,
    precommitmentCreatedAt: precommitment.precommitmentCreatedAt,
    allocatedAt: new Date().toISOString(),
    entropySource: precommitment.secretHex,
    clientEntropy,
    algorithm: "trc-ajo-slot-unbiased-fy-sha256-v1",
    commitmentHash,
    slotOwners,
    resultingOrderSlotIds,
  };
}

export function verifySlotRotationProof(proof: AjoSlotAllocationProof): boolean {
  try {
    if (
      !proof ||
      proof.algorithm !== "trc-ajo-slot-unbiased-fy-sha256-v1" ||
      !proof.cycleId?.trim() ||
      !proof.roomId?.trim() ||
      !Number.isInteger(proof.cycleNumber) ||
      proof.cycleNumber < 1 ||
      !/^[a-f0-9]{64}$/i.test(proof.entropySource) ||
      !proof.clientEntropy?.trim() ||
      !/^[a-f0-9]{64}$/i.test(proof.precommitmentHash) ||
      !/^[a-f0-9]{64}$/i.test(proof.commitmentHash) ||
      !Array.isArray(proof.slotOwners) ||
      !Array.isArray(proof.resultingOrderSlotIds) ||
      proof.slotOwners.length < 2
    ) return false;

    const ids = proof.slotOwners.map(s => s?.slotId);
    const owners = proof.slotOwners.map(s => s?.ownerUserId);
    if (
      ids.some(id => typeof id !== "string" || !id.trim() || id !== id.trim()) ||
      owners.some(owner => typeof owner !== "string" || !owner.trim() || owner !== owner.trim()) ||
      new Set(ids).size !== ids.length
    ) return false;

    const order = proof.resultingOrderSlotIds;
    if (
      order.length !== ids.length ||
      order.some(id => typeof id !== "string" || !id.trim() || !ids.includes(id)) ||
      new Set(order).size !== ids.length
    ) return false;

    const createdAt = new Date(proof.precommitmentCreatedAt);
    if (!Number.isFinite(createdAt.getTime())) return false;
    const expectedPrecommit = createHash("sha256")
      .update(`${proof.cycleId}|${proof.entropySource}|${createdAt.toISOString()}`)
      .digest("hex");
    if (expectedPrecommit !== proof.precommitmentHash) return false;

    const canonicalSlots = [...proof.slotOwners]
      .sort((a, b) => a.slotId.localeCompare(b.slotId))
      .map(s => `${s.slotId}:${s.ownerUserId}`);
    const combinedSeed = createHash("sha256")
      .update(`${proof.entropySource}|${proof.clientEntropy}|${canonicalSlots.join(",")}|${proof.cycleId}`)
      .digest("hex");
    const replayed = unbiasedShuffleWithSeed(ids, combinedSeed);
    if (replayed.join(",") !== order.join(",")) return false;

    const expectedCommitment = createHash("sha256")
      .update(`${proof.precommitmentHash}|${combinedSeed}|${canonicalSlots.join(",")}|${replayed.join(",")}`)
      .digest("hex");
    return expectedCommitment === proof.commitmentHash;
  } catch {
    return false;
  }
}

/**
 * Computes an Africa/Lagos calendar midnight due instant (UTC ISO string)
 * matching PostgreSQL `private.ajo_lagos_calendar_due_at`.
 * Monthly schedules always add months to the original anchor date (with month-end clamping).
 */
export function computeLagosCalendarDueAtIso(params: {
  anchorIso: string;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  periodNumber: number;
}): { dueLocalDate: string; dueAtIso: string } {
  const { anchorIso, frequency, customIntervalDays, periodNumber } = params;
  if (!Number.isInteger(periodNumber) || periodNumber < 0) {
    throw new Error("periodNumber must be a non-negative integer");
  }
  const anchor = new Date(anchorIso);
  if (!Number.isFinite(anchor.getTime())) {
    throw new Error("Invalid anchorIso timestamp");
  }

  // Africa/Lagos is UTC+01:00 year-round (no DST).
  const lagosMs = anchor.getTime() + 60 * 60 * 1000;
  const lagosDate = new Date(lagosMs);
  const baseY = lagosDate.getUTCFullYear();
  const baseM = lagosDate.getUTCMonth(); // 0-indexed
  const baseD = lagosDate.getUTCDate();

  let targetY = baseY;
  let targetM = baseM;
  let targetD = baseD;

  if (frequency === ContributionFrequency.MONTHLY) {
    const totalMonths = baseY * 12 + baseM + periodNumber;
    targetY = Math.floor(totalMonths / 12);
    targetM = totalMonths % 12;
    const daysInTargetMonth = new Date(Date.UTC(targetY, targetM + 1, 0)).getUTCDate();
    targetD = Math.min(baseD, daysInTargetMonth);
  } else {
    let stepDays: number;
    switch (frequency) {
      case ContributionFrequency.DAILY:
        stepDays = 1;
        break;
      case ContributionFrequency.WEEKLY:
        stepDays = 7;
        break;
      case ContributionFrequency.BIWEEKLY:
        stepDays = 14;
        break;
      case ContributionFrequency.CUSTOM:
        if (!customIntervalDays || customIntervalDays < 1 || customIntervalDays > 90) {
          throw new Error("Invalid Ajo custom interval");
        }
        stepDays = customIntervalDays;
        break;
      default:
        throw new Error(`Unsupported Ajo frequency: ${String(frequency)}`);
    }
    const shifted = new Date(Date.UTC(baseY, baseM, baseD + periodNumber * stepDays));
    targetY = shifted.getUTCFullYear();
    targetM = shifted.getUTCMonth();
    targetD = shifted.getUTCDate();
  }

  const dueLocalDate = `${String(targetY).padStart(4, "0")}-${String(targetM + 1).padStart(2, "0")}-${String(targetD).padStart(2, "0")}`;
  // 00:00:00+01:00 in Africa/Lagos
  const dueAtIso = new Date(`${dueLocalDate}T00:00:00+01:00`).toISOString();
  return { dueLocalDate, dueAtIso };
}

/**
 * Checks whether `nowIso` falls inside the [00:00, 03:00) Africa/Lagos payout release window
 * for `dueLocalDate` (YYYY-MM-DD).
 */
export function evaluateLagosPayoutWindow(
  dueLocalDate: string,
  nowIso: string
): "BEFORE_WINDOW" | "IN_WINDOW" | "MISSED_WINDOW" {
  const openMs = Date.parse(`${dueLocalDate}T00:00:00+01:00`);
  const closeMs = openMs + 3 * 60 * 60 * 1000;
  const nowMs = Date.parse(nowIso);
  if (nowMs < openMs) return "BEFORE_WINDOW";
  if (nowMs >= closeMs) return "MISSED_WINDOW";
  return "IN_WINDOW";
}
