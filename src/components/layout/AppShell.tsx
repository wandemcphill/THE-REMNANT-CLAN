"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { X, LogOut, LogIn, Search, ShieldAlert, ArrowUpRight } from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { TopAdvertiserBar } from "@/components/layout/TopAdvertiserBar";
import { CommandPaletteModal } from "@/components/layout/CommandPaletteModal";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ReferralTracker } from "@/components/referrals/ReferralTracker";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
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
  normalizeWalletDrawerSnapshot,
  type WalletDrawerSnapshot,
} from "@/components/finance/QuickWalletDrawer";
import { EXPLORE_MORE_GROUPS } from "@/lib/layout/primary-navigation";
import type { ClanSettings } from "@/types/database";
import type { ShellProfile } from "@/types/shell-profile";
import {
  canViewTreasuryPage,
  isPlatformOwnerRole,
  type TreasuryPermissionFlags,
} from "@/lib/finance/permissions";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import { defaultOpsHrefForRole } from "@/components/admin/ops-nav-config";
import { createClient } from "@/lib/supabase/client";
import { NotificationSoundListener } from "@/components/notifications/NotificationSoundListener";
import { playNotificationSound } from "@/lib/notifications/sound";

interface AppShellProps {
  children: React.ReactNode;
  currentUser: ShellProfile;
  settings: ClanSettings;
  initialUnreadDmCount?: number;
  registeredMemberCount?: number | null;
  walletSnapshot?: WalletDrawerSnapshot | null;
  isApprovedTrader?: boolean;
  hasTreasuryAccess?: boolean;
}

function getBackFallback(pathname: string): string {
  const gameRoutes = [
    "/danfo",
    "/japa",
    "/boxing",
    "/ludo",
    "/property-tycoon",
    "/penalty-clash",
    "/arena",
  ];

  if (
    gameRoutes.some(
      (route) => pathname === route || pathname.startsWith(`${route}/`)
    ) ||
    pathname.startsWith("/games/")
  ) {
    return "/games";
  }
  if (pathname === "/games") return "/";
  if (
    pathname === "/quiz" ||
    pathname.startsWith("/quiz/") ||
    pathname === "/chase" ||
    pathname.startsWith("/chase/")
  ) {
    return "/quizzes";
  }
  if (pathname === "/quizzes") return "/games";
  if (pathname.startsWith("/admin/")) return "/admin";
  if (pathname === "/admin") return "/dashboard";

  const segments = pathname.split("/").filter(Boolean);
  return segments.length > 1 ? `/${segments.slice(0, -1).join("/")}` : "/";
}

