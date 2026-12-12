import { describe, expect, it } from "vitest";
import {
  assetLabel,
  customerCanCancel,
  customerCanDispute,
  customerOrderAction,
  exactOfferPaymentMethod,
  openedOrderMessage,
  offerPaymentMethods,
  p2pOrderIdempotencyKey,
  traderOrderAction,
} from "@/lib/finance/p2p-party";

describe("customer marketplace actions", () => {
  it("lets the buyer submit proof and the seller confirm release", () => {
    expect(customerOrderAction("user_buys", "payment_pending")).toBe("submit_proof");
    expect(customerOrderAction("user_buys", "proof_submitted")).toBe("wait_for_trader_release");
    expect(customerOrderAction("user_sells", "payment_pending")).toBe("wait_for_trader_proof");
    expect(customerOrderAction("user_sells", "proof_submitted")).toBe("confirm_release");
  });

  it("does not swap the fiat sender and the fiat receiver", () => {
    expect(customerOrderAction("user_buys", "proof_submitted")).not.toBe("confirm_release");
    expect(customerOrderAction("user_sells", "payment_pending")).not.toBe("submit_proof");
    expect(customerOrderAction("user_buys", "released")).toBe("none");
    expect(customerOrderAction("user_sells", "disputed")).toBe("none");
    expect(customerOrderAction("user_buys", "expired")).toBe("none");
    expect(customerOrderAction("user_sells", "refunded")).toBe("none");
  });

  it("opens a dispute only while payment, transfer, or proof is still in progress", () => {
    expect(customerCanDispute("payment_pending")).toBe(true);
    expect(customerCanDispute("proof_submitted")).toBe(true);
    expect(customerCanDispute("asset_transferred")).toBe(true);
    expect(customerCanDispute("disputed")).toBe(false);
    expect(customerCanDispute("released")).toBe(false);
    expect(customerCanDispute("created")).toBe(false);
    expect(customerCanCancel("payment_pending")).toBe(true);
    expect(customerCanCancel("proof_submitted")).toBe(false);
  });

  it("handles bilateral TikTok Coin buy and sell sequences cleanly", () => {
    expect(customerOrderAction("user_buys", "payment_pending", "tiktok_coin")).toBe(
      "submit_proof"
    );
    expect(customerOrderAction("user_buys", "proof_submitted", "tiktok_coin")).toBe(
      "wait_for_coin_transfer"
    );
    expect(customerOrderAction("user_buys", "asset_transferred", "tiktok_coin")).toBe(
      "confirm_release"
    );

    expect(traderOrderAction("user_buys", "proof_submitted", "tiktok_coin")).toBe(
      "submit_coin_transfer"
    );
    expect(traderOrderAction("user_buys", "asset_transferred", "tiktok_coin")).toBe(
      "wait_for_customer_release"
    );

    expect(customerOrderAction("user_sells", "payment_pending", "tiktok_coin")).toBe(
      "submit_coin_transfer"
    );
    expect(traderOrderAction("user_sells", "asset_transferred", "tiktok_coin")).toBe(
      "submit_proof"
    );
    expect(customerOrderAction("user_sells", "proof_submitted", "tiktok_coin")).toBe(
      "confirm_release"
    );
    expect(assetLabel("tiktok_coin")).toBe("TikTok Coins");
    expect(assetLabel("trc_coin")).toBe("TRC Coin");
  });
});

describe("offer payment method", () => {
  const methods = ["Bank transfer", "OPay"];

  it("sends an exact offer method and rejects the filter text", () => {
    expect(exactOfferPaymentMethod(methods, "Bank transfer")).toBe("Bank transfer");
    expect(exactOfferPaymentMethod(methods, "bank")).toBeNull();
    expect(exactOfferPaymentMethod(methods, "Bank")).toBeNull();
    expect(exactOfferPaymentMethod(methods, "  OPay  ")).toBe("OPay");
    expect(exactOfferPaymentMethod(methods, "")).toBeNull();
    expect(offerPaymentMethods("bank")).toEqual([]);
  });

  it("keeps one idempotency key for the same attempt", () => {
    const input = {
      offerId: "offer-1",
      customerUserId: "member-1",
      qty: "10",
      method: "OPay",
      rate: "0.80",
    };
    expect(p2pOrderIdempotencyKey(input)).toBe(p2pOrderIdempotencyKey(input));
    expect(p2pOrderIdempotencyKey(input)).toBe("p2p:offer-1:member-1:10:OPay:0.80");
    expect(p2pOrderIdempotencyKey({ ...input, method: "Bank transfer" })).not.toBe(
      p2pOrderIdempotencyKey(input)
    );
    const k1 = p2pOrderIdempotencyKey({ ...input, nonce: "nonce-a" });
    const k2 = p2pOrderIdempotencyKey({ ...input, nonce: "nonce-b" });
    expect(k1).toBe("p2p:offer-1:member-1:10:OPay:0.80:nonce-a");
    expect(k1).not.toBe(k2);
  });

  it("tells a buyer to submit proof and a seller to wait for release", () => {
    expect(openedOrderMessage("buy", "OPay")).toMatch(/submit proof/i);
    expect(openedOrderMessage("sell", "OPay")).toMatch(/confirm release/i);
    expect(openedOrderMessage("sell", "OPay")).not.toMatch(/submit proof/i);
  });
});
