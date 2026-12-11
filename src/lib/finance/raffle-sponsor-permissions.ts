/**
 * Client-side validation for chief-moderator / intermediary raffle sponsorship
 * permission grants. Authoritative checks live in SQL RPCs.
 */

export const RAFFLE_SPONSOR_PERMISSIONS = [
  "sponsor_own",
  "post_for_sponsor",
  "grant_chief_mod_intermediary",
] as const;

export type RaffleSponsorPermission = (typeof RAFFLE_SPONSOR_PERMISSIONS)[number];

export const RAFFLE_SPONSOR_PERMISSION_SCOPES = ["global", "draw"] as const;
export type RaffleSponsorPermissionScope = (typeof RAFFLE_SPONSOR_PERMISSION_SCOPES)[number];

/** Chief moderators posting for a sponsor need post_for_sponsor. */
export function intermediaryPermissionForChiefMod(): RaffleSponsorPermission {
  return "post_for_sponsor";
}

export function validateSponsorPermissionGrant(input: {
  actorUserId: string;
  permission: string;
  scope: string;
  raffleDrawId?: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (!input.actorUserId.trim()) {
    return { ok: false, error: "Select the chief moderator or intermediary actor." };
  }
  if (!RAFFLE_SPONSOR_PERMISSIONS.includes(input.permission as RaffleSponsorPermission)) {
    return { ok: false, error: "Unsupported sponsorship permission." };
  }
  if (!RAFFLE_SPONSOR_PERMISSION_SCOPES.includes(input.scope as RaffleSponsorPermissionScope)) {
    return { ok: false, error: "Scope must be global or draw." };
  }
  if (input.scope === "draw" && !input.raffleDrawId?.trim()) {
    return { ok: false, error: "Draw-scoped grants require a raffle draw id." };
  }
  if (input.scope === "global" && input.raffleDrawId?.trim()) {
    return { ok: false, error: "Global grants must not include a raffle draw id." };
  }
  return { ok: true };
}

export function activeSponsorPermission(
  row: { revoked_at?: string | null } | null | undefined
): boolean {
  return Boolean(row) && !row?.revoked_at;
}
