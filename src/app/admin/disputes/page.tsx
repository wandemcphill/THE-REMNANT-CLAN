import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { DisputeDeskClient, type DisputeRow } from "@/components/finance/DisputeDeskClient";
import type { Profile } from "@/types/database";

export default async function AdminDisputesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?mode=login&next=/admin/disputes");

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isPlatformOwnerRole((me as Profile).role)) redirect("/");

  const { data, error } = await supabase
    .from("trc_p2p_disputes")
    .select(
      "id, order_id, reason, status, evidence_json, created_at, order:trc_p2p_orders!trc_p2p_disputes_order_id_fkey(id, direction, asset_unit, coin_qty, fiat_total, fiat_currency, status, payment_method, proof_json, delivery_details, trader_user_id, customer_user_id)"
    )
    .in("status", ["open", "under_review"])
    .order("created_at", { ascending: false })
    .limit(50);

  return (
    <PageFrame>
      <AdminSubNav viewerRole={(me as Profile).role} />
      <PageHeader
        eyebrow="Admin"
        title="Dispute desk"
        description="Release sends escrow to the coin buyer. Refund returns it to the account that locked it. A written reason is required. Expire clears stale unpaid P2P holds."
      />
      <DisputeDeskClient
        disputes={(data || []) as DisputeRow[]}
        loadError={error?.message ?? null}
        canExpireStale
      />
    </PageFrame>
  );
}
