import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getWalletSummary } from "@/lib/finance/ledger";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import type { TrcTraderProfile } from "@/lib/finance/types";

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-b border-zinc-800/80 py-3">
      <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500">{label}</p>
      <p className="mt-1 font-mono text-xl text-amber-200">{value}</p>
    </div>
  );
}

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
      <h1 className="font-serif text-3xl text-zinc-50">
        {trader?.legal_name || "Trader dashboard"}
      </h1>
      <p className="mt-2 text-sm text-zinc-400">
        @{trader?.username || "trader"} · Nationality {trader?.nationality || "—"} · Operates in{" "}
        {trader?.country_of_operation || "—"}
      </p>

      {loadError ? (
        <p className="mt-4 text-sm text-rose-300" role="alert">
          {loadError}
        </p>
      ) : null}

      {wallet.error || !wallet.summary ? (
        <div
          role="alert"
          className="mt-6 border border-rose-500/40 bg-rose-950/30 px-4 py-5 text-rose-100"
        >
          <p className="font-medium">Wallet unavailable</p>
          <p className="mt-1 text-sm text-rose-200/80">
            {wallet.error || "No trader balance is shown."}
          </p>
        </div>
      ) : (
        <section className="mt-8 grid gap-2 sm:grid-cols-2">
          <Metric
            label="Trader available"
            value={formatTrcCoin(wallet.summary.trader?.available ?? 0)}
          />
          <Metric
            label="Trader escrow locked"
            value={formatTrcCoin(wallet.summary.trader?.escrow_locked ?? 0)}
          />
          <Metric label="Active offers" value={String(activeOffers ?? 0)} />
          <Metric label="Open P2P orders" value={String(openOrders ?? 0)} />
          <Metric label="Open buybacks" value={String(openBuybacks ?? 0)} />
          <Metric
            label="Wholesale sell rate"
            value={sellRate == null ? "Not set" : formatNgn(sellRate)}
          />
          <Metric
            label="Treasury buyback rate"
            value={buybackRate == null ? "Not set" : formatNgn(buybackRate)}
          />
        </section>
      )}

      <div className="mt-8 flex flex-wrap gap-4 text-sm">
        <Link href="/trader/offers" className="text-amber-300 hover:underline">
          Publish an offer
        </Link>
        <Link href="/trader/wholesale" className="text-amber-300 hover:underline">
          Buy wholesale
        </Link>
        <Link href="/wallet" className="text-amber-300 hover:underline">
          Member wallet
        </Link>
      </div>
    </div>
  );
}
