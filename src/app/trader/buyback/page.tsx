import { createClient } from "@/lib/supabase/server";
import { TraderBuybackClient } from "@/components/finance/TraderBuybackClient";
import type { TrcCoinBuybackOrder } from "@/lib/finance/types";

export default async function TraderBuybackPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: settings, error: settingsError }, { data: orders, error: ordersError }] =
    await Promise.all([
      supabase
        .from("trc_coin_finance_settings")
        .select("wholesale_buyback_rate_ngn")
        .eq("id", "trc")
        .maybeSingle(),
      supabase
        .from("trc_coin_buyback_orders")
        .select("*")
        .eq("trader_user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(40),
    ]);

  return (
    <div>
      <h1 className="font-serif text-3xl text-zinc-50">Buyback</h1>
      <p className="mt-2 mb-8 max-w-2xl text-sm text-zinc-400">
        Sell trader inventory back to treasury at the published buyback rate.
      </p>
      <TraderBuybackClient
        rate={(settings?.wholesale_buyback_rate_ngn as string | number | null) ?? null}
        orders={(orders || []) as TrcCoinBuybackOrder[]}
        loadError={settingsError?.message || ordersError?.message || null}
      />
    </div>
  );
}
