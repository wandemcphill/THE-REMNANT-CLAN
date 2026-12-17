"use client";

import { GiftEnginePreferenceControls } from "@/components/gifts/GiftEnginePreferenceControls";
import { useEffect, useRef, useState } from "react";
import { Gift, Loader2, Sparkles, Users, X } from "lucide-react";
import type { CatalogPack } from "@/components/stickers/TrcEmojiStickerPicker";

export interface SimpleGiftItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  asset_url: string;
  price_trc: number;
  tier?: number;
  category?: string;
  availability?: string;
}

export interface GiftRecipientOption {
  userId: string;
  name: string;
}

export interface GiftSuccessDetails {
  kind: "simple" | "sticker_pack";
  recipientUserId: string;
  recipientName: string;
  title: string;
  priceTrc: number;
  assetUrl?: string;
  giftId?: string;
  dmMessageId?: string | null;
}

export interface GiftPickerModalProps {
  open: boolean;
  onClose: () => void;
  recipientUserId: string;
  recipientName: string;
  /** Optional multi-recipient selector (e.g. spectators/contestants in 2P/3P/4P Arena or Quiz rooms). */
  recipients?: ReadonlyArray<GiftRecipientOption>;
  contextType?: string;
  contextId?: string;
  initialTab?: "simple" | "sticker_pack";
  onSuccess?: (message: string, details?: GiftSuccessDetails) => void;
}

