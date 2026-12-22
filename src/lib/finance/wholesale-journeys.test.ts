import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decideWholesaleCheckout,
  isTerminalPurchaseStatus,
} from "@/lib/finance/wholesale-attempt";
import { isKorapayCompatibleQty, multiplyRate, normalizeCoinAmount } from "@/lib/finance/money";
import { jsJsonStringify, korapayProvider } from "@/lib/finance/providers/korapay";
import { paystackProvider } from "@/lib/finance/providers/paystack";
import {
  configuredFinanceWorkerSecret,
  financeWorkerSecretMatches,
  pickFinanceWorkerSecretHeader,
} from "@/lib/finance/worker-auth";

/**
 * FP-WHOLESALE journey contracts — fixtures/mocks only (no live Paystack/Korapay).
 * Covers checkout attempt decisions, webhook signature denials, and recover worker gate.
 */

const ENV_KEYS = [
  "PAYSTACK_SECRET_KEY",
  "KORAPAY_WEBHOOK_SECRET",
  "KORAPAY_SECRET_KEY",
  "TRC_FINANCE_WORKER_SECRET",
  "DISPATCH_SECRET",
] as const;

const saved: Record<(typeof ENV_KEYS)[number], string | undefined> = {
  PAYSTACK_SECRET_KEY: undefined,
  KORAPAY_WEBHOOK_SECRET: undefined,
  KORAPAY_SECRET_KEY: undefined,
  TRC_FINANCE_WORKER_SECRET: undefined,
  DISPATCH_SECRET: undefined,
};

