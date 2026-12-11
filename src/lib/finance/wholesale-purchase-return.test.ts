import { describe, expect, it } from "vitest";
import { wholesalePurchaseReturnNotice } from "@/lib/finance/wholesale-purchase-return";
import type { TrcCoinPurchaseOrder } from "@/lib/finance/types";
import {
  DAILY_CLAIM_POOL_EMPTY_COPY,
  isDailyClaimPoolExhausted,
} from "@/lib/finance/wallet-integrity";

function order(
  overrides: Partial<TrcCoinPurchaseOrder> & Pick<TrcCoinPurchaseOrder, "internal_reference" | "status">
): TrcCoinPurchaseOrder {
  return {
    id: overrides.id ?? "po-1",
    trader_user_id: "t-1",
    asset_unit: "trc_coin",
    coin_qty: overrides.coin_qty ?? 100,
    fiat_amount: 80,
    wholesale_rate_snapshot: 0.8,
    provider: "paystack",
    internal_reference: overrides.internal_reference,
    provider_reference: null,
    status: overrides.status,
    expires_at: null,
    evidence_path: null,
    created_at: "2026-12-11T00:00:00Z",
    settled_at: null,
  };
}

describe("FUND-05 daily claim pool empty", () => {
  it("detects exhausted promotional allocation copy", () => {
    expect(isDailyClaimPoolExhausted("promotional allocation exhausted")).toBe(true);
    expect(isDailyClaimPoolExhausted("Already claimed today")).toBe(false);
    expect(DAILY_CLAIM_POOL_EMPTY_COPY).toMatch(/pool is empty/i);
  });
});

describe("FUND-06 wholesale purchase return", () => {
  it("returns null without a purchase ref", () => {
    expect(wholesalePurchaseReturnNotice(null, [])).toBeNull();
  });

  it("warns when the ref is missing from this wallet", () => {
    const notice = wholesalePurchaseReturnNotice("WH-missing", []);
    expect(notice?.tone).toBe("warning");
  });

  it("celebrates settled wholesale returns", () => {
    const notice = wholesalePurchaseReturnNotice("WH-1", [
      order({ internal_reference: "WH-1", status: "settled", coin_qty: 50 }),
    ]);
    expect(notice?.tone).toBe("success");
    expect(notice?.message).toMatch(/settled/i);
  });
});
