import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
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

  it("Korapay webhook matching uses the queryable reference", () => {
    const event = korapayProvider.parseWebhook({
      event: "charge.success",
      data: {
        reference: "KPY-QUERY-REFERENCE",
        payment_reference: "MERCHANT-REFERENCE",
        amount: 110,
        currency: "NGN",
        status: "success",
      },
    });
    expect(event.provider_reference).toBe("KPY-QUERY-REFERENCE");
  });

  it("Korapay verification returns amount_accepted for settlement", async () => {
    const previousFetch = globalThis.fetch;
    const previousSecret = process.env.KORAPAY_SECRET_KEY;
    process.env.KORAPAY_SECRET_KEY = "test_korapay_secret";
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: true,
        data: {
          reference: "KPY-QUERY-REFERENCE",
          status: "success",
          amount: "110.00",
          amount_paid: "100.00",
          amount_accepted: "100.00",
          currency: "NGN",
        },
      }),
    }) as unknown as typeof fetch;

    try {
      const result = await korapayProvider.verifyPayment("KPY-QUERY-REFERENCE");
      expect(result.status).toBe("success");
      expect(result.amount_ngn).toBe("100");
    } finally {
      globalThis.fetch = previousFetch;
      if (previousSecret === undefined) delete process.env.KORAPAY_SECRET_KEY;
      else process.env.KORAPAY_SECRET_KEY = previousSecret;
    }
  });

  it("rejects non whole-naira Korapay qty at 0.80", () => {
    expect(isKorapayCompatibleQty(1)).toBe(false);
    expect(isKorapayCompatibleQty(5)).toBe(true);
  });
});
