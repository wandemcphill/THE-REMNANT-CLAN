"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type ArenaRealtimeStatus =
  | "IDLE"
  | "CONNECTING"
  | "SUBSCRIBED"
  | "CHANNEL_ERROR"
  | "TIMED_OUT"
  | "CLOSED";

/**
 * Receives opaque state-change notifications only. The browser must always fetch the
 * role-filtered authoritative snapshot over HTTP; no game state or hidden answers are
 * trusted from a Realtime payload. A slow polling fallback covers disconnects/reconnects.
 */
export function useArenaRealtime(
  matchId: string | undefined,
  onResync?: () => void
): ArenaRealtimeStatus {
  const [status, setStatus] = useState<ArenaRealtimeStatus>("IDLE");
  const resyncRef = useRef(onResync);

  useEffect(() => {
    resyncRef.current = onResync;
  }, [onResync]);

  useEffect(() => {
    if (!matchId) {
      setStatus("IDLE");
      return;
    }

    setStatus("CONNECTING");
    let active = true;
    let channel: ReturnType<ReturnType<typeof createClient>["channel"]> | null = null;

    try {
      const supabase = createClient();
      channel = supabase
        .channel(`arena:${matchId}:public`)
        .on("broadcast", { event: "arena_state_changed" }, () => {
          if (active) resyncRef.current?.();
        })
        .subscribe((nextStatus) => {
          if (!active) return;
          setStatus(nextStatus as ArenaRealtimeStatus);
          if (nextStatus === "SUBSCRIBED") resyncRef.current?.();
        });
    } catch {
      setStatus("CHANNEL_ERROR");
    }

    return () => {
      active = false;
      if (channel) {
        void createClient().removeChannel(channel);
      }
    };
  }, [matchId]);

  useEffect(() => {
    if (!matchId || status === "SUBSCRIBED") return;
    const timer = window.setInterval(() => resyncRef.current?.(), 15_000);
    return () => window.clearInterval(timer);
  }, [matchId, status]);

  return status;
}
