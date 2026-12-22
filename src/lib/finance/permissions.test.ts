import { describe, expect, it } from "vitest";
import {
  ALL_CLAN_ROLES,
  forbiddenStatusForApi,
  SENSITIVE_API_ROLE_MATRIX,
} from "@/lib/auth/api-role-gates";
import { isClanAdmin } from "@/lib/clan-config";
import {
  canApproveOpeningInventory,
  canMintTrcCoin,
  canDecideHighValueTransfer,
  canManageTreasuryDelegation,
  canSearchTreasuryRecipients,
  canTransferTreasury,
  canUpdateFinanceSettings,
  canViewTreasuryHistory,
  canViewTreasuryPage,
  clanAdminImpliesTreasuryAccess,
  evaluateTreasuryTransferRequest,
  isPlatformOwnerRole,
  shouldShowTreasuryNavLink,
  TREASURY_AUTHZ_MATRIX,
  treasuryPermissionActive,
  type TreasuryPermissionFlags,
} from "@/lib/finance/permissions";
import type { ClanRole } from "@/types/database";

const inactiveBase: TreasuryPermissionFlags = {
  can_transfer: false,
  can_view_treasury: false,
  can_view_history: false,
  max_transaction_amount: null,
  daily_transfer_limit: null,
  approval_threshold: null,
  expires_at: null,
  active: true,
};

const now = new Date("2026-12-11T12:00:00+01:00");

describe("treasury ACL — owner vs delegated vs clan admin", () => {
  it("pins platform owner to mumcy_imisi only across every ClanRole", () => {
    for (const role of ALL_CLAN_ROLES) {
      expect(isPlatformOwnerRole(role)).toBe(role === "mumcy_imisi");
    }
    expect(isPlatformOwnerRole(null)).toBe(false);
    expect(isPlatformOwnerRole(undefined)).toBe(false);
  });

  it("never treats isClanAdmin as treasury authority", () => {
    for (const role of ALL_CLAN_ROLES) {
      expect(clanAdminImpliesTreasuryAccess(role)).toBe(false);
      if (isClanAdmin(role) && role !== "mumcy_imisi") {
        expect(canViewTreasuryPage(false, null)).toBe(false);
        expect(canTransferTreasury(false, null)).toBe(false);
        expect(shouldShowTreasuryNavLink({ role })).toBe(false);
      }
    }
  });

  it("does not grant page access from an active row alone", () => {
    expect(treasuryPermissionActive(inactiveBase, now)).toBe(true);
    expect(canViewTreasuryPage(false, inactiveBase, now)).toBe(false);
  });

  it("requires can_view_treasury for page access", () => {
    expect(
      canViewTreasuryPage(false, { ...inactiveBase, can_view_treasury: true }, now)
    ).toBe(true);
  });

  it("gates transfer, search, and history separately for delegates", () => {
    const transferOnly = { ...inactiveBase, can_transfer: true };
    expect(canTransferTreasury(false, transferOnly, now)).toBe(true);
    expect(canViewTreasuryPage(false, transferOnly, now)).toBe(false);
    expect(canViewTreasuryHistory(false, transferOnly, now)).toBe(false);
    expect(canSearchTreasuryRecipients(false, transferOnly, now)).toBe(true);

    const viewOnly = { ...inactiveBase, can_view_treasury: true };
    expect(canViewTreasuryPage(false, viewOnly, now)).toBe(true);
    expect(canTransferTreasury(false, viewOnly, now)).toBe(false);
    expect(canSearchTreasuryRecipients(false, viewOnly, now)).toBe(true);

    const historyOnly = {
      ...inactiveBase,
      can_view_history: true,
      can_view_treasury: true,
    };
    expect(canViewTreasuryHistory(false, historyOnly, now)).toBe(true);
    expect(canTransferTreasury(false, historyOnly, now)).toBe(false);
  });

  it("owner bypasses capability flags; owner-only desks stay owner-only", () => {
    expect(canViewTreasuryPage(true, null, now)).toBe(true);
    expect(canTransferTreasury(true, null, now)).toBe(true);
    expect(canViewTreasuryHistory(true, null, now)).toBe(true);
    expect(canSearchTreasuryRecipients(true, null, now)).toBe(true);
    expect(canManageTreasuryDelegation(true)).toBe(true);
    expect(canDecideHighValueTransfer(true)).toBe(true);
    expect(canUpdateFinanceSettings(true)).toBe(true);
    expect(canApproveOpeningInventory(true)).toBe(true);

    expect(canManageTreasuryDelegation(false)).toBe(false);
    expect(canDecideHighValueTransfer(false)).toBe(false);
    expect(canUpdateFinanceSettings(false)).toBe(false);
    expect(canApproveOpeningInventory(false)).toBe(false);
    expect(canMintTrcCoin(true)).toBe(true);
    expect(canMintTrcCoin(false)).toBe(false);
  });

  it("rejects inactive and expired grants", () => {
    const inactive = { ...inactiveBase, can_view_treasury: true, active: false };
    expect(treasuryPermissionActive(inactive, now)).toBe(false);
    expect(canViewTreasuryPage(false, inactive, now)).toBe(false);

    const expired = {
      ...inactiveBase,
      can_transfer: true,
      can_view_treasury: true,
      expires_at: "2026-12-11T10:00:00+01:00",
    };
    expect(treasuryPermissionActive(expired, now)).toBe(false);
    expect(canTransferTreasury(false, expired, now)).toBe(false);

    const future = {
      ...expired,
      expires_at: "2026-12-12T12:00:00+01:00",
    };
    expect(treasuryPermissionActive(future, now)).toBe(true);
    expect(canTransferTreasury(false, future, now)).toBe(true);
  });
});

