"use client";

import Link from "next/link";
import { Users, TrendingUp, HeartHandshake, Megaphone } from "lucide-react";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";

interface TopAdvertiserBarProps {
  registeredCount: number;
  communityReach: number;
  helpedCount: number;
  isLiveNow: boolean;
}

export function TopAdvertiserBar({
  registeredCount,
  communityReach,
  helpedCount,
  isLiveNow,
}: TopAdvertiserBarProps) {
  return (
    <div className="sticky top-0 z-40 border-b border-amber-400/20 bg-[#050508]/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 sm:px-6 py-2">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-[11px] sm:text-xs">
          <div
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1"
            title="Verified Registered Users on The Remnant Clan Platform"
          >
            <Users className="h-3.5 w-3.5 text-amber-300" />
            <span className="font-extrabold text-amber-200 tabular-nums">
              {registeredCount.toLocaleString()}
            </span>
            <span className="text-zinc-300 font-medium">Registered on TRC</span>
          </div>

          <div className="hidden md:inline-flex items-center gap-1.5 text-zinc-300">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            <span className="font-bold text-white tabular-nums">
              {(communityReach + registeredCount).toLocaleString()}+
            </span>
            <span className="text-zinc-400">Active Market Reach</span>
          </div>

          <Link
            href="/help"
            className="hidden lg:inline-flex items-center gap-1.5 text-zinc-300 hover:text-amber-300 transition"
          >
            <HeartHandshake className="h-3.5 w-3.5 text-rose-400" />
            <span className="font-bold text-white tabular-nums">{helpedCount}</span>
            <span className="text-zinc-400">Clan Support Requests Active/Helped</span>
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
