"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload, ExternalLink } from "lucide-react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/client";
import { formatNgn, formatTrcCoin } from "@/lib/finance/money";
import { decideWholesaleCheckout } from "@/lib/finance/wholesale-attempt";

type ManualOrderRow = {
  id: string;
  coin_qty: string | number;
  fiat_amount: string | number;
  internal_reference: string;
  status: string;
  evidence_path: string | null;
  transfer_reference: string | null;
  created_at: string;
};

const WHOLESALE_ATTEMPT_KEY = "trc.wholesale.checkout.idempotency";

function safeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function readOrCreateAttemptKey(): string {
  try {
    const existing = sessionStorage.getItem(WHOLESALE_ATTEMPT_KEY);
    if (existing) return existing;
    const next = safeUuid();
    sessionStorage.setItem(WHOLESALE_ATTEMPT_KEY, next);
    return next;
  } catch {
    return safeUuid();
  }
}

function replaceAttemptKey(): string {
  const next = safeUuid();
  try {
    sessionStorage.setItem(WHOLESALE_ATTEMPT_KEY, next);
  } catch {
    /* The next mount will mint again if storage is unavailable. */
  }
  return next;
}

type Provider = "paystack" | "korapay";

export function TraderWholesaleClient({
  sellRate,
  paymentMode,
  paystackEnabled,
  korapayEnabled,
  minQty,
  maxQty,
  manualBankName,
  manualAccountNumber,
  manualAccountName,
  manualInstructions,
  manualOrders = [],
}: {
  sellRate: string | number | null;
  paymentMode: string | null;
  paystackEnabled: boolean;
  korapayEnabled: boolean;
  minQty: string | number | null;
  maxQty: string | number | null;
  manualBankName: string | null;
  manualAccountNumber: string | null;
  manualAccountName: string | null;
  manualInstructions: string | null;
  manualOrders?: ManualOrderRow[];
}) {
  const router = useRouter();
  const providers: Provider[] = [];
  if (paymentMode === "automatic" && paystackEnabled) providers.push("paystack");
  if (paymentMode === "automatic" && korapayEnabled) providers.push("korapay");

  const [qty, setQty] = useState("");
  const [provider, setProvider] = useState<Provider>(providers[0] || "paystack");
  const [notice, setNotice] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadingOrderId, setUploadingOrderId] = useState<string | null>(null);
  const [manualQty, setManualQty] = useState("");
  const [manualKey, setManualKey] = useState(() => `manual-ws-${safeUuid()}`);
  const [evidenceByOrder, setEvidenceByOrder] = useState<
    Record<string, { path: string; ref: string }>
  >({});

  async function checkout(e: React.FormEvent) {
    e.preventDefault();
    if (!qty.trim()) {
      setNotice({ tone: "error", message: "Enter a coin quantity." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const idempotencyKey = readOrCreateAttemptKey();
      const response = await fetch("/api/finance/wholesale/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coinQty: qty.trim(),
          provider,
          idempotencyKey,
        }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        checkoutUrl?: string | null;
        reference?: string;
        status?: string;
        needsReconciliation?: boolean;
      } | null;
      const decision = decideWholesaleCheckout({
        ok: response.ok,
        status: body?.status,
        checkoutUrl: body?.checkoutUrl,
        reference: body?.reference,
        needsReconciliation: body?.needsReconciliation,
        error: body?.error,
      });
      if (decision.mintNextKey) {
        replaceAttemptKey();
      }
      if (!decision.followCheckout || !body?.checkoutUrl) {
        setNotice({
          tone: response.ok ? "info" : "error",
          message: decision.message,
        });
        return;
      }
      window.location.assign(body.checkoutUrl);
    } catch {
      setNotice({
        tone: "error",
        message: "Network error opening wholesale checkout. Please retry.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function createManualOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!manualQty.trim()) {
      setNotice({
        tone: "error",
        message: "Enter a coin quantity for the manual wholesale order.",
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc(
        "trc_coin_create_wholesale_purchase_order",
        {
          p_coin_qty: manualQty.trim(),
          p_provider: "manual",
          p_idempotency_key: manualKey,
        }
      );
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      const order = data as { internal_reference?: string } | null;
      setNotice({
        tone: "success",
        message: `Manual wholesale order ${order?.internal_reference || ""} opened. Pay and upload your transfer receipt below.`,
      });
      setManualKey(`manual-ws-${safeUuid()}`);
      setManualQty("");
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not create manual wholesale order.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function uploadReceiptFile(orderId: string, file: File) {
    setUploadingOrderId(orderId);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("orderId", orderId);
      const res = await fetch("/api/finance/wholesale/evidence-upload", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json().catch(() => ({}))) as {
        storagePath?: string;
        error?: string;
      };
      if (!res.ok || !json.storagePath) {
        setNotice({
          tone: "error",
          message: json.error || "Could not upload payment receipt.",
        });
        return;
      }
      setEvidenceByOrder((prev) => ({
        ...prev,
        [orderId]: {
          ref: prev[orderId]?.ref || "",
          path: json.storagePath!,
        },
      }));
      setNotice({
        tone: "success",
        message:
          "Receipt uploaded securely. Enter your bank transfer reference and click Submit evidence.",
      });
    } catch {
      setNotice({
        tone: "error",
        message: "Network error uploading receipt file.",
      });
    } finally {
      setUploadingOrderId(null);
    }
  }

  async function viewUploadedReceipt(orderId: string) {
    setNotice(null);
    try {
      const res = await fetch("/api/finance/wholesale/evidence-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !json.url) {
        setNotice({
          tone: "error",
          message: json.error || "Could not open receipt.",
        });
        return;
      }
      window.open(json.url, "_blank", "noopener,noreferrer");
    } catch {
      setNotice({ tone: "error", message: "Network error opening receipt." });
    }
  }

  async function submitManualEvidence(orderId: string, fallbackPath?: string | null) {
    const draft = evidenceByOrder[orderId];
    const resolvedPath = (draft?.path || fallbackPath || "").trim();
    const resolvedRef = (draft?.ref || "").trim();
    if (!resolvedPath || !resolvedRef) {
      setNotice({
        tone: "error",
        message:
          "Upload your payment receipt and enter your bank transfer reference.",
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc(
        "trc_coin_submit_manual_purchase_evidence",
        {
          p_order_id: orderId,
          p_evidence_path: resolvedPath,
          p_transfer_reference: resolvedRef,
        }
      );
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      setNotice({
        tone: "success",
        message: "Manual wholesale evidence submitted for finance review.",
      });
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not submit manual evidence.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="trc-card-glow trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <div className="trc-eyebrow">Wholesale rate</div>
          <div className="mt-2 font-display text-2xl font-bold text-amber-200">
            {sellRate == null ? "Not set" : `${formatNgn(sellRate)} / coin`}
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          Payment mode {paymentMode || "unknown"}
          {minQty != null ? ` · Min ${minQty}` : ""}
          {maxQty != null ? ` · Max ${maxQty}` : ""}. The server snapshots the rate. The browser
          does not set the price.
        </p>

        {paymentMode === "paused" ? (
          <StatusBanner
            tone="warning"
            message="Wholesale purchases are paused."
          />
        ) : null}

        {paymentMode === "automatic" && providers.length === 0 ? (
          <EmptyState
            eyebrow="Wholesale"
            title="No automatic provider is enabled"
            description="Automatic settlement providers are currently disabled by platform settings."
          />
        ) : null}

        {providers.length > 0 ? (
          <form onSubmit={checkout} className="max-w-md space-y-4">
            <label className="block text-xs text-zinc-400">
              TRC Coin quantity
              <input
                required
                inputMode="decimal"
                className="mt-1 trc-field min-h-11"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </label>
            <label className="block text-xs text-zinc-400">
              Provider
              <select
                className="mt-1 trc-field min-h-11"
                value={provider}
                onChange={(e) => setProvider(e.target.value as Provider)}
              >
                {providers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {provider === "korapay" ? (
              <p className="text-xs text-zinc-500">
                Korapay needs a quantity that produces a whole naira amount.
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm sm:w-auto disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Opening checkout…" : "Continue to checkout"}
            </button>
          </form>
        ) : null}

        {notice ? (
          <StatusBanner tone={notice.tone} message={notice.message} />
        ) : null}
      </section>

      {paymentMode === "manual" ? (
        <section className="trc-card max-w-2xl space-y-4 rounded-3xl p-5 text-zinc-300 sm:p-6">
          <div className="trc-eyebrow">Manual settlement</div>
          <p>
            Automatic checkout is off. Open a manual wholesale order, transfer to treasury, and upload your transfer receipt for review.
          </p>
          <div className="trc-row">
            <p className="text-zinc-100">
              {manualBankName || "Bank not published"} · {manualAccountName || "Account name not published"}
            </p>
            <p className="mt-1 font-mono text-amber-200">{manualAccountNumber || "—"}</p>
          </div>
          {manualInstructions ? <p className="text-zinc-400">{manualInstructions}</p> : null}

          <form onSubmit={createManualOrder} className="max-w-md space-y-3 pt-2">
            <label className="block text-xs text-zinc-400">
              Manual TRC Coin quantity
              <input
                required
                inputMode="decimal"
                className="mt-1 trc-field"
                value={manualQty}
                onChange={(e) => setManualQty(e.target.value)}
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Creating…" : "Create manual wholesale order"}
            </button>
          </form>

          {manualOrders.length > 0 ? (
            <ul className="space-y-3 pt-2">
              {manualOrders.map((order) => {
                const canUploadEvidence = [
                  "inventory_reserved",
                  "payment_pending",
                  "manual_review",
                ].includes(order.status);
                const draft = evidenceByOrder[order.id] ?? {
                  path: order.evidence_path || "",
                  ref: order.transfer_reference || "",
                };
                const isUploading = uploadingOrderId === order.id;
                return (
                  <li key={order.id} className="trc-row space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-amber-200">
                        {order.internal_reference}
                      </span>
                      <span className="trc-eyebrow">{order.status}</span>
                    </div>
                    <p className="text-sm text-zinc-100">
                      {formatTrcCoin(order.coin_qty)} · {formatNgn(order.fiat_amount)}
                    </p>
                    {order.evidence_path ? (
                      <button
                        type="button"
                        onClick={() => void viewUploadedReceipt(order.id)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:underline cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>View submitted receipt</span>
                      </button>
                    ) : null}
                    {canUploadEvidence ? (
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="trc-btn-quiet cursor-pointer text-xs">
                            <Upload className="h-3.5 w-3.5" />
                            <span>
                              {isUploading
                                ? "Uploading receipt..."
                                : draft.path
                                  ? "Receipt ready — replace file"
                                  : "Upload receipt (JPG/PNG/PDF)"}
                            </span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              disabled={isUploading || busy}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (file) void uploadReceiptFile(order.id, file);
                              }}
                            />
                          </label>
                          {draft.path ? (
                            <span className="text-[11px] font-mono text-emerald-300 truncate max-w-[220px]">
                              {draft.path}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input
                            className="trc-field max-w-xs text-xs"
                            placeholder="Bank transfer reference *"
                            value={draft.ref}
                            onChange={(e) =>
                              setEvidenceByOrder((prev) => ({
                                ...prev,
                                [order.id]: { ...draft, ref: e.target.value },
                              }))
                            }
                          />
                          <button
                            type="button"
                            disabled={busy || isUploading}
                            onClick={() =>
                              void submitManualEvidence(order.id, order.evidence_path)
                            }
                            className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50 cursor-pointer"
                          >
                            Submit evidence
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
