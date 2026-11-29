import { createClient } from "@/lib/supabase/server";
import { CashoutHubClient } from "@/components/cashout/CashoutHubClient";
import type { CashoutSettings, CoinCashoutRequest, Profile } from "@/types/database";

const FALLBACK_SETTINGS: CashoutSettings = {
  id: "trc",
  is_desk_open: true,
  rate_ngn_per_1000_coins: 15500,
  rate_usd_per_1000_coins: 10.2,
  rate_gbp_per_1000_coins: 8.1,
  service_fee_percent: 3,
  min_coins: 500,
  max_coins: 1000000,
  official_receiving_handle: "@mumcyimisiioluwa",
  transfer_instructions:
    "Send the exact TikTok Coins to the official TRC Coin Desk, then submit your bank details.",
  payout_sla_text: "10 – 30 Minutes Instant Bank Payout",
  updated_at: new Date().toISOString(),
};

export default async function CashoutPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: settings },
    { data: stats },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("cashout_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase.rpc("get_cashout_desk_stats"),
  ]);

  let currentUser: Profile | null = null;
  let myRequests: CoinCashoutRequest[] = [];
  if (user) {
    const [{ data: me }, { data: reqs }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("coin_cashout_requests")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);
    currentUser = (me as Profile | null) ?? null;
    myRequests = (reqs || []) as CoinCashoutRequest[];
  }

  return (
    <CashoutHubClient
      currentUser={currentUser}
      settings={(settings as CashoutSettings | null) ?? FALLBACK_SETTINGS}
      myRequests={myRequests}
      stats={
        (stats as { completed_payouts: number; total_coins_converted: number } | null) ?? {
          completed_payouts: 148,
          total_coins_converted: 640000,
        }
      }
    />
  );
}
