"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";

type OfferRow = {
  id: string;
  side: "sell" | "buy";
  asset_unit: "trc_coin" | "tiktok_coin";
  tiktok_inventory_status: string | null;
  rate_ngn: number | string;
  available_qty: number | string | null;
  buy_capacity: number | string | null;
  min_qty: number | string;
  max_qty: number | string | null;
  payment_methods: string[];
  completed_orders: number;
  completion_percent: number | string;
  rating_avg: number | string | null;
  trader?: { username: string; display_name: string; avatar_url: string | null };
  profile?: {
    nationality: string;
    country_of_operation: string;
    status: string;
    username: string;
  };
};

type Props = {
  mode: "buy" | "sell";
  currentUserId: string | null;
  offers: OfferRow[];
  loadError: string | null;
};

export function MarketplaceClient({ mode, currentUserId, offers, loadError }: Props) {
  const [nationality, setNationality] = useState("");
  const [country, setCountry] = useState("");
  const [asset, setAsset] = useState<"all" | "trc_coin" | "tiktok_coin">("trc_coin");
  const [payment, setPayment] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return offers.filter((o) => {
      if (asset !== "all" && o.asset_unit !== asset) return false;
      if (nationality && o.profile?.nationality !== nationality) return false;
      if (country && o.profile?.country_of_operation !== country) return false;
      if (
        payment &&
        !(o.payment_methods || []).some((m) =>
          String(m).toLowerCase().includes(payment.toLowerCase())
        )
      ) {
        return false;
      }
      return true;
    });
  }, [offers, asset, nationality, country, payment]);

  async function openOrder(offer: OfferRow) {
    if (!currentUserId) {
      setMessage("Sign in to open an order.");
      return;
    }
    const amount = qty[offer.id] || String(offer.min_qty);
    const method = payment || null;
    if (!method) {
      setMessage("Select a payment method filter that matches an offer method before ordering.");
      return;
    }
    setBusy(offer.id);
    setMessage(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_p2p_create_order", {
      p_offer_id: offer.id,
      p_coin_qty: amount,
      p_expected_rate: offer.rate_ngn,
      p_idempotency_key: `p2p:${offer.id}:${currentUserId}:${amount}:${method}:${offer.rate_ngn}`,
      p_payment_method: method,
    });
    setBusy(null);
    if (error) {
      setMessage(error.message);
      return;
    }
    setMessage(`Order opened: ${(data as { id: string }).id}. Complete payment with the trader, then submit proof.`);
  }

  if (loadError) {
    return (
      <div role="alert" className="border border-rose-500/40 bg-rose-950/30 px-4 py-5 text-rose-100">
        <p className="font-medium">Marketplace unavailable</p>
        <p className="mt-1 text-sm text-rose-200/80">{loadError}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs text-zinc-400">
          Nationality
          <input
            className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            value={nationality}
            onChange={(e) => setNationality(e.target.value)}
            placeholder="Separate from country of operation"
          />
        </label>
        <label className="text-xs text-zinc-400">
          Country of operation
          <input
            className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
          />
        </label>
        <label className="text-xs text-zinc-400">
          Asset
          <select
            className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            value={asset}
            onChange={(e) => setAsset(e.target.value as typeof asset)}
          >
            <option value="trc_coin">TRC Coin</option>
            <option value="tiktok_coin">TikTok Coin (advertised)</option>
            <option value="all">All</option>
          </select>
        </label>
        <label className="text-xs text-zinc-400">
          Payment method
          <input
            className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            value={payment}
            onChange={(e) => setPayment(e.target.value)}
            placeholder="bank / crypto"
          />
        </label>
      </div>

      {message && (
        <p className="mb-4 text-sm text-amber-200" role="status">
          {message}
        </p>
      )}

      {filtered.length === 0 ? (
        <p className="text-sm text-zinc-500">No live offers match these filters.</p>
      ) : (
        <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
          {filtered.map((offer) => (
            <li key={offer.id} className="grid gap-3 py-5 md:grid-cols-[1fr_auto]">
              <div>
                <p className="text-zinc-100">
                  {offer.trader?.display_name || offer.profile?.username || "Trader"}
                  {offer.profile?.status === "approved" ? (
                    <span className="ml-2 text-[10px] uppercase tracking-wide text-emerald-300">
                      Verified
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Nationality {offer.profile?.nationality || "—"} · Operates in{" "}
                  {offer.profile?.country_of_operation || "—"}
                </p>
                <p className="mt-2 font-mono text-amber-200">
                  {formatNgn(offer.rate_ngn)} / coin
                </p>
                <p className="mt-1 text-sm text-zinc-400">
                  {mode === "buy"
                    ? `Available ${formatTrcCoin(offer.available_qty || 0)}`
                    : `Can buy ${formatTrcCoin(offer.buy_capacity || 0)}`}
                  {offer.asset_unit === "tiktok_coin"
                    ? ` · TikTok (${offer.tiktok_inventory_status || "trader_reported"})`
                    : ""}
                </p>
                <p className="text-xs text-zinc-500">
                  Min {formatTrcCoin(offer.min_qty)}
                  {offer.max_qty ? ` · Max ${formatTrcCoin(offer.max_qty)}` : ""} ·{" "}
                  {(offer.payment_methods || []).join(", ") || "Payment methods on request"} ·{" "}
                  {offer.completed_orders} completed · {offer.completion_percent}% · rating{" "}
                  {offer.rating_avg ?? "—"}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                {offer.asset_unit === "trc_coin" ? (
                  <>
                    <input
                      className="border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100"
                      placeholder="Qty"
                      value={qty[offer.id] || ""}
                      onChange={(e) =>
                        setQty((prev) => ({ ...prev, [offer.id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      disabled={busy === offer.id}
                      onClick={() => void openOrder(offer)}
                      className="bg-amber-500/90 px-4 py-2 text-sm font-medium text-zinc-950 disabled:opacity-50"
                    >
                      {busy === offer.id ? "Opening…" : mode === "buy" ? "Buy" : "Sell"}
                    </button>
                  </>
                ) : (
                  <p className="max-w-[14rem] text-xs text-zinc-500">
                    TikTok Coin ads are not ledger inventory. Arrange settlement with the
                    trader outside the TRC Coin wallet.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