export function AppShell({
  children,
  currentUser: initialCurrentUser,
  settings: initialSettings,
  initialUnreadDmCount = 0,
  registeredMemberCount = null,
  walletSnapshot = null,
  isApprovedTrader: initialIsApprovedTrader = false,
  hasTreasuryAccess: initialHasTreasuryAccess = false,
}: AppShellProps) {
  const [currentUser, setCurrentUser] = useState<ShellProfile>(initialCurrentUser);
  const [settings, setSettings] = useState(initialSettings);
  const [isApprovedTrader, setIsApprovedTrader] = useState(initialIsApprovedTrader);
  const [hasTreasuryAccess, setHasTreasuryAccess] = useState(initialHasTreasuryAccess);
  const pathname = usePathname() || "/";
  const router = useRouter();
  const lastPathnameRef = useRef<string | null>(null);
  const hasInAppHistoryRef = useRef(false);
  const { world } = useTrcWorld();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadDmCount, setUnreadDmCount] = useState(initialUnreadDmCount);
  const [liveWalletSnapshot, setLiveWalletSnapshot] = useState<{
    userId: string;
    snapshot: WalletDrawerSnapshot;
  } | null>(() =>
    initialCurrentUser?.id && walletSnapshot
      ? { userId: initialCurrentUser.id, snapshot: walletSnapshot }
      : null
  );

  const activeWalletSnapshot =
    currentUser?.id && liveWalletSnapshot?.userId === currentUser.id
      ? liveWalletSnapshot.snapshot
      : currentUser?.id && initialCurrentUser?.id === currentUser.id
        ? walletSnapshot
        : null;

  const showOps =
    isClanAdmin(currentUser?.role) || isClanStaff(currentUser?.role);
  const opsHref = defaultOpsHrefForRole(currentUser?.role);
  const isFullscreenCanvas = pathname === "/danfo" || pathname === "/japa";

  const walletTotal = activeWalletSnapshot
    ? activeWalletSnapshot.ordinary +
      activeWalletSnapshot.promotional +
      (activeWalletSnapshot.referral ?? 0) +
      (activeWalletSnapshot.dailyBonus ?? 0) +
      activeWalletSnapshot.withdrawablePrize
    : null;

  useEffect(() => {
    setUnreadDmCount(initialUnreadDmCount);
  }, [initialUnreadDmCount]);

  useEffect(() => {
    if (lastPathnameRef.current && lastPathnameRef.current !== pathname) {
      hasInAppHistoryRef.current = true;
    }
    lastPathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let lastUserId: string | null | undefined;

    async function syncUser(userId: string | null) {
      if (userId === lastUserId) return;
      lastUserId = userId;

      if (!userId) {
        setCurrentUser(null);
        setLiveWalletSnapshot(null);
        setUnreadDmCount(0);
        setIsApprovedTrader(false);
        setHasTreasuryAccess(false);
        return;
      }

      // Keep the shell responsive while the profile query runs. This fallback
      // has member-only UI privileges; privileged roles come only from the DB.
      const fallbackUser: NonNullable<ShellProfile> = {
        id: userId,
        username: "",
        display_name: "Member",
        role: "member",
        avatar_url: null,
      };
      setCurrentUser(fallbackUser);

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, username, display_name, role, avatar_url")
        .eq("id", userId)
        .maybeSingle();

      if (!active) return;
      if (profileError || !profile) {
        setUnreadDmCount(0);
        setIsApprovedTrader(false);
        setHasTreasuryAccess(false);
        return;
      }

      const safeProfile = profile as NonNullable<ShellProfile>;
      setCurrentUser(safeProfile);

      const [{ count: unreadCount }, { data: traderRow }] = await Promise.all([
        supabase
          .from("dm_messages")
          .select("id", { count: "exact", head: true })
          .eq("is_read", false)
          .neq("sender_id", userId),
        supabase
          .from("trc_trader_profiles")
          .select("status")
          .eq("user_id", userId)
          .maybeSingle(),
      ]);

      if (!active) return;
      setUnreadDmCount(unreadCount ?? 0);
      setIsApprovedTrader(
        (traderRow as { status?: string } | null)?.status === "approved"
      );

      if (!isClanStaff(safeProfile.role)) {
        setHasTreasuryAccess(false);
      } else if (isPlatformOwnerRole(safeProfile.role)) {
        setHasTreasuryAccess(true);
      } else {
        const { data: perm } = await supabase
          .from("trc_coin_treasury_permissions")
          .select("*")
          .eq("grantee_user_id", userId)
          .maybeSingle();
        if (!active) return;
        const flags: TreasuryPermissionFlags | null = perm
          ? {
              can_transfer: Boolean(perm.can_transfer),
              can_view_treasury: Boolean(perm.can_view_treasury),
              can_view_history: Boolean(perm.can_view_history),
              max_transaction_amount: perm.max_transaction_amount ?? null,
              daily_transfer_limit: perm.daily_transfer_limit ?? null,
              approval_threshold: perm.approval_threshold ?? null,
              expires_at: perm.expires_at ?? null,
              active: Boolean(perm.active),
            }
          : null;
        setHasTreasuryAccess(canViewTreasuryPage(false, flags));
      }
    }

    // getSession reads the existing browser session without a blocking Auth
    // /user request. The profile role is still loaded from the database.
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active || error) return;
      void syncUser(data.session?.user.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      // Defer Supabase queries until after the auth callback releases its lock.
      void Promise.resolve().then(() => syncUser(userId));
    });

    void Promise.resolve(
      supabase
        .from("clan_settings")
        .select("*")
        .eq("id", "trc")
        .abortSignal(AbortSignal.timeout(2500))
        .maybeSingle()
    )
      .then(({ data, error }) => {
        if (active && !error && data) setSettings(data as ClanSettings);
      })
      .catch(() => {});

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const sessionUserId = currentUser?.id;
    if (typeof sessionUserId !== "string" || sessionUserId.length === 0) {
      setLiveWalletSnapshot(null);
      return;
    }
    const userId: string = sessionUserId;

    const supabase = createClient();
    let active = true;
    let refreshInFlight = false;

    async function refreshWalletSnapshot() {
      if (refreshInFlight) return;
      refreshInFlight = true;
      try {
        const { data, error } = await supabase.rpc(
          "trc_coin_wallet_summary",
          { p_user_id: userId }
        );
        if (!active || error || !data) return;
        setLiveWalletSnapshot({
          userId,
          snapshot: normalizeWalletDrawerSnapshot(data),
        });
      } catch {
        // Keep the last successful balance visible if a refresh is unavailable.
      } finally {
        refreshInFlight = false;
      }
    }

    // Load the signed-in member's ledger balance immediately; no Wallet-page
    // visit or drawer interaction is required.
    void refreshWalletSnapshot();

    const channel = supabase
      .channel(`shell-wallet-balance-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "trc_coin_transactions",
        },
        (payload) => {
          const row = payload.new as {
            actor_user_id?: string;
            counterparty_user_id?: string;
          };
          if (
            row.actor_user_id === userId ||
            row.counterparty_user_id === userId
          ) {
            void refreshWalletSnapshot();
          }
        }
      )
      .subscribe();

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") {
        void refreshWalletSnapshot();
      }
    }

    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("trc:wallet-balance-refresh", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("trc:wallet-balance-refresh", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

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
            if (document.visibilityState === "visible") {
              void playNotificationSound();
            }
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

  function handleBack() {
    if (hasInAppHistoryRef.current) {
      router.back();
      return;
    }

    // A same-origin document referrer is a safe indication that this page
    // was opened from another TRC page, including after a full reload.
    if (typeof window !== "undefined" && document.referrer) {
      try {
        if (new URL(document.referrer).origin === window.location.origin) {
          router.back();
          return;
        }
      } catch {
        // Ignore malformed referrers and use the in-app fallback below.
      }
    }

    const fallbackPath = getBackFallback(pathname);
    if (fallbackPath !== pathname) router.push(fallbackPath);
  }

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
      <NotificationSoundListener userId={currentUser?.id ?? null} />

      <div className="flex w-full items-center justify-between gap-3 border-b border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-4 py-2 text-[11px] sm:px-6">
        <span className="min-w-0 text-[var(--trc-ink-muted)]">Get the full TRC experience. Install the app on your phone.</span>
        <InstallAppTrigger compact />
      </div>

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
        onBack={handleBack}
        onSignOut={handleSignOut}
      />

      <LivePipBar
        isLiveNow={settings.is_live_now}
        liveTitle={settings.live_title}
        founderName={settings.founder_name}
      />

      <div className="flex flex-1 w-full">
        {/* Contextual Left Rails for deep Stage, Vault, and Admin workspaces */}
        {!isFullscreenCanvas && world === "stage" ? (
          <StageIconRail
            isLiveNow={settings.is_live_now}
            onOpenSearch={() => setSearchOpen(true)}
          />
        ) : null}
        {!isFullscreenCanvas && world === "vault" ? (
          <VaultSubRail
            isApprovedTrader={isApprovedTrader}
            onOpenSearch={() => setSearchOpen(true)}
          />
        ) : null}
        {!isFullscreenCanvas && showOps && world === "ops" ? (
          <OpsSidebar
            viewerRole={currentUser?.role ?? null}
            hasTreasuryAccess={hasTreasuryAccess}
            onOpenSearch={() => setSearchOpen(true)}
          />
        ) : null}

        <div
          className={
            isFullscreenCanvas
              ? "min-w-0 flex-1 flex flex-col"
              : "min-w-0 flex-1 flex flex-col justify-between pb-[max(8.5rem,calc(7rem+env(safe-area-inset-bottom)))] lg:pb-12"
          }
        >
          <main
            className={
              isFullscreenCanvas
                ? "min-w-0 h-[calc(100dvh-5.5rem)]"
                : "min-w-0 flex-1"
            }
          >
            {children}
          </main>

          {isFullscreenCanvas ? null : (
            <footer className="mx-auto w-full max-w-7xl px-4 sm:px-6 mt-14 pt-8 border-t border-[var(--trc-border)] text-xs text-[var(--trc-ink-muted)]">
              <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4 pb-8">
                <div className="space-y-3">
                  <TrcLogo size="sm" subtitle="PLAY · COMPETE · CONNECT · BUILD" />
                  <p className="text-xs leading-relaxed text-[var(--trc-ink-muted)]">
                    The Remnant Clan (TRC) unites 3D games, live quizzes, adults-only Connections, rotational savings circles, verified coin trading, live shows, and {settings.founder_name}&apos;s global community.
                  </p>
                  <a
                    href={settings.founder_tiktok_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-[#FF8568] hover:underline"
                  >
                    {settings.founder_tiktok_handle} LIVE 2:00 PM &amp; 8:00 PM WAT
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>

                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--trc-ink)]">
                    Play &amp; Experience
                  </p>
                  <ul className="mt-3 space-y-2">
                    <li><Link href="/games" className="hover:text-white transition">Games Hub (10 Titles)</Link></li>
                    <li><Link href="/quizzes" className="hover:text-white transition">Quiz &amp; 18-Field Practice</Link></li>
                    <li><Link href="/chase" className="hover:text-white transition">CHASE Trivia Pursuit</Link></li>
                    <li><Link href="/connections" className="hover:text-white transition">Connections (18+)</Link></li>
                    <li><Link href="/host" className="hover:text-white transition">Platform Host &amp; LIVE</Link></li>
                  </ul>
                </div>

                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--trc-ink)]">
                    Coin, Savings &amp; Commerce
                  </p>
                  <ul className="mt-3 space-y-2">
                    <li><Link href="/marketplace/buy" className="hover:text-white transition">Buy &amp; Sell Coin</Link></li>
                    <li><Link href="/raffle" className="hover:text-white transition">Weekly TRC Raffle (18+)</Link></li>
                    <li><Link href="/ajo" className="hover:text-white transition">Ajo / Isusu Circles</Link></li>
                    <li><Link href="/stickers" className="hover:text-white transition">TRC Shop (Stickers &amp; Gifts)</Link></li>
                    <li><Link href="/advertise" className="hover:text-white transition">Advertise &amp; Sponsor</Link></li>
                  </ul>
                </div>

                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--trc-ink)]">
                    Community &amp; Account
                  </p>
                  <ul className="mt-3 space-y-2">
                    <li><Link href="/community" className="hover:text-white transition">Community HQ</Link></li>
                    <li><Link href="/giveaways" className="hover:text-white transition">Giveaways &amp; Recharge PINs</Link></li>
                    <li><Link href="/passport" className="hover:text-white transition">Verify Clan Seal</Link></li>
                    <li><Link href="/alerts" className="hover:text-white transition">WhatsApp &amp; Show Alerts</Link></li>
                    <li><Link href="/download" className="hover:text-white transition">Download TRC App</Link></li>
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--trc-border)] pt-5 text-[11px]">
                <p>
                  <strong className="text-[var(--trc-ink)]">THE REMNANT CLAN (TRC)</strong> · Paid raffles, Connections, and JAPA are 18+ only. Ajo / Isusu runs in preview readiness mode (live coin execution disabled).
                </p>
                <div className="flex items-center gap-4">
                  <Link href="/notifications" className="hover:text-white transition">Inbox</Link>
                  <Link href="/wallet" className="hover:text-white transition">Wallet</Link>
                  <Link href="/clinic" className="hover:text-white transition">Creator Clinic</Link>
                </div>
              </div>
            </footer>
          )}
        </div>
      </div>

      {/* Secondary destinations are grouped and disclosed only when needed. */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Explore More TRC features"
          className="fixed inset-0 z-50 flex"
        >
          <button
            type="button"
            aria-label="Close Explore More menu"
            className="fixed inset-0 bg-black/75 backdrop-blur-sm cursor-pointer"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative ml-auto flex h-full w-[22rem] max-w-[92vw] sm:w-[30rem] sm:max-w-[30rem] flex-col border-l border-[var(--trc-border-strong)] bg-[var(--trc-bg)] text-[var(--trc-ink)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--trc-border)] px-5 py-4">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--trc-blue)]">
                  The Remnant Clan
                </p>
                <h2 className="mt-0.5 text-lg font-display font-extrabold">Explore More</h2>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink)] cursor-pointer"
                aria-label="Close menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              <p className="text-xs leading-relaxed text-[var(--trc-ink-muted)]">
                Start with Home, Play, LIVE, Community or Wallet. These are the specialist features and account tools.
              </p>

              {showOps ? (
                <Link
                  href={opsHref}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl border border-[#FF5A36]/40 bg-[#FF5A36]/12 px-3.5 py-3 text-sm font-bold text-[#FFB09D]"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Admin Controls
                </Link>
              ) : null}

              {isApprovedTrader ? (
                <Link
                  href="/trader/dashboard"
                  onClick={() => setDrawerOpen(false)}
                  className="block rounded-xl border border-[var(--trc-mint)]/30 bg-[var(--trc-mint)]/10 px-3.5 py-3 text-sm font-bold text-[var(--trc-mint)]"
                >
                  Open Trader Console
                </Link>
              ) : null}

              <nav aria-label="Explore more categories" className="space-y-2">
                {EXPLORE_MORE_GROUPS.map((group) => (
                  <details
                    key={group.id}
                    className="group rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface)]"
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-sm font-extrabold text-[var(--trc-ink)] transition hover:bg-[var(--trc-surface-2)]">
                      <span>{group.title}</span>
                      <span className="flex shrink-0 items-center gap-2 text-[10px] font-bold text-[var(--trc-ink-muted)]">
                        {group.links.length} links
                        <span className="text-base transition group-open:rotate-45">+</span>
                      </span>
                    </summary>
                    <div className="border-t border-[var(--trc-border)] px-3 pb-3 pt-2.5">
                      <p className="mb-2.5 text-[11px] leading-relaxed text-[var(--trc-ink-muted)]">
                        {group.description}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {group.links.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            className="flex min-h-10 items-center rounded-lg border border-[var(--trc-border)] bg-[var(--trc-bg)] px-2.5 py-2 text-[11px] font-bold leading-snug text-[var(--trc-ink-soft)] transition hover:border-[var(--trc-blue)] hover:text-[var(--trc-ink)]"
                          >
                            {item.label}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </details>
                ))}
              </nav>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setSearchOpen(true);
                }}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3.5 py-2.5 text-sm font-bold cursor-pointer"
              >
                <Search className="h-4 w-4 text-[#5C8EFF]" />
                Search all TRC features
              </button>
            </div>

            <div className="space-y-3 border-t border-[var(--trc-border)] p-4 sm:p-5">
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
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    href="/auth?mode=login"
                    onClick={() => setDrawerOpen(false)}
                    className="trc-btn-quiet text-xs"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/auth?mode=register"
                    onClick={() => setDrawerOpen(false)}
                    className="trc-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs"
                  >
                    <LogIn className="h-3.5 w-3.5" /> Join Free
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <MobilePillDock
        currentUser={currentUser}
        isLiveNow={settings.is_live_now}
        walletTotal={walletTotal}
      />

      <QuickWalletDrawer
        open={walletDrawerOpen}
        onClose={() => setWalletDrawerOpen(false)}
        snapshot={activeWalletSnapshot}
        userId={currentUser?.id ?? null}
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
