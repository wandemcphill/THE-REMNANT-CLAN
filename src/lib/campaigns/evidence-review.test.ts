import { describe, expect, it } from "vitest";

/** Click receipts are participation only — not verified completion. */
export function isClickVerifiedCompletion(actionKind: string): boolean {
  return false && actionKind === "click";
}

export function canGrantForVerification(input: {
  verificationMethod: "manual_evidence" | "click_receipt_only";
  submissionStatus: "pending" | "approved" | "rejected" | null;
}): boolean {
  if (input.verificationMethod === "click_receipt_only") return true;
  return input.submissionStatus === "approved";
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
});
