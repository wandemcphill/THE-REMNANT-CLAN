"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Users, Heart, Megaphone, Search } from "lucide-react";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import { LiveAlertBell } from "@/components/live/LiveAlertBell";
import { formatTikTokCompact, type MumcyTikTokStats } from "@/lib/tiktok-stats";
import { createClient } from "@/lib/supabase/client";

interface TopAdvertiserBarProps {
  registeredCount: number;
  communityReach: number;
  helpedCount: number;
  isLiveNow: boolean;
  tiktokStats: MumcyTikTokStats;
  currentUserId?: string | null;
  onOpenSearch?: () => void;
}

export function TopAdvertiserBar({
  registeredCount: initialRegisteredCount,
  isLiveNow,
  tiktokStats,
  currentUserId = null,
  onOpenSearch,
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
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 h-11">
        {/* Left: Unified Single-Line Live Pulse Strip */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
          <div
            className={`inline-flex shrink-0 items-center gap-3 rounded-full border px-3 py-1 text-[11px] transition-all duration-500 ${
              pulseCount
                ? "border-emerald-400 bg-emerald-500/20"
                : "border-white/15 bg-white/[0.04]"
            }`}
          >
            <span
              className="inline-flex items-center gap-1.5"
              title="Realtime Count of Accounts Registered on The Remnant Clan"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-extrabold text-amber-200 tabular-nums">
                {liveRegistered.toLocaleString()}
              </span>
              <span className="text-zinc-300">Accounts</span>
            </span>

            <span className="h-3 w-px bg-white/15" />

            <a
              href={tiktokStats.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-amber-200 transition"
              title={`${tiktokStats.followerCount.toLocaleString()} TikTok Followers on ${tiktokStats.handle}`}
            >
              <Users className="h-3 w-3 text-emerald-400" />
              <span className="font-extrabold text-white tabular-nums">
                {formatTikTokCompact(tiktokStats.followerCount)}
              </span>
              <span className="text-zinc-400 hidden sm:inline">Followers</span>
            </a>

            <span className="h-3 w-px bg-white/15" />

            <a
              href={tiktokStats.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-rose-200 transition"
              title={`${tiktokStats.heartCount.toLocaleString()} Total Likes on ${tiktokStats.handle}`}
            >
              <Heart className="h-3 w-3 text-rose-400 fill-rose-500/30" />
              <span className="font-extrabold text-white tabular-nums">
                {formatTikTokCompact(tiktokStats.heartCount)}
              </span>
              <span className="text-zinc-400 hidden sm:inline">Likes</span>
            </a>

            {isLiveNow && (
              <>
                <span className="h-3 w-px bg-white/15" />
                <Link
                  href="/live"
                  className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-300 hover:text-rose-200"
                >
                  <span className="relative h-1.5 w-1.5 rounded-full bg-rose-500 live-dot-ring" />
                  <span>LIVE</span>
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Right: Quick Search (Desktop), Bell, Theme, Install & Sponsor CTA */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {onOpenSearch && (
            <button
              type="button"
              onClick={onOpenSearch}
              className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-amber-400/50 hover:text-amber-200 transition cursor-pointer"
              title="Quick Jump & Search (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-amber-300" />
              <span>Jump</span>
              <kbd className="rounded bg-black/40 px-1.5 py-0.2 text-[9px] font-mono text-zinc-400">
                ⌘K
              </kbd>
            </button>
          )}

          <LiveAlertBell initialBellCount={3} currentUserId={currentUserId} />
          <ThemeSwitcher compact />
          <div className="hidden xl:block">
            <InstallAppTrigger compact />
          </div>
          <Link
            href="/advertise"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20 transition"
          >
            <Megaphone className="h-3 w-3 text-amber-300" />
            <span>Advertise</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
