import type { ClanRole } from "@/types/database";
import {
  isClanAdmin,
  isClanStaff,
  isPlatformOwnerRole,
} from "@/lib/auth/profile-privilege";
import { canViewTreasuryPage } from "@/lib/finance/permissions";
import type { TreasuryPermissionFlags } from "@/lib/finance/permissions";

export type AdminPagePrivilege =
  | "clan_admin"
  | "clan_staff"
  | "platform_owner"
  | "treasury";

export type AdminPageGateResult =
  | { status: "unauthenticated"; signInHref: string }
  | { status: "forbidden"; required: AdminPagePrivilege }
  | { status: "allowed" };

const SIGN_IN_PREFIX = "/auth?mode=login&next=";

export function adminSignInHref(nextPath: string): string {
  const path = nextPath.startsWith("/") ? nextPath : `/${nextPath}`;
  return `${SIGN_IN_PREFIX}${encodeURIComponent(path)}`;
}

function roleMeetsAdminPrivilege(
  role: ClanRole | null | undefined,
  required: AdminPagePrivilege,
  treasury?: {
    isOwner: boolean;
    permission: TreasuryPermissionFlags | null | undefined;
  }
): boolean {
  switch (required) {
    case "clan_admin":
      return isClanAdmin(role);
    case "clan_staff":
      return isClanStaff(role);
    case "platform_owner":
      return isPlatformOwnerRole(role);
    case "treasury":
      return canViewTreasuryPage(
        treasury?.isOwner ?? isPlatformOwnerRole(role),
        treasury?.permission ?? null
      );
    default:
      return false;
  }
}

/**
 * Pure gate for executive-suite pages. Callers redirect on
 * `unauthenticated`, render AccessDeniedState on `forbidden`, or continue.
 */
export function resolveAdminPageGate(options: {
  userId: string | null | undefined;
  role: ClanRole | null | undefined;
  required: AdminPagePrivilege;
  nextPath: string;
  treasuryPermission?: TreasuryPermissionFlags | null;
}): AdminPageGateResult {
  const { userId, role, required, nextPath, treasuryPermission } = options;
  if (!userId) {
    return { status: "unauthenticated", signInHref: adminSignInHref(nextPath) };
  }
  const allowed = roleMeetsAdminPrivilege(role, required, {
    isOwner: isPlatformOwnerRole(role),
    permission: treasuryPermission,
  });
  if (!allowed) {
    return { status: "forbidden", required };
  }
  return { status: "allowed" };
}

export function adminPrivilegeLabel(required: AdminPagePrivilege): string {
  switch (required) {
    case "clan_admin":
      return "clan admin";
    case "clan_staff":
      return "clan staff";
    case "platform_owner":
      return "platform owner";
    case "treasury":
      return "treasury access";
    default:
      return "authorized staff";
  }
}
