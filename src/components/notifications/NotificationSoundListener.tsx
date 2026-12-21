"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  playNotificationSound,
  shouldSoundNotification,
  unlockNotificationSound,
} from "@/lib/notifications/sound";

/** Plays a brief sound for new, non-marketing inbox notifications while TRC is foregrounded. */
export function NotificationSoundListener({ userId }: { userId: string | null }) {
  useEffect(() => {
    if (!userId) return;

    const unlock = () => void unlockNotificationSound();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });

    const supabase = createClient();
    const channel = supabase
      .channel(`trc-notification-sounds-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "trc_notifications",
          filter: `recipient_user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as { kind?: string };
          if (
            document.visibilityState === "visible" &&
            shouldSoundNotification(row.kind)
          ) {
            void playNotificationSound();
          }
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return null;
}
