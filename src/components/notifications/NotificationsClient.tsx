"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import type { TrcNotification } from "@/types/database";
import { CommunicationPreferences } from "@/components/notifications/CommunicationPreferences";
import { notificationHref } from "@/lib/notifications/href";

export function NotificationsClient({
  initialItems,
}: {
  initialItems: TrcNotification[];
}) {
  const [items, setItems] = useState(initialItems);
  const [busyAll, setBusyAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unreadIds = items.filter((n) => !n.read_at).map((n) => n.id);

  async function markRead(id: string) {
    setErrorMsg(null);
    const readAt = new Date().toISOString();
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read_at: readAt } : n))
    );
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("trc_notifications")
        .update({ read_at: readAt })
        .eq("id", id);
      if (error) throw error;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("trc:notifications-sync"));
      }
    } catch (err) {
      setItems((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: null } : n))
      );
      setErrorMsg(
        err instanceof Error ? err.message : "Could not mark notification as read."
      );
    }
  }

  async function markAllRead() {
    if (unreadIds.length === 0 || busyAll) return;
    setBusyAll(true);
    setErrorMsg(null);
    const snapshot = items;
    const readAt = new Date().toISOString();
    setItems((prev) => prev.map((n) => (n.read_at ? n : { ...n, read_at: readAt })));
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("trc_notifications")
        .update({ read_at: readAt })
        .in("id", unreadIds);
      if (error) throw error;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("trc:notifications-sync"));
      }
    } catch (err) {
      setItems(snapshot);
      setErrorMsg(
        err instanceof Error ? err.message : "Could not mark all notifications as read."
      );
    } finally {
      setBusyAll(false);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          eyebrow="Inbox"
          title="Notifications"
          description="Gifts, votes, follows, features and campaign rewards. Retries never duplicate thanks to idempotency keys."
        />
        {unreadIds.length > 0 ? (
          <button
            type="button"
            disabled={busyAll}
            onClick={markAllRead}
            className="trc-btn-quiet cursor-pointer disabled:opacity-60"
          >
            {busyAll ? "Marking..." : `Mark all read (${unreadIds.length})`}
          </button>
        ) : null}
      </div>

      {errorMsg ? <StatusBanner tone="error" message={errorMsg} /> : null}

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
                    <Link
                      href={href}
                      onClick={() => {
                        if (!n.read_at) void markRead(n.id);
                      }}
                      className="mt-1.5 inline-block text-xs font-semibold text-amber-300 underline-offset-2 hover:underline"
                    >
                      Open
                    </Link>
                  ) : null}
                </div>
                {!n.read_at ? (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="trc-btn-quiet shrink-0 px-3 text-xs cursor-pointer"
                  >
                    Mark read
                  </button>
                ) : (
                  <span className="shrink-0 pt-1 text-[10px] uppercase tracking-wide text-zinc-500">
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
