"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EmptyState, PageHeader } from "@/components/layout/PageChrome";
import type { TrcNotification } from "@/types/database";
import { CommunicationPreferences } from "@/components/notifications/CommunicationPreferences";
import { notificationHref } from "@/lib/notifications/href";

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
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("trc:notifications-sync"));
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Gifts, votes, follows, features and campaign rewards. Retries never duplicate thanks to idempotency keys."
      />
      {items.length === 0 ? (
        <EmptyState title="No notifications yet." detail="Gifts, votes, and campaign rewards will show up here." />
      ) : (
      <ul className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6">
          {items.map((n) => (
            <li key={n.id} className="trc-row flex items-start justify-between gap-3">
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
                  className="trc-btn-quiet shrink-0 px-3 text-xs"
                >
                  Mark read
                </button>
              ) : (
                <span className="shrink-0 text-[10px] text-zinc-600">Read</span>
              )}
            </li>
          ))}
      </ul>
      )}
      <CommunicationPreferences />
    </div>
  );
}
