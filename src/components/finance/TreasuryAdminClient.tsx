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

function figureLabel(key: string) {
  return key.replaceAll("_", " ");
}

function presentSupply(record: Record<string, unknown>) {
  const entries = Object.entries(record);
  const numeric = entries.filter(
    ([, value]) => typeof value === "string" || typeof value === "number"
  );
  const preferred = ["circulating_plus_treasury", "treasury"].filter((key) =>
    numeric.some(([entryKey]) => entryKey === key)
  );
  const calledKeys = (preferred.length > 0 ? preferred : numeric.map(([key]) => key)).slice(0, 2);
  const skip = new Set(calledKeys);
  return {
    called: calledKeys.map((key) => [key, record[key]] as const),
    rows: entries.filter(([key]) => !skip.has(key)),
  };
}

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
    // Stable key for this intended transfer (retry-safe); regenerate with a fresh nonce when inputs change or after success.
    const nonce =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Math.random().toString(36).slice(2)}${Date.now()}`;
    const key =
      transferKey ||
      `treasury-xfer:${selected.user_id}:${transferAmt}:${destWallet}:${nonce}`;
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

  const inventoryPrimary = isOwner && !canTransfer;
  const supply = reconciliation ? presentSupply(reconciliation) : null;
  const inventoryFields = opening ? (
    <p className="trc-row text-sm text-zinc-300">
      Established: {formatTrcCoin(opening.quantity)} on {opening.created_at}
    </p>
  ) : (
    <div className="flex flex-wrap gap-2">
      <input
        className="trc-field max-w-xs font-mono"
        placeholder="Owner-approved quantity"
        value={qty}
        onChange={(e) => setQty(e.target.value)}
      />
      <input
        className="trc-field max-w-xs"
        placeholder="Approval note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button
        type="button"
        className={
          inventoryPrimary ? "trc-gold-btn rounded-xl px-4 text-sm" : "trc-btn-quiet"
        }
        onClick={() => void approveOpening()}
      >
        Approve opening stock
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      <header className="trc-fade-in flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="trc-eyebrow">Treasury</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-zinc-50 sm:text-4xl">
            Treasury desk
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Ledger-backed inventory only. No sample balances.
          </p>
        </div>
      </header>

      {msg && <p className="text-sm text-amber-200">{msg}</p>}

      {canTransfer && (
        <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
          <div>
            <p className="trc-eyebrow">Movement</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Treasury transfer</h2>
            <p className="mt-1 text-xs text-zinc-400">
              Search by username or display name. Confirm wallet type before submit.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              className="trc-field max-w-sm"
              placeholder="Search username / display name"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            <button
              type="button"
              className="trc-btn-quiet"
              onClick={() => void searchRecipients()}
            >
              Search
            </button>
          </div>
          {hits.length > 0 && (
            <ul className="space-y-2">
              {hits.map((h) => (
                <li key={h.user_id} className="trc-row flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">
                      {h.display_name} (@{h.username})
                    </p>
                    <p className="text-xs text-zinc-400">
                      {h.destination_type}
                      {h.is_approved_trader ? " · approved trader" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="trc-btn-quiet"
                    onClick={() => {
                      setSelected(h);
                      setDestWallet(h.is_approved_trader ? "trader" : "member");
                      setTransferKey(null);
                    }}
                  >
                    Select
                  </button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <div className="trc-row space-y-3">
              <p className="text-sm text-zinc-200">
                To: {selected.display_name} (@{selected.username})
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  className="trc-field max-w-xs"
                  value={destWallet}
                  onChange={(e) => {
                    setDestWallet(e.target.value as "member" | "trader");
                    setTransferKey(null);
                  }}
                >
                  <option value="member">Member wallet</option>
                  <option value="trader" disabled={!selected.is_approved_trader}>
                    Approved trader wallet
                  </option>
                </select>
                <input
                  className="trc-field max-w-[10rem] font-mono"
                  placeholder="Amount"
                  value={transferAmt}
                  onChange={(e) => {
                    setTransferAmt(e.target.value);
                    setTransferKey(null);
                  }}
                />
                <input
                  className="trc-field max-w-xs"
                  placeholder="Reason"
                  value={transferReason}
                  onChange={(e) => {
                    setTransferReason(e.target.value);
                    setTransferKey(null);
                  }}
                />
                <button
                  type="button"
                  className="trc-gold-btn rounded-xl px-4 text-sm"
                  onClick={() => void transfer()}
                >
                  Confirm transfer to {destWallet}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {isOwner && inventoryPrimary ? (
        <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
          <div>
            <p className="trc-eyebrow">Inventory</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Opening inventory</h2>
          </div>
          {inventoryFields}
        </section>
      ) : null}

      {(isOwner || canViewHistory) && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <p className="trc-eyebrow">Supply</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Ledger reconciliation</h2>
          </div>
          {supply ? (
            <>
              {supply.called.length > 0 ? (
                <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
                  {supply.called.map(([key, value]) => (
                    <div key={key}>
                      <p className="trc-eyebrow">{figureLabel(key)}</p>
                      <div className="mt-1 font-display text-4xl font-bold tracking-tight text-amber-200 sm:text-5xl">
                        {formatTrcCoin(String(value))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {supply.rows.length > 0 ? (
                <ul>
                  {supply.rows.map(([k, v]) => (
                    <li key={k} className="trc-row flex items-baseline justify-between gap-3">
                      <p className="trc-eyebrow">{figureLabel(k)}</p>
                      <p className="font-mono text-sm text-zinc-100">
                        {typeof v === "boolean" ? String(v) : formatTrcCoin(String(v))}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : (
            <p className="trc-empty text-sm text-rose-300" role="alert">
              Reconciliation unavailable
            </p>
          )}
        </section>
      )}

      {isOwner && !inventoryPrimary ? (
        <details className="trc-card rounded-3xl p-5 sm:p-6">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Inventory</span>
            <span className="mt-1 block font-display text-lg font-bold text-zinc-50">
              Opening inventory
            </span>
          </summary>
          <div className="mt-4">{inventoryFields}</div>
        </details>
      ) : null}

      {isOwner && (
        <details className="trc-card rounded-3xl p-5 sm:p-6">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">Pricing</span>
            <span className="mt-1 block font-display text-lg font-bold text-zinc-50">
              Wholesale rates and payment mode
            </span>
          </summary>
          <div className="mt-4 flex flex-wrap gap-2">
            <input
              className="trc-field max-w-xs font-mono"
              value={sellRate}
              onChange={(e) => setSellRate(e.target.value)}
              placeholder="Sell rate NGN"
            />
            <input
              className="trc-field max-w-xs font-mono"
              value={buybackRate}
              onChange={(e) => setBuybackRate(e.target.value)}
              placeholder="Buyback rate NGN"
            />
            <select
              className="trc-field max-w-xs"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as typeof paymentMode)}
            >
              <option value="paused">Paused</option>
              <option value="automatic">Automatic gateways</option>
              <option value="manual">Manual trader payment</option>
            </select>
            <button type="button" className="trc-btn-quiet" onClick={() => void saveSettings()}>
              Save
            </button>
          </div>
        </details>
      )}

      {isOwner && pendingApprovals.length > 0 && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <p className="trc-eyebrow">Queue</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
              High-value pending approvals
            </h2>
          </div>
          <ul className="space-y-2">
            {pendingApprovals.map((p) => (
              <li key={p.id} className="trc-row flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-semibold text-zinc-100">
                    {formatTrcCoin(p.amount)} → {p.to_user_id.slice(0, 8)}…
                  </p>
                  <p className="text-xs text-zinc-400">
                    requester {p.requested_by ? `${p.requested_by.slice(0, 8)}…` : "unknown"} ·{" "}
                    {p.reason} · {p.as_trader ? "trader wallet" : "member wallet"} · {p.status}
                  </p>
                </div>
                {p.status === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void decidePending(p.id, "approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="trc-btn-quiet"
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
        <details className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <summary className="cursor-pointer">
            <span className="trc-eyebrow">KYC</span>
            <span className="mt-1 block font-display text-lg font-bold text-zinc-50">
              Trader applications
            </span>
          </summary>
          <p className="mt-3 text-sm text-zinc-400">
            Full KYC desk:{" "}
            <a className="text-amber-300 hover:underline" href="/admin/traders">
              /admin/traders
            </a>
          </p>
          {traders.length === 0 ? (
            <p className="trc-empty text-sm text-zinc-400">No trader applications in this view.</p>
          ) : (
            <ul className="space-y-2">
              {traders.map((t) => (
                <li key={t.id} className="trc-row flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {t.legal_name} (@{t.username})
                    </p>
                    <p className="text-xs text-zinc-400">
                      {t.nationality} · {t.country_of_operation} · {t.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void reviewTrader(t.id, "approve")}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void reviewTrader(t.id, "reject")}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      className="trc-btn-quiet"
                      onClick={() => void reviewTrader(t.id, "suspend")}
                    >
                      Suspend
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}
