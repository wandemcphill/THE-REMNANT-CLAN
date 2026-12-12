"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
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
  customer?:
    | { username: string; display_name: string }
    | { username: string; display_name: string }[]
    | null;
};

const fieldClass = "mt-1 trc-field min-h-11";

const OPEN = new Set(["created", "payment_pending", "proof_submitted", "disputed"]);

function resolveCustomer(order: TraderP2pOrder) {
  const customer = Array.isArray(order.customer) ? order.customer[0] : order.customer;
  return {
    label: customer?.display_name || customer?.username || "Customer",
    username: customer?.username || null,
  };
}

function formatProofSummary(proof: Record<string, unknown> | null): string | null {
  if (!proof || Object.keys(proof).length === 0) return null;
  const note = typeof proof.note === "string" ? proof.note.trim() : null;
  const submittedAt =
    typeof proof.submitted_at === "string"
      ? `${proof.submitted_at.slice(0, 16).replace("T", " ")} UTC`
      : null;
  if (note) {
    return submittedAt ? `${note} (${submittedAt})` : note;
  }
  return Object.entries(proof)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(" · ");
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
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error">("success");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});

  function fail(message: string) {
    setMsgTone("error");
    setMsg(message);
  }

  function ok(message: string) {
    setMsgTone("success");
    setMsg(message);
  }

  async function confirmRelease(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_confirm_release", {
        p_order_id: orderId,
      });
      if (error) {
        fail(error.message);
        return;
      }
      setConfirmReleaseId(null);
      ok("Escrow released.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not release escrow.");
    } finally {
      setBusy(null);
    }
  }

  async function submitProof(order: TraderP2pOrder) {
    const note = (proofs[order.id] || "").trim();
    if (!note) {
      fail("Payment proof note is required.");
      return;
    }
    setBusy(order.id);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_submit_proof", {
        p_order_id: order.id,
        p_proof: { note, submitted_at: new Date().toISOString() },
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("Payment proof submitted.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not submit proof.");
    } finally {
      setBusy(null);
    }
  }

  async function openDispute(orderId: string) {
    const reason = (reasons[orderId] || "").trim();
    if (!reason) {
      fail("Dispute reason is required.");
      return;
    }
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_open_dispute", {
        p_order_id: orderId,
        p_reason: reason,
        p_evidence: {},
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("Dispute opened.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not open dispute.");
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <StatusBanner
        tone="error"
        title="Orders unavailable"
        message={loadError}
      />
    );
  }

  if (orders.length === 0) {
    return (
      <EmptyState
        eyebrow="Trader desk"
        title="No marketplace orders yet"
        description="When members open buy or sell orders against your offers, they appear here for proof and release."
        actionLabel="Manage offers"
        actionHref="/trader/offers"
      />
    );
  }

  return (
    <section className="trc-card trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
      <div>
        <p className="trc-eyebrow">Open book</p>
        <p className="mt-1 text-sm text-zinc-400">
          Confirm release only after fiat arrives on a customer buy. Submit proof when you pay a customer sell.
        </p>
      </div>
      {msg ? <StatusBanner tone={msgTone} message={msg} /> : null}
      <ul>
        {orders.map((order) => {
          const traderReceivesFiat = order.direction === "user_buys";
          const canRelease = traderReceivesFiat && order.status === "proof_submitted";
          const canProve = !traderReceivesFiat && order.status === "payment_pending";
          const canDispute = OPEN.has(order.status) && order.status !== "disputed";
          const customer = resolveCustomer(order);
          const proofSummary = formatProofSummary(order.proof_json);
          return (
            <li key={order.id} className="trc-row space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-display font-bold text-zinc-50">
                  {traderReceivesFiat ? "Customer buys" : "Customer sells"} ·{" "}
                  {customer.username ? (
                    <Link
                      href={`/profile/${customer.username}`}
                      className="hover:underline text-amber-200"
                    >
                      {customer.label}
                    </Link>
                  ) : (
                    customer.label
                  )}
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
              {proofSummary ? (
                <p className="mt-2 text-xs text-zinc-300">
                  <strong className="text-zinc-400">Payment proof:</strong> {proofSummary}
                </p>
              ) : null}

              {canRelease ? (
                confirmReleaseId === order.id ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy === order.id}
                      onClick={() => void confirmRelease(order.id)}
                      className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50 cursor-pointer"
                    >
                      {busy === order.id ? "Releasing…" : "Yes, fiat received — Release TRC"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReleaseId(null)}
                      className="trc-btn-quiet text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy === order.id}
                    onClick={() => setConfirmReleaseId(order.id)}
                    className="trc-gold-btn mt-3 inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50 cursor-pointer"
                  >
                    Confirm release
                  </button>
                )
              ) : null}

              {canProve ? (
                <div className="mt-3 max-w-md space-y-2">
                  <label className="block text-xs text-zinc-400">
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
                    className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50 cursor-pointer"
                  >
                    Submit proof
                  </button>
                </div>
              ) : null}

              {!traderReceivesFiat && order.status === "proof_submitted" ? (
                <StatusBanner
                  className="mt-3"
                  tone="info"
                  message="Waiting for the customer to confirm release."
                />
              ) : null}
              {traderReceivesFiat && order.status === "payment_pending" ? (
                <StatusBanner
                  className="mt-3"
                  tone="info"
                  message="Waiting for the customer to submit payment proof."
                />
              ) : null}

              {canDispute ? (
                <div className="mt-3 max-w-md space-y-2">
                  <label className="block text-xs text-zinc-400">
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
                    className="trc-btn-quiet w-full sm:w-auto disabled:opacity-50 cursor-pointer"
                  >
                    Open dispute
                  </button>
                </div>
              ) : null}
              {order.status === "disputed" ? (
                <StatusBanner
                  className="mt-3"
                  tone="warning"
                  message="Dispute is with the admin desk."
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