export function GiftPickerModal({
  open,
  onClose,
  recipientUserId,
  recipientName,
  recipients,
  contextType = "profile",
  contextId,
  initialTab = "simple",
  onSuccess,
}: GiftPickerModalProps) {
  const [tab, setTab] = useState<"simple" | "sticker_pack">(initialTab);
  const [selectedRecipientId, setSelectedRecipientId] = useState(recipientUserId);
  const [gifts, setGifts] = useState<SimpleGiftItem[]>([]);
  const [packs, setPacks] = useState<CatalogPack[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const attemptKeysRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setSelectedRecipientId(recipientUserId);
  }, [recipientUserId, open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setFeedback(null);
    (async () => {
      try {
        const [giftRes, packRes] = await Promise.all([
          fetch(`/api/gifts/catalog?context=${encodeURIComponent(contextType)}`, { cache: "no-store" }),
          fetch("/api/stickers/catalog", { cache: "no-store" }),
        ]);
        const giftJson = (await giftRes.json()) as { items?: SimpleGiftItem[] };
        const packJson = (await packRes.json()) as { packs?: CatalogPack[] };
        if (cancelled) return;
        setGifts(giftJson.items ?? []);
        setPacks(
          (packJson.packs ?? []).filter(
            (p) => p.is_giftable && Number(p.price_trc) > 0,
          ),
        );
      } catch {
        if (!cancelled) {
          setFeedback({ tone: "err", text: "Could not load gift catalogue." });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, contextType]);

  if (!open) return null;

  const activeRecipient =
    recipients?.find((r) => r.userId === selectedRecipientId) ?? {
      userId: selectedRecipientId || recipientUserId,
      name: recipientName,
    };

  const getAttemptKey = (attemptSignature: string) => {
    const existing = attemptKeysRef.current.get(attemptSignature);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `gift-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    attemptKeysRef.current.set(attemptSignature, generated);
    return generated;
  };

  const clearAttemptKey = (attemptSignature: string) => {
    attemptKeysRef.current.delete(attemptSignature);
  };

  const sendSimple = async (item: SimpleGiftItem) => {
    const sig = `simple:${activeRecipient.userId}:${item.id}`;
    const idempotencyKey = getAttemptKey(sig);
    setBusyId(item.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/gifts/simple", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          giftItemId: item.id,
          recipientUserId: activeRecipient.userId,
          contextType,
          contextId: contextId ?? activeRecipient.userId,
          idempotencyKey,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        gift?: { gift_id?: string; dm_message_id?: string | null };
      };
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) {
          clearAttemptKey(sig);
        }
        setFeedback({ tone: "err", text: json.error || "Gift failed." });
        return;
      }
      clearAttemptKey(sig);
      const msg = `Sent ${item.title} (${item.price_trc} TRC) to ${activeRecipient.name}!`;
      setFeedback({ tone: "ok", text: msg });
      onSuccess?.(msg, {
        kind: "simple",
        recipientUserId: activeRecipient.userId,
        recipientName: activeRecipient.name,
        title: item.title,
        priceTrc: Number(item.price_trc),
        assetUrl: item.asset_url,
        giftId: json.gift?.gift_id,
        dmMessageId: json.gift?.dm_message_id ?? null,
      });
    } catch {
      // Preserve attempt key across network timeouts so retries remain idempotent
      setFeedback({ tone: "err", text: "Network error sending gift. Retry safely." });
    } finally {
      setBusyId(null);
    }
  };

  const giftPack = async (pack: CatalogPack) => {
    const sig = `pack:${activeRecipient.userId}:${pack.id}`;
    const idempotencyKey = getAttemptKey(sig);
    setBusyId(pack.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/stickers/gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packId: pack.id,
          recipientUserId: activeRecipient.userId,
          contextType,
          contextId: contextId ?? activeRecipient.userId,
          idempotencyKey,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        gift?: { gift_id?: string; dm_message_id?: string | null };
      };
      if (!res.ok) {
        if (res.status >= 400 && res.status < 500) {
          clearAttemptKey(sig);
        }
        setFeedback({ tone: "err", text: json.error || "Sticker pack gift failed." });
        return;
      }
      clearAttemptKey(sig);
      const msg = `Gifted "${pack.title}" (${pack.price_trc} TRC) to ${activeRecipient.name}!`;
      setFeedback({ tone: "ok", text: msg });
      onSuccess?.(msg, {
        kind: "sticker_pack",
        recipientUserId: activeRecipient.userId,
        recipientName: activeRecipient.name,
        title: pack.title,
        priceTrc: Number(pack.price_trc),
        assetUrl: pack.cover_asset_url,
        giftId: json.gift?.gift_id,
        dmMessageId: json.gift?.dm_message_id ?? null,
      });
    } catch {
      setFeedback({ tone: "err", text: "Network error gifting sticker pack. Retry safely." });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Send gift to ${activeRecipient.name}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
    >
      <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-amber-400/30 bg-zinc-950 p-4 sm:rounded-3xl sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Appreciation Gifting
            </p>
            <h3 className="font-display text-lg font-bold text-white">
              Gift {activeRecipient.name}
            </h3>
            <p className="text-xs text-zinc-400">
              Uses Ordinary spendable TRC Coin. Builds verified Gifter Tier progress without
              affecting competitive game scores.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close gift modal"
            className="rounded-xl bg-white/10 p-2 text-zinc-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {recipients && recipients.length > 1 ? (
          <div className="space-y-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <Users className="h-3.5 w-3.5 text-amber-300" /> Choose Contestant to Gift
            </p>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Choose contestant">
              {recipients.map((r) => {
                const selected = r.userId === activeRecipient.userId;
                return (
                  <button
                    key={r.userId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setSelectedRecipientId(r.userId);
                      setFeedback(null);
                    }}
                    className={`min-h-8 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                      selected
                        ? "bg-amber-400 text-black"
                        : "border border-white/15 bg-white/5 text-zinc-200 hover:border-amber-400/40"
                    }`}
                  >
                    {r.name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        <GiftEnginePreferenceControls />

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab("simple")}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg font-bold ${
              tab === "simple" ? "bg-amber-400 text-black" : "text-zinc-300"
            }`}
          >
            <Gift className="h-3.5 w-3.5" /> Appreciation Gifts
          </button>
          <button
            type="button"
            onClick={() => setTab("sticker_pack")}
            className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg font-bold ${
              tab === "sticker_pack" ? "bg-amber-400 text-black" : "text-zinc-300"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Gift Sticker Pack
          </button>
        </div>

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

        {loading ? (
          <div className="flex items-center justify-center py-10 text-zinc-400 text-xs gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading catalogue...
          </div>
        ) : tab === "simple" ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {gifts.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busyId !== null}
                onClick={() => void sendSimple(item)}
                className="flex flex-col items-center rounded-2xl border border-white/10 bg-white/[0.04] p-2.5 text-center hover:border-amber-400/50 disabled:opacity-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.asset_url}
                  alt={item.title}
                  className="h-16 w-16 object-contain"
                />
                <span className="mt-1 text-xs font-bold text-white">
                  {item.title}
                </span>
                <span className="mt-0.5 font-mono text-[11px] font-semibold text-amber-300">
                  {busyId === item.id ? "Sending..." : `${item.price_trc} TRC`}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {packs.map((pack) => (
              <div
                key={pack.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pack.cover_asset_url}
                    alt={pack.title}
                    className="h-12 w-14 shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">
                      {pack.title}
                    </p>
                    <p className="line-clamp-2 text-[11px] text-zinc-400">
                      {pack.description}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void giftPack(pack)}
                  className="trc-gold-btn shrink-0 rounded-xl px-3 py-2 text-xs font-bold disabled:opacity-50"
                >
                  {busyId === pack.id ? "Gifting..." : `Gift ${pack.price_trc} TRC`}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

