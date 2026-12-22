"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  X,
  LogOut,
  LogIn,
  Search,
  ShieldAlert,
  Gamepad2,
  Brain,
  HeartHandshake,
  Radio,
  Coins,
  Ticket,
  Landmark,
  ShoppingBag,
  Megaphone,
  Users,
  ArrowUpRight,
} from "lucide-react";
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
  type WalletDrawerSnapshot,
} from "@/components/finance/QuickWalletDrawer";
import {
  PRIMARY_PRODUCT_NAV,
  isProductDestinationActive,
} from "@/lib/layout/world-config";
import {
  ACCENT_STYLES,
  TRC_GAMES_CATALOG,
  type ProductDestination,
} from "@/lib/products/catalog";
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

const DRAWER_ICONS: Record<ProductDestination["id"], typeof Gamepad2> = {
  games: Gamepad2,
  quiz: Brain,
  connections: HeartHandshake,
  host: Radio,
  "coin-market": Coins,
  raffle: Ticket,
  ajo: Landmark,
  shop: ShoppingBag,
  advertise: Megaphone,
  community: Users,
};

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
  const { world } = useTrcWorld();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadDmCount, setUnreadDmCount] = useState(initialUnreadDmCount);

  const showOps =
    isClanAdmin(currentUser?.role) || isClanStaff(currentUser?.role);
  const opsHref = defaultOpsHrefForRole(currentUser?.role);
  const isFullscreenCanvas = pathname === "/danfo" || pathname === "/japa";

  const walletTotal = walletSnapshot
    ? walletSnapshot.ordinary +
      walletSnapshot.promotional +
      walletSnapshot.withdrawablePrize
    : null;

  useEffect(() => {
    setUnreadDmCount(initialUnreadDmCount);
  }, [initialUnreadDmCount]);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let lastUserId: string | null | undefined;

    async function syncUser(userId: string | null) {
      if (userId === lastUserId) return;
      lastUserId = userId;

      if (!userId) {
        setCurrentUser(null);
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

      {/* Full Mobile Product Directory Drawer (All 10 Destinations + Games + Account) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="TRC Platform Menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative ml-auto flex h-full w-[22rem] max-w-[90vw] flex-col justify-between border-l border-[var(--trc-border-strong)] bg-[var(--trc-bg)] p-5 text-[var(--trc-ink)] overflow-y-auto shadow-2xl">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-[var(--trc-border)]">
                <TrcLogo size="sm" subtitle="10 TRC PRODUCTS" />
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink)] cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {showOps && (
                <Link
                  href={opsHref}
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl border border-[#FF5A36]/40 bg-[#FF5A36]/12 px-3.5 py-2.5 text-sm font-bold text-[#FFB09D]"
                >
                  <ShieldAlert className="h-4 w-4" />
                  Admin Controls
                </Link>
              )}

              <div>
                <p className="mb-2.5 text-[10px] font-black uppercase tracking-[0.18em] text-[var(--trc-ink-muted)]">
                  Explore TRC
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {PRIMARY_PRODUCT_NAV.map((dest) => {
                    const Icon = DRAWER_ICONS[dest.id];
                    const active = isProductDestinationActive(pathname, dest);
                    const style = ACCENT_STYLES[dest.accent];
                    return (
                      <Link
                        key={dest.id}
                        href={dest.href}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={active ? "page" : undefined}
                        className={`flex flex-col gap-1.5 rounded-2xl border p-3 transition ${
                          active
                            ? `${style.softBg} ${style.border} text-white`
                            : "border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink-soft)] hover:border-[var(--trc-border-strong)]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Icon className={`h-4 w-4 ${style.text}`} />
                          {dest.id === "host" && settings.is_live_now ? (
                            <span className="h-2 w-2 rounded-full bg-[#FF5A36] animate-pulse" />
                          ) : null}
                        </div>
                        <span className="text-xs font-extrabold leading-tight text-white">
                          {dest.label}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[var(--trc-ink-muted)]">
                    Jump into a Game
                  </p>
                  <Link
                    href="/games"
                    onClick={() => setDrawerOpen(false)}
                    className="text-[11px] font-bold text-[#6BA0FF]"
                  >
                    See all 9 →
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TRC_GAMES_CATALOG.map((game) => (
                    <Link
                      key={game.id}
                      href={game.href}
                      onClick={() => setDrawerOpen(false)}
                      className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--trc-ink-soft)] hover:border-[#2E6BFF] hover:text-white transition"
                    >
                      {game.title}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                <Link
                  href="/wallet"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2.5 text-center hover:border-[#F5C542]"
                >
                  My Wallet
                </Link>
                <Link
                  href="/passport"
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3 py-2.5 text-center hover:border-[#2E6BFF]"
                >
                  Member ID
                </Link>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setSearchOpen(true);
                }}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3.5 py-2.5 text-sm font-bold cursor-pointer"
              >
                <Search className="h-4 w-4 text-[#5C8EFF]" />
                Jump anywhere in TRC…
              </button>
            </div>

            <div className="pt-4 mt-5 border-t border-[var(--trc-border)] space-y-3">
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
      />

      <QuickWalletDrawer
        open={walletDrawerOpen}
        onClose={() => setWalletDrawerOpen(false)}
        snapshot={walletSnapshot}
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
