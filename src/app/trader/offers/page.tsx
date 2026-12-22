import { PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { getWalletSummary } from "@/lib/finance/ledger";
import {
  TraderOffersClient,
  type OfferBounds,
  type TraderOfferRow,
} from "@/components/finance/TraderOffersClient";
import { TraderBuybackClient } from "@/components/finance/TraderBuybackClient";
import type { TrcCoinBuybackOrder } from "@/lib/finance/types";

export default async function TraderOffersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [
    { data: offers, error: offersError },
    { data: settings, error: settingsError },
    { data: buybackOrders, error: buybackError },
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
        "wholesale_buyback_rate_ngn, min_trader_buy_rate, max_trader_buy_rate, min_trader_sell_rate, max_trader_sell_rate, max_spread, rate_change_cooldown_seconds"
      )
      .eq("id", "trc")
      .maybeSingle(),
    supabase
      .from("trc_coin_buyback_orders")
      .select("*")
      .eq("trader_user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
    getWalletSummary(user.id),
  ]);

  const traderAvailable =
    walletRes.summary?.trader?.available != null
      ? Number(walletRes.summary.trader.available)
      : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Buy / Sell TRC"
        description="Post a BUY offer or a SELL offer from one screen. You can also sell your trader inventory back to the TRC Treasury here."
      />
      <TraderOffersClient
        offers={(offers || []) as TraderOfferRow[]}
        bounds={(settings as OfferBounds | null) ?? null}
        traderWalletAvailable={traderAvailable}
        loadError={offersError?.message || settingsError?.message || null}
      />
      <section className="space-y-3">
        <div>
          <p className="trc-eyebrow">Direct treasury buyback</p>
          <h2 className="font-display text-xl font-bold text-[var(--trc-ink)]">
            Sell TRC back to the platform
          </h2>
          <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
            This is not a P2P offer. Request a treasury buyback at the published rate; the coins are held in escrow until finance confirms your bank payment.
          </p>
        </div>
        <TraderBuybackClient
          rate={settings?.wholesale_buyback_rate_ngn ?? null}
          orders={(buybackOrders || []) as TrcCoinBuybackOrder[]}
          loadError={buybackError?.message || null}
        />
      </section>
    </div>
  );
}
