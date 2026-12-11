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
 * trusted from a Realtime payload. A low-frequency reconciliation poll also releases delayed
 * spectator state and covers missed broadcasts or Realtime partition outages.
 */
export function useArenaRealtime(
  matchId: string | undefined,
  onResync?: () => void,
  enabled = true
): ArenaRealtimeStatus {
  const [status, setStatus] = useState<ArenaRealtimeStatus>("IDLE");
  const resyncRef = useRef(onResync);

  useEffect(() => {
    resyncRef.current = onResync;
  }, [onResync]);

  useEffect(() => {
    if (!matchId || !enabled) {
      setStatus("IDLE");
      return;
    }

    setStatus("CONNECTING");
    let active = true;
    let removeChannel: (() => void) | null = null;

    try {
      const supabase = createClient();
      const channel = supabase
        .channel(`arena:${matchId}:public`)
        .on("broadcast", { event: "arena_state_changed" }, () => {
          if (active) resyncRef.current?.();
        })
        .subscribe((nextStatus) => {
          if (!active) return;
          setStatus(nextStatus as ArenaRealtimeStatus);
          if (nextStatus === "SUBSCRIBED") resyncRef.current?.();
        });
      removeChannel = () => { void supabase.removeChannel(channel); };
    } catch {
      setStatus("CHANNEL_ERROR");
    }

    return () => {
      active = false;
      removeChannel?.();
    };
  }, [matchId, enabled]);

  useEffect(() => {
    if (!matchId || !enabled) return;
    const timer = window.setInterval(() => resyncRef.current?.(), 15_000);
    return () => window.clearInterval(timer);
  }, [matchId, enabled]);

  return status;
}

/**
 * Tracks anonymous or authenticated viewer presence on the public Arena channel
 * (`arena:<matchId>:presence`) to display live audience counts without exposing
 * any user PII or authoritative game state.
 */
export function useArenaPresence(
  matchId: string | undefined,
  viewerKey?: string
): number {
  const [audienceCount, setAudienceCount] = useState(0);

  useEffect(() => {
    if (!matchId) {
      setAudienceCount(0);
      return;
    }

    let active = true;
    let removeChannel: (() => void) | null = null;
    const key = viewerKey || `guest-${Math.random().toString(36).slice(2, 10)}`;

    try {
      const supabase = createClient();
      const channel = supabase.channel(`arena:${matchId}:presence`, {
        config: { presence: { key } },
      });

      const syncCount = () => {
        if (!active) return;
        const state = channel.presenceState();
        setAudienceCount(Object.keys(state).length);
      };

      channel
        .on("presence", { event: "sync" }, syncCount)
        .on("presence", { event: "join" }, syncCount)
        .on("presence", { event: "leave" }, syncCount)
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && active) {
            void channel.track({ joinedAt: Date.now() });
          }
        });

      removeChannel = () => {
        void supabase.removeChannel(channel);
      };
    } catch {
      setAudienceCount(0);
    }

    return () => {
      active = false;
      removeChannel?.();
    };
  }, [matchId, viewerKey]);

  return audienceCount;
}
