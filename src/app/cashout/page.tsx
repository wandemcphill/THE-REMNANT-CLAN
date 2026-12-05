import { createClient } from "@/lib/supabase/server";
import { CashoutHubClient } from "@/components/cashout/CashoutHubClient";
import type { CashoutSettings, CoinCashoutRequest, Profile } from "@/types/database";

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

  // Legacy TikTok desk is frozen for the TRC Coin rollout.
  // Never present sample rates or fake payout stats as live financial data.
  const liveSettings = settings as CashoutSettings | null;
  const frozenSettings: CashoutSettings | null = liveSettings
    ? { ...liveSettings, is_desk_open: false }
    : null;

  if (!frozenSettings) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <h1 className="font-serif text-3xl text-zinc-50">Cashout desk unavailable</h1>
        <p className="mt-3 text-sm text-zinc-400">
          The legacy TikTok coin cashout desk has no live settings configured.
          Use the TRC Coin wallet and marketplace for ledger-backed trading.
        </p>
        <p className="mt-6 text-sm">
          <a href="/wallet" className="text-amber-300 underline-offset-4 hover:underline">
            Open TRC Coin wallet
          </a>
        </p>
      </div>
    );
  }

  return (
    <CashoutHubClient
      currentUser={currentUser}
      settings={frozenSettings}
      myRequests={myRequests}
      stats={
        (stats as { completed_payouts: number; total_coins_converted: number } | null) ?? {
          completed_payouts: 0,
          total_coins_converted: 0,
        }
      }
    />
  );
}
