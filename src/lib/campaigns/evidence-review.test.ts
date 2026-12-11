import { describe, expect, it } from "vitest";
import {
  canGrantForVerification,
  canTransitionCampaignStatus,
  interpretCampaignRewardResult,
  isClickVerifiedCompletion,
  scheduleValid,
} from "@/lib/campaigns/evidence-review";

describe("campaign evidence review rules", () => {
  it("never treats a click as verified completion", () => {
    expect(isClickVerifiedCompletion("click")).toBe(false);
  });

  it("requires approved evidence for manual_evidence campaigns", () => {
    expect(
      canGrantForVerification({
        verificationMethod: "manual_evidence",
        submissionStatus: "pending",
      })
    ).toBe(false);
    expect(
      canGrantForVerification({
        verificationMethod: "manual_evidence",
        submissionStatus: "approved",
      })
    ).toBe(true);
  });

  it("blocks new grants on legacy click_receipt_only", () => {
    expect(
      canGrantForVerification({
        verificationMethod: "click_receipt_only",
        submissionStatus: "approved",
      })
    ).toBe(false);
  });
});

describe("campaign terminal lifecycle", () => {
  it("blocks closed → active/draft without reopen", () => {
    expect(
      canTransitionCampaignStatus({ from: "closed", to: "active", viaReopen: false })
    ).toBe(false);
    expect(
      canTransitionCampaignStatus({ from: "closed", to: "draft", viaReopen: false })
    ).toBe(false);
  });

  it("allows owner reopen to draft only", () => {
    expect(
      canTransitionCampaignStatus({ from: "closed", to: "draft", viaReopen: true })
    ).toBe(true);
    expect(
      canTransitionCampaignStatus({ from: "closed", to: "active", viaReopen: true })
    ).toBe(false);
  });
});

describe("campaign schedule window", () => {
  it("rejects inverted schedules", () => {
    const start = new Date("2026-12-10T10:00:00Z");
    const end = new Date("2026-12-10T09:00:00Z");
    expect(scheduleValid(start, end)).toBe(false);
    expect(scheduleValid(start, null)).toBe(true);
    expect(scheduleValid(null, null)).toBe(true);
  });
});

describe("campaign reward idempotency messaging", () => {
  it("surfaces idempotent replay when reward_granted is already true", () => {
    expect(
      interpretCampaignRewardResult({
        idempotent: true,
        reward_granted: true,
        grant: { idempotent: true },
      })
    ).toEqual({
      rewarded: true,
      idempotent: true,
      message: "Already rewarded — ledger grant replayed idempotently",
    });
  });

  it("describes a fresh approve+grant", () => {
    expect(
      interpretCampaignRewardResult({
        reward_granted: true,
        idempotent: false,
      }).message
    ).toMatch(/Approved and rewarded/i);
  });
});
