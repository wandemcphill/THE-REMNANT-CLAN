"use client";

import Link from "next/link";
import { Menu, Search } from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { LiveAlertBell } from "@/components/live/LiveAlertBell";
import { NotificationInboxBadge } from "@/components/notifications/NotificationInboxBadge";
import type { Profile } from "@/types/database";
import {
  formatRegisteredCount,
  formatRegisteredCountCompact,
} from "@/lib/registered-count";

interface TopAdvertiserBarProps {
  currentUser: Profile | null;
  unreadCount?: number;
  registeredMemberCount?: number | null;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
}

export function TopAdvertiserBar({
  currentUser,
  unreadCount = 0,
  registeredMemberCount = null,
  onOpenSearch,
  onOpenMenu,
}: TopAdvertiserBarProps) {
  const registeredLabel = formatRegisteredCount(registeredMemberCount);
  const registeredCompact = formatRegisteredCountCompact(registeredMemberCount);
  return (
    <div className="sticky top-0 z-40 border-b border-amber-400/20 bg-[var(--trc-bg)]/95 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 sm:px-6 h-12">
        <Link href="/" className="lg:hidden shrink-0" aria-label="Home">
          <TrcLogo size="sm" />
        </Link>

        {registeredCompact && (
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-200 tabular-nums sm:gap-1.5 sm:px-2.5"
            aria-label={`Total registered clan members: ${registeredLabel ?? registeredCompact}`}
            title="Total registered clan members"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
            <span className="sm:hidden">{registeredCompact}</span>
            <span className="hidden sm:inline">{registeredLabel}</span>
          </span>
        )}

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search"
          className="trc-btn-quiet flex min-h-0 min-w-0 sm:flex-1 items-center justify-center sm:justify-start gap-2 rounded-full px-3 py-1.5 text-sm font-semibold text-zinc-200 hover:text-amber-200 cursor-pointer"
        >
          <Search className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="hidden sm:inline truncate">Search</span>
          <kbd className="ml-auto hidden lg:inline rounded bg-black/40 px-1.5 py-0.5 text-[11px] font-mono text-zinc-400">
            Ctrl K
          </kbd>
        </button>

        <NotificationInboxBadge userId={currentUser?.id ?? null} />
        <LiveAlertBell currentUserId={currentUser?.id ?? null} />

        {currentUser ? (
          <Link
            href="/dashboard"
            aria-label={currentUser.display_name}
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-amber-400/35 bg-amber-400/10 px-1.5 py-1 text-sm font-bold text-amber-100 sm:max-w-[16rem] sm:px-2.5"
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-900 text-[11px] text-amber-300">
              {currentUser.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={currentUser.avatar_url}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                currentUser.display_name.slice(0, 1).toUpperCase()
              )}
            </span>
            <span className="hidden max-w-[12rem] truncate sm:inline">
              {currentUser.display_name}
            </span>
            {unreadCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 text-[11px] font-black text-black tabular-nums">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>
        ) : (
          <Link
            href="/auth?mode=login"
            className="trc-gold-btn shrink-0 rounded-full px-3.5 py-1.5 text-sm"
          >
            Sign in
          </Link>
        )}

        <button
          type="button"
          onClick={onOpenMenu}
          className="trc-btn-quiet lg:hidden min-h-0 rounded-xl p-2 text-zinc-200 cursor-pointer"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}