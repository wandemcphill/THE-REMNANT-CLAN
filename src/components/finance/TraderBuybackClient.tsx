"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import type { TrcCoinBuybackOrder } from "@/lib/finance/types";

const fieldClass =
  "mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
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
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function createOrder(e: React.FormEvent) {
    e.preventDefault();
    if (rate == null) {
      setMsg("Buyback rate is not configured.");
      return;
    }
    if (!qty.trim()) {
      setMsg("Enter a coin quantity.");
      return;
    }
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_coin_create_buyback_order", {
      p_coin_qty: qty.trim(),
      p_idempotency_key: idempotencyKey,
    });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    const row = data as TrcCoinBuybackOrder;
    setMsg(
      `Buyback reserved. Status ${row.status}. Treasury pays ${formatNgn(row.fiat_amount)} at ${formatNgn(row.rate_snapshot)} per coin after the bank transfer.`
    );
    setIdempotencyKey(crypto.randomUUID());
    setQty("");
    router.refresh();
  }

  return (
    <div>
      {loadError ? (
        <p className="mb-4 text-sm text-rose-300" role="alert">
          {loadError}
        </p>
      ) : null}

      <p className="font-mono text-amber-200">
        {rate == null ? "Buyback rate is not configured" : `${formatNgn(rate)} / coin`}
      </p>
      <p className="mt-2 max-w-2xl text-sm text-zinc-400">
        Creating an order locks coins from the trader wallet into escrow. Treasury confirms
        the bank payment separately. This desk does not mark the payout as paid.
      </p>

      <form onSubmit={createOrder} className="mt-6 max-w-md space-y-3">
        <label className="block text-xs text-zinc-400">
          TRC Coin quantity
          <input
            required
            inputMode="decimal"
            disabled={rate == null}
            className={fieldClass}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={busy || rate == null}
          className="bg-amber-500 px-4 py-2 text-sm font-medium text-zinc-950 disabled:opacity-50"
        >
          {busy ? "Reserving…" : "Request buyback"}
        </button>
      </form>

      {msg ? (
        <p className="mt-4 text-sm text-amber-200" role="status">
          {msg}
        </p>
      ) : null}

      <h2 className="mt-10 text-lg text-zinc-100">Buyback orders</h2>
      {orders.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">No buyback orders yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-zinc-800 border-t border-zinc-800">
          {orders.map((order) => (
            <li key={order.id} className="py-3">
              <p className="text-zinc-100">
                {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_amount)} ·{" "}
                <span className="text-[11px] uppercase tracking-wide text-amber-200">
                  {order.status}
                </span>
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Rate {formatNgn(order.rate_snapshot)} · {stamp(order.created_at)}
                {order.bank_payment_ref ? ` · Bank ${order.bank_payment_ref}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
