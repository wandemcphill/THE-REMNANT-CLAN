"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search, Wallet } from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { LiveAlertBell } from "@/components/live/LiveAlertBell";
import { NotificationInboxBadge } from "@/components/notifications/NotificationInboxBadge";
import { WorldSwitcherBar } from "@/components/layout/WorldSwitcherBar";
import { useTrcWorld, ThemeSwitcher } from "@/components/theme/ThemeProvider";
import {
  CLAN_PILLAR_LINKS,
  isNavLinkActive,
} from "@/lib/layout/world-config";
import type { Profile } from "@/types/database";
import {
  formatRegisteredCount,
  formatRegisteredCountCompact,
} from "@/lib/registered-count";
import { formatTrcCoin } from "@/lib/finance/money";

interface TopAdvertiserBarProps {
  currentUser: Profile | null;
  unreadCount?: number;
  registeredMemberCount?: number | null;
  showOps?: boolean;
  opsHref?: string;
  isLiveNow?: boolean;
  walletTotal?: number | null;
  onOpenWalletDrawer: () => void;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
}

export function TopAdvertiserBar({
  currentUser,
  unreadCount = 0,
  registeredMemberCount = null,
  showOps = false,
  opsHref = "/admin",
  isLiveNow = false,
  walletTotal = null,
  onOpenWalletDrawer,
  onOpenSearch,
  onOpenMenu,
}: TopAdvertiserBarProps) {
  const pathname = usePathname() || "/";
  const { world } = useTrcWorld();
  const [avatarFailed, setAvatarFailed] = useState(false);
  const registeredLabel = formatRegisteredCount(registeredMemberCount);
  const registeredCompact = formatRegisteredCountCompact(registeredMemberCount);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--trc-border)] bg-[var(--trc-surface)]/92 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-12 sm:h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        {/* Left: Crest + Advertiser Live Reach Counter */}
        <div className="flex min-w-0 items-center gap-2.5">
          <Link href="/" className="shrink-0" aria-label="The Remnant Clan Home">
            <TrcLogo size="sm" showWordmark={false} />
          </Link>

          <Link href="/" className="hidden xl:flex flex-col leading-none pr-1">
            <span className="text-xs font-black tracking-[0.18em] text-[var(--trc-ink)] uppercase">
              THE REMNANT CLAN
            </span>
            <span className="mt-0.5 text-[10px] font-semibold text-[var(--trc-ink-muted)]">
              Mumcy Imisi Digital HQ
            </span>
          </Link>

          {registeredCompact && (
            <span
              className="hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--trc-ink)] tabular-nums"
              aria-label={`Total registered clan members: ${registeredLabel ?? registeredCompact}`}
              title="Total registered clan members"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--trc-mint)]"
                aria-hidden="true"
              />
              <span className="sm:hidden">{registeredCompact}</span>
              <span className="hidden sm:inline">{registeredLabel}</span>
            </span>
          )}
        </div>

        {/* Center: Constant Tri-World Mode Switcher Spine (Desktop) */}
        <div className="hidden lg:flex shrink-0">
          <WorldSwitcherBar
            showOps={showOps}
            opsHref={opsHref}
            isLiveNow={isLiveNow}
            variant="desktop"
          />
        </div>

        {/* Right: Command Input + Vault Chip + Icon Cluster + Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search TRC"
            className="inline-flex h-9 w-9 md:w-44 lg:w-40 xl:w-48 items-center justify-center md:justify-between gap-2 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/65 px-2.5 text-xs font-medium text-[var(--trc-ink-muted)] hover:border-[var(--trc-blue)] hover:text-[var(--trc-ink)] transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--trc-blue)]" />
              <span className="hidden md:inline truncate">Search TRC…</span>
            </span>
            <kbd className="hidden xl:inline rounded border border-[var(--trc-border)] bg-[var(--trc-surface)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--trc-ink-muted)]">
              ⌘K
            </kbd>
          </button>

          {/* Event-First Quick Wallet Drawer Chip */}
          <button
            type="button"
            onClick={onOpenWalletDrawer}
            aria-label="Open Quick TRC Coin Wallet"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/65 px-2.5 text-xs font-extrabold text-[var(--trc-ink)] hover:border-[var(--trc-mint)] transition cursor-pointer"
          >
            <Wallet className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
            <span className="font-mono tabular-nums">
              {walletTotal !== null ? formatTrcCoin(walletTotal) : "Wallet"}
            </span>
          </button>

          <div className="flex items-center gap-0.5">
            <NotificationInboxBadge userId={currentUser?.id ?? null} />
            <LiveAlertBell currentUserId={currentUser?.id ?? null} />
            {world === "clan" ? (
              <div className="hidden lg:block">
                <ThemeSwitcher iconOnly placement="bottom" align="right" />
              </div>
            ) : null}
          </div>

          {currentUser ? (
            <Link
              href="/dashboard"
              aria-label={currentUser.display_name}
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-1.5 text-xs font-extrabold text-[var(--trc-ink)] hover:border-[var(--trc-blue)] sm:max-w-[14rem] sm:px-2.5"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[var(--trc-blue)] text-[11px] font-black text-[var(--trc-blue-ink)]">
                {currentUser.avatar_url && !avatarFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentUser.avatar_url}
                    alt=""
                    onError={() => setAvatarFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  currentUser.display_name.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="hidden max-w-[9rem] truncate md:inline">
                {currentUser.display_name}
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[var(--trc-flame)] px-1.5 text-[10px] font-black text-white tabular-nums">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
          ) : (
            <Link
              href="/auth?mode=login"
              className="trc-btn-primary !min-h-0 inline-flex h-9 items-center shrink-0 rounded-lg px-3.5 text-xs"
            >
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={onOpenMenu}
            className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink)] cursor-pointer"
            aria-label="Open quick menu"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tier 2 Desktop (Clan World Only): Full-Width Editorial Pillar Navigation */}
      {world === "clan" && (
        <div className="hidden lg:block border-t border-[var(--trc-border)] bg-[var(--trc-surface)]/80">
          <nav
            aria-label="Clan HQ Navigation"
            className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-6 py-1.5 no-scrollbar"
          >
            {CLAN_PILLAR_LINKS.map((item) => {
              const active = isNavLinkActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative shrink-0 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm"
                      : "text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {/* Tier 2 Mobile (<lg): Compact World Switcher Pill */}
      <div className="lg:hidden border-t border-[var(--trc-border)] bg-[var(--trc-surface)]/95 px-3 py-1.5">
        <WorldSwitcherBar
          showOps={showOps}
          opsHref={opsHref}
          isLiveNow={isLiveNow}
          variant="mobile"
        />
      </div>
    </header>
  );
}
