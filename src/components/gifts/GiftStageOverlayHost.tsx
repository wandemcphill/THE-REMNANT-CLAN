"use client";

import { useEffect, useRef } from "react";
import { subscribeArenaPublic } from "@/lib/realtime/arena-public-hub";
import { GiftStageOverlay } from "@/lib/gift-engine/gifts/overlays/GiftStageOverlay";
import { useGiftQueue } from "@/lib/gift-engine/gifts/hooks/useGiftQueue";
import { defaultGiftQueueManager } from "@/lib/gift-engine/gifts/queue/giftQueueController";
import { hydrateGiftCatalogFromServer } from "@/lib/gift-engine/catalog/server-catalog";
import { roomGiftToGiftEvent, type RoomGiftPayload } from "@/lib/gift-engine/events/room-gift";
import { useGiftEnginePreferences } from "@/lib/gift-engine/preferences/use-gift-engine-preferences";
import type { AnimationQuality, TrcContextType } from "@/lib/gift-engine/shared/types";
import type { GiftPresentationMode } from "@/lib/gift-engine/gifts/events/types";

export interface GiftStageOverlayHostProps {
  /** Arena / room / stage id. When set the host listens for verified `match_gift` broadcasts. */
  matchId?: string;
  /** Overrides the queue id (defaults to `matchId`). Lets DMs and other local contexts share the same host. */
  contextId?: string;
  /** TRC gift context (e.g. `chase`). Enables catch-up of gifts missed during a reconnect. */
  giftContextType?: string;
  /** Engine context the queue is isolated under. Defaults to `game`; live broadcasts use `live`. */
  contextType?: TrcContextType;
  /** Forces low-data on top of the viewer's own preference (e.g. low-data spectator mode). */
  lowData?: boolean;
  /** Forces mute on top of the viewer's own preference. */
  muted?: boolean;
  reducedMotion?: boolean;
  quality?: AnimationQuality;
  mode?: GiftPresentationMode;
  className?: string;
  /** Called for every verified gift accepted into this stage (live or caught up), e.g. to cue a game client. */
  onGift?: (payload: RoomGiftPayload) => void;
}

/**
 * Transparent, pointer-events-none gift animation layer. Mount it inside any `position: relative`
 * stage. Presentation only: it never touches wallet, gift accounting or game state; the verified
 * `match_gift` broadcast is emitted by the server after the gift RPC succeeds. Each
 * `contextType:contextId` owns its own FIFO queue, so simultaneous rooms never interfere.
 */
export function GiftStageOverlayHost({
  matchId,
  contextId: contextIdProp,
  giftContextType,
  contextType = "game",
  lowData = false,
  muted = false,
  reducedMotion = false,
  quality,
  mode = "hero",
  className = "",
  onGift,
}: GiftStageOverlayHostProps) {
  const contextId = contextIdProp ?? matchId ?? "default";
  const { snapshot, enqueue } = useGiftQueue(contextType, contextId);
  const prefs = useGiftEnginePreferences();
  const onGiftRef = useRef(onGift);
  useEffect(() => {
    onGiftRef.current = onGift;
  }, [onGift]);

  // Gifts an admin added after the engine shipped.
  useEffect(() => {
    void hydrateGiftCatalogFromServer();
  }, []);

  // Verified Realtime gifts for this context, plus catch-up after a dropped connection.
  useEffect(() => {
    if (!matchId) return;
    let active = true;
    let removeChannel: (() => void) | null = null;
    let lastSeenMs = Date.now();
    let wasInterrupted = false;

    const accept = (payload: RoomGiftPayload) => {
      lastSeenMs = Math.max(lastSeenMs, payload.sentAtMs ?? Date.now());
      enqueue(roomGiftToGiftEvent(payload, { contextType, contextId }));
      onGiftRef.current?.(payload);
    };

    const catchUp = async () => {
      if (!giftContextType) return;
      try {
        const query = new URLSearchParams({
          contextType: giftContextType,
          contextId,
          since: new Date(lastSeenMs).toISOString(),
          limit: "20",
        });
        const res = await fetch(`/api/gifts/events?${query.toString()}`, { cache: "no-store" });
        if (!res.ok || !active) return;
        const body = (await res.json()) as { events?: RoomGiftPayload[] };
        // Queue dedupes by id (`room-gift-<gift id>`), so overlap with live events is harmless.
        for (const payload of body.events ?? []) if (active) accept(payload);
      } catch {
        // Catch-up is best-effort; live events keep flowing.
      }
    };

    const unsubscribe = subscribeArenaPublic(
      matchId,
      "match_gift",
      (payload) => {
        if (!active || !payload) return;
        accept(payload as RoomGiftPayload);
      },
      (status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          if (wasInterrupted) {
            wasInterrupted = false;
            void catchUp();
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          wasInterrupted = true;
        }
      },
    );
    removeChannel = unsubscribe;
    return () => {
      active = false;
      removeChannel?.();
    };
  }, [matchId, giftContextType, contextType, contextId, enqueue]);
  // Cancel timers and drop backlog when the stage unmounts so nothing plays into a dead view.
  useEffect(() => {
    return () => {
      defaultGiftQueueManager.clearContext(contextType, contextId, true);
    };
  }, [contextType, contextId]);

  return (
    <div
      data-testid="gift-stage-overlay-host"
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 z-30 overflow-hidden ${className}`}
    >
      <GiftStageOverlay
        event={snapshot.activeEvent}
        mode={mode}
        lowData={lowData || prefs.lowData}
        muted={muted || prefs.muted}
        reducedMotion={reducedMotion || prefs.reducedMotion}
        quality={quality ?? prefs.animationQuality}
        volume={prefs.volume}
        voiceOversEnabled={prefs.voiceOversEnabled}
      />
    </div>
  );
}





