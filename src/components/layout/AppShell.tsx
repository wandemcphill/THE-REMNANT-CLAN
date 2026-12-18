"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { X, LogOut, LogIn, Search, ShieldAlert } from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { TopAdvertiserBar } from "@/components/layout/TopAdvertiserBar";
import { CommandPaletteModal } from "@/components/layout/CommandPaletteModal";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ReferralTracker } from "@/components/referrals/ReferralTracker";
import {
  ThemeSwitcher,
  useTrcWorld,
} from "@/components/theme/ThemeProvider";
import { StageIconRail } from "@/components/layout/StageIconRail";
import { VaultSubRail } from "@/components/layout/VaultSubRail";
import { OpsSidebar } from "@/components/layout/OpsSidebar";
import { MobilePillDock } from "@/components/layout/MobilePillDock";
import { LivePipBar } from "@/components/layout/LivePipBar";
import {
  QuickWalletDrawer,
  type WalletDrawerSnapshot,
} from "@/components/finance/QuickWalletDrawer";
import type { ClanSettings, Profile } from "@/types/database";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { defaultOpsHrefForRole } from "@/components/admin/ops-nav-config";
import { createClient } from "@/lib/supabase/client";

interface AppShellProps {
  children: React.ReactNode;
  currentUser: Profile | null;
  settings: ClanSettings;
  initialUnreadDmCount?: number;
  registeredMemberCount?: number | null;
  walletSnapshot?: WalletDrawerSnapshot | null;
  isApprovedTrader?: boolean;
  hasTreasuryAccess?: boolean;
}

