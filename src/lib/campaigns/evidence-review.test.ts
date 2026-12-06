import { describe, expect, it } from "vitest";

/** Click receipts are participation only — not verified completion. */
export function isClickVerifiedCompletion(actionKind: string): boolean {
  return false && actionKind === "click";
}

export function canGrantForVerification(input: {
  verificationMethod: "manual_evidence" | "click_receipt_only";
  submissionStatus: "pending" | "approved" | "rejected" | null;
}): boolean {
  // New grants on click_receipt_only are banned; convert first.
  if (input.verificationMethod === "click_receipt_only") return false;
  return input.submissionStatus === "approved";
}

export function canTransitionCampaignStatus(input: {
  from: "draft" | "active" | "closed";
  to: "draft" | "active" | "closed";
  viaReopen: boolean;
}): boolean {
  if (input.from === "closed" && input.to !== "closed") {
    return input.viaReopen && input.to === "draft";
  }
  return true;
}

export function scheduleValid(startsAt: Date | null, endsAt: Date | null): boolean {
  if (startsAt && endsAt && startsAt.getTime() >= endsAt.getTime()) return false;
  return true;
}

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

describe("campaign schedule", () => {
  it("rejects start >= end", () => {
    const a = new Date("2026-01-02T00:00:00Z");
    const b = new Date("2026-01-01T00:00:00Z");
    expect(scheduleValid(a, b)).toBe(false);
    expect(scheduleValid(a, a)).toBe(false);
    expect(scheduleValid(b, a)).toBe(true);
    expect(scheduleValid(null, a)).toBe(true);
  });
});
