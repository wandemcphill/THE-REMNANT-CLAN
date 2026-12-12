"use client";

import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Lightweight zero-secret Realtime Broadcast pulse so waiting players in
 * `/arena` and `/chase` wake up and drain a newly formed match in <250ms
 * instead of waiting for the next 2.5s–3s HTTP poll interval.
 */
export function useMatchmakingPulse(options: {
  enabled: boolean;
  onPulse: () => void;
}): { broadcastJoinPulse: (mode: string) => void } {
  const onPulseRef = useRef(options.onPulse);
  onPulseRef.current = options.onPulse;
  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>["channel"]> | null>(
    null,
  );

  useEffect(() => {
    if (!options.enabled) return;
    if (
      typeof window === "undefined" ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      return;
    }

    let supabase: ReturnType<typeof createClient> | null = null;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    const channel = supabase.channel("trc:matchmaking:pulse", {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "queue_activity" }, () => {
        onPulseRef.current();
      })
      .subscribe();

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        onPulseRef.current();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      channelRef.current = null;
      void supabase?.removeChannel(channel);
    };
  }, [options.enabled]);

  const broadcastJoinPulse = useCallback((mode: string) => {
    const existing = channelRef.current;
    if (existing) {
      try {
        void existing.send({
          type: "broadcast",
          event: "queue_activity",
          payload: { mode, ts: Date.now() },
        });
      } catch {
        // Best-effort wakeup; HTTP polling remains authoritative fallback
      }
      return;
    }

    // One-shot broadcast fallback when joining from idle before the queued effect mounts
    if (
      typeof window === "undefined" ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      return;
    }
    try {
      const supabase = createClient();
      const ephemeral = supabase.channel("trc:matchmaking:pulse", {
        config: { broadcast: { self: false } },
      });
      ephemeral.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void ephemeral
            .send({
              type: "broadcast",
              event: "queue_activity",
              payload: { mode, ts: Date.now() },
            })
            .finally(() => {
              void supabase.removeChannel(ephemeral);
            });
        }
      });
    } catch {
      // Best-effort only
    }
  }, []);

  return { broadcastJoinPulse };
}
