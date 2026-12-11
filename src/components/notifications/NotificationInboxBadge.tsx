"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Inbox } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/**
 * Live Realtime badge for unread `trc_notifications` rows in the signed-in user's inbox.
 */
export function NotificationInboxBadge({ userId }: { userId: string | null }) {
  const [unread, setUnread] = useState(0);

  const refreshUnread = useCallback(async () => {
    if (!userId) {
      setUnread(0);
      return;
    }
    const supabase = createClient();
    const { count } = await supabase
      .from("trc_notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_user_id", userId)
      .is("read_at", null);
    if (typeof count === "number") setUnread(count);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void refreshUnread();

    const onSync = () => void refreshUnread();
    window.addEventListener("trc:notifications-sync", onSync);

    const supabase = createClient();
    const channel = supabase
      .channel(`trc-inbox-badge-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "trc_notifications",
          filter: `recipient_user_id=eq.${userId}`,
        },
        () => {
          void refreshUnread();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener("trc:notifications-sync", onSync);
      supabase.removeChannel(channel);
    };
  }, [userId, refreshUnread]);

  if (!userId) return null;

  return (
    <Link
      href="/notifications"
      aria-label={
        unread > 0
          ? `Notifications inbox (${unread} unread)`
          : "Notifications inbox"
      }
      title="Notifications inbox"
      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink)] hover:border-[var(--trc-blue)] transition"
    >
      <Inbox className="h-4 w-4" />
      {unread > 0 && (
        <span className="absolute -top-1 -right-1 inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-[var(--trc-flame)] px-1 text-[10px] font-black text-white tabular-nums">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
