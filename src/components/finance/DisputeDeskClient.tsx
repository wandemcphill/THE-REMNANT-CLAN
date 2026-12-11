"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import { feedbackTone } from "@/lib/ui/feedback-tone";

export type DisputeOrder = {
  id: string;
  direction: "user_buys" | "user_sells";
  coin_qty: string | number;
  fiat_total: string | number;
  status: string;
  payment_method: string | null;
  proof_json: Record<string, unknown> | null;
  trader_user_id: string;
  customer_user_id: string;
};

export type DisputeRow = {
  id: string;
  order_id: string;
  reason: string;
  status: string;
  evidence_json: Record<string, unknown> | null;
  created_at: string;
  order: DisputeOrder | DisputeOrder[] | null;
};

const fieldClass =
  "mt-1 trc-field px-3 py-2 text-sm text-zinc-100";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

function oneOrder(order: DisputeRow["order"]): DisputeOrder | null {
  if (Array.isArray(order)) return order[0] ?? null;
  return order;
}

export function DisputeDeskClient({
  disputes,
  loadError,
  canExpireStale = false,
}: {
  disputes: DisputeRow[];
  loadError: string | null;
  /** Owner-only: call POST /api/finance/p2p/expire for stale unpaid holds. */
  canExpireStale?: boolean;
}) {
  const router = useRouter();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [expiring, setExpiring] = useState(false);

  async function expireStale() {
    setExpiring(true);
    setMsg(null);
    const res = await fetch("/api/finance/p2p/expire", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ limit: 50 }),
    });
    const body = (await res.json().catch(() => null)) as {
      error?: string;
      result?: unknown;
    } | null;
    setExpiring(false);
    if (!res.ok) {
      setMsg(body?.error || "Could not expire stale P2P orders.");
      return;
    }
    setMsg("Stale unpaid P2P orders expired (if any were due).");
    router.refresh();
  }

  async function resolve(orderId: string, action: "release" | "refund") {
    const reason = (reasons[orderId] || "").trim();
    if (!reason) {
      setMsg("Resolution reason is required.");
      return;
    }
    setBusy(orderId);
    setMsg(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_p2p_admin_resolve", {
      p_order_id: orderId,
      p_action: action,
      p_reason: reason,
    });
    setBusy(null);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(action === "release" ? "Escrow released to the buyer side." : "Escrow refunded.");
    router.refresh();
  }

  if (loadError) {
    return (
      <StatusBanner tone="error" title="Could not load disputes" message={loadError} />
    );
  }

  const expirePanel = canExpireStale ? (
    <section className="trc-card rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="trc-eyebrow">Escrow hygiene</p>
        <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
          Expire stale unpaid P2P
        </h2>
        <p className="mt-1 text-xs text-zinc-500">
          Releases holds on created / payment_pending orders past their deadline.
        </p>
      </div>
      <button
        type="button"
        disabled={expiring}
        className="trc-btn-quiet disabled:opacity-50"
        onClick={() => void expireStale()}
      >
        {expiring ? "Expiring…" : "Expire due orders"}
      </button>
    </section>
  ) : null;

  if (disputes.length === 0) {
    return (
      <div className="space-y-4">
        {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}
        {expirePanel}
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
          <div>
            <p className="trc-eyebrow">Queue</p>
            <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Open disputes</h2>
          </div>
          <EmptyState
            title="No open disputes"
            description="New P2P escrow disputes appear here for release or refund."
          />
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}
      {expirePanel}
      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Open disputes</h2>
        </div>
      <ul>
        {disputes.map((dispute) => {
          const order = oneOrder(dispute.order);
          const orderId = order?.id || dispute.order_id;
          const proof =
            order?.proof_json && Object.keys(order.proof_json).length > 0
              ? JSON.stringify(order.proof_json)
              : null;
          return (
            <li key={dispute.id} className="trc-row space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display font-bold text-zinc-50">
                  {order?.direction === "user_sells" ? "Customer sells" : "Customer buys"} ·{" "}
                  {order ? formatTrcCoin(order.coin_qty) : "Order missing"}
                </p>
                <p className="trc-eyebrow">
                  {dispute.status}
                  {order ? ` · ${order.status}` : ""}
                </p>
              </div>
              <p className="mt-2 text-sm text-zinc-300">{dispute.reason}</p>
              <p className="mt-1 text-xs text-zinc-500">
                Opened {stamp(dispute.created_at)}
                {order ? ` · Fiat ${formatNgn(order.fiat_total)}` : ""}
                {order?.payment_method ? ` · ${order.payment_method}` : ""}
              </p>
              <p className="mt-1 font-mono text-[11px] text-zinc-500">
                Trader {order?.trader_user_id || "—"} · Customer {order?.customer_user_id || "—"}
              </p>
              {proof ? (
                <p className="mt-2 break-all font-mono text-xs text-zinc-400">Proof {proof}</p>
              ) : null}
              <label className="mt-3 block max-w-lg text-xs text-zinc-400">
                Resolution reason
                <input
                  className={fieldClass}
                  value={reasons[orderId] || ""}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [orderId]: e.target.value }))
                  }
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy === orderId}
                  onClick={() => void resolve(orderId, "release")}
                  className="trc-gold-btn rounded-xl px-3 text-sm disabled:opacity-50"
                >
                  Release to buyer
                </button>
                <button
                  type="button"
                  disabled={busy === orderId}
                  onClick={() => void resolve(orderId, "refund")}
                  className="trc-btn-quiet disabled:opacity-50"
                >
                  Refund escrow
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      </section>
    </div>
  );
}
