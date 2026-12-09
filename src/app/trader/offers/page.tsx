import { PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import {
  TraderOffersClient,
  type OfferBounds,
  type TraderOfferRow,
} from "@/components/finance/TraderOffersClient";

export default async function TraderOffersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: offers, error: offersError }, { data: settings, error: settingsError }] =
    await Promise.all([
      supabase
        .from("trc_trader_offers")
        .select("*")
        .eq("trader_user_id", user.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("trc_coin_finance_settings")
        .select(
          "min_trader_buy_rate, max_trader_buy_rate, min_trader_sell_rate, max_trader_sell_rate, max_spread, rate_change_cooldown_seconds"
        )
        .eq("id", "trc")
        .maybeSingle(),
    ]);

  return (
    
    <div>
      <PageHeader
        title="Offers"
        description="Rates lock onto new orders. Sell quantity cannot exceed spendable trader inventory after escrow and open orders. Spread and cooldown are enforced when you save."
      />
      <TraderOffersClient
        offers={(offers || []) as TraderOfferRow[]}
        bounds={(settings as OfferBounds | null) ?? null}
        loadError={offersError?.message || settingsError?.message || null}
      />
    </div>
  );
}
