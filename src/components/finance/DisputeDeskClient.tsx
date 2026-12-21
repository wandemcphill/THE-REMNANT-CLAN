"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  assetLabel,
  formatCurrencyAmount,
  formatOrderAssetAmount,
  type MarketplaceAssetUnit,
} from "@/lib/finance/p2p-party";
import { feedbackTone } from "@/lib/ui/feedback-tone";

export type DisputeOrder = {
  id: string;
  direction: "user_buys" | "user_sells";
  asset_unit?: MarketplaceAssetUnit;
  coin_qty: string | number;
  fiat_total: string | number;
  fiat_currency?: string | null;
  status: string;
  payment_method: string | null;
  proof_json: Record<string, unknown> | null;
  delivery_details?: Record<string, unknown> | null;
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

const fieldClass = "mt-1 trc-field px-3 py-2 text-sm";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

function oneOrder(order: DisputeRow["order"]): DisputeOrder | null {
  if (Array.isArray(order)) return order[0] ?? null;
  return order;
}

function asObj(val: unknown): Record<string, unknown> {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function formatProofSummary(proof: Record<string, unknown> | null | undefined): string | null {
  if (!proof || Object.keys(proof).length === 0) return null;
  const note = typeof proof.note === "string" ? proof.note.trim() : null;
  const submittedAt =
    typeof proof.submitted_at === "string"
      ? `${proof.submitted_at.slice(0, 16).replace("T", " ")} UTC`
      : null;
  if (note) {
    return submittedAt ? `${note} (${submittedAt})` : note;
  }
  return null;
}

function disputeProofPaths(proof: Record<string, unknown> | null | undefined): Array<{ label: string; path: string }> {
  if (!proof) return [];
  const items: Array<{ label: string; path: string }> = [];
  const topPath = typeof proof.evidence_path === "string" ? proof.evidence_path : null;
  const fiatPath = typeof asObj(proof.fiat_payment).evidence_path === "string"
    ? String(asObj(proof.fiat_payment).evidence_path)
    : null;
  const coinPath = typeof asObj(proof.coin_transfer).evidence_path === "string"
    ? String(asObj(proof.coin_transfer).evidence_path)
    : null;
  if (fiatPath) items.push({ label: "View Fiat Receipt", path: fiatPath });
  else if (topPath) items.push({ label: "View Submitted Proof", path: topPath });
  if (coinPath && coinPath !== fiatPath) {
    items.push({ label: "View TikTok Coin Transfer Proof", path: coinPath });
  }
  return items;
}

export function DisputeDeskClient({
  disputes,
  loadError,
  canExpireStale = false,
}: {
  disputes: DisputeRow[];
  loadError: string | null;
  canExpireStale?: boolean;
}) {
  const router = useRouter();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    orderId: string;
    action: "release" | "refund";
  } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [expiring, setExpiring] = useState(false);

  async function expireStale() {
    setExpiring(true);
    setMsg(null);
    try {
      const res = await fetch("/api/finance/p2p/expire", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ limit: 50 }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        result?: unknown;
      } | null;
      if (!res.ok) {
        setMsg(body?.error || "Could not expire stale P2P orders.");
        return;
      }
      setMsg("Stale unpaid P2P orders expired (if any were due).");
      router.refresh();
    } catch {
      setMsg("Network error expiring stale orders.");
    } finally {
      setExpiring(false);
    }
  }

  async function viewProof(orderId: string, path: string) {
    setMsg(null);
    try {
      const res = await fetch("/api/finance/p2p/proof-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, path }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !json.url) {
        setMsg(json.error || "Could not open proof attachment.");
        return;
      }
      window.open(json.url, "_blank", "noopener,noreferrer");
    } catch {
      setMsg("Network error opening proof.");
    }
  }

  async function resolve(orderId: string, action: "release" | "refund") {
    const reason = (reasons[orderId] || "").trim();
    if (!reason) {
      setMsg("Resolution reason is required.");
      return;
    }
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_admin_resolve", {
        p_order_id: orderId,
        p_action: action,
        p_reason: reason,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      setConfirmAction(null);
      setMsg(action === "release" ? "Order resolved: released to buyer side." : "Order resolved: refunded & capacity restored.");
      router.refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not resolve dispute.");
    } finally {
      setBusy(null);
    }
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
        <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
          Expire stale unpaid P2P
        </h2>
        <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
          Releases holds on created / payment_pending orders past their deadline (TRC Coin &amp; TikTok Coin).
        </p>
      </div>
      <button
        type="button"
        disabled={expiring}
        className="trc-btn-quiet disabled:opacity-50 cursor-pointer"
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
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Open disputes
            </h2>
          </div>
          <EmptyState
            title="No open disputes"
            description="New P2P escrow and TikTok Coin delivery disputes appear here for release or refund."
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
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
            Open disputes ({disputes.length})
          </h2>
        </div>
        <ul className="space-y-4">
          {disputes.map((dispute) => {
            const order = oneOrder(dispute.order);
            const orderId = order?.id || dispute.order_id;
            const assetUnit = order?.asset_unit || "trc_coin";
            const currency = (order?.fiat_currency || "NGN").toUpperCase();
            const proofSummary = formatProofSummary(order?.proof_json);
            const disputeEvidenceSummary = formatProofSummary(dispute.evidence_json);
            const coinTransfer = asObj(order?.proof_json?.coin_transfer);
            const attachments = [
              ...disputeProofPaths(order?.proof_json),
              ...(typeof dispute.evidence_json?.evidence_path === "string"
                ? [{ label: "View Dispute Evidence", path: dispute.evidence_json.evidence_path }]
                : []),
            ];
            return (
              <li key={dispute.id} className="trc-sheet rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-display font-bold text-[var(--trc-ink)]">
                    {assetLabel(assetUnit)} ·{" "}
                    {order?.direction === "user_sells" ? "Customer sells" : "Customer buys"} ·{" "}
                    {order ? formatOrderAssetAmount(order.coin_qty, assetUnit) : "Order missing"}
                  </p>
                  <p className="trc-eyebrow">
                    {dispute.status}
                    {order ? ` · ${order.status}` : ""}
                  </p>
                </div>
                <p className="text-sm text-[var(--trc-ink-soft)]">{dispute.reason}</p>
                <p className="text-xs text-[var(--trc-ink-muted)]">
                  Opened {stamp(dispute.created_at)}
                  {order ? ` · Fiat ${formatCurrencyAmount(order.fiat_total, currency)}` : ""}
                  {order?.payment_method ? ` · ${order.payment_method}` : ""}
                </p>
                <p className="font-mono text-[11px] text-[var(--trc-ink-muted)]">
                  Trader {order?.trader_user_id || "—"} · Customer {order?.customer_user_id || "—"}
                </p>
                {proofSummary ? (
                  <p className="text-xs text-[var(--trc-ink-soft)]">
                    <strong className="text-[var(--trc-ink)]">Fiat proof:</strong> {proofSummary}
                  </p>
                ) : null}
                {disputeEvidenceSummary ? (
                  <p className="text-xs text-[var(--trc-ink-soft)]">
                    <strong className="text-[var(--trc-ink)]">Dispute evidence / note:</strong> {disputeEvidenceSummary}
                  </p>
                ) : null}
                {typeof coinTransfer.note === "string" ? (
                  <p className="text-xs text-[var(--trc-ink-soft)]">
                    <strong className="text-[var(--trc-ink)]">TikTok delivery proof:</strong>{" "}
                    {coinTransfer.note}
                  </p>
                ) : null}
                {attachments.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <button
                        key={att.path}
                        type="button"
                        onClick={() => void viewProof(orderId, att.path)}
                        className="trc-btn-quiet !min-h-8 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] cursor-pointer"
                      >
                        <Eye className="h-3 w-3" /> {att.label}
                      </button>
                    ))}
                  </div>
                ) : null}
                <label className="block max-w-lg text-xs text-[var(--trc-ink-muted)]">
                  Resolution reason
                  <input
                    className={fieldClass}
                    value={reasons[orderId] || ""}
                    onChange={(e) =>
                      setReasons((prev) => ({ ...prev, [orderId]: e.target.value }))
                    }
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {confirmAction?.orderId === orderId ? (
                    <>
                      <button
                        type="button"
                        disabled={busy === orderId}
                        onClick={() => void resolve(orderId, confirmAction.action)}
                        className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                      >
                        {busy === orderId
                          ? "Resolving..."
                          : confirmAction.action === "release"
                            ? "Confirm Release to Buyer"
                            : "Confirm Refund Escrow"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="trc-btn-quiet text-xs cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busy === orderId}
                        onClick={() => setConfirmAction({ orderId, action: "release" })}
                        className="trc-gold-btn rounded-xl px-3 text-sm disabled:opacity-50 cursor-pointer"
                      >
                        Release to buyer
                      </button>
                      <button
                        type="button"
                        disabled={busy === orderId}
                        onClick={() => setConfirmAction({ orderId, action: "refund" })}
                        className="trc-btn-quiet disabled:opacity-50 cursor-pointer"
                      >
                        Refund escrow
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
