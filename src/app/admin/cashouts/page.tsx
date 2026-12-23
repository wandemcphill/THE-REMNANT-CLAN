import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CashoutDeskAdminClient } from "@/components/cashout/CashoutDeskAdminClient";
import type { CashoutSettings, CoinCashoutRequest, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";

export default async function AdminCashoutsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/admin/cashouts&mode=login");

  const { data: me } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) redirect("/");

  const [{ data: settings }, { data: reqs }] = await Promise.all([
    supabase.from("cashout_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("coin_cashout_requests")
      .select("*, requester:profiles!coin_cashout_requests_user_id_fkey(username, display_name, avatar_url)")
      .order("created_at", { ascending: false }),
  ]);

  const safeSettings: CashoutSettings = (settings as CashoutSettings | null) ?? {
    id: "trc",
    is_desk_open: false,
    rate_ngn_per_1000_coins: 0,
    rate_usd_per_1000_coins: 0,
    rate_gbp_per_1000_coins: 0,
    service_fee_percent: 5,
    min_coins: 1000,
    max_coins: 1000000,
    official_receiving_handle: "@mumcyimisi",
    transfer_instructions: "Send coins to the official TRC receiving handle and submit proof.",
    payout_sla_text: "Payouts are processed within 24 hours after verification.",
    updated_at: new Date().toISOString(),
  };

  return (
    <PageFrame>
      <CashoutDeskAdminClient
        settings={safeSettings}
        requests={(reqs || []) as CoinCashoutRequest[]}
        viewerRole={(me as Profile).role}
      />
    </PageFrame>
  );
}
