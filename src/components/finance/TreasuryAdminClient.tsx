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

type RecipientHit = {
  user_id: string;
  username: string;
  display_name: string;
  role: string;
  is_approved_trader: boolean;
  destination_type: string;
};

type PendingApproval = {
  id: string;
  requested_by?: string;
  to_user_id: string;
  amount: number | string;
  reason: string;
  as_trader: boolean;
  status: string;
  created_at: string;
  decided_by?: string | null;
  decision_note?: string | null;
};

type Props = {
  isOwner: boolean;
  canTransfer: boolean;
  canViewHistory: boolean;
  reconciliation: Record<string, unknown> | null;
  settings: TrcFinanceSettings | null;
  traders: Trader[];
  opening: { quantity: number | string; created_at: string } | null;
  pendingApprovals?: PendingApproval[];
};

export function TreasuryAdminClient({
  isOwner,
  canTransfer,
  canViewHistory,
  reconciliation,
  settings,
  traders,
  opening,
  pendingApprovals = [],
}: Props) {
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [hits, setHits] = useState<RecipientHit[]>([]);
  const [selected, setSelected] = useState<RecipientHit | null>(null);
  const [destWallet, setDestWallet] = useState<"member" | "trader">("member");
  const [transferAmt, setTransferAmt] = useState("");
  const [transferReason, setTransferReason] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [transferKey, setTransferKey] = useState<string | null>(null);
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

  async function searchRecipients() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_treasury_search_recipients", {
      p_query: searchQ,
      p_limit: 20,
    });
    if (error) {
      setMsg(error.message);
      setHits([]);
      return;
    }
    setHits((data as RecipientHit[]) || []);
  }

  async function transfer() {
    if (!selected) {
      setMsg("Select a recipient from search first.");
      return;
    }
    if (destWallet === "trader" && !selected.is_approved_trader) {
      setMsg("Recipient is not an approved trader — cannot credit trader wallet.");
      return;
    }
    if (busy) return;
    setBusy(true);
    const supabase = createClient();
    // Stable key for this intended transfer (retry-safe); regenerate only when inputs change.
    const key =
      transferKey ||
      `treasury-xfer:${selected.user_id}:${transferAmt}:${destWallet}:${transferReason.trim()}`;
    setTransferKey(key);
    try {
      const { data, error } = await supabase.rpc("trc_coin_request_high_value_transfer", {
        p_to_user_id: selected.user_id,
        p_amount: transferAmt,
        p_reason: transferReason,
        p_idempotency_key: key,
        p_as_trader: destWallet === "trader",
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      const result = data as { queued?: boolean; status?: string; replayed?: boolean };
      setTransferKey(null);
      setMsg(
        result?.queued
          ? result?.replayed
            ? "Existing high-value request returned (idempotent replay)."
            : "Queued for owner approval (high-value threshold)."
          : `Transfer posted to ${destWallet} wallet.`
      );
    } finally {
      setBusy(false);
    }
  }

  async function decidePending(id: string, decision: "approve" | "reject") {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_coin_decide_high_value_transfer", {
      p_id: id,
      p_decision: decision,
      p_note: decision === "reject" ? "Rejected by owner" : "Approved",
    });
    setMsg(error ? error.message : `Pending transfer ${decision}d.`);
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

      {(isOwner || canViewHistory) && (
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
      )}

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

      {canTransfer && (
        <section className="mt-10">
          <h2 className="text-lg text-zinc-100">Treasury transfer</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Search by username or display name. Confirm wallet type before submit.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              className="border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
              placeholder="Search username / display name"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            <button
              type="button"
              className="border border-zinc-600 px-3 py-2 text-sm text-zinc-200"
              onClick={() => void searchRecipients()}
            >
              Search
            </button>
          </div>
          {hits.length > 0 && (
            <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
              {hits.map((h) => (
                <li key={h.user_id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <p className="text-sm text-zinc-100">
                      {h.display_name} (@{h.username})
                    </p>
                    <p className="text-xs text-zinc-500">
                      {h.destination_type}
                      {h.is_approved_trader ? " · approved trader" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="border border-amber-500/40 px-3 py-1 text-xs text-amber-200"
                    onClick={() => {
                      setSelected(h);
                      setDestWallet(h.is_approved_trader ? "trader" : "member");
                    }}
                  >
                    Select
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <div className="mt-4 space-y-2 border-t border-zinc-800 pt-4">
              <p className="text-sm text-zinc-300">
                To: {selected.display_name} (@{selected.username})
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  className="border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
                  value={destWallet}
                  onChange={(e) => setDestWallet(e.target.value as "member" | "trader")}
                >
                  <option value="member">Member wallet</option>
                  <option value="trader" disabled={!selected.is_approved_trader}>
                    Approved trader wallet
                  </option>
                </select>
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
                  Confirm transfer to {destWallet}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {isOwner && pendingApprovals.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg text-zinc-100">High-value pending approvals</h2>
          <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
            {pendingApprovals.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-mono text-sm text-zinc-100">
                    {formatTrcCoin(p.amount)} → {p.to_user_id.slice(0, 8)}…
                  </p>
                  <p className="text-xs text-zinc-500">
                    requester {p.requested_by ? `${p.requested_by.slice(0, 8)}…` : "unknown"} ·{" "}
                    {p.reason} · {p.as_trader ? "trader wallet" : "member wallet"} · {p.status}
                  </p>
                </div>
                {p.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="border border-emerald-500/40 px-3 py-1 text-xs text-emerald-200"
                      onClick={() => void decidePending(p.id, "approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="border border-rose-500/40 px-3 py-1 text-xs text-rose-200"
                      onClick={() => void decidePending(p.id, "reject")}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isOwner && (
        <section className="mt-10">
          <h2 className="text-lg text-zinc-100">Trader applications</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Full KYC desk: <a className="text-amber-300 hover:underline" href="/admin/traders">/admin/traders</a>
          </p>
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
