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

/**
 * Client-facing interpretation of `trc_campaign_review_submission` /
 * `trc_campaign_grant_reward` JSON. Double-approve must stay a no-op success.
 */
export function interpretCampaignRewardResult(data: unknown): {
  rewarded: boolean;
  idempotent: boolean;
  message: string;
} {
  if (!data || typeof data !== "object") {
    return {
      rewarded: false,
      idempotent: false,
      message: "No reward result returned",
    };
  }
  const row = data as Record<string, unknown>;
  const idempotent = row.idempotent === true;
  const rewardGranted = row.reward_granted === true || row.rewarded === true;
  if (idempotent && rewardGranted) {
    return {
      rewarded: true,
      idempotent: true,
      message: "Already rewarded — ledger grant replayed idempotently",
    };
  }
  if (rewardGranted) {
    return {
      rewarded: true,
      idempotent: false,
      message: "Approved and rewarded through the promotional ledger",
    };
  }
  if (row.decision === "reject" || row.status === "rejected") {
    return {
      rewarded: false,
      idempotent: idempotent,
      message: "Submission rejected",
    };
  }
  return {
    rewarded: false,
    idempotent,
    message: idempotent ? "Idempotent review replay" : "Review recorded",
  };
}
