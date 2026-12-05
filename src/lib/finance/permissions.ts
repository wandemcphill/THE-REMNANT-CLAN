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
