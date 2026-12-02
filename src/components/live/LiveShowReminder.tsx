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
    <section className="trc-card rounded-3xl p-5 sm:p-6" data-live-reminder="shows">
      <p className="text-sm font-semibold text-amber-200">Live reminder</p>
      <h2 className="mt-1 text-xl font-extrabold text-white">
        2:00 PM and 8:00 PM WAT
      </h2>
      <p className="mt-2 text-sm text-zinc-300">
        Mumcy Imisi goes live at those two hours, West Africa Time. Opt in if you want a nudge.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setChannel("push")}
          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
            channel === "push" ? "bg-amber-400 text-black" : "border border-white/15 text-zinc-200"
          }`}
        >
          <Bell className="h-4 w-4" /> Push
        </button>
        <button
          type="button"
          onClick={() => setChannel("whatsapp")}
          className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
            channel === "whatsapp" ? "bg-amber-400 text-black" : "border border-white/15 text-zinc-200"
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
          className="mt-3 w-full max-w-xs rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-sm text-white"
        />
      )}
      <button
        type="button"
        onClick={() => void optIn()}
        className="mt-4 trc-gold-btn rounded-xl px-4 py-2.5 text-sm"
      >
        {saved ? "Update reminder" : "Remind me"}
      </button>
      {note && <p className="mt-3 text-sm text-emerald-200">{note}</p>}
      {saved && !note && (
        <p className="mt-3 text-sm text-zinc-300">
          Reminder saved for {saved.channel === "push" ? "push" : "WhatsApp"}.
        </p>
      )}
    </section>
  );
}