function snapshotEnv() {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function clearFinanceEnv() {
  for (const key of ENV_KEYS) delete process.env[key];
}

snapshotEnv();
afterEach(() => {
  restoreEnv();
  vi.restoreAllMocks();
});

describe("FP-WHOLESALE checkout journey (fixtures)", () => {
  const WHOLESALE_RATE = "0.80";

  it("prices a Paystack-compatible qty at the snapshotted wholesale rate", () => {
    const qty = normalizeCoinAmount(100);
    expect(multiplyRate(qty, WHOLESALE_RATE)).toBe("80");
    expect(isKorapayCompatibleQty(qty, WHOLESALE_RATE)).toBe(true);
  });

  it("rejects Korapay checkout when fiat would not be whole NGN", () => {
    // 1 coin × ₦0.80 = ₦0.80 → Korapay whole-naira gate fails (checkout route 400).
    expect(isKorapayCompatibleQty(1, WHOLESALE_RATE)).toBe(false);
    expect(isKorapayCompatibleQty(5, WHOLESALE_RATE)).toBe(true);
  });

  it("keeps the same reservation key on provider rejection (no mint)", () => {
    const decision = decideWholesaleCheckout({
      ok: false,
      error: "Paystack rejected the session",
    });
    expect(decision.followCheckout).toBe(false);
    expect(decision.mintNextKey).toBe(false);
    expect(decision.message).toMatch(/Paystack rejected/);
  });

  it("follows a mock checkout URL without retiring the idempotency key", () => {
    const decision = decideWholesaleCheckout({
      ok: true,
      status: "payment_pending",
      checkoutUrl: "https://checkout.test/pay/PO-FIXTURE",
      reference: "PO-FIXTURE",
    });
    expect(decision.followCheckout).toBe(true);
    expect(decision.mintNextKey).toBe(false);
    expect(isTerminalPurchaseStatus("payment_pending")).toBe(false);
  });

  it("requires reconciliation when a pending order already has a provider stamp", () => {
    const decision = decideWholesaleCheckout({
      ok: true,
      status: "payment_pending",
      checkoutUrl: "",
      reference: "PO-REPLAY",
      needsReconciliation: true,
    });
    expect(decision.followCheckout).toBe(false);
    expect(decision.mintNextKey).toBe(false);
    expect(decision.message).toMatch(/PO-REPLAY/);
  });

  it("mints a new key only after a terminal settled/failed attempt", () => {
    expect(
      decideWholesaleCheckout({
        ok: true,
        status: "settled",
        reference: "PO-DONE",
        checkoutUrl: "",
      }).mintNextKey
    ).toBe(true);
    expect(
      decideWholesaleCheckout({
        ok: true,
        status: "failed",
        reference: "PO-FAIL",
      }).mintNextKey
    ).toBe(true);
  });
});

describe("FP-WHOLESALE webhook signature failure (fixtures)", () => {
  beforeEach(() => {
    clearFinanceEnv();
  });

  it("Paystack rejects missing, wrong-length, and wrong HMAC signatures", () => {
    const secret = "sk_test_wholesale_paystack_fixture";
    process.env.PAYSTACK_SECRET_KEY = secret;
    const rawBody = JSON.stringify({
      event: "charge.success",
      data: { reference: "PO-WH-1", amount: 8000, currency: "NGN", id: 99 },
    });
    const valid = createHmac("sha512", secret).update(rawBody, "utf8").digest("hex");

    expect(paystackProvider.verifyWebhookSignature(rawBody, null)).toBe(false);
    expect(paystackProvider.verifyWebhookSignature(rawBody, "")).toBe(false);
    expect(paystackProvider.verifyWebhookSignature(rawBody, "0".repeat(64))).toBe(false);
    expect(paystackProvider.verifyWebhookSignature(rawBody, "deadbeef")).toBe(false);
    expect(paystackProvider.verifyWebhookSignature(rawBody, valid.slice(0, -1) + "0")).toBe(
      false
    );
    expect(paystackProvider.verifyWebhookSignature(rawBody, valid)).toBe(true);
    expect(paystackProvider.verifyWebhookSignature(rawBody, valid.toUpperCase())).toBe(true);
  });

  it("Paystack pickSignatureHeader reads current and legacy header names", () => {
    expect(
      paystackProvider.pickSignatureHeader(
        new Headers({ "paystack-signature": "abc" })
      )
    ).toBe("abc");
    expect(
      paystackProvider.pickSignatureHeader(
        new Headers({ "x-paystack-signature": "legacy" })
      )
    ).toBe("legacy");
    expect(paystackProvider.pickSignatureHeader(new Headers())).toBeNull();
  });

  it("Korapay rejects missing, wrong, and body-tampered signatures", () => {
    const secret = "korapay_webhook_fixture_secret";
    process.env.KORAPAY_WEBHOOK_SECRET = secret;
    const data = { amount: 80, currency: "NGN", reference: "PO-WH-2", status: "success" };
    const digest = createHmac("sha256", secret).update(jsJsonStringify(data)).digest("hex");

    expect(korapayProvider.verifyWebhookSignature("", null, data)).toBe(false);
    expect(korapayProvider.verifyWebhookSignature("", "0".repeat(64), data)).toBe(false);
    expect(
      korapayProvider.verifyWebhookSignature("", digest, { ...data, amount: 81 })
    ).toBe(false);
    expect(korapayProvider.verifyWebhookSignature("", digest, data)).toBe(true);
  });
});

describe("FP-WHOLESALE recover scheduler gate (TRC_FINANCE_WORKER_SECRET)", () => {
  beforeEach(() => {
    clearFinanceEnv();
  });

  it("fail-closes when TRC_FINANCE_WORKER_SECRET and DISPATCH_SECRET are unset", () => {
    expect(configuredFinanceWorkerSecret()).toBeNull();
    expect(financeWorkerSecretMatches("anything")).toBe(false);
    expect(financeWorkerSecretMatches(null)).toBe(false);
    expect(financeWorkerSecretMatches("")).toBe(false);
  });

  it("accepts only an exact TRC_FINANCE_WORKER_SECRET match", () => {
    const secret = "trc-finance-worker-test-secret-a1b2";
    process.env.TRC_FINANCE_WORKER_SECRET = secret;
    expect(configuredFinanceWorkerSecret()).toBe(secret);
    expect(financeWorkerSecretMatches(secret)).toBe(true);
    expect(financeWorkerSecretMatches(` ${secret} `)).toBe(false);
    expect(financeWorkerSecretMatches("short")).toBe(false);
    expect(financeWorkerSecretMatches(`${secret}-extra`)).toBe(false);
    expect(financeWorkerSecretMatches("trc-finance-worker-test-secret-XXXX")).toBe(false);
  });

  it("falls back to DISPATCH_SECRET when the primary is unset", () => {
    process.env.DISPATCH_SECRET = "legacy-dispatch-secret-9f0e";
    expect(configuredFinanceWorkerSecret()).toBe("legacy-dispatch-secret-9f0e");
    expect(financeWorkerSecretMatches("legacy-dispatch-secret-9f0e")).toBe(true);
    expect(financeWorkerSecretMatches("wrong")).toBe(false);
  });

  it("prefers TRC_FINANCE_WORKER_SECRET over DISPATCH_SECRET", () => {
    process.env.TRC_FINANCE_WORKER_SECRET = "primary-worker-secret";
    process.env.DISPATCH_SECRET = "legacy-dispatch-secret-9f0e";
    expect(configuredFinanceWorkerSecret()).toBe("primary-worker-secret");
    expect(financeWorkerSecretMatches("primary-worker-secret")).toBe(true);
    expect(financeWorkerSecretMatches("legacy-dispatch-secret-9f0e")).toBe(false);
  });

  it("picks x-trc-worker-secret or Bearer token like the Actions scheduler", () => {
    expect(
      pickFinanceWorkerSecretHeader(new Headers({ "x-trc-worker-secret": "from-header" }))
    ).toBe("from-header");
    expect(
      pickFinanceWorkerSecretHeader(new Headers({ authorization: "Bearer from-bearer" }))
    ).toBe("from-bearer");
    expect(pickFinanceWorkerSecretHeader(new Headers())).toBeNull();
  });
});

describe("FP-WHOLESALE recover route gate (mocked recover + session)", () => {
  beforeEach(() => {
    clearFinanceEnv();
    vi.resetModules();
  });

  async function loadRecoverRoute(mocks: {
    recover?: ReturnType<typeof vi.fn>;
    recoverDirect?: ReturnType<typeof vi.fn>;
    createClient?: ReturnType<typeof vi.fn>;
  }) {
    const recover = mocks.recover ?? vi.fn(async () => ({ released: 0 }));
    const recoverDirect = mocks.recoverDirect ?? vi.fn(async () => ({ scanned: 0, released: 0, settled: 0, manualReview: 0 }));
    const createClient =
      mocks.createClient ??
      vi.fn(async () => ({
        auth: { getUser: async () => ({ data: { user: null } }) },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null }),
            }),
          }),
        }),
      }));

    vi.doMock("@/lib/finance/wholesale", () => ({
      recoverStaleWholesaleOrders: recover,
    }));
    vi.doMock("@/lib/finance/member-purchase", () => ({
      recoverStaleDirectMemberPurchaseOrders: recoverDirect,
    }));
    vi.doMock("@/lib/supabase/server", () => ({ createClient }));

    const mod = await import("@/app/api/finance/wholesale/recover/route");
    return { POST: mod.POST, recover, createClient };
  }

  it("denies unauthenticated callers without a matching worker secret (401)", async () => {
    process.env.TRC_FINANCE_WORKER_SECRET = "trc-finance-worker-test-secret-a1b2";
    const { POST, recover } = await loadRecoverRoute({});
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/recover", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      })
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in required" });
    expect(recover).not.toHaveBeenCalled();
  });

  it("denies a wrong x-trc-worker-secret without an owner session (401)", async () => {
    process.env.TRC_FINANCE_WORKER_SECRET = "trc-finance-worker-test-secret-a1b2";
    const { POST, recover } = await loadRecoverRoute({});
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/recover", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-trc-worker-secret": "wrong-secret",
        },
        body: "{}",
      })
    );
    expect(res.status).toBe(401);
    expect(recover).not.toHaveBeenCalled();
  });

  it("allows the Actions scheduler when TRC_FINANCE_WORKER_SECRET matches", async () => {
    const secret = "trc-finance-worker-test-secret-a1b2";
    process.env.TRC_FINANCE_WORKER_SECRET = secret;
    const { POST, recover, createClient } = await loadRecoverRoute({
      recover: vi.fn(async () => ({ released: 2, scanned: 2 })),
      recoverDirect: vi.fn(async () => ({ scanned: 0, released: 0, settled: 0, manualReview: 0 })),
    });
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/recover", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-trc-worker-secret": secret,
        },
        body: JSON.stringify({ maxAgeHours: 24 }),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, maxAgeHours: 24, released: 2, directMemberPurchases: { scanned: 0, released: 0 } });
    expect(recover).toHaveBeenCalledWith(24);
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("FP-WHOLESALE webhook routes reject bad signatures (mocked settlement)", () => {
  beforeEach(() => {
    clearFinanceEnv();
    vi.resetModules();
  });

  it("Paystack webhook returns 401 before settlement on invalid signature", async () => {
    process.env.PAYSTACK_SECRET_KEY = "sk_test_wholesale_paystack_fixture";
    const settle = vi.fn();
    vi.doMock("@/lib/finance/wholesale", () => ({ settleVerifiedPurchase: settle }));
    vi.doMock("@/lib/automation-auth", () => ({ createServiceRoleClient: () => null }));

    const { POST } = await import("@/app/api/webhooks/paystack/route");
    const rawBody = JSON.stringify({
      event: "charge.success",
      data: { reference: "PO-BAD", amount: 8000, currency: "NGN", id: 1 },
    });
    const res = await POST(
      new Request("http://localhost/api/webhooks/paystack", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "paystack-signature": "0".repeat(128),
        },
        body: rawBody,
      })
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid signature" });
    expect(settle).not.toHaveBeenCalled();
  });

  it("Korapay webhook returns 401 before settlement on invalid signature", async () => {
    process.env.KORAPAY_WEBHOOK_SECRET = "korapay_webhook_fixture_secret";
    const settle = vi.fn();
    vi.doMock("@/lib/finance/wholesale", () => ({ settleVerifiedPurchase: settle }));
    vi.doMock("@/lib/automation-auth", () => ({ createServiceRoleClient: () => null }));

    const { POST } = await import("@/app/api/webhooks/korapay/route");
    const rawBody = JSON.stringify({
      event: "charge.success",
      data: { amount: 80, currency: "NGN", reference: "PO-BAD", status: "success" },
    });
    const res = await POST(
      new Request("http://localhost/api/webhooks/korapay", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-korapay-signature": "0".repeat(64),
        },
        body: rawBody,
      })
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid signature" });
    expect(settle).not.toHaveBeenCalled();
  });
});

