import { describe, expect, it } from "vitest";
import {
  canMemberDmPair,
  evaluateDmAccessStage,
} from "@/lib/messages/dm-access";

describe("TRC Progressive DM Access & Protected Role Boundaries", () => {
  it("computes DM_ACCESS_SCORE = PLAYER_LEVEL + (5 * GIFTER_TIER) across Stages 0..4", () => {
    expect(evaluateDmAccessStage({ playerLevel: 11, gifterTier: 0 })).toMatchObject({
      accessScore: 11,
      stage: 0,
      quotaLimit: 0,
    });
    expect(evaluateDmAccessStage({ playerLevel: 12, gifterTier: 0 })).toMatchObject({
      accessScore: 12,
      stage: 1,
      quotaLimit: 3,
      windowDays: 7,
    });
    expect(evaluateDmAccessStage({ playerLevel: 20, gifterTier: 1 })).toMatchObject({
      accessScore: 25,
      stage: 2,
      quotaLimit: 10,
      windowDays: 7,
    });
    expect(evaluateDmAccessStage({ playerLevel: 35, gifterTier: 1 })).toMatchObject({
      accessScore: 40,
      stage: 3,
      quotaLimit: 50,
      windowDays: 30,
    });
  });

  it("enforces dual Stage 4 gate (Level >= 35 AND Gifter Tier >= 3) and falls back to Stage 3 if either fails", () => {
    // Score = 65 + (5 * 0) = 65 >= 60, but gifterTier < 3 -> stays Stage 3!
    expect(evaluateDmAccessStage({ playerLevel: 65, gifterTier: 0 })).toMatchObject({
      accessScore: 65,
      stage: 3,
      stage4GatesMet: false,
      quotaLimit: 50,
    });
    // Score = 30 + (5 * 6) = 60 >= 60, but playerLevel < 35 -> stays Stage 3!
    expect(evaluateDmAccessStage({ playerLevel: 30, gifterTier: 6 })).toMatchObject({
      accessScore: 60,
      stage: 3,
      stage4GatesMet: false,
      quotaLimit: 50,
    });
    // Score = 45 + (5 * 3) = 60 AND gates met -> Stage 4!
    expect(evaluateDmAccessStage({ playerLevel: 45, gifterTier: 3 })).toMatchObject({
      accessScore: 60,
      stage: 4,
      stage4GatesMet: true,
      quotaLimit: -1,
    });
  });

  it("strictly blocks ordinary member DMs to protected staff, gifter, partner and affiliate roles", () => {
    expect(
      canMemberDmPair({ senderRole: "member", recipientRole: "member", isBlocked: false }),
    ).toBe(true);
    expect(
      canMemberDmPair({ senderRole: "member", recipientRole: "member", isBlocked: true }),
    ).toBe(false);
    for (const protectedRole of [
      "mumcy_imisi",
      "chief_moderator",
      "moderator",
      "gifter",
      "partner",
      "affiliate",
    ]) {
      expect(
        canMemberDmPair({
          senderRole: "member",
          recipientRole: protectedRole,
          isBlocked: false,
        }),
      ).toBe(false);
    }
  });
});
