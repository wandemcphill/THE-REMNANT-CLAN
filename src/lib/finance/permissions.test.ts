import { describe, expect, it } from "vitest";
import {
  canTransferTreasury,
  canViewTreasuryHistory,
  canViewTreasuryPage,
  treasuryPermissionActive,
} from "@/lib/finance/permissions";

const base = {
  can_transfer: false,
  can_view_treasury: false,
  can_view_history: false,
  max_transaction_amount: null,
  daily_transfer_limit: null,
  approval_threshold: null,
  expires_at: null,
  active: true,
};

describe("treasury ACL", () => {
  it("does not grant page access from active row alone", () => {
    expect(treasuryPermissionActive(base)).toBe(true);
    expect(canViewTreasuryPage(false, base)).toBe(false);
  });

  it("requires can_view_treasury for page access", () => {
    expect(
      canViewTreasuryPage(false, { ...base, can_view_treasury: true })
    ).toBe(true);
  });

  it("gates transfer and history separately", () => {
    const transferOnly = { ...base, can_transfer: true };
    expect(canTransferTreasury(false, transferOnly)).toBe(true);
    expect(canViewTreasuryPage(false, transferOnly)).toBe(false);
    expect(canViewTreasuryHistory(false, transferOnly)).toBe(false);

    const historyOnly = { ...base, can_view_history: true, can_view_treasury: true };
    expect(canViewTreasuryHistory(false, historyOnly)).toBe(true);
    expect(canTransferTreasury(false, historyOnly)).toBe(false);
  });

  it("owner bypasses capability flags", () => {
    expect(canViewTreasuryPage(true, null)).toBe(true);
    expect(canTransferTreasury(true, null)).toBe(true);
    expect(canViewTreasuryHistory(true, null)).toBe(true);
  });
});
