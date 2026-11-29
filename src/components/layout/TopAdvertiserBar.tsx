"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Users, TrendingUp, HeartHandshake, Megaphone, Coins } from "lucide-react";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import { createClient } from "@/lib/supabase/client";

interface TopAdvertiserBarProps {
  registeredCount: number;
  communityReach: number;
  helpedCount: number;
  isLiveNow: boolean;
}

export function TopAdvertiserBar({
  registeredCount: initialRegisteredCount,
  communityReach,
  helpedCount,
  isLiveNow,
}: TopAdvertiserBarProps) {
  const [liveRegistered, setLiveRegistered] = useState(initialRegisteredCount);
  const [pulseCount, setPulseCount] = useState(false);

  useEffect(() => {
    setLiveRegistered(initialRegisteredCount);
  }, [initialRegisteredCount]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-live-account-counter")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "profiles" },
        () => {
          setLiveRegistered((prev) => prev + 1);
          setPulseCount(true);
          setTimeout(() => setPulseCount(false), 2200);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <div className="sticky top-0 z-40 border-b border-amber-400/20 bg-[#050508]/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 sm:px-6 py-2">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-[11px] sm:text-xs">
          <div
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 transition-all duration-500 ${
              pulseCount
                ? "border-emerald-400 bg-emerald-500/25 scale-105"
                : "border-amber-400/35 bg-amber-400/10"
            }`}
            title="Realtime Count of Accounts Registered on The Remnant Clan"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <Users className="h-3.5 w-3.5 text-amber-300" />
            <span className="font-extrabold text-amber-200 tabular-nums">
              {liveRegistered.toLocaleString()}
            </span>
            <span className="text-zinc-300 font-medium">Accounts Registered</span>
          </div>

          <div className="hidden md:inline-flex items-center gap-1.5 text-zinc-300">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-bold text-white tabular-nums">
              {(communityReach + liveRegistered).toLocaleString()}+
            </span>
            <span className="text-zinc-400">Active Market Reach</span>
          </div>

          <Link
            href="/coins"
            className="hidden xl:inline-flex items-center gap-1.5 text-amber-200 hover:text-amber-300 font-semibold transition"
          >
            <Coins className="h-3.5 w-3.5 text-amber-400" />
            <span>Buy/Sell TikTok Coins</span>
          </Link>

          <Link
            href="/help"
            className="hidden lg:inline-flex items-center gap-1.5 text-zinc-300 hover:text-amber-300 transition"
          >
            <HeartHandshake className="h-3.5 w-3.5 text-rose-400" />
            <span className="font-bold text-white tabular-nums">{helpedCount}</span>
            <span className="text-zinc-400">Help List Active/Helped</span>
          </Link>

          {isLiveNow && (
            <Link
              href="/live"
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-600/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300 hover:bg-rose-600/30"
            >
              <span className="relative h-2 w-2 rounded-full bg-rose-500 live-dot-ring" />
              LIVE NOW
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2">
          <ThemeSwitcher compact />
          <InstallAppTrigger compact />
          <Link
            href="/advertise"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold text-zinc-100 hover:border-amber-400/50 hover:text-amber-200 transition"
          >
            <Megaphone className="h-3.5 w-3.5 text-amber-300" />
            <span>Advertise on TRC</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
