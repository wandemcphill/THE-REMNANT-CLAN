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
  customerCanCancel,
  customerCanDispute,
  customerOrderAction,
  formatCurrencyAmount,
  formatOrderAssetAmount,
  whatsappChatUrl,
  type MarketplaceAssetUnit,
  type P2pDirection,
} from "@/lib/finance/p2p-party";

export type MemberP2pOrder = {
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
  trader?:
    | { username: string; display_name: string }
    | { username: string; display_name: string }[]
    | null;
};

const fieldClass = "mt-1 trc-field min-h-11";

function resolveTrader(order: MemberP2pOrder) {
  const trader = Array.isArray(order.trader) ? order.trader[0] : order.trader;
  return {
    label: trader?.display_name || trader?.username || "Trader",
    username: trader?.username || null,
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
  else if (topPath) items.push({ label: "View Uploaded Proof", path: topPath });
  if (coinPath && coinPath !== fiatPath) {
    items.push({ label: "View TikTok Coin Transfer Proof", path: coinPath });
  }
  return items;
}

export function MemberOrdersClient({
  orders,
  loadError,
  existingRatings = {},
}: {
  orders: MemberP2pOrder[];
  loadError: string | null;
  existingRatings?: Record<string, { score: number; comment: string | null }>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmReleaseId, setConfirmReleaseId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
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
      ok("Screenshot uploaded cleanly. Click Submit to attach it to your order.");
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
        fail(json.error || "Could not open proof attachment.");
        return;
      }
      const opened = window.open(json.url, "_blank", "noopener,noreferrer");
      if (!opened) setSignedViewerUrl(json.url);
    } catch {
      fail("Network error loading proof link.");
    }
  }

  async function confirmPayment(order: MemberP2pOrder) {
    setBusy(order.id);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_p2p_confirm_payment", { p_order_id: order.id });
      if (error) { fail(error.message); return; }
      const result = data as { status?: string } | null;
      ok(result?.status === "released"
        ? "Both parties confirmed. Escrow has been released to the coin buyer's TRC wallet."
        : "Your confirmation is recorded. The coins will be released automatically when the trader confirms their side.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not confirm payment.");
    } finally {
      setBusy(null);
    }
  }

  async function confirmRelease(order: MemberP2pOrder) {
    setBusy(order.id);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_confirm_release", {
        p_order_id: order.id,
      });
      if (error) {
        fail(error.message);
        return;
      }
      setConfirmReleaseId(null);
      ok(
        order.asset_unit === "tiktok_coin"
          ? "Order completed! Thank you for confirming delivery."
          : "Escrow released. Coins settled cleanly."
      );
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not release escrow.");
    } finally {
      setBusy(null);
    }
  }

  async function submitProof(order: MemberP2pOrder) {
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
          note: note || "Payment receipt uploaded",
          ...(uploaded ? { evidence_path: uploaded.path, mime_type: uploaded.mimeType } : {}),
          submitted_at: new Date().toISOString(),
        },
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

  async function submitCoinTransfer(order: MemberP2pOrder) {
    const note = (proofs[order.id] || "").trim();
    const uploaded = uploadedProofByOrder[order.id];
    if (!note && !uploaded) {
      fail("Enter your TikTok transfer note/reference or attach a screenshot.");
      return;
    }
    setBusy(order.id);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_submit_asset_transfer", {
        p_order_id: order.id,
        p_transfer_proof: {
          note: note || "TikTok Coins sent",
          ...(uploaded ? { evidence_path: uploaded.path, mime_type: uploaded.mimeType } : {}),
          submitted_at: new Date().toISOString(),
        },
      });
      if (error) {
        fail(error.message);
        return;
      }
      ok("TikTok Coin transfer marked sent. Waiting for trader to pay fiat.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not submit transfer proof.");
    } finally {
      setBusy(null);
    }
  }

  async function cancelOrder(orderId: string) {
    setBusy(orderId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_p2p_cancel_order", {
        p_order_id: orderId,
        p_reason: "Cancelled by customer before payment",
      });
      if (error) {
        fail(error.message);
        return;
      }
      setConfirmCancelId(null);
      ok("Order cancelled and locked inventory/escrow restored.");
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
      ok("Dispute opened. Platform staff will review both sides' proofs.");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not open dispute.");
    } finally {
      setBusy(null);
    }
  }

  async function rateTrader(orderId: string) {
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
      ok("Rating saved. Thank you for strengthening marketplace trust!");
      router.refresh();
    } catch (err) {
      fail(err instanceof Error ? err.message : "Could not save rating.");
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
        eyebrow="Marketplace"
        title="No marketplace orders yet"
        description="Open a buy or sell order and it will show here until escrow finishes."
        actionLabel="Browse buy offers"
        actionHref="/marketplace/buy"
      />
    );
  }

  return (
    <section className="trc-card trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
      <div>
        <p className="trc-eyebrow">Your orders</p>
        <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
          Follow each step carefully. Never confirm coin or escrow release until you have verified funds or TikTok Coins directly.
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
          const action = customerOrderAction(order.direction, order.status, assetUnit);
          const trader = resolveTrader(order);
          const proofSummary = formatProofSummary(order.proof_json);
          const proofAttachments = proofPathsFromJson(order.proof_json);
          const currency = (order.fiat_currency || "NGN").toUpperCase();
          const snap = asObj(order.terms_snapshot);
          const delivery = asObj(order.delivery_details);
          const traderSettle = asObj(
            delivery.trader_settlement ?? snap.trader_settlement
          );
          const customerSettle = asObj(
            delivery.customer_settlement ?? snap.customer_settlement
          );
          const coinTransfer = asObj(order.proof_json?.coin_transfer);
          const existingRating = existingRatings[order.id];
          const canRate =
            (order.status === "released" || order.status === "admin_released") &&
            !existingRating;
          const myConfirmedAt = order.direction === "user_buys"
            ? order.fiat_sender_confirmed_at : order.fiat_receiver_confirmed_at;
          const otherConfirmedAt = order.direction === "user_buys"
            ? order.fiat_receiver_confirmed_at : order.fiat_sender_confirmed_at;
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
          const traderOrderUrl = (typeof window === "undefined" ? "" : window.location.origin) + "/trader/orders#order-" + order.id;
          const whatsappMessage = order.direction === "user_buys"
            ? "Hello " + trader.label + ", I have opened an order to BUY " +
              formatOrderAssetAmount(order.coin_qty, assetUnit) + " at " +
              formatCurrencyAmount(order.quoted_rate_ngn, currency) + " per coin. Total to pay: " +
              formatCurrencyAmount(order.fiat_total, currency) + " using " +
              (order.payment_method || "the selected payment method") +
              ". I will confirm payment inside TRC. Please open this order: " + traderOrderUrl
            : "Hello " + trader.label + ", I have opened an order to SELL " +
              formatOrderAssetAmount(order.coin_qty, assetUnit) + " at " +
              formatCurrencyAmount(order.quoted_rate_ngn, currency) + " per coin. Total to receive: " +
              formatCurrencyAmount(order.fiat_total, currency) +
              ". My payout account is saved in this TRC order. Please make payment there; I will confirm receipt inside TRC. Open the order: " + traderOrderUrl;
          const traderWhatsappNumber = String(traderSettle.whatsapp_number || "").trim();
          const escrowActive = Boolean(order.lock_txn_id) &&
            !["released", "admin_released", "admin_refunded", "cancelled", "expired"].includes(order.status);
          const traderWhatsappUrl = assetUnit === "trc_coin" && escrowActive
            ? whatsappChatUrl(traderWhatsappNumber, whatsappMessage)
            : null;

          return (
            <li
              key={order.id}
              id={"order-" + order.id}
              className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5"
            >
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
                    {order.direction === "user_buys" ? "You buy" : "You sell"} ·{" "}
                    {trader.username ? (
                      <Link
                        href={`/profile/${trader.username}`}
                        className="text-[var(--trc-gold)] hover:underline"
                      >
                        {trader.label}
                      </Link>
                    ) : (
                      trader.label
                    )}
                  </span>
                </div>
                <div className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-[11px] font-bold uppercase text-[var(--trc-ink-soft)]">
                  {order.status.replace(/_/g, " ")}
                </div>
              </div>

              <p className="font-mono text-sm font-bold text-[var(--trc-ink)]">
                {formatOrderAssetAmount(order.coin_qty, assetUnit)} ·{" "}
                {formatCurrencyAmount(order.quoted_rate_ngn, currency)}/coin · Total{" "}
                {formatCurrencyAmount(order.fiat_total, currency)}
              </p>
              <p className="text-xs text-[var(--trc-ink-muted)]">
                {order.payment_method || "Payment method unset"} · Window{" "}
                {stamp(order.payment_window_expires_at)} · Opened {stamp(order.created_at)}
              </p>

              {/* Settlement / Handle Instructions */}
              {Object.keys(traderSettle).length > 0 ||
              Object.keys(customerSettle).length > 0 ? (
                <div className="grid gap-2 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3 text-xs sm:grid-cols-2">
                  {order.direction === "user_buys" ? (
                    <div>
                      <p className="font-bold text-[var(--trc-ink)] mb-1">
                        Send Fiat Payment To Trader
                      </p>
                      {typeof traderSettle.bank_name === "string" ? (
                        <p className="text-[var(--trc-ink-soft)]">
                          Bank: <strong>{traderSettle.bank_name}</strong>
                        </p>
                      ) : null}
                      {typeof traderSettle.account_number === "string" ? (
                        <p className="text-[var(--trc-ink-soft)] inline-flex items-center gap-1.5">
                          <span>
                            Account: <strong className="font-mono">{traderSettle.account_number}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyValue(
                                `${order.id}-acct`,
                                String(traderSettle.account_number)
                              )
                            }
                            className="inline-flex items-center gap-0.5 text-[var(--trc-blue)] hover:underline cursor-pointer"
                          >
                            {copiedId === `${order.id}-acct` ? (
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
                      {typeof traderSettle.account_name === "string" ? (
                        <p className="text-[var(--trc-ink-soft)]">
                          Name: <strong>{traderSettle.account_name}</strong>
                        </p>
                      ) : null}
                      {typeof traderSettle.tiktok_handle === "string" ? (
                        <p className="text-[var(--trc-ink-muted)]">
                          Trader TikTok: <strong>{traderSettle.tiktok_handle}</strong>
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <div>
                      <p className="font-bold text-[var(--trc-ink)] mb-1">
                        {assetUnit === "tiktok_coin"
                          ? "Send TikTok Coins To Trader"
                          : "Your Payout Destination"}
                      </p>
                      {assetUnit === "tiktok_coin" &&
                      typeof traderSettle.tiktok_handle === "string" ? (
                        <p className="text-[var(--trc-ink-soft)] inline-flex items-center gap-1.5">
                          <span>
                            Trader TikTok:{" "}
                            <strong className="font-mono text-[var(--trc-flame)]">
                              {traderSettle.tiktok_handle}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyValue(
                                `${order.id}-tthandle`,
                                String(traderSettle.tiktok_handle)
                              )
                            }
                            className="inline-flex items-center gap-0.5 text-[var(--trc-blue)] hover:underline cursor-pointer"
                          >
                            <Copy className="h-3 w-3" /> Copy
                          </button>
                        </p>
                      ) : null}
                      {typeof customerSettle.bank_name === "string" ? (
                        <p className="text-[var(--trc-ink-muted)]">
                          Your Bank: {customerSettle.bank_name} ·{" "}
                          {String(customerSettle.account_number || "")} (
                          {String(customerSettle.account_name || "")})
                        </p>
                      ) : null}
                    </div>
                  )}

                  {assetUnit === "tiktok_coin" ? (
                    <div>
                      <p className="font-bold text-[var(--trc-ink)] mb-1">
                        TikTok Delivery Target
                      </p>
                      <p className="text-[var(--trc-ink-soft)]">
                        {order.direction === "user_buys"
                          ? `Recipient: ${String(customerSettle.recipient_tiktok_handle || "Your @handle")}`
                          : `Sender: ${String(customerSettle.sender_tiktok_handle || "Your @handle")}`}
                      </p>
                      {typeof traderSettle.terms === "string" ? (
                        <p className="mt-1 text-[var(--trc-ink-muted)]">
                          {traderSettle.terms}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {assetUnit === "trc_coin" && traderWhatsappUrl ? (
                <a
                  href={traderWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={order.direction === "user_buys" ? "Message coin seller on WhatsApp" : "Message trader on WhatsApp"}
                  className="inline-flex min-h-10 items-center rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-3.5 py-2 text-xs font-bold text-emerald-200"
                >
                  {order.direction === "user_buys" ? "Message coin seller on WhatsApp" : "Message trader on WhatsApp"}
                  <span className="ml-2 font-mono text-emerald-100">{traderWhatsappNumber}</span>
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

              {/* Actions */}
              {assetUnit === "trc_coin" && action === "confirm_payment" ? (
                myConfirmedAt ? (
                  <StatusBanner tone="info" message="You have confirmed your side. Waiting for the trader to confirm. Coins stay locked in escrow until both sides confirm." />
                ) : (
                  <div className="space-y-2">
                    {otherConfirmedAt ? <StatusBanner tone="info" message="The trader has confirmed their side. Verify the payment before confirming your own side." /> : null}
                    <button type="button" disabled={busy === order.id} onClick={() => void confirmPayment(order)}
                      className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-extrabold disabled:opacity-50">
                      {busy === order.id ? "Confirming…" : order.direction === "user_buys" ? "I have made payment" : "I have received payment"}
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
                      onClick={() => void confirmRelease(order)}
                      className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50 cursor-pointer"
                    >
                      {busy === order.id
                        ? "Releasing…"
                        : assetUnit === "tiktok_coin" && order.direction === "user_buys"
                          ? "Yes, TikTok Coins received — Complete Order"
                          : "Yes, fiat received — Release TRC"}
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
                    {assetUnit === "tiktok_coin" && order.direction === "user_buys"
                      ? "Confirm TikTok Coins Received"
                      : "Confirm release"}
                  </button>
                )
              ) : null}

              {action === "submit_proof" || action === "submit_coin_transfer" ? (
                <div className="max-w-lg space-y-2.5 pt-1">
                  <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                    {action === "submit_coin_transfer"
                      ? "TikTok Coin transfer reference / gift note"
                      : "Payment proof"}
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
                          ? "TikTok @handle used + live gift / transfer reference"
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

              {action === "wait_for_trader_release" ? (
                <StatusBanner
                  tone="info"
                  message="Waiting for trader confirmation to release TRC Coins into your wallet."
                />
              ) : null}
              {action === "wait_for_coin_transfer" ? (
                <StatusBanner
                  tone="info"
                  message="Waiting for trader to verify your fiat payment and deliver TikTok Coins to your @handle."
                />
              ) : null}
              {action === "wait_for_trader_proof" ? (
                <StatusBanner
                  tone="info"
                  message="Waiting for the trader to send your fiat payment and submit proof."
                />
              ) : null}

              {customerCanCancel(order.status) ? (
                confirmCancelId === order.id ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy === order.id}
                      onClick={() => void cancelOrder(order.id)}
                      className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                    >
                      Confirm Cancel Order
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancelId(null)}
                      className="trc-btn-quiet text-xs cursor-pointer"
                    >
                      Keep order
                    </button>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      onClick={() => setConfirmCancelId(order.id)}
                      className="trc-btn-quiet !min-h-8 px-3 text-xs text-rose-400 cursor-pointer"
                    >
                      Cancel unpaid order
                    </button>
                  </div>
                )
              ) : null}

              {canOpenDispute ? (
                <div className="max-w-lg space-y-2 border-t border-[var(--trc-border)] pt-3">
                  <p className="text-[11px] text-[var(--trc-ink-muted)]">Only attach receipts or screenshots when opening a dispute. Normal TRC Coin trades do not require proof uploads.</p>
                  <label className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 text-xs cursor-pointer">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploadingFor === order.id ? "Uploading…" : uploadedProofByOrder[order.id] ? "Evidence attached ✓" : "Attach evidence for admin"}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" disabled={uploadingFor === order.id}
                      onChange={(e) => { const file=e.target.files?.[0]; e.target.value=""; if(file) void uploadProofFile(order.id,"dispute",file); }} />
                  </label>
                  <label className="block text-xs text-[var(--trc-ink-muted)]">
                    Dispute reason (if payment or coin delivery stalls)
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

              {/* Rating */}
              {existingRating ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--trc-gold)]/35 bg-[var(--trc-gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--trc-ink)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--trc-gold)]" />
                  <span>You rated {existingRating.score}★</span>
                  {existingRating.comment ? ` — “${existingRating.comment}”` : ""}
                </div>
              ) : canRate ? (
                <div className="space-y-2 border-t border-[var(--trc-border)] pt-3">
                  <p className="text-xs font-bold text-[var(--trc-ink)]">
                    Rate {trader.label}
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
                      placeholder="Optional feedback..."
                    />
                    <button
                      type="button"
                      disabled={busy === order.id}
                      onClick={() => void rateTrader(order.id)}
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
