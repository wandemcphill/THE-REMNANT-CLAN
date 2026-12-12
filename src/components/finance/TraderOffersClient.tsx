"use client";

import { useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";

export type TraderOfferRow = {
  id: string;
  side: "sell" | "buy";
  asset_unit: "trc_coin" | "tiktok_coin";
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

type Draft = {
  side: "sell" | "buy";
  asset_unit: "trc_coin" | "tiktok_coin";
  tiktok_inventory_status: "trader_reported" | "manually_verified";
  rate_ngn: string;
  available_qty: string;
  buy_capacity: string;
  min_qty: string;
  max_qty: string;
  payment_methods: string;
  payment_window_minutes: string;
  terms_text: string;
  status: "active" | "paused" | "draft" | "closed";
};

const emptyDraft: Draft = {
  side: "sell",
  asset_unit: "trc_coin",
  tiktok_inventory_status: "trader_reported",
  rate_ngn: "",
  available_qty: "",
  buy_capacity: "",
  min_qty: "1",
  max_qty: "",
  payment_methods: "bank_transfer",
  payment_window_minutes: "45",
  terms_text: "",
  status: "active",
};

const fieldClass = "mt-1 trc-field min-h-11";

function methodsToText(value: unknown): string {
  if (!Array.isArray(value)) return "";
  return value.map((item) => String(item)).join(", ");
}

function moneyOrDash(value: string | number | null | undefined): string {
  if (value == null || value === "") return "—";
  return formatNgn(value);
}

export function TraderOffersClient({
  offers,
  bounds,
  loadError,
}: {
  offers: TraderOfferRow[];
  bounds: OfferBounds | null;
  loadError: string | null;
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

  function loadOffer(offer: TraderOfferRow) {
    if (offer.status === "admin_paused") {
      setNotice({
        tone: "error",
        message:
          "This offer is administrator-paused. You cannot resume it — contact platform operations.",
      });
      return;
    }
    if (offer.admin_closed || offer.status === "closed") {
      setNotice({
        tone: "error",
        message:
          "This offer was closed by an administrator (or is closed). Traders cannot reopen administrator-closed offers.",
      });
      return;
    }
    setDraft({
      side: offer.side,
      asset_unit: offer.asset_unit,
      tiktok_inventory_status:
        offer.tiktok_inventory_status === "manually_verified"
          ? "manually_verified"
          : "trader_reported",
      rate_ngn: String(offer.rate_ngn),
      available_qty: offer.available_qty == null ? "" : String(offer.available_qty),
      buy_capacity: offer.buy_capacity == null ? "" : String(offer.buy_capacity),
      min_qty: String(offer.min_qty),
      max_qty: offer.max_qty == null ? "" : String(offer.max_qty),
      payment_methods: methodsToText(offer.payment_methods),
      payment_window_minutes: String(offer.payment_window_minutes ?? 45),
      terms_text: offer.terms_text || "",
      status:
        offer.status === "paused" || offer.status === "draft" || offer.status === "closed"
          ? offer.status
          : "active",
    });
    setNotice({
      tone: "info",
      message: "Offer loaded into the form. Saving updates this side and asset.",
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const rate = Number(draft.rate_ngn);
    if (!Number.isFinite(rate) || rate <= 0) {
      setNotice({ tone: "error", message: "Enter a positive NGN rate." });
      return;
    }
    if (
      draft.side === "sell" &&
      draft.asset_unit === "trc_coin" &&
      draft.available_qty.trim() === ""
    ) {
      setNotice({
        tone: "error",
        message: "Available quantity is required for a TRC Coin sell offer.",
      });
      return;
    }
    if (draft.side === "buy" && draft.buy_capacity.trim() === "") {
      setNotice({ tone: "error", message: "Buy capacity is required." });
      return;
    }

    const payload: Record<string, unknown> = {
      side: draft.side,
      asset_unit: draft.asset_unit,
      rate_ngn: rate,
      min_qty: draft.min_qty.trim() ? Number(draft.min_qty) : 1,
      payment_methods: draft.payment_methods
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      payment_window_minutes: draft.payment_window_minutes.trim()
        ? Number(draft.payment_window_minutes)
        : 45,
      terms_text: draft.terms_text.trim() || null,
      status: draft.status,
      fiat_currency: "NGN",
    };
    if (draft.max_qty.trim()) payload.max_qty = Number(draft.max_qty);
    if (draft.side === "sell") {
      payload.available_qty = draft.available_qty.trim() ? Number(draft.available_qty) : 0;
    }
    if (draft.side === "buy") {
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
      setNotice({ tone: "success", message: "Offer saved." });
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
          title="Offers unavailable"
          message={loadError}
        />
      ) : null}

      <section className="trc-card-glow trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
      <div>
        <p className="trc-eyebrow">Offer desk</p>
        <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Publish or edit</h2>
        <p className="mt-1 text-sm text-zinc-400">
          One live offer per side, asset, and NGN. Saving locks the rate for new orders.
        </p>
      </div>
      {notice ? <StatusBanner tone={notice.tone} message={notice.message} /> : null}
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <label className="text-xs text-zinc-400">
          Side
          <select
            className={fieldClass}
            value={draft.side}
            onChange={(e) => patch("side", e.target.value as Draft["side"])}
          >
            <option value="sell">Sell</option>
            <option value="buy">Buy</option>
          </select>
        </label>
        <label className="text-xs text-zinc-400">
          Asset
          <select
            className={fieldClass}
            value={draft.asset_unit}
            onChange={(e) => patch("asset_unit", e.target.value as Draft["asset_unit"])}
          >
            <option value="trc_coin">TRC Coin</option>
            <option value="tiktok_coin">TikTok Coin (advertised)</option>
          </select>
        </label>
        {draft.asset_unit === "tiktok_coin" ? (
          <label className="text-xs text-zinc-400 sm:col-span-2">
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
        <label className="text-xs text-zinc-400">
          Rate (NGN per coin)
          <input
            required
            inputMode="decimal"
            className={fieldClass}
            value={draft.rate_ngn}
            onChange={(e) => patch("rate_ngn", e.target.value)}
          />
        </label>
        <label className="text-xs text-zinc-400">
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
        {draft.side === "sell" ? (
          <label className="text-xs text-zinc-400">
            Available quantity
            <input
              inputMode="decimal"
              className={fieldClass}
              value={draft.available_qty}
              onChange={(e) => patch("available_qty", e.target.value)}
            />
          </label>
        ) : (
          <label className="text-xs text-zinc-400">
            Buy capacity
            <input
              inputMode="decimal"
              className={fieldClass}
              value={draft.buy_capacity}
              onChange={(e) => patch("buy_capacity", e.target.value)}
            />
          </label>
        )}
        <label className="text-xs text-zinc-400">
          Payment window (minutes)
          <input
            inputMode="numeric"
            className={fieldClass}
            value={draft.payment_window_minutes}
            onChange={(e) => patch("payment_window_minutes", e.target.value)}
          />
        </label>
        <label className="text-xs text-zinc-400">
          Minimum quantity
          <input
            inputMode="decimal"
            className={fieldClass}
            value={draft.min_qty}
            onChange={(e) => patch("min_qty", e.target.value)}
          />
        </label>
        <label className="text-xs text-zinc-400">
          Maximum quantity
          <input
            inputMode="decimal"
            className={fieldClass}
            value={draft.max_qty}
            onChange={(e) => patch("max_qty", e.target.value)}
          />
        </label>
        <label className="text-xs text-zinc-400 sm:col-span-2">
          Payment methods (comma separated)
          <input
            className={fieldClass}
            value={draft.payment_methods}
            onChange={(e) => patch("payment_methods", e.target.value)}
          />
        </label>
        <label className="text-xs text-zinc-400 sm:col-span-2">
          Terms
          <textarea
            className={fieldClass}
            rows={3}
            value={draft.terms_text}
            onChange={(e) => patch("terms_text", e.target.value)}
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={busy}
            className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save offer"}
          </button>
        </div>
      </form>

      {bounds ? (
        <p className="text-xs text-zinc-500">
          Buy {moneyOrDash(bounds.min_trader_buy_rate)}–{moneyOrDash(bounds.max_trader_buy_rate)} ·
          Sell {moneyOrDash(bounds.min_trader_sell_rate)}–{moneyOrDash(bounds.max_trader_sell_rate)} ·
          Max spread {moneyOrDash(bounds.max_spread)} · Rate cooldown{" "}
          {bounds.rate_change_cooldown_seconds ?? "—"}s.
        </p>
      ) : null}
      </section>

      <section className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <p className="trc-eyebrow">Book</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Your offers</h2>
        </div>
        {offers.length === 0 ? (
          <EmptyState
            eyebrow="Offer Book"
            title="No offers yet"
            description="Publish a buy or sell offer above to make your TRC Coin rates visible on the marketplace."
          />
        ) : (
          <ul>
            {offers.map((offer) => (
              <li key={offer.id} className="trc-row flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-zinc-100">
                    {offer.side} · {offer.asset_unit}
                  </p>
                  <div className="trc-eyebrow mt-1">
                    {offer.status === "admin_paused"
                      ? "admin paused"
                      : offer.admin_closed || offer.status === "closed"
                        ? "admin closed"
                        : offer.status === "paused"
                          ? "trader paused"
                          : offer.status}
                  </div>
                  <p className="mt-1 font-mono text-amber-200">
                    {formatNgn(offer.rate_ngn)} / coin
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    {offer.side === "sell"
                      ? `Available ${formatTrcCoin(offer.available_qty || 0)}`
                      : `Capacity ${formatTrcCoin(offer.buy_capacity || 0)}`}
                    {" · "}Min {formatTrcCoin(offer.min_qty)}
                    {offer.max_qty != null ? ` · Max ${formatTrcCoin(offer.max_qty)}` : ""}
                    {" · "}
                    {methodsToText(offer.payment_methods) || "No payment methods"}
                  </p>
                </div>
                <button type="button" onClick={() => loadOffer(offer)} className="trc-btn-quiet">
                  Edit
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
