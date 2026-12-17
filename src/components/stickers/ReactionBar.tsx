"use client";

import { useEffect, useState } from "react";
import { Gift, SmilePlus, Volume2, VolumeX } from "lucide-react";
import {
  TrcEmojiStickerPicker,
  type CatalogSticker,
} from "@/components/stickers/TrcEmojiStickerPicker";
import { StickerArt } from "@/components/stickers/StickerArt";
import { subscribeArenaPublic } from "@/lib/realtime/arena-public-hub";

export interface LiveReactionEvent {
  id: string;
  userId: string;
  displayName: string;
  stickerId: string | null;
  phrase: string | null;
  assetUrl: string | null;
  /** 3D studio stickers only: animated WebP, shown unless low-data / reduced-motion. */
  animatedAssetUrl?: string | null;
  emoji: string | null;
  sentAtMs: number;
}

export interface LiveRoomGiftEvent {
  id: string;
  senderUserId: string;
  senderName: string;
  recipientUserId: string;
  recipientName: string;
  kind: "simple_appreciation" | "sticker_pack_gift";
  title: string;
  priceTrc: number;
  assetUrl: string | null;
  sentAtMs: number;
}

export interface ReactionBarProps {
  matchId: string;
  viewerUserId?: string;
  initialMuted?: boolean;
  onOpenGiftModal?: () => void;
}

const QUICK_EMOJIS = ["👍", "👎", "😂", "😱", "🔥", "👏"];

export function ReactionBar({
  matchId,
  viewerUserId,
  initialMuted = false,
  onOpenGiftModal,
}: ReactionBarProps) {
  const [muted, setMuted] = useState(initialMuted);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feed, setFeed] = useState<LiveReactionEvent[]>([]);
  const [giftFeed, setGiftFeed] = useState<LiveRoomGiftEvent[]>([]);

  // Subscribe to lightweight match reaction & gift broadcasts on canonical arena channel
  useEffect(() => {
    if (!matchId || muted) return;
    let active = true;
    const offReaction = subscribeArenaPublic(matchId, "match_reaction", (payload) => {
      if (!active || !payload) return;
      const evt = payload as LiveReactionEvent;
      setFeed((prev) => [...prev.slice(-4), evt]);
    });
    const offGift = subscribeArenaPublic(matchId, "match_gift", (payload) => {
      if (!active || !payload) return;
      const evt = payload as LiveRoomGiftEvent;
      setGiftFeed((prev) => {
        if (prev.some((g) => g.id === evt.id)) return prev;
        return [...prev.slice(-2), evt];
      });
    });
    const cleanup = () => {
      offReaction();
      offGift();
    };
    return () => {
      active = false;
      cleanup();
    };
  }, [matchId, muted]);

  const sendReaction = async (payload: { emoji?: string; stickerId?: string }) => {
    if (!viewerUserId || busy || muted) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/arena/matches/${encodeURIComponent(matchId)}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as {
        ok?: boolean;
        reaction?: LiveReactionEvent;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Reaction not sent.");
        return;
      }
      if (data.reaction) {
        setFeed((prev) => [...prev.slice(-4), data.reaction!]);
      }
      setPickerOpen(false);
    } catch {
      setError("Network error sending reaction.");
    } finally {
      setBusy(false);
    }
  };

  const toggleMute = async () => {
    const next = !muted;
    setMuted(next);
    if (next) {
      setFeed([]);
      setGiftFeed([]);
      setPickerOpen(false);
    }
    if (!viewerUserId) return;
    try {
      await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          privacy_settings: { mute_reactions: next },
        }),
      });
    } catch {
      // Preference persistence is best-effort
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 space-y-2.5">
      {!muted && giftFeed.length > 0 ? (
        <div aria-live="polite" className="flex flex-wrap items-center gap-2 text-xs">
          {giftFeed.map((g) => (
            <span
              key={g.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-400/20 px-3 py-1 text-amber-100 font-semibold"
            >
              {g.assetUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={g.assetUrl}
                  alt={g.title}
                  className="h-5 w-5 object-contain"
                />
              ) : (
                <Gift className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>
                {g.senderName} gifted <strong>{g.title}</strong> to {g.recipientName}
                {g.priceTrc > 0 ? ` (${g.priceTrc} TRC)` : ""}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {!muted && feed.length > 0 ? (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          {feed.map((evt) => (
            <span
              key={evt.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-amber-100"
            >
              <span className="font-semibold">{evt.displayName}:</span>
              {evt.assetUrl ? (
                <>
                  <StickerArt
                    sticker={{
                      phrase: evt.phrase || "Sticker",
                      asset_url: evt.assetUrl,
                      animated_asset_url: evt.animatedAssetUrl,
                    }}
                    animate="auto"
                    loading="eager"
                    className="h-7 w-8 object-contain"
                  />
                  <span>{evt.phrase}</span>
                </>
              ) : (
                <span className="text-base leading-none">{evt.emoji}</span>
              )}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {!muted
            ? QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  disabled={!viewerUserId || busy}
                  onClick={() => void sendReaction({ emoji: em })}
                  aria-label={`React with ${em}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-base hover:bg-white/15 disabled:opacity-45"
                >
                  {em}
                </button>
              ))
            : (
              <span className="text-xs text-zinc-400">
                Room reactions are muted for your view.
              </span>
            )}

          {!muted && viewerUserId ? (
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/15 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
            >
              <SmilePlus className="h-3.5 w-3.5" /> Stickers
            </button>
          ) : null}

          {onOpenGiftModal && viewerUserId ? (
            <button
              type="button"
              onClick={onOpenGiftModal}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/15"
            >
              <Gift className="h-3.5 w-3.5 text-amber-300" /> Send Gift
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => void toggleMute()}
          aria-pressed={muted}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs text-zinc-300 hover:text-white"
        >
          {muted ? (
            <>
              <VolumeX className="h-3.5 w-3.5 text-rose-300" /> Unmute Reactions
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5 text-emerald-300" /> Mute Reactions
            </>
          )}
        </button>
      </div>

      {error ? <p className="text-[11px] text-rose-300">{error}</p> : null}

      {pickerOpen && !muted ? (
        <TrcEmojiStickerPicker
          compact
          onSelectEmoji={(em) => void sendReaction({ emoji: em })}
          onSelectSticker={(stk: CatalogSticker) =>
            void sendReaction({ stickerId: stk.id })
          }
        />
      ) : null}
    </div>
  );
}



