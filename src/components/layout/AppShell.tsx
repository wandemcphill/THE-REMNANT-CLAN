"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Radio,
  Swords,
  Gamepad2,
  Coins,
  Wallet,
  LayoutDashboard,
  X,
  LogOut,
  LogIn,
  ShieldAlert,
  Search,
} from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { TopAdvertiserBar } from "@/components/layout/TopAdvertiserBar";
import { CommandPaletteModal } from "@/components/layout/CommandPaletteModal";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ReferralTracker } from "@/components/referrals/ReferralTracker";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import type { ClanSettings, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";
import { shellMoneyNavItem } from "@/lib/layout/shell-money-nav";
import { createClient } from "@/lib/supabase/client";

interface AppShellProps {
  children: React.ReactNode;
  currentUser: Profile | null;
  settings: ClanSettings;
  initialUnreadDmCount?: number;
  registeredMemberCount?: number | null;
}

export function AppShell({
  children,
  currentUser,
  settings,
  initialUnreadDmCount = 0,
  registeredMemberCount = null,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadDmCount, setUnreadDmCount] = useState(initialUnreadDmCount);

  const moneyNav = shellMoneyNavItem(currentUser);
  const primaryNav = [
    { href: "/", label: "Home", icon: Home },
    { href: "/live", label: "Live", icon: Radio },
    { href: "/arena", label: "Arena", icon: Gamepad2 },
    { href: "/battles", label: "Box Games", icon: Swords },
    {
      href: moneyNav.href,
      label: moneyNav.label,
      icon: moneyNav.href === "/wallet" ? Wallet : Coins,
    },
    {
      href: currentUser ? "/dashboard" : "/auth?mode=login",
      label: "Account",
      icon: currentUser ? LayoutDashboard : LogIn,
    },
  ];

  useEffect(() => {
    setUnreadDmCount(initialUnreadDmCount);
  }, [initialUnreadDmCount]);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  useEffect(() => {
    function onDmUnreadSync(e: Event) {
      const detail = (e as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === "number") {
        setUnreadDmCount(detail.count);
      }
    }
    window.addEventListener("trc:dm-unread-sync", onDmUnreadSync);
    return () => window.removeEventListener("trc:dm-unread-sync", onDmUnreadSync);
  }, []);

  useEffect(() => {
    if (!currentUser || pathname.startsWith("/messages")) {
      return;
    }

    const supabase = createClient();
    const channel = supabase
      .channel(`shell-dm-badge-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "dm_messages",
        },
        (payload) => {
          const row = payload.new as { sender_id?: string };
          if (row.sender_id && row.sender_id !== currentUser.id) {
            setUnreadDmCount((prev) => prev + 1);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUser, pathname]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setDrawerOpen(false);
    router.push("/");
    router.refresh();
  }

  function isRouteActive(href: string) {
    const path = href.split("?")[0];
    if (path === "/" || path === "/live") return pathname === path;
    return pathname.startsWith(path);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--trc-bg)] text-[var(--trc-body-text)]">
      <ReferralTracker />

      <TopAdvertiserBar
        currentUser={currentUser}
        unreadCount={unreadDmCount}
        registeredMemberCount={registeredMemberCount}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenMenu={() => setDrawerOpen(true)}
      />

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-3 sm:px-6 py-5 pb-[max(9rem,calc(5.5rem+env(safe-area-inset-bottom)))] lg:pb-12">
        <aside className="hidden lg:flex w-56 shrink-0 flex-col justify-between sticky top-16 h-[calc(100vh-5rem)] pb-3">
          <div className="space-y-4">
            <div className="px-1 pt-0.5">
              <Link href="/">
                <TrcLogo size="md" />
              </Link>
            </div>

            {isClanAdmin(currentUser?.role) && (
              <Link
                href="/admin"
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                  pathname.startsWith("/admin")
                    ? "bg-rose-500/20 text-rose-200 border border-rose-400/45"
                    : "text-rose-200 hover:bg-rose-500/15 border border-rose-500/25 bg-rose-500/[0.06]"
                }`}
              >
                <ShieldAlert className="h-4 w-4 text-rose-400" />
                <span>Command Center</span>
              </Link>
            )}

            <nav className="space-y-1">
              {primaryNav.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-amber-400/20 via-amber-400/10 to-transparent text-amber-200 border border-amber-400/35"
                        : "text-zinc-300 hover:bg-white/[0.04] hover:text-zinc-100 border border-transparent"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-amber-300" : "text-zinc-400"
                      }`}
                    />
                    <span>{item.label}</span>
                    {item.href === "/live" && settings.is_live_now && (
                      <span className="ml-auto h-2 w-2 rounded-full bg-rose-500" />
                    )}
                  </Link>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 cursor-pointer"
            >
              <Search className="h-4 w-4 text-amber-300" />
              Everything else
            </button>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-3">
            <ThemeSwitcher placement="top" align="left" />
            {currentUser && (
              <button
                type="button"
                onClick={handleSignOut}
                className="trc-btn-quiet w-full cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            )}
          </div>
        </aside>

        <div className="min-w-0 flex-1 flex flex-col justify-between">
          <main className="min-w-0 flex-1">{children}</main>

          <footer className="mt-12 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-sm text-zinc-400">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-amber-300">
                THE REMNANT CLAN (TRC)
              </span>
              <span>· Official Digital HQ of {settings.founder_name}</span>
              <span className="hidden sm:inline">
                · LIVE Mon–Sun at 2:00 PM and 8:00 PM WAT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/passport" className="hover:text-amber-300 transition">
                Verify Clan Seal
              </Link>
              <Link href="/notifications" className="hover:text-amber-300 transition">
                Inbox &amp; Alerts
              </Link>
              <Link href="/alerts" className="hover:text-amber-300 transition">
                WhatsApp Opt-In
              </Link>
              <Link href="/advertise" className="hover:text-amber-300 transition">
                Sponsor &amp; Advertise
              </Link>
              <a
                href={settings.founder_tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-amber-200 hover:underline"
              >
                {settings.founder_tiktok_handle} ↗
              </a>
            </div>
          </footer>
        </div>
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="trc-card relative ml-auto flex h-full w-80 max-w-[86vw] flex-col border-l border-amber-400/20 p-5 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <TrcLogo size="sm" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isClanAdmin(currentUser?.role) && (
              <Link
                href="/admin"
                onClick={() => setDrawerOpen(false)}
                className="mt-4 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-bold text-rose-200 bg-rose-500/15 border border-rose-500/35"
              >
                <ShieldAlert className="h-4 w-4 text-rose-400" />
                Command Center
              </Link>
            )}

            <nav className="mt-4 space-y-1">
              {primaryNav.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.href);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                      active
                        ? "bg-amber-400/15 text-amber-200 border border-amber-400/35"
                        : "text-zinc-200 hover:bg-white/5"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-amber-300 shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setSearchOpen(true);
              }}
              className="mt-3 flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-white/5 cursor-pointer"
            >
              <Search className="h-4 w-4 text-amber-300" />
              Search the rest of the clan
            </button>

            <div className="pt-4 mt-4 border-t border-white/10 space-y-3">
              <ThemeSwitcher />
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="trc-btn-quiet w-full cursor-pointer"
                >
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              ) : (
                <Link
                  href="/auth"
                  onClick={() => setDrawerOpen(false)}
                  className="w-full trc-gold-btn flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm"
                >
                  <LogIn className="h-4 w-4" /> Create an account
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 flex items-end justify-around border-t border-amber-400/20 bg-[var(--trc-bg)]/95 backdrop-blur-xl px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]">
        {primaryNav.map((tab) => {
          const Icon = tab.icon;
          const active = isRouteActive(tab.href);
          const center = tab.href === "/live";
          if (center) {
            return (
              <Link
                key={tab.label}
                href={tab.href}
                className="flex flex-col items-center -mt-4"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl trc-gold-btn shadow-lg">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="mt-0.5 text-xs font-extrabold text-amber-300">
                  {tab.label}
                </span>
              </Link>
            );
          }
          return (
            <Link
              key={tab.label}
              href={tab.href}
              className={`flex min-h-11 min-w-11 flex-col items-center justify-center gap-0.5 px-2 py-1 text-xs font-semibold transition ${
                active ? "text-amber-300" : "text-zinc-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      <CommandPaletteModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        userRole={currentUser?.role || null}
      />
      <ScrollToTop />
    </div>
  );
}
