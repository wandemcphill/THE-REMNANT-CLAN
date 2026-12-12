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
    const ch = channelRef.current;
    if (!ch) return;
    try {
      void ch.send({
        type: "broadcast",
        event: "queue_activity",
        payload: { mode, ts: Date.now() },
      });
    } catch {
      // Best-effort wakeup; HTTP polling remains authoritative fallback
    }
  }, []);

  return { broadcastJoinPulse };
}
