import Link from "next/link";
import { PageHeader } from "@/components/layout/PageChrome";
import { StatusBanner } from "@/components/ui/StatePrimitives";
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
      .in("status", ["created", "payment_pending", "proof_submitted", "asset_transferred", "disputed"]),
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
  const loadError =
    offersError?.message ||
    ordersError?.message ||
    buybackError?.message ||
    settingsError?.message ||
    null;
  const sellRate = settings?.wholesale_sell_rate_ngn;
  const buybackRate = settings?.wholesale_buyback_rate_ngn;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Balance first, then open work, then treasury rates. Use the desk tabs for each task."
      />

      {loadError ? (
        <StatusBanner
          className="mb-6"
          tone="error"
          title="Some desk counts failed to load"
          message={loadError}
        />
      ) : null}

      {wallet.error || !wallet.summary ? (
        <StatusBanner
          className="mb-6"
          tone="error"
          title="Wallet unavailable"
          message={wallet.error || "No trader balance is shown."}
        />
      ) : (
        <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8">
          <p className="trc-eyebrow">Trader available</p>
          <p className="mt-1 font-display text-4xl font-bold tracking-tight text-amber-200 sm:text-5xl">
            {formatTrcCoin(wallet.summary.trader?.available ?? 0)}
          </p>
          <p className="mt-2 font-mono text-sm text-zinc-400">
            Escrow locked {formatTrcCoin(wallet.summary.trader?.escrow_locked ?? 0)}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/trader/offers"
              className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-sm"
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
        </section>
      )}

      <section className="mt-6 space-y-3">
        <div>
          <p className="trc-eyebrow">Open work</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Queues that need attention</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/trader/offers"
            className="trc-row block transition hover:border-[var(--trc-gold)]"
          >
            <p className="trc-eyebrow">Active offers</p>
            <p className="mt-1 font-mono text-2xl text-zinc-100">{String(activeOffers ?? 0)}</p>
            <p className="mt-1 text-xs text-zinc-500">Manage the live book</p>
          </Link>
          <Link
            href="/trader/orders"
            className="trc-row block transition hover:border-[var(--trc-gold)]"
          >
            <p className="trc-eyebrow">Open P2P orders</p>
            <p className="mt-1 font-mono text-2xl text-zinc-100">{String(openOrders ?? 0)}</p>
            <p className="mt-1 text-xs text-zinc-500">Proof, release, disputes</p>
          </Link>
          <Link
            href="/trader/buyback"
            className="trc-row block transition hover:border-[var(--trc-gold)]"
          >
            <p className="trc-eyebrow">Open buybacks</p>
            <p className="mt-1 font-mono text-2xl text-zinc-100">{String(openBuybacks ?? 0)}</p>
            <p className="mt-1 text-xs text-zinc-500">Treasury settlement</p>
          </Link>
        </div>
      </section>

      <section className="trc-card mt-6 rounded-3xl p-5 sm:p-6">
        <p className="trc-eyebrow">Treasury rates</p>
        <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Published desk prices</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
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
        {trader ? (
          <p className="mt-4 text-xs text-zinc-500">
            Desk signed in as @{trader.username}. Rates update when finance publishes them.
          </p>
        ) : null}
      </section>
    </div>
  );
}
