import { PageFrame } from "@/components/layout/PageChrome";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  canTransferTreasury,
  canViewTreasuryHistory,
  canViewTreasuryPage,
  isPlatformOwnerRole,
  type TreasuryPermissionFlags,
} from "@/lib/finance/permissions";
import { TreasuryAdminClient } from "@/components/finance/TreasuryAdminClient";
import type { Profile } from "@/types/database";

export default async function AdminTreasuryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/treasury");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (!me) redirect("/");

  const profile = me as Profile;
  const isOwner = isPlatformOwnerRole(profile.role);
  const { data: adminProfiles } = isOwner
    ? await supabase.from("profiles").select("id, username").eq("role", "mumcy_imisi").order("username")
    : { data: [] };
  const { data: perm } = await supabase
    .from("trc_coin_treasury_permissions")
    .select("*")
    .eq("grantee_user_id", user.id)
    .maybeSingle();

  const permission: TreasuryPermissionFlags | null = perm
    ? {
        can_transfer: Boolean(perm.can_transfer),
        can_view_treasury: Boolean(perm.can_view_treasury),
        can_view_history: Boolean(perm.can_view_history),
        max_transaction_amount: perm.max_transaction_amount ?? null,
        daily_transfer_limit: perm.daily_transfer_limit ?? null,
        approval_threshold: perm.approval_threshold ?? null,
        expires_at: perm.expires_at ?? null,
        active: Boolean(perm.active),
      }
    : null;

  if (!canViewTreasuryPage(isOwner, permission)) redirect("/");

  const canHistory = canViewTreasuryHistory(isOwner, permission);
  const reconcileClient = isOwner ? supabase : createServiceRoleClient() ?? supabase;

  const [
    { data: reconciliation },
    { data: settings },
    { data: traders },
    { data: opening },
    { data: pendingApprovals },
    { data: buybackOrders },
    { data: manualPurchaseOrders },
    { data: treasuryPermissions },
  ] = await Promise.all([
    isOwner || canHistory
      ? reconcileClient.rpc("trc_coin_reconcile_supply")
      : Promise.resolve({ data: null }),
    supabase.from("trc_coin_finance_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("trc_trader_profiles")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("trc_coin_opening_inventory").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("trc_coin_treasury_pending_approvals")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("trc_coin_buyback_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("trc_coin_purchase_orders")
      .select("*")
      .eq("provider", "manual")
      .order("created_at", { ascending: false })
      .limit(30),
    isOwner
      ? supabase
          .from("trc_coin_treasury_permissions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    
    <PageFrame>
    <AdminSubNav viewerRole={profile.role} hasTreasuryAccess />
    <TreasuryAdminClient
      isOwner={isOwner}
      currentUserId={user.id}
      adminWallets={(adminProfiles || []).map((admin) => ({ id: admin.id, username: admin.username || admin.id }))}
      canTransfer={canTransferTreasury(isOwner, permission)}
      canViewHistory={canViewTreasuryHistory(isOwner, permission)}
      reconciliation={(reconciliation as Record<string, unknown>) || null}
      settings={(settings as never) || null}
      traders={(traders as never[]) || []}
      opening={(opening as never) || null}
      pendingApprovals={(pendingApprovals as never[]) || []}
      buybackOrders={(buybackOrders as never[]) || []}
      manualPurchaseOrders={(manualPurchaseOrders as never[]) || []}
      treasuryPermissions={(treasuryPermissions as never[]) || []}
    />
    </PageFrame>
  );
}
