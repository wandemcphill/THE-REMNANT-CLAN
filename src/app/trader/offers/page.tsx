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
      <h1 className="font-serif text-3xl text-zinc-50">Offers</h1>
      <p className="mt-2 mb-8 max-w-2xl text-sm text-zinc-400">
        Rates lock onto new orders. Sell quantity cannot exceed spendable trader inventory
        after escrow and open orders. Spread and cooldown are enforced when you save.
      </p>
      <TraderOffersClient
        offers={(offers || []) as TraderOfferRow[]}
        bounds={(settings as OfferBounds | null) ?? null}
        loadError={offersError?.message || settingsError?.message || null}
      />
    </div>
  );
}
