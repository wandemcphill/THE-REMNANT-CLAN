import { describe, expect, it } from "vitest";
import {
  decideWholesaleCheckout,
  isTerminalPurchaseStatus,
  wholesaleReleaseFailureMessage,
} from "@/lib/finance/wholesale-attempt";

describe("wholesale checkout attempt", () => {
  it("keeps the reservation key when reconciliation is required", () => {
    const decision = decideWholesaleCheckout({
      ok: true,
      status: "payment_pending",
      checkoutUrl: "",
      reference: "PO-1",
      needsReconciliation: true,
    });
    expect(decision.followCheckout).toBe(false);
    expect(decision.mintNextKey).toBe(false);
    expect(decision.message).toMatch(/PO-1/);
    expect(decision.message).not.toMatch(/failed/i);
  });

  it("does not call a missing checkout URL a failure that starts a new reservation", () => {
    const decision = decideWholesaleCheckout({
      ok: false,
      error: "Paystack rejected the session",
    });
    expect(decision.mintNextKey).toBe(false);
    expect(decision.message).toMatch(/Paystack rejected/);
  });

  it("mints a new key only after a terminal order", () => {
    expect(isTerminalPurchaseStatus("payment_pending")).toBe(false);
    expect(isTerminalPurchaseStatus("settled")).toBe(true);
    const settled = decideWholesaleCheckout({
      ok: true,
      status: "settled",
      reference: "PO-2",
      checkoutUrl: "",
    });
    expect(settled.mintNextKey).toBe(true);
    expect(settled.message).toMatch(/already settled/);
    const failed = decideWholesaleCheckout({
      ok: true,
      status: "failed",
      reference: "PO-3",
    });
    expect(failed.mintNextKey).toBe(true);
  });

  it("follows a real checkout URL without retiring the key", () => {
    const decision = decideWholesaleCheckout({
      ok: true,
      status: "payment_pending",
      checkoutUrl: "https://checkout.example/pay",
      reference: "PO-4",
    });
    expect(decision.followCheckout).toBe(true);
    expect(decision.mintNextKey).toBe(false);
  });

  it("includes a failed inventory release instead of hiding it", () => {
    expect(wholesaleReleaseFailureMessage("card declined", "lock timeout")).toMatch(
      /could not be released: lock timeout/
    );
    expect(wholesaleReleaseFailureMessage("card declined", "lock timeout")).toMatch(
      /card declined/
    );
  });
});
