import type { ClanRole } from "@/types/database";

/** Platform owner for treasury — never use isClanAdmin for this. */
export function isPlatformOwnerRole(role?: ClanRole | null): boolean {
  return role === "mumcy_imisi";
}

export type TreasuryPermissionFlags = {
  can_transfer: boolean;
  can_view_treasury: boolean;
  can_view_history: boolean;
  max_transaction_amount: string | number | null;
  daily_transfer_limit: string | number | null;
  approval_threshold: string | number | null;
  expires_at: string | null;
  active: boolean;
};

export function treasuryPermissionActive(
  perm: TreasuryPermissionFlags | null | undefined,
  now = new Date()
): boolean {
  if (!perm || !perm.active) return false;
  if (perm.expires_at && new Date(perm.expires_at).getTime() <= now.getTime()) {
    return false;
  }
  return true;
}

/** Page access: owner OR active grant with can_view_treasury. */
export function canViewTreasuryPage(
  isOwner: boolean,
  perm: TreasuryPermissionFlags | null | undefined,
  now = new Date()
): boolean {
  if (isOwner) return true;
  return treasuryPermissionActive(perm, now) && Boolean(perm?.can_view_treasury);
}

/** Only a platform-owner account may issue new TRC Coin supply. */
export function canMintTrcCoin(isOwner: boolean): boolean {
  return isOwner;
}

export function canTransferTreasury(
  isOwner: boolean,
  perm: TreasuryPermissionFlags | null | undefined,
  now = new Date()
): boolean {
  if (isOwner) return true;
  return treasuryPermissionActive(perm, now) && Boolean(perm?.can_transfer);
}

export function canViewTreasuryHistory(
  isOwner: boolean,
  perm: TreasuryPermissionFlags | null | undefined,
  now = new Date()
): boolean {
  if (isOwner) return true;
  return treasuryPermissionActive(perm, now) && Boolean(perm?.can_view_history);
}

/** Owner-only desk surfaces (grant/revoke, settings, opening inventory, high-value decide). */
export function canManageTreasuryDelegation(isOwner: boolean): boolean {
  return isOwner;
}

export function canDecideHighValueTransfer(isOwner: boolean): boolean {
  return isOwner;
}

export function canUpdateFinanceSettings(isOwner: boolean): boolean {
  return isOwner;
}

export function canApproveOpeningInventory(isOwner: boolean): boolean {
  return isOwner;
}

/**
 * Search recipients RPC allows owner OR active grant with
 * can_transfer OR can_view_treasury (mirrors `trc_treasury_search_recipients`).
 */
export function canSearchTreasuryRecipients(
  isOwner: boolean,
  perm: TreasuryPermissionFlags | null | undefined,
  now = new Date()
): boolean {
  if (isOwner) return true;
  if (!treasuryPermissionActive(perm, now)) return false;
  return Boolean(perm?.can_transfer || perm?.can_view_treasury);
}

/**
 * Clan admin (`mumcy_imisi` | `chief_moderator`) is NOT treasury authority.
 * Chiefs need an active `trc_coin_treasury_permissions` row.
 */
export function clanAdminImpliesTreasuryAccess(role?: ClanRole | null): boolean {
  void role;
  return false;
}

export function roleIsPlatformOwnerOnlyForTreasury(role?: ClanRole | null): boolean {
  return isPlatformOwnerRole(role) && !clanAdminImpliesTreasuryAccess(role);
}

function asFiniteNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export type TreasuryTransferEvaluation =
  | { outcome: "post_immediately" }
  | { outcome: "queue_for_owner_approval" }
  | {
      outcome: "deny";
      reason:
        | "permission_denied"
        | "exceeds_max_transaction"
        | "exceeds_daily_limit"
        | "invalid_amount";
    };

/**
 * Pure mirror of `trc_coin_request_high_value_transfer` limit gates for a non-owner
 * delegate (owner always posts immediately). `dailyExposure` = committed + pending UTC day.
 */
