"use client";

import { useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { COUNTRY_PAYMENT_RAILS } from "@/lib/geography";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import {
  assetLabel,
  formatCurrencyAmount,
  formatOrderAssetAmount,
  offerPaymentMethods,
} from "@/lib/finance/p2p-party";

export type TraderOfferRow = {
  id: string;
  side: "sell" | "buy";
  asset_unit: "trc_coin" | "tiktok_coin";
  fiat_currency?: string | null;
  tiktok_inventory_status: string | null;
  rate_ngn: string | number;
  available_qty: string | number | null;
  buy_capacity: string | number | null;
  min_qty: string | number;
  max_qty: string | number | null;
  payment_methods: unknown;
  payment_window_minutes: number;
  terms_text: string | null;
  status: string;
  completed_orders?: number;
  completion_percent?: string | number;
  rating_avg?: string | number | null;
  admin_closed?: boolean | null;
  last_rate_change_at: string | null;
};

export type OfferBounds = {
  min_trader_buy_rate: string | number | null;
  max_trader_buy_rate: string | number | null;
  min_trader_sell_rate: string | number | null;
  max_trader_sell_rate: string | number | null;
  max_spread: string | number | null;
  rate_change_cooldown_seconds: number | null;
};

type FiatCurrency = "NGN" | "USD" | "GBP" | "EUR" | "CAD" | "AED";

type Draft = {
  side: "sell" | "buy";
  asset_unit: "trc_coin" | "tiktok_coin";
  fiat_currency: FiatCurrency;
  tiktok_inventory_status: "trader_reported" | "manually_verified";
  rate_ngn: string;
  available_qty: string;
  buy_capacity: string;
  min_qty: string;
  max_qty: string;
  payment_methods: string[];
  payment_window_minutes: string;
  terms_text: string;
  status: "active" | "paused" | "draft" | "closed";
};

const emptyDraft: Draft = {
  side: "sell",
  asset_unit: "trc_coin",
  fiat_currency: "NGN",
  tiktok_inventory_status: "trader_reported",
  rate_ngn: "",
  available_qty: "",
  buy_capacity: "",
  min_qty: "1",
  max_qty: "",
  payment_methods: ["Bank transfer"],
  payment_window_minutes: "45",
  terms_text: "",
  status: "active",
};

const fieldClass = "mt-1 trc-field min-h-11";
const CURRENCIES: FiatCurrency[] = ["NGN", "USD", "GBP", "EUR", "CAD", "AED"];

function moneyOrDash(value: string | number | null | undefined): string {
  if (value == null || value === "") return "—";
  return formatNgn(value);
}

export function TraderOffersClient({
  offers,
  bounds,
  loadError,
  traderWalletAvailable = null,
}: {
  offers: TraderOfferRow[];
  bounds: OfferBounds | null;
  loadError: string | null;
  traderWalletAvailable?: number | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [notice, setNotice] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  function patch<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function selectSide(side: Draft["side"]) {
    const matchingOffer = offers.find(
      (offer) =>
        offer.side === side &&
        offer.asset_unit === draft.asset_unit &&
        offer.status === "active"
    ) ?? offers.find(
      (offer) =>
        offer.side === side &&
        offer.asset_unit === draft.asset_unit &&
        (offer.fiat_currency || "NGN").toUpperCase() === draft.fiat_currency &&
        offer.status !== "closed" &&
        offer.status !== "admin_closed"
    );
    if (matchingOffer) {
      loadOffer(matchingOffer);
      return;
    }

    if (side === "buy" && draft.asset_unit === "trc_coin" && draft.fiat_currency === "NGN") {
      const sellOffer = offers.find(
        (offer) =>
          offer.side === "sell" &&
          offer.asset_unit === "trc_coin" &&
          (offer.fiat_currency || "NGN").toUpperCase() === "NGN" &&
          offer.status === "active"
      );
      if (sellOffer) {
        const suggestedRate = Math.max(0.01, Number(sellOffer.rate_ngn) - 0.05);
        const methods = offerPaymentMethods(sellOffer.payment_methods);
        setDraft((prev) => ({
          ...prev,
          side,
          rate_ngn: suggestedRate.toFixed(2),
          buy_capacity: String(Math.min(Number(sellOffer.available_qty ?? 0), 3_000_000)),
          min_qty: String(sellOffer.min_qty ?? prev.min_qty),
          payment_methods: methods.length ? methods : prev.payment_methods,
          payment_window_minutes: String(sellOffer.payment_window_minutes || 45),
          terms_text: sellOffer.terms_text ?? prev.terms_text,
        }));
        setNotice({
          tone: "info",
          message: `Suggested buy rate set to ₦${suggestedRate.toFixed(2)}. Buy capacity is prefilled from your active sell quantity, capped at 3,000,000 TRC; review it before publishing.`,
        });
        return;
      }
    }

    patch("side", side);
  }

  function togglePaymentMethod(method: string) {
    setDraft((prev) => {
      const exists = prev.payment_methods.includes(method);
      if (exists) {
        if (prev.payment_methods.length === 1) return prev;
        return {
          ...prev,
          payment_methods: prev.payment_methods.filter((m) => m !== method),
        };
      }
      return { ...prev, payment_methods: [...prev.payment_methods, method] };
    });
  }

  function loadOffer(offer: TraderOfferRow) {
    if (offer.status === "admin_paused") {
      setNotice({
        tone: "info",
        message: "This offer is paused by an administrator and can only be resumed by admin.",
      });
      return;
    }
    const existingMethods = offerPaymentMethods(offer.payment_methods);
    setDraft({
      side: offer.side,
      asset_unit: offer.asset_unit,
      fiat_currency: ((offer.fiat_currency || "NGN").toUpperCase() as FiatCurrency) || "NGN",
      tiktok_inventory_status:
        offer.tiktok_inventory_status === "manually_verified"
          ? "manually_verified"
          : "trader_reported",
      rate_ngn: String(offer.rate_ngn ?? ""),
      available_qty: offer.available_qty == null ? "" : String(offer.available_qty),
      buy_capacity: offer.buy_capacity == null ? "" : String(offer.buy_capacity),
      min_qty: String(offer.min_qty ?? "1"),
      max_qty: offer.max_qty == null ? "" : String(offer.max_qty),
      payment_methods: existingMethods.length ? existingMethods : ["Bank transfer"],
      payment_window_minutes: String(offer.payment_window_minutes ?? 45),
      terms_text: offer.terms_text ?? "",
      status:
        offer.status === "paused" || offer.status === "draft" || offer.status === "closed"
          ? offer.status
          : "active",
    });
    setNotice({ tone: "info", message: "Offer loaded into editor above." });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.rate_ngn.trim() || Number(draft.rate_ngn) <= 0) {
      setNotice({ tone: "error", message: "Positive rate is required." });
      return;
    }
    if (draft.side === "sell" && draft.available_qty.trim() === "") {
      setNotice({ tone: "error", message: "TRC quantity available to sell is required for sell offers." });
      return;
    }
    if (draft.side === "buy" && draft.buy_capacity.trim() === "") {
      setNotice({ tone: "error", message: "Maximum TRC quantity you want to buy is required for buy offers." });
      return;
    }

    if (
      draft.side === "buy" &&
      draft.asset_unit === "trc_coin" &&
      Number(draft.buy_capacity) > 3_000_000
    ) {
      setNotice({
        tone: "error",
        message: "TRC Coin BUY capacity cannot exceed 3,000,000 TRC.",
      });
      return;
    }
    if (draft.payment_methods.length === 0) {
      setNotice({ tone: "error", message: "Pick at least one payment method." });
      return;
    }

    const payload: Record<string, unknown> = {
      side: draft.side,
      asset_unit: draft.asset_unit,
      fiat_currency: draft.fiat_currency,
      rate_ngn: Number(draft.rate_ngn),
      min_qty: draft.min_qty.trim() ? Number(draft.min_qty) : 1,
      payment_methods: draft.payment_methods,
      payment_window_minutes: Number(draft.payment_window_minutes) || 45,
      terms_text: draft.terms_text.trim() || null,
      status: draft.status,
    };
    if (draft.max_qty.trim()) payload.max_qty = Number(draft.max_qty);
    if (draft.side === "sell") {
      payload.available_qty = Number(draft.available_qty);
    } else {
      payload.buy_capacity = Number(draft.buy_capacity);
    }
    if (draft.asset_unit === "tiktok_coin") {
      payload.tiktok_inventory_status = draft.tiktok_inventory_status;
    }

    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_trader_upsert_offer", {
        p_payload: payload,
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      setNotice({ tone: "success", message: "Offer saved to live marketplace." });
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not save offer.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {loadError ? (
        <StatusBanner
          tone="error"
          title="Could not load offer settings"
          message={loadError}
        />
      ) : null}

      <section className="trc-card trc-fade-in space-y-5 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Publish or update</p>
            <h2 className="mt-1 font-display text-xl font-bold text-[var(--trc-ink)]">
              Post a BUY or SELL offer
            </h2>
            <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
              Use this same form to manage your BUY and SELL offers. You may keep one active offer per direction for each coin type. Edit the existing offer or close it before publishing another in the same direction.
            </p>
          </div>
          {traderWalletAvailable != null ? (
            <div className="trc-sheet rounded-2xl px-4 py-2.5 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)]">
                Spendable TRC Wallet
              </p>
              <p className="font-mono text-base font-extrabold text-[var(--trc-gold)]">
                {formatTrcCoin(traderWalletAvailable)}
              </p>
            </div>
          ) : null}
        </div>

        {notice ? <StatusBanner tone={notice.tone} message={notice.message} /> : null}

        <form onSubmit={save} className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2 sm:col-span-3">
            <p className="text-xs font-bold text-[var(--trc-ink-soft)]">What do you want to do?</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={draft.side === "buy"}
                onClick={() => selectSide("buy")}
                className={draft.side === "buy"
                  ? "rounded-xl border border-[var(--trc-blue)] bg-[var(--trc-blue)]/15 p-3 text-left text-sm font-extrabold text-[var(--trc-ink)]"
                  : "rounded-xl border border-[var(--trc-border)] p-3 text-left text-sm font-bold text-[var(--trc-ink-muted)]"}
              >
                I want to BUY TRC
                <span className="mt-1 block text-[11px] font-normal">Members sell coins to me</span>
              </button>
              <button
                type="button"
                aria-pressed={draft.side === "sell"}
                onClick={() => selectSide("sell")}
                className={draft.side === "sell"
                  ? "rounded-xl border border-[var(--trc-blue)] bg-[var(--trc-blue)]/15 p-3 text-left text-sm font-extrabold text-[var(--trc-ink)]"
                  : "rounded-xl border border-[var(--trc-border)] p-3 text-left text-sm font-bold text-[var(--trc-ink-muted)]"}
              >
                I want to SELL TRC
                <span className="mt-1 block text-[11px] font-normal">Members buy coins from me</span>
              </button>
            </div>
          </div>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Asset
            <select
              className={fieldClass}
              value={draft.asset_unit}
              onChange={(e) => patch("asset_unit", e.target.value as Draft["asset_unit"])}
            >
              <option value="trc_coin">TRC Coin (Ledger Escrow)</option>
              <option value="tiktok_coin">TikTok Coins (P2P Escrow)</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Fiat currency
            <select
              className={fieldClass}
              value={draft.fiat_currency}
              onChange={(e) =>
                patch("fiat_currency", e.target.value as FiatCurrency)
              }
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          {draft.asset_unit === "tiktok_coin" ? (
            <label className="block text-xs font-medium text-[var(--trc-ink-soft)] sm:col-span-3">
              TikTok inventory label
              <select
                className={fieldClass}
                value={draft.tiktok_inventory_status}
                onChange={(e) =>
                  patch(
                    "tiktok_inventory_status",
                    e.target.value as Draft["tiktok_inventory_status"]
                  )
                }
              >
                <option value="trader_reported">Trader reported</option>
                <option value="manually_verified">Manually verified</option>
              </select>
            </label>
          ) : null}

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Rate ({draft.fiat_currency} for 1 {draft.asset_unit === "trc_coin" ? "TRC Coin" : "TikTok Coin"})
            <input
              required
              inputMode="decimal"
              className={fieldClass}
              value={draft.rate_ngn}
              onChange={(e) => patch("rate_ngn", e.target.value)}
              placeholder={draft.asset_unit === "tiktok_coin" ? "e.g. 24.50" : "e.g. 1.00"}
            />
          </label>

          {draft.side === "sell" ? (
            <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
              Available quantity
              <input
                inputMode="decimal"
                className={fieldClass}
                value={draft.available_qty}
                onChange={(e) => patch("available_qty", e.target.value)}
                placeholder="TRC Coin available in your trader wallet"
              />
            </label>
          ) : (
            <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
              Buy capacity
              <input
                inputMode="decimal"
                max={draft.asset_unit === "trc_coin" ? 3000000 : undefined}
                className={fieldClass}
                value={draft.buy_capacity}
                onChange={(e) => patch("buy_capacity", e.target.value)}
                placeholder="Maximum TRC Coin you will buy from members"
              />
            </label>
          )}

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Status
            <select
              className={fieldClass}
              value={draft.status}
              onChange={(e) => patch("status", e.target.value as Draft["status"])}
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="draft">Draft</option>
              <option value="closed">Closed</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Minimum quantity
            <input
              inputMode="decimal"
              className={fieldClass}
              value={draft.min_qty}
              onChange={(e) => patch("min_qty", e.target.value)}
            />
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Maximum quantity
            <input
              inputMode="decimal"
              className={fieldClass}
              value={draft.max_qty}
              onChange={(e) => patch("max_qty", e.target.value)}
              placeholder="Optional limit per order"
            />
          </label>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
            Payment window (minutes)
            <input
              inputMode="numeric"
              className={fieldClass}
              value={draft.payment_window_minutes}
              onChange={(e) => patch("payment_window_minutes", e.target.value)}
            />
          </label>

          <div className="space-y-2 sm:col-span-3">
            <p className="text-xs font-medium text-[var(--trc-ink-soft)]">
              Accepted payment methods (pick one or more)
            </p>
            <div className="flex flex-wrap gap-2">
              {COUNTRY_PAYMENT_RAILS.map((method) => {
                const selected = draft.payment_methods.includes(method);
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => togglePaymentMethod(method)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                      selected
                        ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                        : "trc-btn-quiet"
                    }`}
                  >
                    {method}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block text-xs font-medium text-[var(--trc-ink-soft)] sm:col-span-3">
            Terms &amp; settlement instructions
            <textarea
              className={fieldClass}
              rows={3}
              value={draft.terms_text}
              onChange={(e) => patch("terms_text", e.target.value)}
              placeholder="Share fast payout rules, receipt requirements, or TikTok delivery notes."
            />
          </label>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={busy}
              className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-5 text-sm sm:w-auto disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Saving…" : draft.side === "buy" ? "Publish BUY offer" : "Publish SELL offer"}
            </button>
          </div>
        </form>

        {bounds && draft.asset_unit === "trc_coin" ? (
          <p className="text-xs text-[var(--trc-ink-muted)]">
            TRC Coin platform bounds — Buy {moneyOrDash(bounds.min_trader_buy_rate)}–
            {moneyOrDash(bounds.max_trader_buy_rate)} · Sell{" "}
            {moneyOrDash(bounds.min_trader_sell_rate)}–
            {moneyOrDash(bounds.max_trader_sell_rate)} · Max spread{" "}
            {moneyOrDash(bounds.max_spread)} · Cooldown{" "}
            {bounds.rate_change_cooldown_seconds ?? "—"}s.
          </p>
        ) : null}
      </section>

      <section className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <p className="trc-eyebrow">Book</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
            Your BUY and SELL offers ({offers.length})
          </h2>
        </div>
        {offers.length === 0 ? (
          <EmptyState
            eyebrow="Offer Book"
            title="No offers yet"
            description="Choose BUY or SELL above, enter your rate and quantity, then publish. Both directions are managed from this screen."
          />
        ) : (
          <ul className="space-y-3">
            {offers.map((offer) => {
              const currency = (offer.fiat_currency || "NGN").toUpperCase();
              return (
                <li
                  key={offer.id}
                  className="trc-sheet flex flex-wrap items-start justify-between gap-3 rounded-2xl p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-bold text-[var(--trc-ink)]">
                        {offer.side === "sell" ? "SELL" : "BUY"} · {assetLabel(offer.asset_unit)} ({currency})
                      </span>
                      <span className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--trc-ink-soft)]">
                        {offer.status === "admin_paused"
                          ? "admin paused"
                          : offer.admin_closed || offer.status === "closed"
                            ? "admin closed"
                            : offer.status === "paused"
                              ? "trader paused"
                              : offer.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-base font-bold text-[var(--trc-gold)]">
                      {formatCurrencyAmount(offer.rate_ngn, currency)} / coin
                    </p>
                    <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                      {offer.side === "sell"
                        ? `Available ${formatOrderAssetAmount(offer.available_qty || 0, offer.asset_unit)}`
                        : `Capacity ${formatOrderAssetAmount(offer.buy_capacity || 0, offer.asset_unit)}`}
                      {" · "}Min {offer.min_qty}
                      {offer.max_qty != null ? ` · Max ${offer.max_qty}` : ""}
                      {" · "}
                      {offerPaymentMethods(offer.payment_methods).join(", ") || "No payment methods"}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--trc-ink-muted)]">
                      {offer.completed_orders ?? 0} completed ·{" "}
                      {Number(offer.completion_percent ?? 100)}% completion
                      {offer.rating_avg != null ? ` · ★ ${offer.rating_avg}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadOffer(offer)}
                    className="trc-btn-quiet cursor-pointer"
                  >
                    Edit
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
