import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import {
  canViewTreasuryPage,
  isPlatformOwnerRole,
  type TreasuryPermissionFlags,
} from "@/lib/finance/permissions";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export async function AdminDeskShell({
  nextPath,
  eyebrow,
  title,
  description,
  children,
}: {
  nextPath: string;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: me }, { data: perm }] = user
    ? await Promise.all([
        supabase.from("profiles").select("id, role").eq("id", user.id).maybeSingle(),
        supabase
          .from("trc_coin_treasury_permissions")
          .select("can_transfer, can_view_treasury, can_view_history, expires_at, active")
          .eq("grantee_user_id", user.id)
          .maybeSingle(),
      ])
    : [{ data: null }, { data: null }];

  const currentUser = me as Pick<Profile, "id" | "role"> | null;
  const gate = resolveAdminPageGate({
    userId: user?.id,
    role: currentUser?.role,
    required: "clan_admin",
    nextPath,
  });

  if (gate.status === "unauthenticated") {
    redirect(gate.signInHref);
  }

  if (gate.status === "forbidden" || !currentUser) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="clan_admin"
          description="Executive operations desks are restricted to Mumcy Imisi and Chief Moderators."
        />
      </PageFrame>
    );
  }

  const treasuryPerm: TreasuryPermissionFlags | null = perm
    ? {
        can_transfer: Boolean(perm.can_transfer),
        can_view_treasury: Boolean(perm.can_view_treasury),
        can_view_history: Boolean(perm.can_view_history),
        max_transaction_amount: null,
        daily_transfer_limit: null,
        approval_threshold: null,
        expires_at: (perm.expires_at as string | null) ?? null,
        active: Boolean(perm.active),
      }
    : null;
  const hasTreasuryAccess = canViewTreasuryPage(
    isPlatformOwnerRole(currentUser.role),
    treasuryPerm
  );

  return (
    <PageFrame width="wide">
      <AdminSubNav viewerRole={currentUser.role} hasTreasuryAccess={hasTreasuryAccess} />
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      {children}
    </PageFrame>
  );
}
