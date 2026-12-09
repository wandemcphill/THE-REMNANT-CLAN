"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";

export type TraderP2pOrder = {
  id: string;
  direction: "user_buys" | "user_sells";
  coin_qty: string | number;
  quoted_rate_ngn: string | number;
  fiat_total: string | number;
  payment_method: string | null;
  status: string;
  payment_window_expires_at: string | null;
  proof_json: Record<string, unknown> | null;
  created_at: string;
  customer?: { username: string; display_name: string } | { username: string; display_name: string }[] | null;
};

const fieldClass = "mt-1 trc-field";

const OPEN = new Set(["created", "payment_pending", "proof_submitted", "disputed"]);

function customerName(order: TraderP2pOrder): string {
  const customer = Array.isArray(order.customer) ? order.customer[0] : order.customer;
  return customer?.display_name || customer?.username || "Customer";
}

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

export function TraderOrdersClient({
  orders,
  loadError,
}: {
  orders: TraderP2pOrder[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});

  async function confirmRelease(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_p2p_confirm_release", {
      p_order_id: orderId,
    });
    setBusy(null);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg("Escrow released.");
    router.refresh();
  }

  async function submitProof(order: TraderP2pOrder) {
    const note = (proofs[order.id] || "").trim();
    if (!note) {
      setMsg("Payment proof note is required.");
      return;
    }
    setBusy(order.id);
    setMsg(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_p2p_submit_proof", {
      p_order_id: order.id,
      p_proof: { note, submitted_at: new Date().toISOString() },
    });
    setBusy(null);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg("Payment proof submitted.");
    router.refresh();
  }

  async function openDispute(orderId: string) {
    const reason = (reasons[orderId] || "").trim();
    if (!reason) {
      setMsg("Dispute reason is required.");
      return;
    }
    setBusy(orderId);
    setMsg(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_p2p_open_dispute", {
      p_order_id: orderId,
      p_reason: reason,
      p_evidence: {},
    });
    setBusy(null);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg("Dispute opened.");
    router.refresh();
  }

  if (loadError) {
    return (
      <p className="text-sm text-rose-300" role="alert">
        {loadError}
      </p>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="trc-empty trc-fade-in">
        <p className="font-semibold text-zinc-100">No marketplace orders yet.</p>
      </div>
    );
  }

  return (
    <section className="trc-card trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
      <p className="trc-eyebrow">Open book</p>
      {msg ? (
        <p className="text-amber-200" role="status">
          {msg}
        </p>
      ) : null}
      <ul>
        {orders.map((order) => {
          const traderReceivesFiat = order.direction === "user_buys";
          const canRelease = traderReceivesFiat && order.status === "proof_submitted";
          const canProve = !traderReceivesFiat && order.status === "payment_pending";
          const canDispute = OPEN.has(order.status) && order.status !== "disputed";
          const proof =
            order.proof_json && Object.keys(order.proof_json).length > 0
              ? JSON.stringify(order.proof_json)
              : null;
          return (
            <li key={order.id} className="trc-row space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-display font-bold text-zinc-50">
                  {traderReceivesFiat ? "Customer buys" : "Customer sells"} · {customerName(order)}
                </div>
                <div className="trc-eyebrow">{order.status}</div>
              </div>
              <p className="mt-1 font-mono text-sm text-zinc-200">
                {formatTrcCoin(order.coin_qty)} · {formatNgn(order.quoted_rate_ngn)} ·{" "}
                {formatNgn(order.fiat_total)}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {order.payment_method || "Payment method unset"} · Window{" "}
                {stamp(order.payment_window_expires_at)} · Opened {stamp(order.created_at)}
              </p>
              {proof ? (
                <p className="mt-2 break-all font-mono text-xs text-zinc-400">Proof {proof}</p>
              ) : null}

              {canRelease ? (
                <button
                  type="button"
                  disabled={busy === order.id}
                  onClick={() => void confirmRelease(order.id)}
                  className="trc-gold-btn mt-3 inline-flex items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50"
                >
                  {busy === order.id ? "Releasing…" : "Confirm release"}
                </button>
              ) : null}

              {canProve ? (
                <div className="mt-3 max-w-md">
                  <label className="text-xs text-zinc-400">
                    Payment proof
                    <input
                      className={fieldClass}
                      value={proofs[order.id] || ""}
                      onChange={(e) =>
                        setProofs((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      placeholder="Bank reference or note"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy === order.id}
                    onClick={() => void submitProof(order)}
                    className="trc-gold-btn mt-2 inline-flex items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50"
                  >
                    Submit proof
                  </button>
                </div>
              ) : null}

              {!traderReceivesFiat && order.status === "proof_submitted" ? (
                <p className="mt-3 text-xs text-zinc-500">
                  Waiting for the customer to confirm release.
                </p>
              ) : null}
              {traderReceivesFiat && order.status === "payment_pending" ? (
                <p className="mt-3 text-xs text-zinc-500">
                  Waiting for the customer to submit payment proof.
                </p>
              ) : null}

              {canDispute ? (
                <div className="mt-3 max-w-md">
                  <label className="text-xs text-zinc-400">
                    Dispute reason
                    <input
                      className={fieldClass}
                      value={reasons[order.id] || ""}
                      onChange={(e) =>
                        setReasons((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy === order.id}
                    onClick={() => void openDispute(order.id)}
                    className="trc-btn-quiet mt-2 disabled:opacity-50"
                  >
                    Open dispute
                  </button>
                </div>
              ) : null}
              {order.status === "disputed" ? (
                <p className="mt-3 text-xs text-amber-200/80">Dispute is with the admin desk.</p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
