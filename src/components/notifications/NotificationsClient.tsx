"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { TrcNotification } from "@/types/database";
import { CommunicationPreferences } from "@/components/notifications/CommunicationPreferences";

function notificationHref(item: TrcNotification): string | null {
  const url = item.payload?.url;
  if (typeof url === "string" && (url.startsWith("/") || url.startsWith("https://"))) return url;
  if (item.context_type === "raffle_draw") return "/raffle";
  if (item.context_type === "box_event") return "/battles";
  if (item.context_type === "campaign") return "/campaigns";
  if (item.context_type === "affiliate") return "/affiliates";
  if (item.context_type === "host") return "/live";
  return null;
}

export function NotificationsClient({
  initialItems,
}: {
  initialItems: TrcNotification[];
}) {
  const [items, setItems] = useState(initialItems);

  async function markRead(id: string) {
    const supabase = createClient();
    const readAt = new Date().toISOString();
    await supabase.from("trc_notifications").update({ read_at: readAt }).eq("id", id);
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read_at: readAt } : n))
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="font-serif text-3xl text-zinc-50">Notifications</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Gifts, votes, follows, features and campaign rewards. Retries never duplicate
        thanks to idempotency keys.
      </p>
      <ul className="mt-6 divide-y divide-zinc-800 border-t border-zinc-800">
        {items.length === 0 ? (
          <li className="py-6 text-sm text-zinc-500">No notifications yet.</li>
        ) : (
          items.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-3 py-4">
              <div>
                <p className="text-sm font-semibold text-zinc-100">{n.title}</p>
                {n.body ? <p className="mt-1 text-xs text-zinc-400">{n.body}</p> : null}
                <p className="mt-1 text-[10px] uppercase tracking-wide text-zinc-500">
                  {n.kind} · {new Date(n.created_at).toLocaleString()}
                </p>
                {notificationHref(n) ? (
                  <a href={notificationHref(n) || "/notifications"} className="mt-1 inline-block text-xs text-amber-300 underline">
                    Open
                  </a>
                ) : null}
              </div>
              {!n.read_at ? (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="shrink-0 text-xs text-amber-300 underline"
                >
                  Mark read
                </button>
              ) : (
                <span className="shrink-0 text-[10px] text-zinc-600">Read</span>
              )}
            </li>
          ))
        )}
      </ul>
      <CommunicationPreferences />
    </div>
  );
}
