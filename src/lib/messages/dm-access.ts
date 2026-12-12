import type { ClanRole } from "@/types/database";

export interface DmAccessFormulaConfig {
  gifterTierWeight: number;
  stage1MinScore: number;
  stage1Quota: number;
  stage1WindowDays: number;
  stage2MinScore: number;
  stage2Quota: number;
  stage2WindowDays: number;
  stage3MinScore: number;
  stage3Quota: number;
  stage3WindowDays: number;
  stage4MinScore: number;
  stage4MinPlayerLevel: number;
  stage4MinGifterTier: number;
}

export const DEFAULT_DM_ACCESS_CONFIG: DmAccessFormulaConfig = {
  gifterTierWeight: 5,
  stage1MinScore: 12,
  stage1Quota: 3,
  stage1WindowDays: 7,
  stage2MinScore: 25,
  stage2Quota: 10,
  stage2WindowDays: 7,
  stage3MinScore: 40,
  stage3Quota: 50,
  stage3WindowDays: 30,
  stage4MinScore: 60,
  stage4MinPlayerLevel: 35,
  stage4MinGifterTier: 3,
};

export interface EvaluatedDmAccessStage {
  accessScore: number;
  stage: 0 | 1 | 2 | 3 | 4;
  stageLabel: string;
  stage4GatesMet: boolean;
  /** -1 represents unrestricted initiation to eligible ordinary members */
  quotaLimit: number;
  windowDays: number;
}

/**
 * Pure computation mirroring SQL `trc_dm_get_access_status`:
 * DM_ACCESS_SCORE = PLAYER_LEVEL + (5 x GIFTER_TIER)
 * Stage 4 requires score >= 60 AND Player Level >= 35 AND Gifter Tier >= 3; otherwise remains at Stage 3.
 */
export function evaluateDmAccessStage(
  input: { playerLevel: number; gifterTier: number },
  config: DmAccessFormulaConfig = DEFAULT_DM_ACCESS_CONFIG,
): EvaluatedDmAccessStage {
  const level = Math.max(0, Math.min(70, Math.trunc(input.playerLevel)));
  const tier = Math.max(0, Math.min(6, Math.trunc(input.gifterTier)));
  const accessScore = level + config.gifterTierWeight * tier;
  const stage4GatesMet =
    level >= config.stage4MinPlayerLevel && tier >= config.stage4MinGifterTier;

  if (accessScore >= config.stage4MinScore && stage4GatesMet) {
    return {
      accessScore,
      stage: 4,
      stageLabel: "Stage 4 — Open Network",
      stage4GatesMet: true,
      quotaLimit: -1,
      windowDays: 30,
    };
  }
  if (accessScore >= config.stage3MinScore) {
    return {
      accessScore,
      stage: 3,
      stageLabel: "Stage 3 — Connector",
      stage4GatesMet,
      quotaLimit: config.stage3Quota,
      windowDays: config.stage3WindowDays,
    };
  }
  if (accessScore >= config.stage2MinScore) {
    return {
      accessScore,
      stage: 2,
      stageLabel: "Stage 2 — Social",
      stage4GatesMet: false,
      quotaLimit: config.stage2Quota,
      windowDays: config.stage2WindowDays,
    };
  }
  if (accessScore >= config.stage1MinScore) {
    return {
      accessScore,
      stage: 1,
      stageLabel: "Stage 1 — Initiator",
      stage4GatesMet: false,
      quotaLimit: config.stage1Quota,
      windowDays: config.stage1WindowDays,
    };
  }
  return {
    accessScore,
    stage: 0,
    stageLabel: "Stage 0 — Receiver",
    stage4GatesMet: false,
    quotaLimit: 0,
    windowDays: config.stage1WindowDays,
  };
}

export function isOrdinaryMemberRole(role: ClanRole | string | null | undefined): boolean {
  return role === "member";
}

export function canMemberDmPair(input: {
  senderRole: ClanRole | string;
  recipientRole: ClanRole | string;
  isBlocked: boolean;
}): boolean {
  if (input.isBlocked) return false;
  return (
    isOrdinaryMemberRole(input.senderRole) &&
    isOrdinaryMemberRole(input.recipientRole)
  );
}
