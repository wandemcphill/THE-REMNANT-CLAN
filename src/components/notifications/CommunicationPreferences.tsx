"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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
  { id: "push", label: "Push" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "sms", label: "SMS" },
  { id: "email", label: "Email" },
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
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_comm_set_preference", {
      p_category: category,
      p_channel: channel,
      p_opted_in: optedIn,
      p_source: "notifications",
    });
    if (error) {
      setMsg(error.message);
      return;
    }
    setPrefs((prev) => {
      const rest = prev.filter((p) => !(p.category === category && p.channel === channel));
      return [...rest, { category, channel, opted_in: optedIn }];
    });
  }

  async function requestOtp() {
    setBusy(true);
    setMsg(null);
    const response = await fetch("/api/communications/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request", phone }),
    });
    const data = await response.json().catch(() => ({}));
    setBusy(false);
    setVerifiedAt(null);
    setMsg(
      data.sent
        ? "Code sent. This number stays unverified until the code is confirmed."
        : data.error || "The code was not sent."
    );
  }

  async function enablePush() {
    setBusy(true);
    setMsg(null);
    const key = process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY;
    if (!key || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setBusy(false);
      setMsg("Push is not configured on this browser.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setBusy(false);
      setMsg("Push permission was not granted.");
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
    setBusy(false);
    setMsg(stored.stored ? "Push subscription stored." : "Push subscription was not stored.");
  }

  async function confirmOtp() {
    setBusy(true);
    setMsg(null);
    const response = await fetch("/api/communications/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm", phone, code }),
    });
    const data = await response.json().catch(() => ({}));
    setBusy(false);
    if (data.verified) {
      setVerifiedAt(new Date().toISOString());
      setMsg("Phone verified.");
      return;
    }
    setMsg(data.reason || data.error || "The code was not accepted.");
  }

  return (
    <section className="mt-8 rounded-2xl border border-zinc-800 p-4">
      <h2 className="font-serif text-xl text-zinc-50">Communication preferences</h2>
      <p className="mt-1 text-xs text-zinc-400">
        Nothing here is required to use TRC. Each box is one category on one channel.
        Sponsor marketing does not follow from competition or LIVE consent.
      </p>
      <div className="mt-4 space-y-4">
        {CATEGORIES.map((category) => (
          <div key={category.id} className="rounded-xl border border-zinc-800 p-3">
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
      <p className="mt-4 text-xs text-zinc-400">
        Phone status: {verifiedAt ? `verified ${new Date(verifiedAt).toLocaleString()}` : "not verified"}.
        Saving a number does not mark it verified.
      </p>
      <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+234..."
          className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white"
        />
        <button
          type="button"
          disabled={busy}
          onClick={requestOtp}
          className="rounded-xl border border-amber-400/40 px-3 py-2 text-xs text-amber-200"
        >
          Request phone code
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={enablePush}
          className="rounded-xl border border-zinc-600 px-3 py-2 text-xs text-zinc-200 sm:col-span-2"
        >
          Store this browser for push
        </button>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="6-digit code"
          className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white"
        />
        <button
          type="button"
          disabled={busy}
          onClick={confirmOtp}
          className="rounded-xl border border-zinc-600 px-3 py-2 text-xs text-zinc-200"
        >
          Confirm code
        </button>
      </div>
      {msg ? <p className="mt-2 text-xs text-zinc-300">{msg}</p> : null}
    </section>
  );
}
