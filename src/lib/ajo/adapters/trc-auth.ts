import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import { isClanAdmin, isClanStaff, isPlatformOwnerRole } from "@/lib/auth/profile-privilege";
import { canViewTreasuryPage, type TreasuryPermissionFlags } from "@/lib/finance/permissions";
import type { ClanRole } from "@/types/database";
import { AjoDomainError } from "../errors";
import type { AjoRole } from "../types";
import type { AuthenticatedAjoActor } from "./types";

function resolveAjoRole(
  clanRole: ClanRole,
  treasuryPermission: TreasuryPermissionFlags | null
): AjoRole {
  if (
    isPlatformOwnerRole(clanRole) ||
    isClanAdmin(clanRole) ||
    isClanStaff(clanRole) ||
    canViewTreasuryPage(isPlatformOwnerRole(clanRole), treasuryPermission)
  ) {
    return "OPS_AUDITOR";
  }
  return "MEMBER";
}

/**
 * Resolves the currently signed-in TRC user from Supabase SSR cookies.
 * Never reads or trusts any user ID sent from the browser or request body.
 */
export async function getOptionalAjoActor(): Promise<AuthenticatedAjoActor | null> {
  const authUser = await getServerAuthUser();
  if (!authUser) return null;

  const supabase = await createClient();
  const [{ data: profile }, { data: perm }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, display_name, avatar_url, role, is_verified")
      .eq("id", authUser.id)
      .maybeSingle(),
    supabase
      .from("trc_coin_treasury_permissions")
      .select("can_transfer, can_view_treasury, can_view_history, expires_at, active")
      .eq("grantee_user_id", authUser.id)
      .maybeSingle(),
  ]);

  if (!profile) {
    return null;
  }

  const p = profile as {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: ClanRole;
    is_verified: boolean;
  };

  return {
    userId: p.id,
    username: p.username,
    displayName: p.display_name || p.username,
    avatarUrl: p.avatar_url ?? null,
    clanRole: p.role,
    ajoRole: resolveAjoRole(p.role, (perm as TreasuryPermissionFlags | null) ?? null),
    isVerifiedOnProfile: Boolean(p.is_verified),
  };
}

export async function requireAuthenticatedAjoActor(): Promise<AuthenticatedAjoActor> {
  const actor = await getOptionalAjoActor();
  if (!actor) {
    throw new AjoDomainError(
      "AUTH_REQUIRED",
      "Sign in with your TRC account to access this action.",
      401
    );
  }
  return actor;
}

export async function requireAjoOpsAuditor(): Promise<AuthenticatedAjoActor> {
  const actor = await requireAuthenticatedAjoActor();
  if (actor.ajoRole !== "OPS_AUDITOR") {
    throw new AjoDomainError(
      "OPS_ROLE_REQUIRED",
      "Restricted to authorized TRC Operations and Finance reviewers.",
      403
    );
  }
  return actor;
}

export function requireAjoAdminForIntervention(actor: AuthenticatedAjoActor): void {
  const role = actor.clanRole as ClanRole;
  if (!isPlatformOwnerRole(role) && !isClanAdmin(role)) {
    throw new AjoDomainError(
      "OPS_ADMIN_REQUIRED",
      "This TRC Operations action requires Clan Admin or Platform Owner authority.",
      403
    );
  }
}

export async function loadActorByIdServer(
  userId: string
): Promise<AuthenticatedAjoActor | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data } = await db
    .from("profiles")
    .select("id, username, display_name, avatar_url, role, is_verified")
    .eq("id", userId)
    .maybeSingle();
  if (!data) return null;
  const p = data as {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: ClanRole;
    is_verified: boolean;
  };
  return {
    userId: p.id,
    username: p.username,
    displayName: p.display_name || p.username,
    avatarUrl: p.avatar_url ?? null,
    clanRole: p.role,
    ajoRole:
      isPlatformOwnerRole(p.role) || isClanAdmin(p.role) || isClanStaff(p.role)
        ? "OPS_AUDITOR"
        : "MEMBER",
    isVerifiedOnProfile: Boolean(p.is_verified),
  };
}
