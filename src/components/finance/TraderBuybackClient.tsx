"use client";

import { useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import type { TrcCoinBuybackOrder } from "@/lib/finance/types";

const fieldClass = "mt-1 trc-field min-h-11";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

function safeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function TraderBuybackClient({
  rate,
  orders,
  loadError,
}: {
  rate: string | number | null;
  orders: TrcCoinBuybackOrder[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [qty, setQty] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(() => safeUuid());
  const [notice, setNotice] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const quantity = Number(qty);
  const payoutEstimate =
    rate != null && qty.trim() && Number.isFinite(quantity) && quantity > 0
      ? Math.round(quantity * Number(rate) * 100) / 100
      : null;

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    if (rate == null) {
      setNotice({ tone: "error", message: "Buyback rate is not configured." });
      return;
    }
    if (!qty.trim()) {
      setNotice({ tone: "error", message: "Enter a coin quantity." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_coin_create_buyback_order", {
        p_coin_qty: qty.trim(),
        p_idempotency_key: idempotencyKey,
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      const row = data as TrcCoinBuybackOrder;
      setNotice({
        tone: "success",
        message: `Buyback reserved. Status ${row.status}. Treasury owes ${formatNgn(row.fiat_amount)} at ${formatNgn(row.rate_snapshot)} per coin. Finance must complete the bank transfer and record its reference before the order is marked settled.`,
      });
      setIdempotencyKey(safeUuid());
      setQty("");
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not reserve buyback.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder(orderId: string) {
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_coin_cancel_buyback_order", {
        p_order_id: orderId,
        p_reason: "Cancelled by trader",
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      setConfirmCancelId(null);
      setNotice({
        tone: "success",
        message: "Buyback order cancelled and escrowed TRC returned to your trader wallet.",
      });
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not cancel buyback order.",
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
          title="Buyback unavailable"
          message={loadError}
        />
      ) : null}

      <section className="trc-card-glow trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <div className="trc-eyebrow">Buyback rate</div>
          <div className="mt-2 font-display text-2xl font-bold text-amber-200">
            {rate == null ? "Not configured" : `${formatNgn(rate)} / coin`}
          </div>
        </div>
        <p className="max-w-2xl text-sm text-zinc-400">
          When you submit, the coins move from your trader wallet into escrow and the naira
          amount is fixed at this rate. Finance must send the bank transfer and record its
          reference before the order is marked as settled. You can cancel an unpaid request
          to return the escrowed coins to your trader wallet.
        </p>

        {rate == null ? (
          <StatusBanner
            tone="warning"
            message="Buyback is paused until finance publishes a treasury buyback rate."
          />
        ) : null}

        <form onSubmit={createOrder} className="max-w-md space-y-4">
          <label className="block text-xs text-zinc-400">
            TRC Coin quantity
            <input
              required
              type="number"
              min="0.0001"
              step="0.0001"
              inputMode="decimal"
              disabled={rate == null}
              className={fieldClass}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
            {payoutEstimate != null ? (
              <span className="mt-2 block text-sm font-semibold text-emerald-300">
                Estimated payout: {formatNgn(payoutEstimate)}
              </span>
            ) : (
              <span className="mt-2 block text-[11px] text-zinc-500">
                Enter the TRC amount to see the naira payout at the published buyback rate.
              </span>
            )}
          </label>
          <button
            type="submit"
            disabled={busy || rate == null}
            className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50"
          >
            {busy ? "Reserving…" : "Request buyback"}
          </button>
        </form>

        {notice ? <StatusBanner tone={notice.tone} message={notice.message} /> : null}
      </section>

      <section className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
        <h2 className="font-display text-lg font-bold text-zinc-50">Buyback orders</h2>
        {orders.length === 0 ? (
          <EmptyState
            eyebrow="Buyback"
            title="No buyback orders yet"
            description="Submitted buyback requests and bank settlement references will appear here."
          />
        ) : (
          <ul>
            {orders.map((order) => (
              <li key={order.id} className="trc-row flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-zinc-100">
                    {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_amount)}
                  </p>
                  <div className="trc-eyebrow mt-1">{order.status}</div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Rate {formatNgn(order.rate_snapshot)} · {stamp(order.created_at)}
                    {order.bank_payment_ref ? ` · Bank ${order.bank_payment_ref}` : ""}
                  </p>
                </div>
                {order.status === "reserved" || order.status === "awaiting_bank_payment" ? (
                  confirmCancelId === order.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void cancelOrder(order.id)}
                        className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        Confirm cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(null)}
                        className="trc-btn-quiet text-xs cursor-pointer"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmCancelId(order.id)}
                      className="trc-btn-quiet text-xs disabled:opacity-50 cursor-pointer"
                    >
                      Cancel order
                    </button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
