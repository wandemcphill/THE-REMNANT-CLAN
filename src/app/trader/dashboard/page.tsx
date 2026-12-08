import Link from "next/link";
import { PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { getWalletSummary } from "@/lib/finance/ledger";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import type { TrcTraderProfile } from "@/lib/finance/types";

export default async function TraderDashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [
    { data: profile },
    wallet,
    { count: activeOffers, error: offersError },
    { count: openOrders, error: ordersError },
    { count: openBuybacks, error: buybackError },
    { data: settings, error: settingsError },
  ] = await Promise.all([
    supabase
      .from("trc_trader_profiles")
      .select("legal_name, username, nationality, country_of_operation")
      .eq("user_id", user.id)
      .maybeSingle(),
    getWalletSummary(user.id),
    supabase
      .from("trc_trader_offers")
      .select("id", { count: "exact", head: true })
      .eq("trader_user_id", user.id)
      .eq("status", "active"),
    supabase
      .from("trc_p2p_orders")
      .select("id", { count: "exact", head: true })
      .eq("trader_user_id", user.id)
      .in("status", ["created", "payment_pending", "proof_submitted", "disputed"]),
    supabase
      .from("trc_coin_buyback_orders")
      .select("id", { count: "exact", head: true })
      .eq("trader_user_id", user.id)
      .in("status", ["reserved", "awaiting_bank_payment", "paid"]),
    supabase
      .from("trc_coin_finance_settings")
      .select("wholesale_sell_rate_ngn, wholesale_buyback_rate_ngn")
      .eq("id", "trc")
      .maybeSingle(),
  ]);

  const trader = profile as Pick<
    TrcTraderProfile,
    "legal_name" | "username" | "nationality" | "country_of_operation"
  > | null;
  const loadError = offersError?.message || ordersError?.message || buybackError?.message || settingsError?.message || null;
  const sellRate = settings?.wholesale_sell_rate_ngn;
  const buybackRate = settings?.wholesale_buyback_rate_ngn;

  return (
    
    <div>
      <PageHeader
        eyebrow="Trader desk"
        title="Dashboard"
        description={`@${trader?.username || "trader"} · Nationality ${trader?.nationality || "—"} · Operates in ${trader?.country_of_operation || "—"}`}
      />

      {loadError ? (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {loadError}
        </p>
      ) : null}

      {wallet.error || !wallet.summary ? (
        <div
          role="alert"
          className="trc-card mt-6 space-y-1 rounded-3xl border border-rose-500/40 p-5 text-rose-100 sm:p-6"
        >
          <p className="font-display font-bold">Wallet unavailable</p>
          <p className="text-rose-200/80">
            {wallet.error || "No trader balance is shown."}
          </p>
        </div>
      ) : (
        <section className="trc-card-glow trc-fade-in mt-6 rounded-3xl p-6 sm:p-8">
          <p className="trc-eyebrow">Trader available</p>
          <p className="mt-1 font-display text-4xl font-bold tracking-tight text-amber-200 sm:text-5xl">
            {formatTrcCoin(wallet.summary.trader?.available ?? 0)}
          </p>
          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <div className="trc-row">
              <p className="trc-eyebrow">Trader escrow locked</p>
              <p className="mt-1 font-mono text-sm text-zinc-200">
                {formatTrcCoin(wallet.summary.trader?.escrow_locked ?? 0)}
              </p>
            </div>
            <div className="trc-row">
              <p className="trc-eyebrow">Active offers</p>
              <p className="mt-1 font-mono text-sm text-zinc-200">{String(activeOffers ?? 0)}</p>
            </div>
            <div className="trc-row">
              <p className="trc-eyebrow">Open P2P orders</p>
              <p className="mt-1 font-mono text-sm text-zinc-200">{String(openOrders ?? 0)}</p>
            </div>
            <div className="trc-row">
              <p className="trc-eyebrow">Open buybacks</p>
              <p className="mt-1 font-mono text-sm text-zinc-200">{String(openBuybacks ?? 0)}</p>
            </div>
            <div className="trc-row">
              <p className="trc-eyebrow">Wholesale sell rate</p>
              <p className="mt-1 font-mono text-sm text-zinc-200">
                {sellRate == null ? "Not set" : formatNgn(sellRate)}
              </p>
            </div>
            <div className="trc-row">
              <p className="trc-eyebrow">Treasury buyback rate</p>
              <p className="mt-1 font-mono text-sm text-zinc-200">
                {buybackRate == null ? "Not set" : formatNgn(buybackRate)}
              </p>
            </div>
          </div>
        </section>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/trader/offers"
          className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-xs"
        >
          Publish an offer
        </Link>
        <Link href="/trader/wholesale" className="trc-btn-quiet">
          Buy wholesale
        </Link>
        <Link href="/wallet" className="trc-btn-quiet">
          Member wallet
        </Link>
      </div>
    </div>
  );
}
