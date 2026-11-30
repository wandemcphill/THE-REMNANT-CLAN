"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  Radio,
  Swords,
  Gift,
  HeartHandshake,
  Crown,
  Building2,
  Users,
  Globe2,
  Target,
  IdCard,
  MessageSquareLock,
  Megaphone,
  ShieldAlert,
  Images,
  Smartphone,
  Cake,
  Coins,
  GraduationCap,
  Banknote,
  LayoutDashboard,
  Menu,
  X,
  LogOut,
  LogIn,
  Sparkles,
  ExternalLink,
  Heart,
  Tv,
  Stethoscope,
  UserPlus,
  BookOpen,
  Search,
  BellRing,
  Clapperboard,
  Compass,
} from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { TopAdvertiserBar } from "@/components/layout/TopAdvertiserBar";
import { CommandPaletteModal } from "@/components/layout/CommandPaletteModal";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ReferralTracker } from "@/components/referrals/ReferralTracker";
import { formatTikTokCompact, type MumcyTikTokStats } from "@/lib/tiktok-stats";
import type { ClanSettings, Profile } from "@/types/database";
import {
  CLAN_CONFIG,
  ROLE_META,
  canDirectMessageFounder,
  isClanAdmin,
} from "@/lib/clan-config";
import { createClient } from "@/lib/supabase/client";

interface AppShellProps {
  children: React.ReactNode;
  currentUser: Profile | null;
  settings: ClanSettings;
  registeredCount: number;
  helpedCount: number;
  tiktokStats: MumcyTikTokStats;
  initialUnreadDmCount?: number;
}

interface NavEntry {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight?: boolean;
  badge?: string;
}

const NAV_GROUPS: { section: string; items: NavEntry[] }[] = [
  {
    section: "Core HQ",
    items: [
      { href: "/", label: "HQ Home", icon: Home },
      { href: "/dashboard", label: "My Dashboard", icon: LayoutDashboard },
      { href: "/passport", label: "Clan Passport & Seal", icon: IdCard },
    ],
  },
  {
    section: "LIVE, Quizzes & Arena",
    items: [
      { href: "/live", label: "LIVE Dashboard", icon: Radio, highlight: true },
      { href: "/live/stage", label: "TV Stage & Spin Wheel", icon: Tv, highlight: true },
      { href: "/battles", label: "Box Games Arena", icon: Swords },
      { href: "/quizzes", label: "Bible & Fun Quizzes", icon: BookOpen, badge: "LIVE" },
      { href: "/trailers", label: "Movie Trailers", icon: Clapperboard, badge: "NEW" },
      { href: "/giveaways", label: "Giveaways & PINs", icon: Gift },
    ],
  },
  {
    section: "Coins & Creator Clinic",
    items: [
      { href: "/coins", label: "TikTok Coin Market", icon: Coins },
      { href: "/cashout", label: "Coin Cash-Out Desk", icon: Banknote },
      { href: "/clinic", label: "TikTok Coach Clinic", icon: Stethoscope },
      { href: "/tutorials", label: "TikTok How-To Videos", icon: GraduationCap },
    ],
  },
  {
    section: "Clan & Growth",
    items: [
      { href: "/referrals", label: "Invite & Earn (+50)", icon: UserPlus },
      { href: "/gifters", label: "Gifters & Destiny Helpers", icon: Crown },
      { href: "/partners", label: "Partners & Sponsors", icon: Building2 },
      { href: "/affiliates", label: "Affiliate Creator Hub", icon: Globe2 },
      { href: "/directory", label: "Community & Diaspora", icon: Compass },
      { href: "/subscribers", label: "Subscribers List", icon: Users },
      { href: "/albums", label: "Photo Albums & Clips", icon: Images },
      { href: "/birthdays", label: "Birthdays & Wishes", icon: Cake },
      { href: "/help", label: "Help Segment", icon: HeartHandshake },
      { href: "/missions", label: "Mission Center", icon: Target },
    ],
  },
  {
    section: "Connect & App",
    items: [
      { href: "/alerts", label: "WhatsApp / Email Alerts", icon: BellRing },
      { href: "/messages", label: "Leadership DMs", icon: MessageSquareLock },
      { href: "/advertise", label: "Advertise With TRC", icon: Megaphone },
      { href: "/download", label: "Download Mobile App", icon: Smartphone },
    ],
  },
];

