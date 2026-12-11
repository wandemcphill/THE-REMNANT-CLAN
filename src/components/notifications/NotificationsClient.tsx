"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState } from "@/components/ui/StatePrimitives";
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
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description="Gifts, votes, follows, features and campaign rewards. Retries never duplicate thanks to idempotency keys."
      />
      {items.length === 0 ? (
        <EmptyState
          eyebrow="Inbox"
          title="No notifications yet"
          description="Gifts, votes, follows, and campaign rewards will show up here."
          actionLabel="Open dashboard"
          actionHref="/dashboard"
        />
      ) : (
        <ul className="trc-card trc-fade-in rounded-3xl p-3 sm:p-5">
          {items.map((n) => {
            const href = notificationHref(n);
            return (
              <li
                key={n.id}
                className="trc-row flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-100">{n.title}</p>
                  {n.body ? (
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">{n.body}</p>
                  ) : null}
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-zinc-500">
                    {n.kind} · {new Date(n.created_at).toLocaleString()}
                  </p>
                  {href ? (
                    <a
                      href={href}
                      className="mt-1.5 inline-block text-xs font-semibold text-amber-300 underline-offset-2 hover:underline"
                    >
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
                  <span className="shrink-0 pt-1 text-[10px] uppercase tracking-wide text-zinc-600">
                    Read
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <CommunicationPreferences />
    </div>
  );
}