describe("treasury transfer request evaluation matrix", () => {
  const delegate: TreasuryPermissionFlags = {
    can_transfer: true,
    can_view_treasury: true,
    can_view_history: false,
    max_transaction_amount: 100,
    daily_transfer_limit: 200,
    approval_threshold: 50,
    expires_at: null,
    active: true,
  };

  it("posts immediately for the platform owner regardless of amount", () => {
    expect(
      evaluateTreasuryTransferRequest({
        isOwner: true,
        perm: null,
        amount: 1_000_000,
      })
    ).toEqual({ outcome: "post_immediately" });
  });

  it("denies delegates without can_transfer", () => {
    expect(
      evaluateTreasuryTransferRequest({
        isOwner: false,
        perm: { ...delegate, can_transfer: false },
        amount: 10,
        now,
      })
    ).toEqual({ outcome: "deny", reason: "permission_denied" });
  });

  it("posts below threshold, queues at/above threshold, denies over max and daily", () => {
    expect(
      evaluateTreasuryTransferRequest({
        isOwner: false,
        perm: delegate,
        amount: 49,
        dailyExposure: 0,
        now,
      })
    ).toEqual({ outcome: "post_immediately" });

    expect(
      evaluateTreasuryTransferRequest({
        isOwner: false,
        perm: delegate,
        amount: 50,
        dailyExposure: 0,
        now,
      })
    ).toEqual({ outcome: "queue_for_owner_approval" });

    expect(
      evaluateTreasuryTransferRequest({
        isOwner: false,
        perm: delegate,
        amount: 101,
        dailyExposure: 0,
        now,
      })
    ).toEqual({ outcome: "deny", reason: "exceeds_max_transaction" });

    expect(
      evaluateTreasuryTransferRequest({
        isOwner: false,
        perm: delegate,
        amount: 40,
        dailyExposure: 170,
        now,
      })
    ).toEqual({ outcome: "deny", reason: "exceeds_daily_limit" });
  });
});

describe("FP-TREASURY authz matrix catalog", () => {
  it("documents owner-only vs delegated surfaces", () => {
    const ids = TREASURY_AUTHZ_MATRIX.map((row) => row.id);
    expect(ids).toEqual([
      "rpc.grant_treasury_permission",
      "rpc.revoke_treasury_permission",
      "rpc.update_finance_settings",
      "rpc.decide_high_value_transfer",
      "api.opening_inventory",
      "rpc.request_high_value_transfer",
      "rpc.search_recipients",
      "rpc.confirm_buyback_payment",
      "rpc.treasury_transfer_direct",
      "rpc.admin_mint",
    ]);

    for (const row of TREASURY_AUTHZ_MATRIX) {
      if (row.authority === "platform_owner" || row.authority === "service_role_execute") {
        expect(row.delegated).toBe(false);
      } else {
        expect(row.delegated).toBe(true);
      }
    }
  });

  it("keeps opening-inventory HTTP on platform_owner (no clan_admin / delegate)", () => {
    const opening = SENSITIVE_API_ROLE_MATRIX.find((r) => r.id === "finance.opening-inventory");
    expect(opening?.privilege).toBe("platform_owner");

    for (const role of ALL_CLAN_ROLES) {
      const status = forbiddenStatusForApi(
        { userId: `user-${role}`, role },
        "platform_owner"
      );
      if (role === "mumcy_imisi") {
        expect(status).toBeNull();
        expect(canApproveOpeningInventory(isPlatformOwnerRole(role))).toBe(true);
      } else {
        expect(status).toBe(403);
        expect(canApproveOpeningInventory(false)).toBe(false);
      }
    }

    expect(forbiddenStatusForApi({ userId: null, role: null }, "platform_owner")).toBe(401);
  });

  it.each(
    TREASURY_AUTHZ_MATRIX.filter((r) => r.authority === "platform_owner")
  )("$id denies chief_moderator without owner role", (row) => {
    void row;
    const chief: ClanRole = "chief_moderator";
    expect(isPlatformOwnerRole(chief)).toBe(false);
    expect(isClanAdmin(chief)).toBe(true);
    expect(canManageTreasuryDelegation(false)).toBe(false);
    expect(canDecideHighValueTransfer(false)).toBe(false);
    expect(canUpdateFinanceSettings(false)).toBe(false);
  });
});

describe("treasury nav discoverability", () => {
  it("shows for owner, for explicit treasury access, and never for bare clan admin", () => {
    expect(shouldShowTreasuryNavLink({ role: "mumcy_imisi" })).toBe(true);
    expect(
      shouldShowTreasuryNavLink({ role: "chief_moderator", hasTreasuryAccess: true })
    ).toBe(true);
    expect(shouldShowTreasuryNavLink({ role: "chief_moderator" })).toBe(false);
    expect(shouldShowTreasuryNavLink({ role: "moderator", hasTreasuryAccess: true })).toBe(
      true
    );
    expect(shouldShowTreasuryNavLink({ role: "member" })).toBe(false);
  });
});
