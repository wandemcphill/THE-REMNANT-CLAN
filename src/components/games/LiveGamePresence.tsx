"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

type PresenceMeta = { activityIds?: unknown };
type PresenceState = Record<string, PresenceMeta[]>;

type LiveGamePresenceContextValue = {
  counts: Record<string, number>;
  ready: boolean;
  registerActivity: (registrationId: string, activityId: string | null) => void;
};

const LiveGamePresenceContext = createContext<LiveGamePresenceContextValue>({
  counts: {},
  ready: false,
  registerActivity: () => {},
});

const LIVE_PRESENCE_CHANNEL = "trc:live-game-activity:v1";

function createAnonymousPresenceKey(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // The fallback is only a connection key; it is never used as account identity.
  }
  return `trc-tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function countPresenceActivities(channel: RealtimeChannel): Record<string, number> {
  const state = channel.presenceState() as unknown as PresenceState;
  const counts: Record<string, number> = {};

  for (const metaList of Object.values(state)) {
    const activitiesForConnection = new Set<string>();
    for (const meta of metaList ?? []) {
      if (!Array.isArray(meta.activityIds)) continue;
      for (const activityId of meta.activityIds) {
        if (typeof activityId === "string" && activityId.length > 0) {
          activitiesForConnection.add(activityId);
        }
      }
    }
    for (const activityId of activitiesForConnection) {
      counts[activityId] = (counts[activityId] ?? 0) + 1;
    }
  }

  return counts;
}

export function LiveGamePresenceProvider({ children }: { children: React.ReactNode }) {
  const [registrations, setRegistrations] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);
  const visibleRef = useRef(true);
  const activityIdsRef = useRef<string[]>([]);

  const activeActivityIds = useMemo(
    () => Array.from(new Set(Object.values(registrations))),
    [registrations],
  );

  const registerActivity = useCallback((registrationId: string, activityId: string | null) => {
    setRegistrations((current) => {
      if (activityId) {
        if (current[registrationId] === activityId) return current;
        return { ...current, [registrationId]: activityId };
      }
      if (!(registrationId in current)) return current;
      const next = { ...current };
      delete next[registrationId];
      return next;
    });
  }, []);

  const syncTrackedPresence = useCallback(() => {
    const channel = channelRef.current;
    if (!channel || !subscribedRef.current) return;

    if (!visibleRef.current || activityIdsRef.current.length === 0) {
      void channel.untrack().catch(() => {});
      return;
    }

    // Only public activity slugs are shared. No account or profile data is sent.
    void channel.track({ activityIds: activityIdsRef.current }).catch(() => {});
  }, []);

  useEffect(() => {
    activityIdsRef.current = activeActivityIds;
    syncTrackedPresence();
  }, [activeActivityIds, syncTrackedPresence]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(LIVE_PRESENCE_CHANNEL, {
      config: { presence: { key: createAnonymousPresenceKey() } },
    });
    channelRef.current = channel;

    const refreshCounts = () => setCounts(countPresenceActivities(channel));
    channel
      .on("presence", { event: "sync" }, () => {
        setReady(true);
        refreshCounts();
      })
      .on("presence", { event: "join" }, refreshCounts)
      .on("presence", { event: "leave" }, refreshCounts)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          subscribedRef.current = true;
          syncTrackedPresence();
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          subscribedRef.current = false;
          setReady(false);
          setCounts({});
        }
      });

    return () => {
      subscribedRef.current = false;
      if (channelRef.current === channel) channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [syncTrackedPresence]);

  useEffect(() => {
    const updateVisibility = () => {
      visibleRef.current = !document.hidden;
      syncTrackedPresence();
    };
    visibleRef.current = !document.hidden;
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, [syncTrackedPresence]);

  const value = useMemo(
    () => ({ counts, ready, registerActivity }),
    [counts, ready, registerActivity],
  );

  return (
    <LiveGamePresenceContext.Provider value={value}>
      {children}
    </LiveGamePresenceContext.Provider>
  );
}

export function useLiveGamePresence(
  activityId: string | null | undefined,
  enabled = true,
): void {
  const registrationId = useId();
  const { registerActivity } = useContext(LiveGamePresenceContext);
  const registeredActivity = enabled && activityId ? activityId : null;

  useEffect(() => {
    registerActivity(registrationId, registeredActivity);
    return () => registerActivity(registrationId, null);
  }, [registerActivity, registrationId, registeredActivity]);
}

export function LivePlayersBadge({
  activityId,
  compact = false,
}: {
  activityId: string;
  compact?: boolean;
}) {
  const { counts, ready } = useContext(LiveGamePresenceContext);
  const count = counts[activityId] ?? 0;
  const label = !ready
    ? compact ? "Checking…" : "Checking live players…"
    : compact
      ? `${count} playing`
      : `${count} ${count === 1 ? "player" : "players"} playing now`;
  const accessibleLabel = ready
    ? `${count} ${count === 1 ? "player" : "players"} currently playing`
    : "Checking current players";

  return (
    <span
      title={accessibleLabel}
      aria-label={accessibleLabel}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-black/25 px-2 py-1 text-[10px] font-bold text-[#C9D6EE]"
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${ready && count > 0 ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" : "bg-slate-500"}`}
      />
      {label}
    </span>
  );
}