export function AppShell({
  children,
  currentUser,
  settings,
  registeredCount,
  helpedCount,
  tiktokStats,
  initialUnreadDmCount = 0,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadDmCount, setUnreadDmCount] = useState(initialUnreadDmCount);

  useEffect(() => {
    setUnreadDmCount(initialUnreadDmCount);
  }, [initialUnreadDmCount]);

  // Listen for instant unread count updates emitted by DirectMessagesClient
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

  // Keep unread DM badge live while browsing non-messages routes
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

  // Global Ctrl+K / Cmd+K Quick-Jump Palette shortcut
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
    if (href === "/" || href === "/live") return pathname === href;
    return pathname.startsWith(href);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#070709] text-zinc-100">
      <ReferralTracker />

      <TopAdvertiserBar
        registeredCount={registeredCount}
        communityReach={settings.baseline_community_reach}
        helpedCount={helpedCount}
        isLiveNow={settings.is_live_now}
        tiktokStats={tiktokStats}
        currentUserId={currentUser?.id || null}
        onOpenSearch={() => setSearchOpen(true)}
      />

      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between border-b border-white/10 bg-[#0a0a0f]/95 px-4 py-2.5">
        <Link href="/">
          <TrcLogo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Search TRC"
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-amber-300 cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
          {currentUser && unreadDmCount > 0 && (
            <Link
              href="/messages"
              aria-label={`${unreadDmCount} unread direct messages`}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/15 px-2.5 py-1 text-[11px] font-black text-amber-200 tabular-nums"
            >
              <MessageSquareLock className="h-3 w-3 text-amber-300" />
              <span>{unreadDmCount}</span>
            </Link>
          )}
          {currentUser ? (
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-200 tabular-nums"
            >
              <Sparkles className="h-3 w-3" />
              <span>{currentUser.loyalty_points.toLocaleString()}</span>
            </Link>
          ) : (
            <Link
              href="/auth"
              className="trc-gold-btn rounded-xl px-3 py-1.5 text-xs"
            >
              Join Free
            </Link>
          )}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-200 cursor-pointer"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-3 sm:px-6 py-5 pb-28 lg:pb-12">
        {/* Desktop Categorized Command Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between sticky top-14 h-[calc(100vh-4.25rem)] pb-3">
          <div className="space-y-4 overflow-y-auto no-scrollbar pr-1">
            <div className="px-1 pt-0.5 flex items-center justify-between">
              <Link href="/">
                <TrcLogo size="md" />
              </Link>
            </div>

            {isClanAdmin(currentUser?.role) && (
              <Link
                href="/admin"
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-extrabold transition ${
                  pathname.startsWith("/admin")
                    ? "bg-rose-500/20 text-rose-200 border border-rose-400/45 shadow-sm"
                    : "text-rose-200 hover:bg-rose-500/15 border border-rose-500/25 bg-rose-500/[0.06]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  <span>Command Center</span>
                </span>
                <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[9px] font-black uppercase">
                  Admin
                </span>
              </Link>
            )}

            <nav className="space-y-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.section} className="space-y-0.5">
                  <div className="px-3 pb-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-zinc-500">
                    {group.section}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isRouteActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? "bg-gradient-to-r from-amber-400/20 via-amber-400/10 to-transparent text-amber-200 border border-amber-400/35"
                            : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 border border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active
                                ? "text-amber-300"
                                : item.highlight
                                ? "text-rose-400"
                                : "text-zinc-400"
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.href === "/messages" && unreadDmCount > 0 ? (
                          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[9px] font-black text-black tabular-nums shrink-0">
                            {unreadDmCount > 99 ? "99+" : unreadDmCount}
                          </span>
                        ) : item.highlight && settings.is_live_now ? (
                          <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
                        ) : item.badge ? (
                          <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300 shrink-0">
                            {item.badge}
                          </span>
                        ) : null}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>

          {/* Current User + Mumcy TikTok Card */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            {currentUser ? (
              <div className="trc-card rounded-2xl p-3">
                <div className="flex items-center gap-2.5">
                  <Link
                    href="/dashboard"
                    className="h-9 w-9 shrink-0 rounded-xl overflow-hidden border border-amber-400/50 bg-zinc-900 flex items-center justify-center text-xs font-bold text-amber-300"
                  >
                    {currentUser.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={currentUser.avatar_url}
                        alt={currentUser.display_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      currentUser.display_name.slice(0, 2).toUpperCase()
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      href="/dashboard"
                      className="block truncate text-xs font-bold text-white hover:text-amber-300"
                    >
                      {currentUser.display_name}
                    </Link>
                    <span
                      className={`mt-0.5 inline-block rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                        ROLE_META[currentUser.role].badgeClass
                      }`}
                    >
                      {ROLE_META[currentUser.role].shortBadge}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    title="Sign Out"
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-center text-[11px]">
                  <Link
                    href="/dashboard"
                    className="rounded-lg bg-black/40 py-1 border border-white/5 hover:border-amber-400/35 transition"
                  >
                    <div className="font-extrabold text-amber-300 tabular-nums">
                      {currentUser.loyalty_points.toLocaleString()}
                    </div>
                    <div className="text-[9px] text-zinc-400 uppercase">Points</div>
                  </Link>
                  <Link
                    href="/giveaways"
                    className="rounded-lg bg-black/40 py-1 border border-white/5 hover:border-emerald-400/35 transition"
                  >
                    <div className="font-extrabold text-emerald-300 tabular-nums">
                      {currentUser.raffle_tickets}
                    </div>
                    <div className="text-[9px] text-zinc-400 uppercase">Tickets</div>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="trc-card-glow rounded-2xl p-3.5 text-center">
                <div className="text-xs font-extrabold text-white">
                  Join {CLAN_CONFIG.shortCode} Free
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  Username + password only · Instant +50 pts.
                </p>
                <Link
                  href="/auth"
                  className="mt-2.5 w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Register / Sign In</span>
                </Link>
              </div>
            )}

            <a
              href={tiktokStats.profileUrl || settings.founder_tiktok_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-2xl border border-amber-400/25 bg-white/[0.03] px-3 py-2.5 hover:border-amber-400/50 transition"
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                <span>{settings.founder_name} · TikTok</span>
                <ExternalLink className="h-3 w-3 text-amber-300" />
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-center">
                <div className="rounded-lg bg-black/45 py-1 border border-white/5">
                  <div className="text-xs font-black text-white tabular-nums">
                    {formatTikTokCompact(tiktokStats.followerCount)}
                  </div>
                  <div className="text-[9px] text-zinc-400 uppercase">Followers</div>
                </div>
                <div className="rounded-lg bg-black/45 py-1 border border-white/5">
                  <div className="text-xs font-black text-rose-300 tabular-nums inline-flex items-center gap-1">
                    <Heart className="h-2.5 w-2.5 fill-rose-400/40 text-rose-400" />
                    {formatTikTokCompact(tiktokStats.heartCount)}
                  </div>
                  <div className="text-[9px] text-zinc-400 uppercase">Likes</div>
                </div>
              </div>
            </a>
          </div>
        </aside>

        {/* Main Content + Refined Global Footer */}
        <div className="min-w-0 flex-1 flex flex-col justify-between">
          <main className="min-w-0 flex-1">{children}</main>

          <footer className="mt-12 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-[11px] text-zinc-400">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-amber-300">
                THE REMNANT CLAN (TRC)
              </span>
              <span>· Official Digital HQ of {settings.founder_name}</span>
              <span className="hidden sm:inline">
                · LIVE Mon–Sun @ 2:00 PM &amp; 8:00 PM WAT
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link href="/passport" className="hover:text-amber-300 transition">
                Verify Clan Seal
              </Link>
              <Link href="/alerts" className="hover:text-amber-300 transition">
                Alert Opt-In / Opt-Out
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

      {/* Mobile Categorized Slide-Over Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative ml-auto flex h-full w-80 max-w-[86vw] flex-col bg-[#0c0c12] border-l border-amber-400/20 p-5 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <TrcLogo size="sm" />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isClanAdmin(currentUser?.role) && (
              <Link
                href="/admin"
                onClick={() => setDrawerOpen(false)}
                className="mt-4 flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-extrabold text-rose-200 bg-rose-500/15 border border-rose-500/35"
              >
                <span className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  <span>Command Center (Admin)</span>
                </span>
              </Link>
            )}

            <nav className="mt-4 space-y-4 flex-1">
              {NAV_GROUPS.map((group) => (
                <div key={group.section} className="space-y-1">
                  <div className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-zinc-500">
                    {group.section}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isRouteActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                          active
                            ? "bg-amber-400/15 text-amber-200 border border-amber-400/35"
                            : "text-zinc-300 hover:bg-white/5"
                        }`}
                      >
                        <span className="flex items-center gap-3 truncate">
                          <Icon className="h-4 w-4 text-amber-300 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.href === "/messages" && unreadDmCount > 0 && (
                          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[9px] font-black text-black tabular-nums shrink-0">
                            {unreadDmCount > 99 ? "99+" : unreadDmCount}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="pt-4 mt-4 border-t border-white/10">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-zinc-200 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" /> Sign Out (@{currentUser.username})
                </button>
              ) : (
                <Link
                  href="/auth"
                  onClick={() => setDrawerOpen(false)}
                  className="w-full trc-gold-btn flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs"
                >
                  <LogIn className="h-4 w-4" /> Register / Sign In
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upgraded Mobile Native Dock */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 flex items-center justify-around border-t border-amber-400/20 bg-[#07070b]/95 backdrop-blur-xl px-2 py-1.5">
        {[
          { href: "/", label: "HQ", icon: Home },
          { href: "/battles", label: "Battles", icon: Swords },
          { href: "/live", label: "LIVE", icon: Radio, center: true },
          { href: "/coins", label: "Coins", icon: Coins },
          {
            href: currentUser ? "/dashboard" : "/auth",
            label: currentUser ? "Workspace" : "Join",
            icon: LayoutDashboard,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = isRouteActive(tab.href);
          if (tab.center) {
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className="flex flex-col items-center -mt-4"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl trc-gold-btn shadow-lg">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="mt-0.5 text-[10px] font-extrabold text-amber-300">
                  {tab.label}
                </span>
              </Link>
            );
          }
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-semibold transition ${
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
