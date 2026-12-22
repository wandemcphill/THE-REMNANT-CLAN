"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Eye,
  ShieldCheck,
  Star,
  Upload,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  assetLabel,
  customerCanDispute,
  formatCurrencyAmount,
  formatOrderAssetAmount,
  traderOrderAction,
  whatsappChatUrl,
  type MarketplaceAssetUnit,
  type P2pDirection,
} from "@/lib/finance/p2p-party";

export type TraderP2pOrder = {
  id: string;
  direction: P2pDirection;
  asset_unit?: MarketplaceAssetUnit;
  coin_qty: string | number;
  quoted_rate_ngn: string | number;
  fiat_total: string | number;
  fiat_currency?: string | null;
  payment_method: string | null;
  status: string;
  payment_window_expires_at: string | null;
  fiat_sender_confirmed_at?: string | null;
  fiat_receiver_confirmed_at?: string | null;
  first_confirmation_at?: string | null;
  proof_json: Record<string, unknown> | null;
  terms_snapshot?: Record<string, unknown> | null;
  delivery_details?: Record<string, unknown> | null;
  lock_txn_id?: string | null;
  created_at: string;
  customer?:
    | { username: string; display_name: string }
    | { username: string; display_name: string }[]
    | null;
};

const fieldClass = "mt-1 trc-field min-h-11";

function resolveCustomer(order: TraderP2pOrder) {
  const customer = Array.isArray(order.customer) ? order.customer[0] : order.customer;
  return {
    label: customer?.display_name || customer?.username || "Customer",
    username: customer?.username || null,
  };
}

function asObj(val: unknown): Record<string, unknown> {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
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
  return null;
}

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

function proofPathsFromJson(proof: Record<string, unknown> | null): Array<{ label: string; path: string }> {
  if (!proof) return [];
  const items: Array<{ label: string; path: string }> = [];
  const topPath = typeof proof.evidence_path === "string" ? proof.evidence_path : null;
  const fiatObj = asObj(proof.fiat_payment);
  const fiatPath = typeof fiatObj.evidence_path === "string" ? fiatObj.evidence_path : null;
  const coinObj = asObj(proof.coin_transfer);
  const coinPath = typeof coinObj.evidence_path === "string" ? coinObj.evidence_path : null;

  if (fiatPath) items.push({ label: "View Fiat Receipt", path: fiatPath });
  else if (topPath) items.push({ label: "View Proof", path: topPath });
  if (coinPath && coinPath !== fiatPath) {
    items.push({ label: "View TikTok Transfer Proof", path: coinPath });
  }
  return items;
}

