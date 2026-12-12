"use client";

import { useEffect, useState } from "react";
import {
  Flame,
  Lock,
  Package,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { LoadingSkeleton } from "@/components/ui/StatePrimitives";

export interface DmAccessStatusPayload {
  access: {
    user_id: string;
    role: string;
    is_ordinary_member: boolean;
    player_level: number;
    gifter_tier: number;
    access_score: number;
    stage: number;
    stage4_gates_met: boolean;
    quota_limit: number;
    quota_used: number;
    quota_remaining: number;
    window_days: number;
    available_bundle_slots: number;
  };
  products: Array<{
    code: string;
    title: string;
    description: string;
    recipient_slots: number;
    duration_type: "timed" | "permanent";
    duration_days: number | null;
    price_trc: number;
    promo_price_trc: number | null;
    promo_expires_at: string | null;
  }>;
  bundles: Array<{
    id: string;
    product_code: string;
    duration_type: "timed" | "permanent";
    duration_days: number | null;
    slots_total: number;
    slots_available: number;
    slots_burned: number;
    total_price_trc: number;
  }>;
}

export interface DmUnlockModalProps {
  open: boolean;
  onClose: () => void;
  recipientUserId: string;
  recipientName: string;
  recipientRole?: string;
  onRequestCreated?: (threadId: string) => void;
}

export function DmUnlockModal({
  open,
  onClose,
  recipientUserId,
  recipientName,
  recipientRole = "member",
  onRequestCreated,
}: DmUnlockModalProps) {
  const [statusData, setStatusData] = useState<DmAccessStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("Hi! Loved playing in TRC — let's connect!");
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setFeedback(null);
    (async () => {
      try {
        const res = await fetch("/api/messages/access-status", { cache: "no-store" });
        const json = (await res.json()) as DmAccessStatusPayload & { error?: string };
        if (!cancelled && res.ok) setStatusData(json);
        else if (!cancelled && json.error) {
          setFeedback({ tone: "err", text: json.error });
        }
      } catch {
        if (!cancelled) {
          setFeedback({ tone: "err", text: "Unable to load DM access details." });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isProtectedRecipient = recipientRole !== "member";
  const newKey = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `dm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  function effectivePrice(p: DmAccessStatusPayload["products"][number]): {
    activePrice: number;
    hasPromo: boolean;
  } {
    const promoActive =
      p.promo_price_trc !== null &&
      p.promo_price_trc < p.price_trc &&
      (!p.promo_expires_at ||
        new Date(p.promo_expires_at).getTime() > Date.now());
    return {
      activePrice: promoActive ? p.promo_price_trc! : p.price_trc,
      hasPromo: promoActive,
    };
  }

  const sendEarnedRequest = async () => {
    if (!message.trim()) {
      setFeedback({ tone: "err", text: "Enter an opening message before sending." });
      return;
    }
    setBusyCode("earned");
    setFeedback(null);
    try {
      const res = await fetch("/api/messages/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientUserId,
          initialMessage: message.trim(),
          idempotencyKey: newKey(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        request?: { thread_id?: string };
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ tone: "err", text: json.error || "Request failed." });
        return;
      }
      setFeedback({ tone: "ok", text: `Message request sent to ${recipientName}!` });
      if (json.request?.thread_id) {
        onRequestCreated?.(json.request.thread_id);
      }
    } catch {
      setFeedback({ tone: "err", text: "Network error sending request." });
    } finally {
      setBusyCode(null);
    }
  };

  const purchaseSingleOrBundle = async (
    product: DmAccessStatusPayload["products"][number]
  ) => {
    const isBundle = product.recipient_slots > 1;
    if (!isBundle && !message.trim()) {
      setFeedback({ tone: "err", text: "Enter an opening message for the recipient." });
      return;
    }
    setBusyCode(product.code);
    setFeedback(null);
    try {
      const res = await fetch("/api/messages/unlocks/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCode: product.code,
          recipientUserId: isBundle ? undefined : recipientUserId,
          initialMessage: isBundle ? undefined : message.trim(),
          idempotencyKey: newKey(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        unlock?: { thread_id?: string };
        bundle?: { bundle_id?: string };
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ tone: "err", text: json.error || "Purchase failed." });
        return;
      }
      if (isBundle) {
        const refreshed = await fetch("/api/messages/access-status", { cache: "no-store" });
        if (refreshed.ok) {
          setStatusData((await refreshed.json()) as DmAccessStatusPayload);
        }
        setFeedback({
          tone: "ok",
          text: "Multi-recipient DM bundle added! Assign an open slot below.",
        });
      } else {
        setFeedback({
          tone: "ok",
          text: "Unlock request sent! Coins hold in escrow until the recipient accepts (then burn cleanly; refunded if declined or expired).",
        });
        if (json.unlock?.thread_id) {
          onRequestCreated?.(json.unlock.thread_id);
        }
      }
    } catch {
      setFeedback({ tone: "err", text: "Network error purchasing DM unlock." });
    } finally {
      setBusyCode(null);
    }
  };

  const assignBundleSlot = async (bundlePurchaseId: string) => {
    if (!message.trim()) {
      setFeedback({ tone: "err", text: "Enter an opening message for the recipient." });
      return;
    }
    setBusyCode(bundlePurchaseId);
    setFeedback(null);
    try {
      const res = await fetch("/api/messages/unlocks/assign-slot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bundlePurchaseId,
          recipientUserId,
          initialMessage: message.trim(),
          idempotencyKey: newKey(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        assignment?: { thread_id?: string };
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ tone: "err", text: json.error || "Slot assignment failed." });
        return;
      }
      setFeedback({
        tone: "ok",
        text: `Bundle slot sent to ${recipientName}! Timer starts only when accepted.`,
      });
      if (json.assignment?.thread_id) {
        onRequestCreated?.(json.assignment.thread_id);
      }
    } catch {
      setFeedback({ tone: "err", text: "Network error assigning bundle slot." });
    } finally {
      setBusyCode(null);
    }
  };

  const access = statusData?.access;
  const canUseEarnedQuota = Boolean(
    access && access.is_ordinary_member && access.stage >= 1 && access.quota_remaining !== 0,
  );
  const openBundles = (statusData?.bundles ?? []).filter((b) => b.slots_available > 0);
  const singleProducts = (statusData?.products ?? []).filter(
    (p) => p.recipient_slots === 1,
  );
  const bundleProducts = (statusData?.products ?? []).filter(
    (p) => p.recipient_slots > 1,
  );

  return (
    <div
      data-surface="dark"
      role="dialog"
      aria-modal="true"
      aria-label={`Message request to ${recipientName}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
    >
      <div className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-amber-400/30 bg-[#121417] text-[#F4F6F8] p-4 sm:rounded-3xl sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              TRC Member Messaging
            </p>
            <h3 className="font-display text-lg font-bold text-white">
              Connect with {recipientName}
            </h3>
            <p className="text-xs text-zinc-400">
              Recipients must accept before messaging opens. Timed passes start ticking ONLY
              upon acceptance and burn Ordinary TRC Coins when activated.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close DM unlock modal"
            className="rounded-xl bg-white/10 p-2 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isProtectedRecipient ? (
          <div className="rounded-2xl border border-rose-400/35 bg-rose-950/25 p-4 text-xs text-rose-100 flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-300" />
            <div>
              <p className="font-bold">Protected Account Boundary</p>
              <p className="mt-1 text-rose-200/90">
                {recipientName} holds a protected TRC role ({recipientRole}). Member-to-member
                DM requests and paid unlock passes are restricted strictly to ordinary members.
              </p>
            </div>
          </div>
        ) : loading ? (
          <div className="py-4">
            <LoadingSkeleton rows={4} />
          </div>
        ) : (
          <>
            {feedback ? (
              <div
                className={`rounded-xl border px-3 py-2 text-xs ${
                  feedback.tone === "ok"
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-100"
                    : "border-rose-400/40 bg-rose-500/15 text-rose-100"
                }`}
              >
                {feedback.text}
              </div>
            ) : null}

            {access ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-amber-300">
                    Access Stage {access.stage}
                  </span>{" "}
                  · Score {access.access_score} (Lvl {access.player_level} + 5×Tier{" "}
                  {access.gifter_tier})
                </div>
                <span className="font-mono text-zinc-300">
                  {access.quota_limit < 0
                    ? "Open Network"
                    : `Quota: ${access.quota_remaining}/${access.quota_limit} left`}
                </span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-zinc-200">
                Opening Message Request
              </label>
              <textarea
                rows={3}
                maxLength={600}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="trc-field w-full"
                placeholder="Write a polite introduction..."
              />
            </div>

            {canUseEarnedQuota ? (
              <button
                type="button"
                disabled={busyCode !== null}
                onClick={() => void sendEarnedRequest()}
                className="trc-gold-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {busyCode === "earned"
                  ? "Sending Request..."
                  : `Send Free Earned Request (${
                      access!.quota_remaining < 0
                        ? "Open Network"
                        : `${access!.quota_remaining} left`
                    })`}
              </button>
            ) : (
              <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100 flex items-start gap-2">
                <Lock className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
                <span>
                  {access?.stage === 0
                    ? "Stage 0 accounts cannot initiate free requests (you can still receive & reply!). Use a recipient pass below or raise your Player Level / Gifter Tier to Score 12+."
                    : "Your rolling free initiation quota is exhausted. Wait for the window or use a recipient pass below."}
                </span>
              </div>
            )}

            {openBundles.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                  <Package className="h-3.5 w-3.5" /> Use Your Bundle Slot
                </p>
                {openBundles.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    disabled={busyCode !== null}
                    onClick={() => void assignBundleSlot(b.id)}
                    className="flex w-full items-center justify-between rounded-2xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2.5 text-left text-xs hover:bg-emerald-500/20 disabled:opacity-50"
                  >
                    <span>
                      <strong className="text-white">
                        {b.duration_type === "permanent"
                          ? "Permanent Recipient Slot"
                          : `${b.duration_days ?? 7}-Day Recipient Slot`}
                      </strong>
                      <span className="block text-[11px] text-emerald-200/80">
                        {b.slots_available} of {b.slots_total} unused slots left
                      </span>
                    </span>
                    <span className="rounded-lg bg-emerald-400 px-2.5 py-1 font-bold text-black">
                      {busyCode === b.id ? "Sending..." : "Assign Slot"}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5" /> Paid Single-Recipient Passes (Ordinary TRC Burned on Accept)
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {singleProducts.map((p) => {
                  const pricing = effectivePrice(p);
                  return (
                    <button
                      key={p.code}
                      type="button"
                      disabled={busyCode !== null}
                      onClick={() => void purchaseSingleOrBundle(p)}
                      className="rounded-2xl border border-white/15 bg-white/[0.04] p-3 text-left text-xs hover:border-amber-400/50 disabled:opacity-50 cursor-pointer"
                    >
                      <p className="font-bold text-white">{p.title}</p>
                      <p className="mt-1 text-[11px] text-zinc-400">{p.description}</p>
                      <p className="mt-2 font-mono font-bold text-amber-300 flex items-center gap-2">
                        <span>
                          {busyCode === p.code
                            ? "Processing..."
                            : `${pricing.activePrice} TRC`}
                        </span>
                        {pricing.hasPromo && busyCode !== p.code ? (
                          <span className="text-[10px] text-zinc-500 line-through">
                            {p.price_trc} TRC
                          </span>
                        ) : null}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {bundleProducts.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" /> Multi-Recipient Value Bundles
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {bundleProducts.map((p) => {
                    const pricing = effectivePrice(p);
                    return (
                      <button
                        key={p.code}
                        type="button"
                        disabled={busyCode !== null}
                        onClick={() => void purchaseSingleOrBundle(p)}
                        className="rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 text-left text-xs hover:border-amber-400/40 disabled:opacity-50 cursor-pointer"
                      >
                        <p className="font-semibold text-white">{p.title}</p>
                        <p className="text-[11px] text-amber-300 font-mono mt-1 flex items-center gap-2">
                          <span>
                            {busyCode === p.code
                              ? "Processing..."
                              : `${pricing.activePrice} TRC`}
                          </span>
                          {pricing.hasPromo && busyCode !== p.code ? (
                            <span className="text-[10px] text-zinc-500 line-through">
                              {p.price_trc} TRC
                            </span>
                          ) : null}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
