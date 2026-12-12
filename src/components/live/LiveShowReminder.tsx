"use client";

import { useEffect, useState } from "react";
import { Bell, MessageCircle } from "lucide-react";

const STORAGE_KEY = "trc-live-reminder";

type Channel = "push" | "whatsapp";

interface SavedReminder {
  channel: Channel;
  phone: string;
}

export function LiveShowReminder() {
  const [channel, setChannel] = useState<Channel>("push");
  const [phone, setPhone] = useState("");
  const [saved, setSaved] = useState<SavedReminder | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as SavedReminder;
      if (parsed.channel === "push" || parsed.channel === "whatsapp") {
        setSaved(parsed);
        setChannel(parsed.channel);
        setPhone(parsed.phone || "");
      }
    } catch {
      // Ignore a bad local value.
    }
  }, []);

  async function optIn() {
    if (channel === "whatsapp" && phone.trim().length < 7) {
      setNote("Add the WhatsApp number that should get the reminder.");
      return;
    }
    if (channel === "push" && typeof Notification !== "undefined") {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setNote("Push stays off until this browser allows notifications.");
        return;
      }
    }
    const next: SavedReminder = {
      channel,
      phone: channel === "whatsapp" ? phone.trim() : "",
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSaved(next);
    setNote(
      channel === "push"
        ? "Push reminder is on for 2:00 PM and 8:00 PM WAT."
        : "WhatsApp reminder is on for 2:00 PM and 8:00 PM WAT."
    );
  }

  return (
    <section
      className="trc-sheet rounded-2xl p-5 sm:p-6 flex flex-col justify-start gap-4"
      data-live-reminder="shows"
    >
      <div>
        <p className="trc-eyebrow">Live reminder</p>
        <h2 className="trc-editorial-title mt-1 font-display text-xl font-bold text-[var(--trc-ink)]">
          2:00 PM and 8:00 PM WAT
        </h2>
        <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">
          Mumcy Imisi goes live at those two hours, West Africa Time. Opt in if you want a nudge.
        </p>
        <div className="trc-chip-row mt-4" role="group" aria-label="Reminder channel">
          <button
            type="button"
            onClick={() => setChannel("push")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold cursor-pointer ${
              channel === "push"
                ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                : "trc-btn-quiet"
            }`}
          >
            <Bell className="h-4 w-4" /> Push
          </button>
          <button
            type="button"
            onClick={() => setChannel("whatsapp")}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-bold cursor-pointer ${
              channel === "whatsapp"
                ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                : "trc-btn-quiet"
            }`}
          >
            <MessageCircle className="h-4 w-4" /> WhatsApp
          </button>
        </div>
        {channel === "whatsapp" && (
          <input
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="WhatsApp number"
            className="trc-field mt-3 max-w-xs"
          />
        )}
      </div>

      <div className="mt-4">
        <button
          type="button"
          onClick={() => void optIn()}
          className="trc-btn-primary rounded-xl px-4 py-2.5 text-sm cursor-pointer"
        >
          {saved ? "Update reminder" : "Remind me"}
        </button>
        {note && (
          <p className="mt-3 text-sm font-semibold text-[var(--trc-mint)]">
            {note}
          </p>
        )}
        {saved && !note && (
          <p className="mt-3 text-sm text-[var(--trc-ink-muted)]">
            Reminder saved for {saved.channel === "push" ? "push" : "WhatsApp"}.
          </p>
        )}
      </div>
    </section>
  );
}