export function TraderOrdersClient({
  orders,
  loadError,
  existingRatings = {},
}: {
  orders: TraderP2pOrder[];
  loadError: string | null;
  existingRatings?: Record<string, { score: number; comment: string | null }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error">("success");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<string, string>>({});
  const [uploadedProofByOrder, setUploadedProofByOrder] = useState<
    Record<string, { path: string; mimeType: string }>
  >({});
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ratingScoreByOrder, setRatingScoreByOrder] = useState<Record<string, number>>({});
  const [ratingCommentByOrder, setRatingCommentByOrder] = useState<Record<string, string>>({});
  const [signedViewerUrl, setSignedViewerUrl] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [siteOrigin, setSiteOrigin] = useState("");

  useEffect(() => {
    setNowMs(Date.now());
    setSiteOrigin(window.location.origin);
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  function fail(message: string) {
    setMsgTone("error");
    setMsg(message);
  }

  function ok(message: string) {
    setMsgTone("success");
    setMsg(message);
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      /* ignore clipboard fallback */
    }
  }

  async function uploadProofFile(orderId: string, kind: "fiat" | "coin" | "dispute", file: File) {
    setUploadingFor(orderId);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("orderId", orderId);
      fd.append("kind", kind);
      fd.append("file", file);
      const res = await fetch("/api/finance/p2p/proof-upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        storagePath?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !json.storagePath) {
        fail(json.error || "Could not upload proof screenshot.");
        return;
      }
      setUploadedProofByOrder((prev) => ({
        ...prev,
        [orderId]: {
          path: json.storagePath!,
          mimeType: json.mimeType || "image/webp",
        },
      }));
      ok("Screenshot uploaded cleanly. Click Submit to record it on the order.");
    } catch {
      fail("Network error uploading proof screenshot.");
    } finally {
      setUploadingFor(null);
    }
  }

  async function viewProof(orderId: string, path: string) {
    setMsg(null);
    setSignedViewerUrl(null);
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
        fail(json.error || "Could not open proof link.");
        return;
      }
      const opened = window.open(json.url, "_blank", "noopener,noreferrer");
      if (!opened) setSignedViewerUrl(json.url);
    } catch {
      fail("Network error loading proof.");
    }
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
      ok("Escrow released cleanly.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not release escrow.");
    } finally {
      setBusy(null);
    }
  }

  async function confirmPayment(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_p2p_confirm_payment", {
        p_order_id: orderId,
      });
      if (error) { fail(error.message); return; }
      const result = data as { status?: string } | null;
      ok(result?.status === "released"
        ? "Both parties confirmed. Escrow has been released to the buyer's TRC wallet."
        : "Your confirmation is recorded. The buyer or seller must confirm the other side before coins are released.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not confirm payment.");
    } finally {
      setBusy(null);
    }
  }

  async function submitProof(order: TraderP2pOrder) {
    const note = (proofs[order.id] || "").trim();
    const uploaded = uploadedProofByOrder[order.id];
    if (!note && !uploaded) {
      fail("Payment proof note or screenshot is required.");
      return;
    }
    setBusy(order.id);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_submit_proof", {
        p_order_id: order.id,
        p_proof: {
          note: note || "Fiat transfer sent",
          ...(uploaded ? { evidence_path: uploaded.path, mime_type: uploaded.mimeType } : {}),
          submitted_at: new Date().toISOString(),
        },
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("Fiat payment proof submitted.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not submit proof.");
    } finally {
      setBusy(null);
    }
  }

  async function submitCoinTransfer(order: TraderP2pOrder) {
    const note = (proofs[order.id] || "").trim();
    const uploaded = uploadedProofByOrder[order.id];
    if (!note && !uploaded) {
      fail("Enter TikTok Coin delivery reference/note or attach a screenshot.");
      return;
    }
    setBusy(order.id);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_submit_asset_transfer", {
        p_order_id: order.id,
        p_transfer_proof: {
          note: note || "TikTok Coins sent to recipient handle",
          ...(uploaded ? { evidence_path: uploaded.path, mime_type: uploaded.mimeType } : {}),
          submitted_at: new Date().toISOString(),
        },
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("TikTok Coins marked delivered. Waiting for buyer confirmation.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not submit TikTok delivery proof.");
    } finally {
      setBusy(null);
    }
  }

  async function cancelExpired(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_cancel_order", {
        p_order_id: orderId,
        p_reason: "Expired unpaid order cancelled by trader",
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("Expired unpaid order closed and escrow/capacity restored.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not cancel order.");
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
      const uploaded = uploadedProofByOrder[orderId];
      const { error } = await supabase.rpc("trc_p2p_open_dispute", {
        p_order_id: orderId,
        p_reason: reason,
        p_evidence: {
          ...(uploaded ? { evidence_path: uploaded.path, mime_type: uploaded.mimeType } : {}),
          ...(proofs[orderId]?.trim() ? { note: proofs[orderId].trim() } : {}),
          submitted_at: new Date().toISOString(),
        },
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("Dispute opened for owner arbitration.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not open dispute.");
    } finally {
      setBusy(null);
    }
  }

  async function rateCustomer(orderId: string) {
    const score = ratingScoreByOrder[orderId] || 5;
    const comment = (ratingCommentByOrder[orderId] || "").trim();
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_rate_counterparty", {
        p_order_id: orderId,
        p_score: score,
        p_comment: comment || null,
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("Counterparty rating saved.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not submit rating.");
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
        description="When members open buy or sell orders against your offers, message them on WhatsApp, confirm fiat sent or received inside TRC, and use the dispute desk if confirmations do not match."
        actionLabel="Manage offers"
        actionHref="/trader/offers"
      />
    );
  }

  return (
    <section className="trc-card trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
      <div>
        <p className="trc-eyebrow">Open book</p>
        <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
          Verify incoming fiat before releasing TRC Coins or delivering TikTok Coins. For customer sells, check destination details below before sending fiat.
        </p>
      </div>
      {msg ? <StatusBanner tone={msgTone} message={msg} /> : null}
      {signedViewerUrl ? (
        <StatusBanner
          tone="info"
          message="Signed proof link ready (expires in 120s)."
          action={
            <a
              href={signedViewerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="trc-btn-quiet text-xs font-bold"
            >
              Open signed proof link
            </a>
          }
        />
      ) : null}

      <ul className="space-y-4">
        {orders.map((order) => {
          const assetUnit: MarketplaceAssetUnit = order.asset_unit || "trc_coin";
          const action = traderOrderAction(order.direction, order.status, assetUnit);
          const customer = resolveCustomer(order);
          const proofSummary = formatProofSummary(order.proof_json);
          const proofAttachments = proofPathsFromJson(order.proof_json);
          const currency = (order.fiat_currency || "NGN").toUpperCase();
          const snap = asObj(order.terms_snapshot);
          const delivery = asObj(order.delivery_details);
          const customerSettle = asObj(
            delivery.customer_settlement ?? snap.customer_settlement
          );
          const coinTransfer = asObj(order.proof_json?.coin_transfer);
          const windowPast =
            Boolean(order.payment_window_expires_at) &&
            new Date(order.payment_window_expires_at!).getTime() <= Date.now();
          const existingRating = existingRatings[order.id];
          const canRate =
            (order.status === "released" || order.status === "admin_released") &&
            !existingRating;
          const myConfirmedAt = order.direction === "user_buys"
            ? order.fiat_receiver_confirmed_at : order.fiat_sender_confirmed_at;
          const otherConfirmedAt = order.direction === "user_buys"
            ? order.fiat_sender_confirmed_at : order.fiat_receiver_confirmed_at;
          const disputeAvailableAt = order.first_confirmation_at
            ? new Date(order.first_confirmation_at).getTime() + 5 * 60 * 1000
            : order.payment_window_expires_at
              ? new Date(order.payment_window_expires_at).getTime()
              : Number.POSITIVE_INFINITY;
          const canOpenDispute = assetUnit === "trc_coin"
            ? ((order.status === "payment_confirming" && Boolean(order.first_confirmation_at) && nowMs >= disputeAvailableAt)
              || (order.status === "payment_pending" && Boolean(order.payment_window_expires_at) && nowMs >= disputeAvailableAt))
            : customerCanDispute(order.status);
          const disputeWaitMs = Math.max(0, disputeAvailableAt - nowMs);
          const orderUrl = siteOrigin + "/marketplace/orders#order-" + order.id;
          const whatsappMessage = order.direction === "user_buys"
            ? "Hello " + customer.label + ", I have received your order to BUY " +
              formatOrderAssetAmount(order.coin_qty, assetUnit) + " at " +
              formatCurrencyAmount(order.quoted_rate_ngn, currency) + " per coin. Total: " +
              formatCurrencyAmount(order.fiat_total, currency) + ". Please transfer using " +
              (order.payment_method || "the selected payment method") + " to the bank details shown in your TRC order. I will confirm receipt inside TRC. Open the order: " + orderUrl
            : "Hello " + customer.label + ", I have received your order to SELL " +
              formatOrderAssetAmount(order.coin_qty, assetUnit) + " at " +
              formatCurrencyAmount(order.quoted_rate_ngn, currency) + " per coin. I will transfer " +
              formatCurrencyAmount(order.fiat_total, currency) + " to the payout account saved in your TRC order, then mark payment sent. Please confirm receipt inside TRC. Open the order: " + orderUrl;
          const customerWhatsappNumber = String(customerSettle.whatsapp_number || "").trim();
          const escrowActive = Boolean(order.lock_txn_id) &&
            !["released", "admin_released", "admin_refunded", "cancelled", "expired"].includes(order.status);
          const customerWhatsappUrl = assetUnit === "trc_coin" && escrowActive
            ? whatsappChatUrl(customerWhatsappNumber, whatsappMessage)
            : null;

          return (
            <li key={order.id} id={"order-" + order.id} className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-display font-bold text-[var(--trc-ink)]">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      assetUnit === "tiktok_coin"
                        ? "bg-[var(--trc-flame)]/15 text-[var(--trc-flame)]"
                        : "bg-[var(--trc-mint-soft)] text-[var(--trc-mint)]"
                    }`}
                  >
                    {assetLabel(assetUnit)}
                  </span>
                  <span>
                    {order.direction === "user_buys" ? "Customer buys" : "Customer sells"} ·{" "}
                    {customer.username ? (
                      <Link
                        href={`/profile/${customer.username}`}
                        className="text-[var(--trc-gold)] hover:underline"
                      >
                        {customer.label}
                      </Link>
                    ) : (
                      customer.label
                    )}
                  </span>
                </div>
                <div className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[var(--trc-ink-soft)]">
                  {order.status.replace(/_/g, " ")}
                </div>
              </div>

              <p className="font-mono text-sm font-bold text-[var(--trc-ink)]">
                {formatOrderAssetAmount(order.coin_qty, assetUnit)} ·{" "}
                {formatCurrencyAmount(order.quoted_rate_ngn, currency)}/coin ·{" "}
                {formatCurrencyAmount(order.fiat_total, currency)}
              </p>
              <p className="text-xs text-[var(--trc-ink-muted)]">
                {order.payment_method || "Payment method unset"} · Window{" "}
                {stamp(order.payment_window_expires_at)} · Opened {stamp(order.created_at)}
              </p>

              {/* Counterparty Delivery / Settlement Info */}
              {Object.keys(customerSettle).length > 0 ? (
                <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3 text-xs space-y-1">
                  <p className="font-bold text-[var(--trc-ink)]">
                    Counterparty Settlement Details
                  </p>
                  {typeof customerSettle.recipient_tiktok_handle === "string" ? (
                    <p className="text-[var(--trc-ink-soft)] inline-flex items-center gap-1.5">
                      <span>
                        Deliver TikTok Coins to:{" "}
                        <strong className="font-mono text-[var(--trc-flame)]">
                          {customerSettle.recipient_tiktok_handle}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyValue(
                            `${order.id}-rec`,
                            String(customerSettle.recipient_tiktok_handle)
                          )
                        }
                        className="inline-flex items-center gap-0.5 text-[var(--trc-blue)] hover:underline cursor-pointer"
                      >
                        {copiedId === `${order.id}-rec` ? (
                          <>
                            <Check className="h-3 w-3" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy
                          </>
                        )}
                      </button>
                    </p>
                  ) : null}
                  {typeof customerSettle.sender_tiktok_handle === "string" ? (
                    <p className="text-[var(--trc-ink-soft)]">
                      Sender TikTok Handle:{" "}
                      <strong className="font-mono">{customerSettle.sender_tiktok_handle}</strong>
                    </p>
                  ) : null}
                  {typeof customerSettle.bank_name === "string" ? (
                    <p className="text-[var(--trc-ink-soft)]">
                      Pay Customer Bank: <strong>{customerSettle.bank_name}</strong> ·{" "}
                      <strong className="font-mono">
                        {String(customerSettle.account_number || "")}
                      </strong>{" "}
                      ({String(customerSettle.account_name || "")})
                    </p>
                  ) : null}
                </div>
              ) : null}

              {assetUnit === "trc_coin" && customerWhatsappUrl ? (
                <a
                  href={customerWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={order.direction === "user_sells" ? "Message coin seller on WhatsApp" : "Message customer on WhatsApp"}
                  className="inline-flex min-h-10 items-center rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-3.5 py-2 text-xs font-bold text-emerald-200"
                >
                  {order.direction === "user_sells" ? "Message coin seller on WhatsApp" : "Message customer on WhatsApp"}
                  <span className="ml-2 font-mono text-emerald-100">{customerWhatsappNumber}</span>
                </a>
              ) : null}

              {proofSummary ? (
                <p className="text-xs text-[var(--trc-ink-soft)]">
                  <strong className="text-[var(--trc-ink)]">Fiat proof:</strong>{" "}
                  {proofSummary}
                </p>
              ) : null}
              {typeof coinTransfer.note === "string" ? (
                <p className="text-xs text-[var(--trc-ink-soft)]">
                  <strong className="text-[var(--trc-ink)]">TikTok Coin transfer:</strong>{" "}
                  {coinTransfer.note}
                </p>
              ) : null}
              {proofAttachments.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {proofAttachments.map((att) => (
                    <button
                      key={att.path}
                      type="button"
                      onClick={() => void viewProof(order.id, att.path)}
                      className="trc-btn-quiet !min-h-8 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] cursor-pointer"
                    >
                      <Eye className="h-3 w-3" /> {att.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {assetUnit === "trc_coin" && action === "confirm_payment" ? (
                myConfirmedAt ? (
                  <StatusBanner tone="info" message="You have confirmed your side. Waiting for the customer to confirm. Coins remain in escrow until both parties confirm." />
                ) : (
                  <div className="space-y-2">
                    {otherConfirmedAt ? <StatusBanner tone="info" message="The customer has already confirmed their side. Verify the fiat payment before confirming receipt." /> : null}
                    <button type="button" disabled={busy === order.id} onClick={() => void confirmPayment(order.id)}
                      className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-extrabold disabled:opacity-50">
                      {busy === order.id ? "Confirming…" : order.direction === "user_buys" ? "I have received payment" : "I have made payment"}
                    </button>
                  </div>
                )
              ) : null}

              {action === "confirm_release" ? (
                confirmReleaseId === order.id ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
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
                    className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50 cursor-pointer"
                  >
                    Confirm release
                  </button>
                )
              ) : null}

              {action === "submit_proof" || action === "submit_coin_transfer" ? (
                <div className="max-w-lg space-y-2.5 pt-1">
                  <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                    {action === "submit_coin_transfer"
                      ? "TikTok Coin delivery proof / confirmation reference"
                      : "Fiat payout proof"}
                    <input
                      className={fieldClass}
                      value={proofs[order.id] || ""}
                      onChange={(e) =>
                        setProofs((prev) => ({
                          ...prev,
                          [order.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        action === "submit_coin_transfer"
                          ? "TikTok transfer receipt ID / recharge confirmation note"
                          : "Bank transfer reference or note"
                      }
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {uploadingFor === order.id
                          ? "Uploading..."
                          : uploadedProofByOrder[order.id]
                            ? "Screenshot Attached ✓"
                            : "Attach Screenshot"}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        className="hidden"
                        disabled={uploadingFor === order.id}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file) {
                            void uploadProofFile(
                              order.id,
                              action === "submit_coin_transfer" ? "coin" : "fiat",
                              file
                            );
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy === order.id}
                      onClick={() =>
                        action === "submit_coin_transfer"
                          ? void submitCoinTransfer(order)
                          : void submitProof(order)
                      }
                      className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50 cursor-pointer"
                    >
                      {action === "submit_coin_transfer"
                        ? "Mark TikTok Coins Sent"
                        : "Submit proof"}
                    </button>
                  </div>
                </div>
              ) : null}

              {action === "wait_for_customer_release" ? (
                <StatusBanner
                  tone="info"
                  message="Waiting for the customer to confirm receipt and complete the trade."
                />
              ) : null}
              {action === "wait_for_customer_proof" ? (
                <StatusBanner
                  tone="info"
                  message="Waiting for the customer to submit fiat payment proof."
                />
              ) : null}
              {action === "wait_for_coin_transfer" ? (
                <StatusBanner
                  tone="info"
                  message="Waiting for the customer to send TikTok Coins to your @handle and upload proof."
                />
              ) : null}

              {order.status === "payment_pending" && windowPast ? (
                <div>
                  <button
                    type="button"
                    disabled={busy === order.id}
                    onClick={() => void cancelExpired(order.id)}
                    className="trc-btn-quiet !min-h-8 px-3 text-xs text-rose-400 cursor-pointer"
                  >
                    Cancel expired unpaid order
                  </button>
                </div>
              ) : null}

              {canOpenDispute ? (
                <div className="max-w-lg space-y-2 border-t border-[var(--trc-border)] pt-3">
                  <p className="text-[11px] text-[var(--trc-ink-muted)]">Evidence is only needed for a dispute. Do not upload payment receipts for normal TRC Coin orders.</p>
                  <label className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingFor === order.id ? "Uploading…" : uploadedProofByOrder[order.id] ? "Evidence attached ✓" : "Attach evidence for admin"}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" disabled={uploadingFor === order.id}
                      onChange={(e) => { const file=e.target.files?.[0]; e.target.value=""; if(file) void uploadProofFile(order.id,"dispute",file); }} />
                  </label>
                  <label className="block text-xs text-[var(--trc-ink-muted)]">
                    Dispute reason
                    <input
                      className={fieldClass}
                      value={reasons[order.id] || ""}
                      onChange={(e) =>
                        setReasons((prev) => ({
                          ...prev,
                          [order.id]: e.target.value,
                        }))
                      }
                    />
                  </label>
                  <label className="block text-xs text-[var(--trc-ink-muted)]">
                    Evidence note (optional)
                    <textarea className={fieldClass} rows={2} value={proofs[order.id] || ""}
                      onChange={(e)=>setProofs(prev=>({...prev,[order.id]:e.target.value}))}
                      placeholder="Add a short explanation for the admin reviewer." />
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
              ) : order.status === "payment_confirming" && disputeWaitMs > 0 ? (
                <p className="text-[11px] text-[var(--trc-ink-muted)]">Dispute access opens after the five-minute confirmation grace period. Remaining: {Math.ceil(disputeWaitMs / 1000)} seconds.</p>
              ) : null}

              {order.status === "disputed" ? (
                <StatusBanner
                  tone="warning"
                  message="Dispute is with the admin desk."
                />
              ) : null}

              {existingRating ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--trc-gold)]/35 bg-[var(--trc-gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--trc-ink)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--trc-gold)]" />
                  <span>You rated {existingRating.score}★</span>
                </div>
              ) : canRate ? (
                <div className="space-y-2 border-t border-[var(--trc-border)] pt-3">
                  <p className="text-xs font-bold text-[var(--trc-ink)]">
                    Rate {customer.label}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setRatingScoreByOrder((prev) => ({ ...prev, [order.id]: n }))
                          }
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-bold cursor-pointer ${
                            (ratingScoreByOrder[order.id] || 5) >= n
                              ? "border-[var(--trc-gold)] bg-[var(--trc-gold-soft)] text-[var(--trc-gold)]"
                              : "border-[var(--trc-border)] text-[var(--trc-ink-muted)]"
                          }`}
                        >
                          <Star className="h-3.5 w-3.5 fill-current" />
                        </button>
                      ))}
                    </div>
                    <input
                      className="trc-field !min-h-9 max-w-xs text-xs"
                      value={ratingCommentByOrder[order.id] || ""}
                      onChange={(e) =>
                        setRatingCommentByOrder((prev) => ({
                          ...prev,
                          [order.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional note..."
                    />
                    <button
                      type="button"
                      disabled={busy === order.id}
                      onClick={() => void rateCustomer(order.id)}
                      className="trc-btn-primary rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      Submit rating
                    </button>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
