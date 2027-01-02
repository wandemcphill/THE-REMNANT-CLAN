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
  normalizeWhatsAppNumber,
  whatsappChatUrl,
} from "@/lib/finance/p2p-party";

describe("customer marketplace actions", () => {
  it("allows only the trader to confirm TRC Coin transfers", () => {
    expect(customerOrderAction("user_buys", "payment_pending")).toBe("wait_for_trader_release");
    expect(customerOrderAction("user_buys", "payment_confirming")).toBe("wait_for_trader_release");
    expect(customerOrderAction("user_sells", "payment_pending")).toBe("wait_for_trader_release");
    expect(customerOrderAction("user_sells", "payment_confirming")).toBe("wait_for_trader_release");
    expect(traderOrderAction("user_buys", "payment_pending")).toBe("confirm_payment");
    expect(traderOrderAction("user_sells", "payment_confirming")).toBe("confirm_payment");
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
    expect(customerCanDispute("payment_confirming")).toBe(false);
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

  it("explains trader-only confirmation and immediate TRC Coin release", () => {
    expect(openedOrderMessage("buy", "OPay")).toMatch(/locked in escrow/i);
    expect(openedOrderMessage("buy", "OPay")).toMatch(/WhatsApp/i);
    expect(openedOrderMessage("buy", "OPay")).toMatch(/Only the trader confirms/i);
    expect(openedOrderMessage("buy", "OPay")).toMatch(/dispute/i);
    expect(openedOrderMessage("buy", "OPay")).toMatch(/released instantly/i);
    expect(openedOrderMessage("sell", "OPay")).toMatch(/released instantly/i);
    expect(openedOrderMessage("sell", "OPay")).toMatch(/before trader confirmation/i);
  });

  it("normalizes WhatsApp phones and generates a prefilled chat URL", () => {
    expect(normalizeWhatsAppNumber("+234 801-234-5678")).toBe("2348012345678");
    expect(normalizeWhatsAppNumber("08012345678")).toBe("2348012345678");
    expect(normalizeWhatsAppNumber("2348012345678")).toBe("2348012345678");
    expect(normalizeWhatsAppNumber("8012345678")).toBe("");
    expect(normalizeWhatsAppNumber("00971812345678")).toBe("971812345678");
    expect(normalizeWhatsAppNumber("123")).toBe("");
    expect(whatsappChatUrl("+2348012345678", "Hello trader")).toBe(
      "https://wa.me/2348012345678?text=Hello%20trader"
    );
    expect(whatsappChatUrl("", "Hello")).toBeNull();
  });
});