describe("FP-WHOLESALE checkout route gates (mocked initiate)", () => {
  beforeEach(() => {
    clearFinanceEnv();
    vi.resetModules();
  });

  function mockSupabase(opts: {
    user?: { id: string } | null;
    profile?: { username: string; display_name: string } | null;
    traderStatus?: string | null;
  }) {
    const user = opts.user === undefined ? { id: "u-trader" } : opts.user;
    const profile =
      opts.profile === undefined
        ? { username: "trader1", display_name: "Trader One" }
        : opts.profile;
    const traderStatus = opts.traderStatus === undefined ? "approved" : opts.traderStatus;

    return vi.fn(async () => ({
      auth: {
        getUser: async () => ({ data: { user } }),
      },
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: profile }),
              }),
            }),
          };
        }
        if (table === "trc_trader_profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: traderStatus ? { status: traderStatus } : null,
                }),
              }),
            }),
          };
        }
        throw new Error(`unexpected table ${table}`);
      },
    }));
  }

  async function loadCheckoutRoute(args: {
    createClient: ReturnType<typeof vi.fn>;
    initiate?: ReturnType<typeof vi.fn>;
    rate?: string;
  }) {
    const initiate =
      args.initiate ??
      vi.fn(async () => ({
        order: {
          id: "ord-1",
          internal_reference: "PO-1",
          fiat_amount: "80",
          wholesale_rate_snapshot: "0.80",
          status: "payment_pending",
        },
        checkout: { checkout_url: "https://checkout.test/pay" },
      }));
    const getWholesaleSellRateNgn = vi.fn(async () => args.rate ?? "0.80");

    vi.doMock("@/lib/supabase/server", () => ({ createClient: args.createClient }));
    vi.doMock("@/lib/finance/wholesale", () => ({
      getWholesaleSellRateNgn,
      initiateWholesaleCheckout: initiate,
    }));

    const mod = await import("@/app/api/finance/wholesale/checkout/route");
    return { POST: mod.POST, initiate, getWholesaleSellRateNgn };
  }

  it("requires sign-in before wholesale checkout", async () => {
    const { POST, initiate } = await loadCheckoutRoute({
      createClient: mockSupabase({ user: null }),
    });
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/checkout", {
        method: "POST",
        body: JSON.stringify({
          coinQty: 100,
          provider: "paystack",
          idempotencyKey: "k1",
        }),
      })
    );
    expect(res.status).toBe(401);
    expect(initiate).not.toHaveBeenCalled();
  });

  it("forbids non-approved traders", async () => {
    const { POST, initiate } = await loadCheckoutRoute({
      createClient: mockSupabase({ traderStatus: "pending" }),
    });
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/checkout", {
        method: "POST",
        body: JSON.stringify({
          coinQty: 100,
          provider: "paystack",
          idempotencyKey: "k1",
        }),
      })
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: expect.stringMatching(/approved traders/i),
    });
    expect(initiate).not.toHaveBeenCalled();
  });

  it("rejects Korapay qty that is not whole-NGN at the wholesale rate", async () => {
    const { POST, initiate } = await loadCheckoutRoute({
      createClient: mockSupabase({}),
      rate: "0.80",
    });
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/checkout", {
        method: "POST",
        body: JSON.stringify({
          coinQty: 1,
          provider: "korapay",
          idempotencyKey: "k1",
        }),
      })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: expect.stringMatching(/whole NGN/i),
    });
    expect(initiate).not.toHaveBeenCalled();
  });

  it("returns a mocked Paystack checkout session for an approved trader", async () => {
    const initiate = vi.fn(async () => ({
      order: {
        id: "ord-1",
        internal_reference: "PO-OK",
        fiat_amount: "80",
        wholesale_rate_snapshot: "0.80",
        status: "payment_pending",
      },
      checkout: { checkout_url: "https://checkout.test/pay/PO-OK" },
    }));
    const { POST } = await loadCheckoutRoute({
      createClient: mockSupabase({}),
      initiate,
    });
    const res = await POST(
      new Request("http://localhost/api/finance/wholesale/checkout", {
        method: "POST",
        body: JSON.stringify({
          coinQty: 100,
          provider: "paystack",
          idempotencyKey: "idem-ok",
        }),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      orderId: "ord-1",
      reference: "PO-OK",
      checkoutUrl: "https://checkout.test/pay/PO-OK",
      fiatAmount: "80",
      status: "payment_pending",
    });
    expect(initiate).toHaveBeenCalledWith(
      expect.objectContaining({
        coinQty: "100",
        provider: "paystack",
        idempotencyKey: "idem-ok",
        username: "trader1",
      })
    );
  });
});
