import { PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { getWalletSummary } from "@/lib/finance/ledger";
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

  const [
    { data: offers, error: offersError },
    { data: settings, error: settingsError },
    walletRes,
  ] = await Promise.all([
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
    getWalletSummary(user.id),
  ]);

  const traderAvailable =
    walletRes.summary?.trader?.available != null
      ? Number(walletRes.summary.trader.available)
      : null;

  return (
    <div>
      <PageHeader
        title="Offers"
        description="Publish and manage buy or sell books for BOTH TRC Coin and TikTok Coins across currencies and payment rails."
      />
      <TraderOffersClient
        offers={(offers || []) as TraderOfferRow[]}
        bounds={(settings as OfferBounds | null) ?? null}
        traderWalletAvailable={traderAvailable}
        loadError={offersError?.message || settingsError?.message || null}
      />
    </div>
  );
}
