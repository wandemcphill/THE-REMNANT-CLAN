"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import {
  exactOfferPaymentMethod,
  offerPaymentMethods,
  openedOrderMessage,
  p2pOrderIdempotencyKey,
} from "@/lib/finance/p2p-party";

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
  const router = useRouter();
  const [nationality, setNationality] = useState("");
  const [country, setCountry] = useState("");
  const [asset, setAsset] = useState<"all" | "trc_coin" | "tiktok_coin">("trc_coin");
  const [payment, setPayment] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [methodByOffer, setMethodByOffer] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [orderOpened, setOrderOpened] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [inspectedOffer, setInspectedOffer] = useState<OfferRow | null>(null);
  const pendingOrderKeys = useRef<Record<string, string>>({});

  function mintOrderNonce(): string {
    return typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Math.random().toString(36).slice(2)}${Date.now()}`;
  }

  const filtersActive = Boolean(nationality || country || payment || asset !== "trc_coin");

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

  function clearFilters() {
    setNationality("");
    setCountry("");
    setAsset("trc_coin");
    setPayment("");
  }

  async function openOrder(offer: OfferRow) {
    if (!currentUserId) {
      setOrderOpened(false);
      setMessage("Sign in to open an order.");
      return;
    }
    const amount = qty[offer.id] || String(offer.min_qty);
    const methods = offerPaymentMethods(offer.payment_methods);
    const method = exactOfferPaymentMethod(methods, methodByOffer[offer.id]);
    if (!method) {
      setOrderOpened(false);
      setMessage("Choose one of this offer's payment methods before ordering.");
      return;
    }
    const intentKey = `${offer.id}:${amount}:${method}`;
    if (!pendingOrderKeys.current[intentKey]) {
      pendingOrderKeys.current[intentKey] = p2pOrderIdempotencyKey({
        offerId: offer.id,
        customerUserId: currentUserId,
        qty: amount,
        method,
        rate: offer.rate_ngn,
        nonce: mintOrderNonce(),
      });
    }
    const idempotencyKey = pendingOrderKeys.current[intentKey];

    setBusy(offer.id);
    setMessage(null);
    setOrderOpened(false);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_create_order", {
        p_offer_id: offer.id,
        p_coin_qty: amount,
        p_expected_rate: offer.rate_ngn,
        p_idempotency_key: idempotencyKey,
        p_payment_method: method,
      });
      if (error) {
        setMessage(error.message);
        return;
      }
      delete pendingOrderKeys.current[intentKey];
      setOrderOpened(true);
      setMessage(openedOrderMessage(mode, method));
      router.refresh();
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : "Network error opening order."
      );
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <StatusBanner
        tone="error"
        title="Marketplace unavailable"
        message={loadError}
      />
    );
  }

  return (
    <div className="space-y-6">
      {!currentUserId ? (
        <StatusBanner
          tone="info"
          title="Sign in required to order"
          message="Browse freely. Opening a buy or sell order needs a signed-in clan account."
        />
      ) : null}

      <section className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Find an offer</p>
            <p className="mt-1 text-sm text-zinc-400">
              Filter the live book, then set quantity and payment method on a TRC Coin offer.
            </p>
          </div>
          {filtersActive ? (
            <button type="button" onClick={clearFilters} className="trc-btn-quiet text-xs">
              Clear filters
            </button>
          ) : null}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-zinc-400">
            Nationality
            <input
              className="mt-1 trc-field min-h-11 px-3 py-2 text-sm text-zinc-100"
              value={nationality}
              onChange={(e) => setNationality(e.target.value)}
              placeholder="Separate from country of operation"
            />
          </label>
          <label className="text-xs text-zinc-400">
            Country of operation
            <input
              className="mt-1 trc-field min-h-11 px-3 py-2 text-sm text-zinc-100"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            />
          </label>
          <label className="text-xs text-zinc-400">
            Asset
            <select
              className="mt-1 trc-field min-h-11 px-3 py-2 text-sm text-zinc-100"
              value={asset}
              onChange={(e) => setAsset(e.target.value as typeof asset)}
            >
              <option value="trc_coin">TRC Coin</option>
              <option value="tiktok_coin">TikTok Coin (advertised)</option>
              <option value="all">All</option>
            </select>
          </label>
          <label className="text-xs text-zinc-400">
            Filter by payment method
            <input
              className="mt-1 trc-field min-h-11 px-3 py-2 text-sm text-zinc-100"
              value={payment}
              onChange={(e) => setPayment(e.target.value)}
              placeholder="bank / crypto"
            />
          </label>
        </div>
      </section>

      {message ? (
        <StatusBanner
          tone={orderOpened ? "success" : "error"}
          message={message}
          action={
            orderOpened ? (
              <Link
                href="/marketplace/orders"
                className="trc-btn-primary inline-flex items-center rounded-xl px-3.5 py-2 text-xs"
              >
                Open your orders
              </Link>
            ) : message.includes("Sign in") ? (
              <Link
                href={`/auth?mode=login&next=/marketplace/${mode}`}
                className="trc-btn-primary inline-flex items-center rounded-xl px-3.5 py-2 text-xs"
              >
                Sign in to continue
              </Link>
            ) : null
          }
        />
      ) : null}

      {filtered.length === 0 ? (
        <EmptyState
          eyebrow="Marketplace"
          title={
            offers.length === 0
              ? "No live offers on this side"
              : "No live offers match these filters"
          }
          description={
            offers.length === 0
              ? mode === "buy"
                ? "Traders have not published active sell offers yet. Check sell, or try again later."
                : "Traders have not published active buy offers yet. Check buy, or try again later."
              : "Try broadening nationality, country, asset, or payment method, or switch sides of the book."
          }
          actionLabel={mode === "buy" ? "View sell offers" : "View buy offers"}
          actionHref={mode === "buy" ? "/marketplace/sell" : "/marketplace/buy"}
        />
      ) : (
        <ul className="trc-sheet rounded-2xl p-5 sm:p-6 trc-hairline-list">
          <li className="pb-3 text-xs font-semibold text-[var(--trc-ink-muted)]">
            {filtered.length} offer{filtered.length === 1 ? "" : "s"} · set qty and payment, then{" "}
            {mode === "buy" ? "Buy" : "Sell"}
          </li>
          {filtered.map((offer) => {
            const traderLabel =
              offer.trader?.display_name || offer.profile?.username || "Trader";
            const methods = offerPaymentMethods(offer.payment_methods);
            return (
              <li
                key={offer.id}
                className="py-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)] md:items-start"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-[var(--trc-ink)]">
                      {offer.trader?.username || offer.profile?.username ? (
                        <Link
                          href={`/profile/${offer.trader?.username || offer.profile?.username}`}
                          className="hover:text-[var(--trc-blue)] hover:underline"
                        >
                          {traderLabel}
                        </Link>
                      ) : (
                        traderLabel
                      )}
                      {offer.profile?.status === "approved" ? (
                        <span className="ml-2 rounded-full border border-[var(--trc-border)] bg-[var(--trc-mint-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--trc-mint)]">
                          Verified
                        </span>
                      ) : null}
                    </p>
                    <button
                      type="button"
                      onClick={() => setInspectedOffer(offer)}
                      className="text-xs font-bold text-[var(--trc-blue)] hover:underline cursor-pointer"
                    >
                      Inspect terms →
                    </button>
                  </div>
                  <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                    Nationality {offer.profile?.nationality || "—"} · Operates in{" "}
                    {offer.profile?.country_of_operation || "—"}
                  </p>
                  <p className="mt-2 font-mono text-base font-bold tabular-nums text-[var(--trc-blue)]">
                    {formatNgn(offer.rate_ngn)} / coin
                  </p>
                  <p className="mt-1 text-sm text-[var(--trc-ink-soft)] tabular-nums">
                    {mode === "buy"
                      ? `Available ${formatTrcCoin(offer.available_qty || 0)}`
                      : `Can buy ${formatTrcCoin(offer.buy_capacity || 0)}`}
                    {offer.asset_unit === "tiktok_coin"
                      ? ` · TikTok (${offer.tiktok_inventory_status || "trader_reported"})`
                      : ""}
                  </p>
                  <p className="text-xs text-[var(--trc-ink-muted)] tabular-nums">
                    Min {formatTrcCoin(offer.min_qty)}
                    {offer.max_qty ? ` · Max ${formatTrcCoin(offer.max_qty)}` : ""} ·{" "}
                    {(offer.payment_methods || []).join(", ") || "Payment methods on request"} ·{" "}
                    {offer.completed_orders} completed · {offer.completion_percent}% · rating{" "}
                    {offer.rating_avg ?? "—"}
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2">
                  {offer.asset_unit === "trc_coin" ? (
                    <>
                      <label className="text-xs text-[var(--trc-ink-muted)]">
                        Quantity
                        <input
                          className="mt-1 trc-field min-h-11 w-full font-mono"
                          placeholder={String(offer.min_qty)}
                          inputMode="decimal"
                          value={qty[offer.id] || ""}
                          onChange={(e) =>
                            setQty((prev) => ({ ...prev, [offer.id]: e.target.value }))
                          }
                          aria-label={`Quantity for ${traderLabel}`}
                        />
                      </label>
                      {methods.length > 0 ? (
                        <label className="text-xs text-[var(--trc-ink-muted)]">
                          Payment method
                          <select
                            className="mt-1 trc-field min-h-11 w-full px-3 py-2 text-sm text-[var(--trc-ink)]"
                            value={methodByOffer[offer.id] || ""}
                            onChange={(e) =>
                              setMethodByOffer((prev) => ({
                                ...prev,
                                [offer.id]: e.target.value,
                              }))
                            }
                            aria-label={`Payment method for ${traderLabel}`}
                          >
                            <option value="">Choose payment method</option>
                            {methods.map((method) => (
                              <option key={method} value={method}>
                                {method}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <p className="text-xs text-[var(--trc-ink-muted)]">
                          This offer has no payment method.
                        </p>
                      )}
                      <button
                        type="button"
                        disabled={busy === offer.id || methods.length === 0}
                        onClick={() => void openOrder(offer)}
                        className="trc-btn-primary w-full rounded-xl px-4 text-sm font-extrabold disabled:opacity-50"
                      >
                        {busy === offer.id ? "Opening…" : mode === "buy" ? "Buy" : "Sell"}
                      </button>
                    </>
                  ) : (
                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      TikTok Coin ads are not ledger inventory. Arrange settlement with the
                      trader outside the TRC Coin wallet.
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <DetailDrawer
        open={Boolean(inspectedOffer)}
        onClose={() => setInspectedOffer(null)}
        eyebrow="P2P Offer Inspection"
        title={
          inspectedOffer
            ? inspectedOffer.trader?.display_name ||
              inspectedOffer.profile?.username ||
              "Verified Trader"
            : ""
        }
        subtitle={
          inspectedOffer
            ? `${mode === "buy" ? "Buy TRC Coins from" : "Sell TRC Coins to"} @${
                inspectedOffer.profile?.username || "trader"
              }`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setInspectedOffer(null)}
            className="trc-btn-quiet w-full justify-center"
          >
            Done inspecting
          </button>
        }
      >
        {inspectedOffer ? (
          <div className="space-y-4 text-sm">
            <div className="rounded-2xl border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                Quoted Rate
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-[var(--trc-blue)] tabular-nums">
                {formatNgn(inspectedOffer.rate_ngn)} / coin
              </div>
              <div className="mt-1 text-xs text-[var(--trc-ink-soft)] tabular-nums">
                Limits: {formatTrcCoin(inspectedOffer.min_qty)} –{" "}
                {inspectedOffer.max_qty
                  ? formatTrcCoin(inspectedOffer.max_qty)
                  : "Available book"}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3">
                <div className="text-[11px] text-[var(--trc-ink-muted)]">Completed orders</div>
                <div className="mt-1 text-lg font-extrabold text-[var(--trc-ink)] tabular-nums">
                  {inspectedOffer.completed_orders}
                </div>
              </div>
              <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3">
                <div className="text-[11px] text-[var(--trc-ink-muted)]">Completion rate</div>
                <div className="mt-1 text-lg font-extrabold text-[var(--trc-mint)] tabular-nums">
                  {inspectedOffer.completion_percent}% · {inspectedOffer.rating_avg ?? "—"}★
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                Trader jurisdiction &amp; rails
              </div>
              <p className="text-xs text-[var(--trc-ink-soft)]">
                Nationality:{" "}
                <strong className="text-[var(--trc-ink)]">
                  {inspectedOffer.profile?.nationality || "—"}
                </strong>
              </p>
              <p className="text-xs text-[var(--trc-ink-soft)]">
                Operates in:{" "}
                <strong className="text-[var(--trc-ink)]">
                  {inspectedOffer.profile?.country_of_operation || "—"}
                </strong>
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {offerPaymentMethods(inspectedOffer.payment_methods).map((pm) => (
                  <span
                    key={pm}
                    className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--trc-ink)]"
                  >
                    {pm}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </DetailDrawer>
    </div>
  );
}
