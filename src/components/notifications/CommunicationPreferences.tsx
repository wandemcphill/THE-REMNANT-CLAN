"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
} from "@/lib/notifications/sound";

const CATEGORIES = [
  {
    id: "competition_raffle",
    title: "Competition and raffle updates",
    detail:
      "New competitions, voting open and close, round results, raffle open and close, and your own raffle outcome.",
  },
  {
    id: "live_alerts",
    title: "Followed hosts and affiliate LIVE alerts",
    detail:
      "A host or affiliate community you follow goes LIVE, plus upcoming sessions you are eligible for.",
  },
  {
    id: "sponsor_marketing",
    title: "Sponsor offers and advertisements",
    detail:
      "Sponsored competitions, partner offers, and promotional campaigns. This is marketing, separate from the categories above.",
  },
] as const;

const CHANNELS = [
  { id: "in_app", label: "In-app" },
  { id: "email", label: "Email" },
  { id: "push", label: "Push" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "sms", label: "SMS" },
] as const;

type Pref = { category: string; channel: string; opted_in: boolean };

function vapidKey(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function CommunicationPreferences() {
  const [prefs, setPrefs] = useState<Pref[]>([]);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    setSoundEnabled(isNotificationSoundEnabled());
  }, []);

  function changeSoundEnabled(enabled: boolean) {
    setSoundEnabled(enabled);
    setNotificationSoundEnabled(enabled);
    if (enabled) void playNotificationSound(true);
  }

  useEffect(() => {
    const supabase = createClient();
    supabase
      .from("trc_comm_preferences")
      .select("category, channel, opted_in")
      .then(({ data }) => {
        if (data) setPrefs(data as Pref[]);
      });
    supabase
      .from("member_audience_crm")
      .select("phone_e164, phone_verified_at")
      .maybeSingle()
      .then(({ data }) => {
        if (data?.phone_e164) setPhone(String(data.phone_e164));
        setVerifiedAt(data?.phone_verified_at ? String(data.phone_verified_at) : null);
      });
  }, []);

  function isOn(category: string, channel: string) {
    return prefs.some((p) => p.category === category && p.channel === channel && p.opted_in);
  }

  async function toggle(category: string, channel: string, optedIn: boolean) {
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_comm_set_preference", {
        p_category: category,
        p_channel: channel,
        p_opted_in: optedIn,
        p_source: "notifications",
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      setPrefs((prev) => {
        const rest = prev.filter((p) => !(p.category === category && p.channel === channel));
        return [...rest, { category, channel, opted_in: optedIn }];
      });
    } catch (err) {
      setNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not update preference.",
      });
    }
  }

  async function requestOtp() {
    if (!phone.trim()) {
      setNotice({ tone: "error", message: "Enter your phone number in international format (e.g. +234...)." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/communications/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request", phone: phone.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.sent) {
        setVerifiedAt(null);
        setNotice({
          tone: "success",
          message: "Code sent. This number stays unverified until the code is confirmed.",
        });
      } else {
        setNotice({
          tone: "error",
          message: data.error || "The code was not sent.",
        });
      }
    } catch {
      setNotice({ tone: "error", message: "Network error sending verification code." });
    } finally {
      setBusy(false);
    }
  }

  async function enablePush() {
    setBusy(true);
    setNotice(null);
    try {
      const key = process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY;
      if (!key || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        setNotice({ tone: "info", message: "Push is not configured on this browser." });
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setNotice({ tone: "error", message: "Push permission was not granted." });
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey(key),
      });
      const json = subscription.toJSON();
      const response = await fetch("/api/communications/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      const stored = await response.json().catch(() => ({}));
      setNotice(
        response.ok && stored.stored
          ? { tone: "success", message: "Push subscription stored for this browser." }
          : { tone: "error", message: stored.error || "Push subscription was not stored." }
      );
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not register browser push notifications.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function confirmOtp() {
    if (!phone.trim() || !code.trim()) {
      setNotice({ tone: "error", message: "Enter both your phone number and the 6-digit code." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/communications/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", phone: phone.trim(), code: code.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.verified) {
        setVerifiedAt(new Date().toISOString());
        setCode("");
        setNotice({ tone: "success", message: "Phone verified." });
        return;
      }
      setNotice({
        tone: "error",
        message: data.reason || data.error || "The code was not accepted.",
      });
    } catch {
      setNotice({ tone: "error", message: "Network error confirming verification code." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="trc-card mt-8 rounded-3xl p-5 sm:p-6 space-y-4">
      <div>
        <p className="trc-eyebrow">Channels</p>
        <h2 className="mt-1 font-display text-xl font-bold text-zinc-50">Communication preferences</h2>
      </div>
      <p className="text-xs text-zinc-400">
        Nothing here is required to use TRC. Each box is one category on one channel.
        Sponsor marketing does not follow from competition or LIVE consent. Email is TRC's primary external notification channel being configured; delivery starts after the verified sender and email worker are enabled.
      </p>
      <div className="trc-row flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-zinc-100">Notification sound</p>
          <p className="mt-1 text-xs text-zinc-500">
            Play a short chime for new messages, gifts, wins and important inbox updates while TRC is open. Promotional notices stay silent.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => changeSoundEnabled(e.target.checked)}
              className="accent-amber-400"
            />
            {soundEnabled ? "Sound on" : "Muted"}
          </label>
          <button
            type="button"
            onClick={() => void playNotificationSound(true)}
            className="trc-btn-quiet rounded-lg px-3 py-2 text-xs"
          >
            Test sound
          </button>
        </div>
      </div>
      <div className="space-y-2">
        {CATEGORIES.map((category) => (
          <div key={category.id} className="trc-row">
            <p className="text-sm font-semibold text-zinc-100">{category.title}</p>
            <p className="mt-1 text-xs text-zinc-500">{category.detail}</p>
            <div className="mt-2 flex flex-wrap gap-3">
              {CHANNELS.map((channel) => (
                <label key={channel.id} className="inline-flex items-center gap-2 text-xs text-zinc-200">
                  <input
                    type="checkbox"
                    checked={isOn(category.id, channel.id)}
                    onChange={(e) => toggle(category.id, channel.id, e.target.checked)}
                    className="accent-amber-400"
                  />
                  {channel.label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-zinc-400">
        Phone status: {verifiedAt ? `verified ${new Date(verifiedAt).toLocaleString()}` : "not verified"}.
        Saving a number does not mark it verified.
      </p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+234..."
          className="trc-field"
        />
        <button
          type="button"
          disabled={busy}
          onClick={requestOtp}
          className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50"
        >
          Request phone code
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={enablePush}
          className="trc-btn-quiet w-full sm:col-span-2 disabled:opacity-50"
        >
          Store this browser for push
        </button>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="6-digit code"
          className="trc-field"
        />
        <button
          type="button"
          disabled={busy}
          onClick={confirmOtp}
          className="trc-btn-quiet disabled:opacity-50"
        >
          Confirm code
        </button>
      </div>
      {notice ? (
        <StatusBanner tone={notice.tone} message={notice.message} />
      ) : null}
    </section>
  );
}
