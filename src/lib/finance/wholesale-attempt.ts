const TERMINAL = new Set(["settled", "failed", "expired", "cancelled", "reversed"]);

export function isTerminalPurchaseStatus(status: string | null | undefined): boolean {
  return TERMINAL.has(status ?? "");
}

export function wholesaleReleaseFailureMessage(
  providerMessage: string,
  releaseMessage: string
): string {
  return `Checkout failed and the inventory reservation could not be released: ${releaseMessage}. Leave this order for reconciliation. Provider error: ${providerMessage}`;
}

export type WholesaleCheckoutDecision = {
  message: string;
  followCheckout: boolean;
  /** True only when the stored attempt is terminal and a new reservation is allowed. */
  mintNextKey: boolean;
};

export function decideWholesaleCheckout(input: {
  ok: boolean;
  status?: string | null;
  checkoutUrl?: string | null;
  reference?: string | null;
  needsReconciliation?: boolean;
  error?: string | null;
}): WholesaleCheckoutDecision {
  const reference = input.reference?.trim() || "the existing reference";

  if (!input.ok) {
    return {
      message: input.error || "Checkout failed. This attempt will be retried with the same reservation key.",
      followCheckout: false,
      mintNextKey: false,
    };
  }

  if (input.needsReconciliation) {
    return {
      message: `A checkout is already open for ${reference}. Reconcile that payment before starting another.`,
      followCheckout: false,
      mintNextKey: false,
    };
  }

  if (isTerminalPurchaseStatus(input.status) && input.status === "settled") {
    return {
      message: `This purchase is already settled (${reference}).`,
      followCheckout: false,
      mintNextKey: true,
    };
  }

  if (isTerminalPurchaseStatus(input.status)) {
    return {
      message: `The previous attempt is ${input.status}. Continue to checkout starts a new reservation.`,
      followCheckout: false,
      mintNextKey: true,
    };
  }

  if (input.checkoutUrl) {
    return { message: "", followCheckout: true, mintNextKey: false };
  }

  return {
    message: "Checkout did not return a payment page. This attempt keeps the same reservation key.",
    followCheckout: false,
    mintNextKey: false,
  };
}
