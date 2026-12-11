import type { ClanRole } from "@/types/database";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";

/** Re-export so call sites can import privilege helpers from one module. */
export { isClanAdmin, isClanStaff, isPlatformOwnerRole };

/**
 * Only Mumcy Imisi may assign or change ClanRole on profiles.
 * Chief moderators keep badge/ops authority; the DB guard enforces the same
 * boundary even if a client bypasses this UI helper.
 */
export function canAssignClanRoles(actorRole?: ClanRole | null): boolean {
  return isPlatformOwnerRole(actorRole);
}

/**
 * Password-reset approval scope (mirrors approve_username_reset SQL).
 * Ordinary moderators may help members/traders; staff and owner accounts
 * require a higher gate.
 */
export function canApproveUsernameReset(options: {
  actorRole?: ClanRole | null;
  targetRole?: ClanRole | null;
}): boolean {
  const { actorRole, targetRole } = options;
  if (!isClanStaff(actorRole) || !targetRole) return false;
  if (targetRole === "mumcy_imisi") return isPlatformOwnerRole(actorRole);
  if (targetRole === "chief_moderator" || targetRole === "moderator") {
    return isClanAdmin(actorRole);
  }
  return true;
}

/** Fields chief moderators may still change via the admin desk / LIVE tools. */
export const CHIEF_MODERATOR_PROFILE_BADGE_FIELDS = [
  "is_subscriber",
  "is_verified",
  "is_destiny_helper",
  "gifter_coins_manual",
  "top_gifter_rank",
  "gifter_level",
  "destiny_helper_coins",
  "destiny_helper_blessings_count",
] as const;
