"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  Search,
  ArrowLeft,
  Gift,
  LogOut,
  Wallet,
  ShieldAlert,
  Home,
  Gamepad2,
  Radio,
  HeartHandshake,
  PiggyBank,
  Ticket,
  Compass,
} from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { LiveAlertBell } from "@/components/live/LiveAlertBell";
import { NotificationInboxBadge } from "@/components/notifications/NotificationInboxBadge";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import {
  PRIMARY_SHELL_NAV,
  isPrimaryShellNavActive,
  type PrimaryShellNavId,
} from "@/lib/layout/primary-navigation";
import { shellMoneyNavItem } from "@/lib/layout/shell-money-nav";
import type { ShellProfile } from "@/types/shell-profile";
import {
  formatRegisteredCount,
  formatRegisteredCountCompact,
} from "@/lib/registered-count";
import { formatTrcCoin } from "@/lib/finance/money";

const PRIMARY_NAV_ICONS: Record<PrimaryShellNavId, typeof Home> = {
  home: Home,
  play: Gamepad2,
  live: Radio,
  connections: HeartHandshake,
  ajo: PiggyBank,
  raffle: Ticket,
  wallet: Wallet,
};

interface TopAdvertiserBarProps {
  currentUser: ShellProfile;
  unreadCount?: number;
  registeredMemberCount?: number | null;
  showOps?: boolean;
  opsHref?: string;
  isLiveNow?: boolean;
  walletTotal?: number | null;
  onOpenWalletDrawer: () => void;
  onOpenSearch: () => void;
  onOpenMenu: () => void;
  onBack: () => void;
  onSignOut: () => void;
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
  onBack,
  onSignOut,
}: TopAdvertiserBarProps) {
  const pathname = usePathname() || "/";
  const [avatarFailed, setAvatarFailed] = useState(false);
  const registeredLabel = formatRegisteredCount(registeredMemberCount);
  const registeredCompact = formatRegisteredCountCompact(registeredMemberCount);
  const isAdminActive = pathname === "/admin" || pathname.startsWith("/admin/");

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--trc-border)] bg-[var(--trc-bg)]/92 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
      {/* Row 1: Brand Identity, Global Utilities, Account & Staff Controls */}
      <div className="mx-auto flex h-13 sm:h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link href="/" className="shrink-0" aria-label="The Remnant Clan Home">
            <TrcLogo size="sm" showWordmark={false} />
          </Link>

          <Link href="/" className="hidden sm:flex flex-col leading-none pr-1">
            <span className="text-xs font-black tracking-[0.18em] text-[var(--trc-ink)] uppercase">
              THE REMNANT CLAN
            </span>
            <span className="mt-0.5 text-[10px] font-bold tracking-[0.12em] text-[#6BA0FF] uppercase">
              Play · Compete · Connect · Build
            </span>
          </Link>

          {registeredCompact && (
            <span
              className="hidden xl:inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--trc-ink-soft)] tabular-nums"
              aria-label={`Total registered clan members: ${registeredLabel ?? registeredCompact}`}
              title="Total registered TRC members"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-[#2CEAA3]"
                aria-hidden="true"
              />
              <span>{registeredLabel}</span>
            </span>
          )}
        </div>

        {/* Right: Search, Quick Wallet, Alerts, Admin Ops (staff), Theme, Profile/Sign in */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search TRC"
            className="inline-flex h-9 w-9 md:w-44 lg:w-48 items-center justify-center md:justify-between gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 text-xs font-semibold text-[var(--trc-ink-muted)] hover:border-[#2E6BFF] hover:text-[var(--trc-ink)] transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#5C8EFF]" />
              <span className="hidden md:inline truncate">Search TRC…</span>
            </span>
            <kbd className="hidden xl:inline rounded border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--trc-ink-muted)]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenWalletDrawer}
            aria-label="Open Quick TRC Coin Wallet"
            className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#F5C542]/35 bg-[#F5C542]/[0.08] px-2.5 text-xs font-extrabold text-[var(--trc-ink)] hover:border-[#F5C542] transition cursor-pointer"
            title={walletTotal !== null ? `Your TRC Coin balance: ${formatTrcCoin(walletTotal)} TRC` : "Open your TRC Coin Wallet"}
          >
            <Wallet className="h-3.5 w-3.5 text-[#F5C542]" />
            <span className="font-mono tabular-nums">
              {walletTotal !== null
                ? `${formatTrcCoin(walletTotal)} TRC`
                : currentUser
                  ? "Loading…"
                  : "Wallet"}
            </span>
          </button>

          {showOps ? (
            <Link
              href={opsHref}
              aria-current={isAdminActive ? "page" : undefined}
              className={`hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-extrabold transition ${
                isAdminActive
                  ? "border-[#FF5A36] bg-[#FF5A36] text-white"
                  : "border-[#FF5A36]/40 bg-[#FF5A36]/12 text-[#FFB09D] hover:bg-[#FF5A36]/22"
              }`}
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>Admin</span>
            </Link>
          ) : null}

          <div className="flex items-center gap-0.5">
            <NotificationInboxBadge userId={currentUser?.id ?? null} />
            <LiveAlertBell currentUserId={currentUser?.id ?? null} />
            <div className="hidden lg:block">
              <ThemeSwitcher iconOnly placement="bottom" align="right" />
            </div>
          </div>

          {currentUser ? (
            <Link
              href="/dashboard"
              aria-label={currentUser.display_name}
              className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-1.5 text-xs font-extrabold text-[var(--trc-ink)] hover:border-[#2E6BFF] sm:max-w-[14rem] sm:px-2.5"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#2E6BFF] text-[11px] font-black text-white">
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
                <span className="rounded-full bg-[#FF5A36] px-1.5 text-[10px] font-black text-white tabular-nums">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                href="/auth?mode=login"
                className="inline-flex h-9 items-center shrink-0 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 text-xs font-extrabold text-[var(--trc-ink)] hover:border-[#2E6BFF] transition"
              >
                Sign in
              </Link>
              <Link
                href="/auth?mode=register"
                className="hidden sm:inline-flex h-9 items-center shrink-0 rounded-xl bg-[#2E6BFF] px-3.5 text-xs font-extrabold text-white shadow-[0_8px_20px_-8px_rgba(46,107,255,0.8)] hover:brightness-110 transition"
              >
                Join Free
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenMenu}
            className="inline-flex lg:hidden h-9 items-center justify-center gap-1 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 text-xs font-extrabold text-[var(--trc-ink)] hover:border-[#2E6BFF] cursor-pointer"
            aria-label="Open Explore More menu"
          >
            <Menu className="h-4 w-4" />
            <span className="hidden xs:inline">More</span>
          </button>
        </div>
      </div>

      {/* Back and account actions stay visible on every screen size. */}
      <div className="border-t border-[var(--trc-border)] bg-[var(--trc-surface)]/80">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1.5 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            title="Go back"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-bg)] px-3 text-xs font-extrabold text-[var(--trc-ink-soft)] transition hover:border-[var(--trc-blue)] hover:text-[var(--trc-ink)] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <Link
            href="/referrals"
            aria-label="Refer friends and earn TRC"
            title="Refer friends and earn TRC"
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--trc-mint)]/35 bg-[var(--trc-mint-soft)] px-2.5 text-[10px] font-black text-[var(--trc-mint)] transition hover:opacity-85 sm:px-3 sm:text-xs"
          >
            <Gift className="h-4 w-4" />
            <span className="hidden xs:inline sm:inline">Refer &amp; Earn</span>
            <span className="xs:hidden">Earn</span>
          </Link>

          <nav
            aria-label="TRC Primary Navigation"
            className="hidden min-w-0 flex-1 items-center justify-between gap-2 lg:flex"
          >
            <div className="flex min-w-0 flex-1 items-center justify-between gap-1">
              {PRIMARY_SHELL_NAV.map((item) => {
                const Icon = PRIMARY_NAV_ICONS[item.id];
                const href =
                  item.id === "wallet"
                    ? shellMoneyNavItem(currentUser).href
                    : item.href;
                const active = isPrimaryShellNavActive(pathname, item.id);
                return (
                  <Link
                    key={item.id}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                      active
                        ? "bg-[var(--trc-blue)]/15 text-[var(--trc-blue)]"
                        : "text-[var(--trc-ink-soft)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                    {item.id === "live" && isLiveNow ? (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[#FF5A36] animate-pulse"
                        aria-hidden="true"
                      />
                    ) : null}
                  </Link>
                );
              })}
            </div>
            <button
              type="button"
              onClick={onOpenMenu}
              aria-haspopup="dialog"
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2 text-xs font-extrabold text-[var(--trc-ink-soft)] transition hover:border-[var(--trc-blue)] hover:text-[var(--trc-ink)] cursor-pointer"
            >
              <Compass className="h-4 w-4 text-[var(--trc-blue)]" />
              Explore More
            </button>
          </nav>

          {!currentUser ? (
            <Link
              href="/auth?mode=register"
              aria-label="Create a free TRC account"
              className="sm:hidden inline-flex min-h-9 shrink-0 items-center justify-center rounded-xl bg-[#2E6BFF] px-3 text-[11px] font-extrabold text-white shadow-[0_8px_20px_-8px_rgba(46,107,255,0.8)] transition hover:brightness-110"
            >
              Join Free
            </Link>
          ) : null}

          {currentUser ? (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#FF5A36]/35 bg-[#FF5A36]/10 px-3 text-xs font-extrabold text-[#FF9B83] transition hover:border-[#FF5A36] hover:bg-[#FF5A36]/20 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