export function AppShell({
  children,
  currentUser,
  settings,
  initialUnreadDmCount = 0,
  registeredMemberCount = null,
  walletSnapshot = null,
  isApprovedTrader = false,
  hasTreasuryAccess = false,
}: AppShellProps) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { world } = useTrcWorld();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadDmCount, setUnreadDmCount] = useState(initialUnreadDmCount);

  const showOps =
    isClanAdmin(currentUser?.role) || isClanStaff(currentUser?.role);
  const opsHref = defaultOpsHrefForRole(currentUser?.role);

  const walletTotal = walletSnapshot
    ? walletSnapshot.ordinary +
      walletSnapshot.promotional +
      walletSnapshot.withdrawablePrize
    : null;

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
    return () =>
      window.removeEventListener("trc:dm-unread-sync", onDmUnreadSync);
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

  useEffect(() => {
    if (!drawerOpen) return;
    function onDrawerEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", onDrawerEsc);
    return () => window.removeEventListener("keydown", onDrawerEsc);
  }, [drawerOpen]);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setDrawerOpen(false);
    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--trc-bg)] text-[var(--trc-ink)]">
      <ReferralTracker />

      <TopAdvertiserBar
        currentUser={currentUser}
        unreadCount={unreadDmCount}
        registeredMemberCount={registeredMemberCount}
        showOps={showOps}
        opsHref={opsHref}
        isLiveNow={settings.is_live_now}
        walletTotal={walletTotal}
        onOpenWalletDrawer={() => setWalletDrawerOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenMenu={() => setDrawerOpen(true)}
      />

      <LivePipBar
        isLiveNow={settings.is_live_now}
        liveTitle={settings.live_title}
        founderName={settings.founder_name}
      />

      <div className="flex flex-1 w-full">
        {/* Adaptive Left Rail by World (Clan uses Top Two-Tier Nav, zero sidebar) */}
        {world === "stage" ? (
          <StageIconRail
            isLiveNow={settings.is_live_now}
            onOpenSearch={() => setSearchOpen(true)}
          />
        ) : null}
        {world === "vault" ? (
          <VaultSubRail
            isApprovedTrader={isApprovedTrader}
            onOpenSearch={() => setSearchOpen(true)}
          />
        ) : null}
        {showOps && world === "ops" ? (
          <OpsSidebar
            viewerRole={currentUser?.role ?? null}
            hasTreasuryAccess={hasTreasuryAccess}
            onOpenSearch={() => setSearchOpen(true)}
          />
        ) : null}

        <div
          className={
            pathname === "/danfo" || pathname === "/japa"
              ? "min-w-0 flex-1 flex flex-col"
              : "min-w-0 flex-1 flex flex-col justify-between pb-[max(8.5rem,calc(7rem+env(safe-area-inset-bottom)))] lg:pb-10"
          }
        >
          <main className={pathname === "/danfo" || pathname === "/japa" ? "min-w-0 h-[calc(100dvh-4.5rem)]" : "min-w-0 flex-1"}>
            {children}
          </main>

          {pathname === "/danfo" || pathname === "/japa" ? null : (
          <footer className="mx-auto w-full max-w-7xl px-4 sm:px-6 mt-12 pt-6 border-t border-[var(--trc-border)] flex flex-wrap items-center justify-between gap-4 text-xs sm:text-sm text-[var(--trc-ink-muted)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-black tracking-wide text-[var(--trc-ink)]">
                THE REMNANT CLAN (TRC)
              </span>
              <span>· Official Digital HQ of {settings.founder_name}</span>
              <span className="hidden sm:inline">
                · LIVE Mon–Sun at 2:00 PM and 8:00 PM WAT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/passport" className="hover:text-[var(--trc-blue)] transition">
                Verify Clan Seal
              </Link>
              <Link href="/notifications" className="hover:text-[var(--trc-blue)] transition">
                Inbox &amp; Alerts
              </Link>
              <Link href="/alerts" className="hover:text-[var(--trc-blue)] transition">
                WhatsApp Opt-In
              </Link>
              <Link href="/advertise" className="hover:text-[var(--trc-blue)] transition">
                Sponsor &amp; Advertise
              </Link>
              <a
                href={settings.founder_tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[var(--trc-flame)] hover:underline"
              >
                {settings.founder_tiktok_handle} ↗
              </a>
            </div>
          </footer>
          )}
        </div>
      </div>

      {/* Compact Mobile Secondary Utility Sheet (Appearance, Command Launcher, Staff Ops, Sign out) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative ml-auto flex h-full w-80 max-w-[86vw] flex-col justify-between border-l border-[var(--trc-border)] bg-[var(--trc-surface)] p-5 text-[var(--trc-ink)] overflow-y-auto shadow-2xl">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--trc-border)]">
                <TrcLogo size="sm" />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink)] cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {showOps && (
                <Link
                  href={opsHref}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/10 px-3.5 py-2.5 text-sm font-bold text-[var(--trc-flame)]"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Admin Controls
                </Link>
              )}

              <div className="space-y-1 text-sm font-bold">
                <Link
                  href="/battles"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Box Games &amp; Voting
                </Link>
                <Link
                  href="/arena"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Game Arena
                </Link>
                <Link
                  href="/arena/drop-zone"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Drop Zone 3D
                </Link>
                <Link
                  href="/property-tycoon"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Property Tycoon
                </Link>
                <Link
                  href="/ludo"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Ludo 3D
                </Link>
                <Link
                  href="/games/whot-arena"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  WHOT ARENA
                </Link>
                <Link
                  href="/games/scrabble"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Scrabble
                </Link>
                <Link
                  href="/games/checkers"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Checkers
                </Link>
                <Link
                  href="/penalty-clash"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Penalty Clash
                </Link>
                <Link
                  href="/danfo"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  TRC Danfo
                </Link>
                <Link
                  href="/japa"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  JAPA
                </Link>
                <Link
                  href="/raffle"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Weekly TRC Raffle
                </Link>
                <Link
                  href="/giveaways"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Giveaways &amp; Airtime PINs
                </Link>
                <Link
                  href="/clinic"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Help &amp; Guides
                </Link>
                <Link
                  href="/passport"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-[var(--trc-surface-2)]"
                >
                  Member ID Card
                </Link>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setSearchOpen(true);
                }}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-3.5 py-2.5 text-sm font-bold cursor-pointer"
              >
                <Search className="h-4 w-4 text-[var(--trc-blue)]" />
                Jump anywhere in TRC...
              </button>
            </div>

            <div className="pt-4 mt-4 border-t border-[var(--trc-border)] space-y-3">
              <ThemeSwitcher placement="top" align="left" />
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
                  className="w-full trc-btn-primary flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm"
                >
                  <LogIn className="h-4 w-4" /> Create an account
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <MobilePillDock
        currentUser={currentUser}
        isLiveNow={settings.is_live_now}
      />

      <QuickWalletDrawer
        open={walletDrawerOpen}
        onClose={() => setWalletDrawerOpen(false)}
        snapshot={walletSnapshot}
        isAuthenticated={Boolean(currentUser)}
      />

      <CommandPaletteModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        userRole={currentUser?.role || null}
        isApprovedTrader={isApprovedTrader}
        hasTreasuryAccess={hasTreasuryAccess}
      />
      <ScrollToTop />
    </div>
  );
}