export function evaluateTreasuryTransferRequest(input: {
  isOwner: boolean;
  perm: TreasuryPermissionFlags | null | undefined;
  amount: string | number;
  dailyExposure?: string | number | null;
  now?: Date;
}): TreasuryTransferEvaluation {
  const amount = asFiniteNumber(input.amount);
  if (amount === null || amount <= 0) {
    return { outcome: "deny", reason: "invalid_amount" };
  }
  if (input.isOwner) {
    return { outcome: "post_immediately" };
  }
  if (!canTransferTreasury(false, input.perm, input.now)) {
    return { outcome: "deny", reason: "permission_denied" };
  }
  const maxTx = asFiniteNumber(input.perm?.max_transaction_amount ?? null);
  if (maxTx !== null && amount > maxTx) {
    return { outcome: "deny", reason: "exceeds_max_transaction" };
  }
  const dailyLimit = asFiniteNumber(input.perm?.daily_transfer_limit ?? null);
  if (dailyLimit !== null) {
    const exposure = asFiniteNumber(input.dailyExposure ?? 0) ?? 0;
    if (exposure + amount > dailyLimit) {
      return { outcome: "deny", reason: "exceeds_daily_limit" };
    }
  }
  const threshold = asFiniteNumber(input.perm?.approval_threshold ?? null);
  if (threshold !== null && amount >= threshold) {
    return { outcome: "queue_for_owner_approval" };
  }
  return { outcome: "post_immediately" };
}

/**
 * Catalog of treasury RPC / HTTP surfaces for FP-TREASURY matrix evidence.
 * `authority` is the gate the SQL/route must enforce (not isClanAdmin).
 */
export const TREASURY_AUTHZ_MATRIX = [
  {
    id: "rpc.grant_treasury_permission",
    surface: "trc_coin_grant_treasury_permission",
    authority: "platform_owner" as const,
    delegated: false,
  },
  {
    id: "rpc.revoke_treasury_permission",
    surface: "trc_coin_revoke_treasury_permission",
    authority: "platform_owner" as const,
    delegated: false,
  },
  {
    id: "rpc.update_finance_settings",
    surface: "trc_coin_update_finance_settings",
    authority: "platform_owner" as const,
    delegated: false,
  },
  {
    id: "rpc.decide_high_value_transfer",
    surface: "trc_coin_decide_high_value_transfer",
    authority: "platform_owner" as const,
    delegated: false,
  },
  {
    id: "api.opening_inventory",
    surface: "POST /api/finance/opening-inventory",
    authority: "platform_owner" as const,
    delegated: false,
  },
  {
    id: "rpc.admin_mint",
    surface: "trc_coin_admin_mint",
    authority: "platform_owner" as const,
    delegated: false,
  },
  {
    id: "rpc.request_high_value_transfer",
    surface: "trc_coin_request_high_value_transfer",
    authority: "owner_or_can_transfer" as const,
    delegated: true,
  },
  {
    id: "rpc.search_recipients",
    surface: "trc_treasury_search_recipients",
    authority: "owner_or_view_or_transfer" as const,
    delegated: true,
  },
  {
    id: "rpc.confirm_buyback_payment",
    surface: "trc_coin_confirm_buyback_payment",
    authority: "owner_or_can_transfer" as const,
    delegated: true,
  },
  {
    id: "rpc.treasury_transfer_direct",
    surface: "trc_coin_treasury_transfer",
    authority: "service_role_execute" as const,
    delegated: false,
  },
] as const;

export type TreasuryAuthzMatrixId = (typeof TREASURY_AUTHZ_MATRIX)[number]["id"];

/**
 * Nav/command discoverability: clan admin alone must not imply treasury desk.
 * Delegated grantees need `hasTreasuryAccess: true` from an active grant check.
 */
export function shouldShowTreasuryNavLink(input: {
  role?: ClanRole | null;
  hasTreasuryAccess?: boolean | null;
}): boolean {
  if (isPlatformOwnerRole(input.role)) return true;
  return input.hasTreasuryAccess === true;
}
