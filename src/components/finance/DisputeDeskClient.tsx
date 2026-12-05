"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";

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
  "mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100";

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
}: {
  disputes: DisputeRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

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
      <p className="text-sm text-rose-300" role="alert">
        {loadError}
      </p>
    );
  }

  if (disputes.length === 0) {
    return <p className="text-sm text-zinc-500">No open disputes.</p>;
  }

  return (
    <div>
      {msg ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          {msg}
        </p>
      ) : null}
      <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
        {disputes.map((dispute) => {
          const order = oneOrder(dispute.order);
          const orderId = order?.id || dispute.order_id;
          const proof =
            order?.proof_json && Object.keys(order.proof_json).length > 0
              ? JSON.stringify(order.proof_json)
              : null;
          return (
            <li key={dispute.id} className="py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-zinc-100">
                  {order?.direction === "user_sells" ? "Customer sells" : "Customer buys"} ·{" "}
                  {order ? formatTrcCoin(order.coin_qty) : "Order missing"}
                </p>
                <p className="text-[11px] uppercase tracking-wide text-amber-200">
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
                  className="bg-amber-500 px-3 py-1.5 text-sm font-medium text-zinc-950 disabled:opacity-50"
                >
                  Release to buyer
                </button>
                <button
                  type="button"
                  disabled={busy === orderId}
                  onClick={() => void resolve(orderId, "refund")}
                  className="border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 disabled:opacity-50"
                >
                  Refund escrow
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
