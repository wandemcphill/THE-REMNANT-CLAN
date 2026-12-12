"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellRing, Check, ExternalLink, Radio, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { LiveAlert } from "@/types/database";

const BELL_STORAGE_KEY = "trc_live_bell_enabled";
const BELL_DEVICE_KEY = "trc_live_bell_device_id";

function getOrCreateDeviceKey(): string {
  try {
    const existing = localStorage.getItem(BELL_DEVICE_KEY);
    if (existing && existing.length >= 8) return existing;
    const created = `trc-dev-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
    localStorage.setItem(BELL_DEVICE_KEY, created);
    return created;
  } catch {
    return `trc-ephemeral-${Date.now()}`;
  }
}

export async function triggerBrowserLiveNotification(
  title: string,
  body: string,
  url: string
) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        reg.active.postMessage({
          type: "SHOW_TRC_LIVE_NOTIFICATION",
          title,
          body,
          url,
        });
        return;
      }
    }
    new Notification(title, {
      body,
      icon: "/icons/icon-192.png",
    });
  } catch {
    // Ignore restricted browser notification errors
  }
}

export function LiveAlertBell({
  initialBellCount = 0,
  currentUserId = null,
}: {
  initialBellCount?: number;
  currentUserId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [bellCount, setBellCount] = useState(initialBellCount);
  const [notify2pm, setNotify2pm] = useState(true);
  const [notify8pm, setNotify8pm] = useState(true);
  const [notifyGiveaways, setNotifyGiveaways] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [incomingAlert, setIncomingAlert] = useState<LiveAlert | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(BELL_STORAGE_KEY) === "1");
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    if (open) {
      document.addEventListener("mousedown", handleOutside);
      window.addEventListener("keydown", handleKey);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  // Listen in realtime to LIVE NOW alert blasts from Mumcy Imisi / Staff
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-live-alert-broadcast")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_alerts" },
        (payload) => {
          const alertRow = payload.new as LiveAlert;
          setIncomingAlert(alertRow);
          try {
            if (localStorage.getItem(BELL_STORAGE_KEY) === "1") {
              triggerBrowserLiveNotification(
                `🔴 ${alertRow.headline}`,
                alertRow.body,
                alertRow.target_url
              );
            }
          } catch {
            // Ignore
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Realtime Coin Marketplace Trader Phone Ping Listener
  useEffect(() => {
    if (!currentUserId) return;
    const supabase = createClient();
    const tradeChannel = supabase
      .channel(`trc-trader-pings-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "coin_trade_pings",
          filter: `trader_id=eq.${currentUserId}`,
        },
        (payload) => {
          const ping = payload.new as {
            id: string;
            initiator_username: string;
            coins_requested: number;
            created_at: string;
          };
          const headline = `💰 Coin Trade Request from @${ping.initiator_username}!`;
          const body = `@${ping.initiator_username} wants to trade ~${Number(
            ping.coins_requested || 1000
          ).toLocaleString()} TikTok coins with you right now. Check your WhatsApp or Coin Desk!`;
          setIncomingAlert({
            id: ping.id,
            sent_by: null,
            show_slot: "live_now",
            headline,
            body,
            target_url: "/marketplace/buy",
            created_at: ping.created_at,
          });
          triggerBrowserLiveNotification(headline, body, "/marketplace/buy");
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(tradeChannel);
    };
  }, [currentUserId]);

  const handleEnableBell = useCallback(async () => {
    setStatusMsg(null);
    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "default") {
        await Notification.requestPermission().catch(() => {});
      }
    }

    const deviceKey = getOrCreateDeviceKey();
    const supabase = createClient();
    const { data, error } = await supabase.rpc("subscribe_live_bell", {
      p_device_key: deviceKey,
      p_notify_2pm: notify2pm,
      p_notify_8pm: notify8pm,
      p_notify_giveaways: notifyGiveaways,
    });

    if (error) {
      setStatusMsg(error.message);
      return;
    }

    try {
      localStorage.setItem(BELL_STORAGE_KEY, "1");
    } catch {
      // Ignore
    }
    setEnabled(true);
    if (typeof data?.total_bell_subscribers === "number") {
      setBellCount(data.total_bell_subscribers);
    }
    setStatusMsg("2PM & 8PM LIVE Show Bell activated!");
    triggerBrowserLiveNotification(
      "TRC Show Bell Active!",
      "You'll be alerted immediately when Mumcy Imisi goes LIVE at 2PM & 8PM!",
      "https://www.tiktok.com/@mumcyimisiioluwa/live"
    );
  }, [notify2pm, notify8pm, notifyGiveaways]);

  return (
    <>
      <div ref={wrapperRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={enabled ? "LIVE Bell Active" : "LIVE Show Alerts"}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition cursor-pointer ${
            enabled
              ? "border-[var(--trc-mint)]/40 bg-[var(--trc-mint-soft)] text-[var(--trc-mint)]"
              : "border-transparent text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
          }`}
          title="Get instant push alerts when Mumcy Imisi goes LIVE at 2PM & 8PM"
        >
          {enabled ? (
            <BellRing className="h-4 w-4 text-[var(--trc-mint)]" />
          ) : (
            <Bell className="h-4 w-4 text-[var(--trc-flame)]" />
          )}
        </button>

        {open && (
          <div
            data-surface="dark"
            role="dialog"
            aria-label="LIVE Show Bell Preferences"
            className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-[#121417] p-4 shadow-2xl z-50 space-y-3 text-white"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-black text-white flex items-center gap-1.5">
                  <BellRing className="h-4 w-4 text-amber-300" /> 2PM &amp; 8PM LIVE Show Bell
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Never miss @mumcyimisiioluwa Box Battles or Flash Recharge PIN drops ({bellCount.toLocaleString()} subscribed).
                </p>
              </div>
              <button
                type="button"
                aria-label="Close alert preferences"
                onClick={() => setOpen(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 text-xs text-zinc-200">
              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 cursor-pointer">
                <span>Afternoon LIVE (2:00 PM)</span>
                <input
                  type="checkbox"
                  checked={notify2pm}
                  onChange={(e) => setNotify2pm(e.target.checked)}
                  className="accent-amber-400"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 cursor-pointer">
                <span>Prime-Time Arena (8:00 PM)</span>
                <input
                  type="checkbox"
                  checked={notify8pm}
                  onChange={(e) => setNotify8pm(e.target.checked)}
                  className="accent-amber-400"
                />
              </label>
              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 cursor-pointer">
                <span>Flash Giveaways &amp; Recharge PINs</span>
                <input
                  type="checkbox"
                  checked={notifyGiveaways}
                  onChange={(e) => setNotifyGiveaways(e.target.checked)}
                  className="accent-amber-400"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={handleEnableBell}
              className="w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs cursor-pointer"
            >
              {enabled ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Update Bell Preferences</span>
                </>
              ) : (
                <>
                  <BellRing className="h-4 w-4" />
                  <span>Enable Instant LIVE Alerts</span>
                </>
              )}
            </button>

            {statusMsg && (
              <p className="text-[11px] font-semibold text-emerald-300 text-center">
                {statusMsg}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Realtime Incoming LIVE Blast Toast */}
      {incomingAlert && (
        <div
          data-surface="dark"
          role="alert"
          className="fixed bottom-24 lg:bottom-6 right-4 z-50 max-w-[min(24rem,calc(100vw-2rem))] rounded-2xl border-2 border-rose-500 bg-[#0d090e]/95 p-4 shadow-2xl backdrop-blur-xl text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-rose-300">
              <Radio className="h-4 w-4 text-rose-500 animate-pulse" />
              <span>LIVE NOW ALERT</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss alert"
              onClick={() => setIncomingAlert(null)}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <h4 className="mt-1.5 text-sm font-black text-white">
            {incomingAlert.headline}
          </h4>
          <p className="mt-1 text-xs text-zinc-300">{incomingAlert.body}</p>
          <a
            href={incomingAlert.target_url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs"
          >
            <span>Join TikTok LIVE Room Now</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}
    </>
  );
}
