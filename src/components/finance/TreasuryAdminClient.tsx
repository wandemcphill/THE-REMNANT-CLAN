"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatTrcCoin } from "@/lib/finance/money";
import type { TrcFinanceSettings } from "@/lib/finance/types";

type Trader = {
  id: string;
  user_id: string;
  legal_name: string;
  username: string;
  status: string;
  nationality: string;
  country_of_operation: string;
};

type Props = {
  isOwner: boolean;
  reconciliation: Record<string, unknown> | null;
  settings: TrcFinanceSettings | null;
  traders: Trader[];
  opening: { quantity: number | string; created_at: string } | null;
};

export function TreasuryAdminClient({
  isOwner,
  reconciliation,
  settings,
  traders,
  opening,
}: Props) {
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [transferTo, setTransferTo] = useState("");
  const [transferAmt, setTransferAmt] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [sellRate, setSellRate] = useState(String(settings?.wholesale_sell_rate_ngn ?? "0.80"));
  const [buybackRate, setBuybackRate] = useState(
    String(settings?.wholesale_buyback_rate_ngn ?? "")
  );
  const [paymentMode, setPaymentMode] = useState(settings?.payment_mode ?? "paused");

  async function approveOpening() {
    const res = await fetch("/api/finance/opening-inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: qty, approvalNote: note }),
    });
    const json = await res.json();
    setMsg(res.ok ? "Opening inventory recorded." : json.error || "Failed");
  }

  async function transfer() {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_coin_treasury_transfer", {
      p_to_user_id: transferTo,
      p_amount: transferAmt,
      p_reason: transferReason,
      p_idempotency_key: `treasury-xfer:${transferTo}:${transferAmt}:${Date.now()}`,
      p_as_trader: false,
    });
    setMsg(error ? error.message : "Transfer posted.");
  }

  async function saveSettings() {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_coin_update_finance_settings", {
      p_patch: {
        wholesale_sell_rate_ngn: sellRate,
        wholesale_buyback_rate_ngn: buybackRate || null,
        payment_mode: paymentMode,
      },
    });
    setMsg(error ? error.message : "Finance settings updated.");
  }

  async function reviewTrader(id: string, decision: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_trader_review_application", {
      p_profile_id: id,
      p_decision: decision,
      p_reason: decision === "reject" ? "Rejected by owner" : null,
    });
    setMsg(error ? error.message : `Trader ${decision}d.`);
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-serif text-3xl text-zinc-50">Platform treasury</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Ledger-backed inventory only. No sample balances.
      </p>
      {msg && <p className="mt-4 text-sm text-amber-200">{msg}</p>}

      <section className="mt-8 grid gap-3 sm:grid-cols-2">
        {reconciliation ? (
          Object.entries(reconciliation).map(([k, v]) => (
            <div key={k} className="border-b border-zinc-800 py-2">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">{k}</p>
              <p className="font-mono text-zinc-100">
                {typeof v === "boolean" ? String(v) : formatTrcCoin(String(v))}
              </p>
            </div>
          ))
        ) : (
          <p className="text-rose-300" role="alert">
            Reconciliation unavailable
          </p>
        )}
      </section>

      {isOwner && (
        <section className="mt-10 space-y-4">
          <h2 className="text-lg text-zinc-100">Opening inventory</h2>
          {opening ? (
            <p className="text-sm text-zinc-400">
              Established: {formatTrcCoin(opening.quantity)} on {opening.created_at}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <input
                className="border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm text-zinc-100"
                placeholder="Owner-approved quantity"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
              <input
                className="border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
                placeholder="Approval note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <button
                type="button"
                className="bg-amber-500 px-4 py-2 text-sm text-zinc-950"
                onClick={() => void approveOpening()}
              >
                Approve opening stock
              </button>
            </div>
          )}

          <h2 className="pt-6 text-lg text-zinc-100">Wholesale rates & payment mode</h2>
          <div className="flex flex-wrap gap-2">
            <input
              className="border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm"
              value={sellRate}
              onChange={(e) => setSellRate(e.target.value)}
              placeholder="Sell rate NGN"
            />
            <input
              className="border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm"
              value={buybackRate}
              onChange={(e) => setBuybackRate(e.target.value)}
              placeholder="Buyback rate NGN"
            />
            <select
              className="border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}
            >
              <option value="paused">Paused</option>
              <option value="automatic">Automatic gateways</option>
              <option value="manual">Manual trader payment</option>
            </select>
            <button
              type="button"
              className="bg-amber-500 px-4 py-2 text-sm text-zinc-950"
              onClick={() => void saveSettings()}
            >
              Save
            </button>
          </div>
        </section>
      )}

      <section className="mt-10">
        <h2 className="text-lg text-zinc-100">Treasury transfer</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            className="border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
            placeholder="Recipient user UUID"
            value={transferTo}
            onChange={(e) => setTransferTo(e.target.value)}
          />
          <input
            className="border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm"
            placeholder="Amount"
            value={transferAmt}
            onChange={(e) => setTransferAmt(e.target.value)}
          />
          <input
            className="border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
            placeholder="Reason"
            value={transferReason}
            onChange={(e) => setTransferReason(e.target.value)}
          />
          <button
            type="button"
            className="bg-amber-500 px-4 py-2 text-sm text-zinc-950"
            onClick={() => void transfer()}
          >
            Transfer existing inventory
          </button>
        </div>
      </section>

      {isOwner && (
        <section className="mt-10">
          <h2 className="text-lg text-zinc-100">Trader applications</h2>
          <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
            {traders.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-zinc-100">
                    {t.legal_name} (@{t.username})
                  </p>
                  <p className="text-xs text-zinc-500">
                    {t.nationality} · {t.country_of_operation} · {t.status}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="border border-emerald-500/40 px-3 py-1 text-xs text-emerald-200"
                    onClick={() => void reviewTrader(t.id, "approve")}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="border border-rose-500/40 px-3 py-1 text-xs text-rose-200"
                    onClick={() => void reviewTrader(t.id, "reject")}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="border border-zinc-600 px-3 py-1 text-xs text-zinc-300"
                    onClick={() => void reviewTrader(t.id, "suspend")}
                  >
                    Suspend
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
