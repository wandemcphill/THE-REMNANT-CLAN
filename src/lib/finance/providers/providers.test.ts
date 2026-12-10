import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { jsJsonStringify, korapayProvider } from "@/lib/finance/providers/korapay";
import { ngnToKobo, isKorapayCompatibleQty } from "@/lib/finance/money";

describe("provider contracts", () => {
  it("Paystack amounts use kobo integers", () => {
    expect(ngnToKobo("80")).toBe(8000);
  });

  it("Korapay canonical JSON has no whitespace", () => {
    const s = jsJsonStringify({ b: 1, a: 2, "10": true });
    expect(s.includes(" ")).toBe(false);
    expect(s.startsWith('{"10"')).toBe(true);
  });

  it("Korapay HMAC uses data object stringify and accepts case-insensitive hex", () => {
    const data = { amount: 80, currency: "NGN" };
    const secret = "test_secret";
    const digest = createHmac("sha256", secret)
      .update(jsJsonStringify(data))
      .digest("hex");
    expect(digest).toHaveLength(64);

    const prev = process.env.KORAPAY_WEBHOOK_SECRET;
    process.env.KORAPAY_WEBHOOK_SECRET = secret;
    try {
      expect(korapayProvider.verifyWebhookSignature("", digest.toUpperCase(), data)).toBe(true);
      expect(korapayProvider.verifyWebhookSignature("", digest.toLowerCase(), data)).toBe(true);
      expect(korapayProvider.verifyWebhookSignature("", "0".repeat(64), data)).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.KORAPAY_WEBHOOK_SECRET;
      else process.env.KORAPAY_WEBHOOK_SECRET = prev;
    }
  });

  it("rejects non whole-naira Korapay qty at 0.80", () => {
    expect(isKorapayCompatibleQty(1)).toBe(false);
    expect(isKorapayCompatibleQty(5)).toBe(true);
  });
});
