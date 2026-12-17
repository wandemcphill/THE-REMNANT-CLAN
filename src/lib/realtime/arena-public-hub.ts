import { createClient } from "@/lib/supabase/client";

/**
 * One Realtime channel per `arena:<id>:public` topic, shared by every component on the page.
 *
 * supabase-js returns the same channel object for the same topic, and a channel can only be
 * subscribed once. Without a shared owner the second component that called `.subscribe()` threw
 * ("tried to subscribe multiple times") and the first component's cleanup tore the channel down
 * for everybody. The hub reference-counts subscribers: the channel is created for the first
 * listener and removed after the last one leaves.
 */

export type HubListener = (payload: unknown) => void;
export type HubStatusListener = (status: string) => void;

interface HubEntry {
  refs: number;
  status: string;
  listeners: Map<string, Set<HubListener>>;
  statusListeners: Set<HubStatusListener>;
  teardown: () => void;
}

const hubs = new Map<string, HubEntry>();

function openHub(topic: string): HubEntry {
  const entry: HubEntry = {
    refs: 0,
    status: "CONNECTING",
    listeners: new Map(),
    statusListeners: new Set(),
    teardown: () => undefined,
  };
  try {
    const supabase = createClient();
    const channel = supabase
      .channel(topic)
      .on("broadcast", { event: "*" }, (message: { event?: string; payload?: unknown }) => {
        const set = message?.event ? entry.listeners.get(message.event) : undefined;
        if (!set) return;
        for (const fn of Array.from(set)) {
          try {
            fn(message.payload);
          } catch {
            // One misbehaving listener must not starve the others.
          }
        }
      })
      .subscribe((status: string) => {
        entry.status = status;
        for (const fn of Array.from(entry.statusListeners)) fn(status);
      });
    entry.teardown = () => {
      void supabase.removeChannel(channel);
    };
  } catch {
    entry.status = "CHANNEL_ERROR";
  }
  return entry;
}

/** Subscribes to one broadcast event on `arena:<matchId>:public`. Returns the unsubscribe function. */
export function subscribeArenaPublic(
  matchId: string,
  event: string,
  listener: HubListener,
  onStatus?: HubStatusListener,
): () => void {
  const topic = `arena:${matchId}:public`;
  let entry = hubs.get(topic);
  if (!entry) {
    entry = openHub(topic);
    hubs.set(topic, entry);
  }
  entry.refs += 1;
  let set = entry.listeners.get(event);
  if (!set) {
    set = new Set();
    entry.listeners.set(event, set);
  }
  set.add(listener);
  if (onStatus) {
    entry.statusListeners.add(onStatus);
    // Late joiners learn the current state immediately.
    if (entry.status !== "CONNECTING") queueMicrotask(() => onStatus(entry!.status));
  }

  let released = false;
  const owner = entry;
  return () => {
    if (released) return;
    released = true;
    owner.listeners.get(event)?.delete(listener);
    if (onStatus) owner.statusListeners.delete(onStatus);
    owner.refs -= 1;
    if (owner.refs <= 0) {
      owner.teardown();
      if (hubs.get(topic) === owner) hubs.delete(topic);
    }
  };
}

/** Test helper: number of live hub channels. */
export function __activeArenaHubCount(): number {
  return hubs.size;
}
