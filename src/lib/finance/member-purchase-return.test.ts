import { describe, expect, it } from "vitest";
import { directMemberPurchaseReturnNotice } from "@/lib/finance/member-purchase-return";
import type { DirectMemberPurchaseOrder } from "@/lib/finance/member-purchase";

const order: DirectMemberPurchaseOrder = {
  id: "member-po-1",
  user_id: "member-1",
  coin_qty: 100,
  fiat_amount: 110,
  rate_snapshot: 1.1,
  provider: "paystack",
  internal_reference: "MD-TEST-1",
  provider_reference: "MD-TEST-1",
  checkout_url: "https://checkout.example.test",
  status: "settled",
  expires_at: null,
  reservation_txn_id: "reserve-1",
  settlement_txn_id: "settle-1",
  created_at: "2026-12-22T12:00:00.000Z",
  settled_at: "2026-12-22T12:01:00.000Z",
};

describe("direct member purchase return notice", () => {
  it("confirms the amount credited to the ordinary wallet after settlement", () => {
    const notice = directMemberPurchaseReturnNotice("MD-TEST-1", [order]);
    expect(notice?.title).toBe("TRC Coin purchase successful");
    expect(notice?.tone).toBe("success");
    expect(notice?.message).toContain("100 TRC");
    expect(notice?.message).toContain("ordinary wallet");
  });

  it("does not claim a pending provider payment has credited the wallet", () => {
    const notice = directMemberPurchaseReturnNotice("MD-TEST-1", [
      { ...order, status: "payment_pending", settled_at: null, settlement_txn_id: null },
    ]);
    expect(notice?.tone).toBe("info");
    expect(notice?.title).toBe("Payment confirmation pending");
    expect(notice?.message).toContain("only after payment is verified");
  });

  it("reports a missing order without claiming settlement", () => {
    const notice = directMemberPurchaseReturnNotice("MD-MISSING", []);
    expect(notice?.tone).toBe("warning");
    expect(notice?.order).toBeNull();
  });
});
