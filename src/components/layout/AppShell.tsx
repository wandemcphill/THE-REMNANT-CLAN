"use client";

import { useState } from "react";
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
} from "lucide-react";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { TopAdvertiserBar } from "@/components/layout/TopAdvertiserBar";
import { ReferralTracker } from "@/components/referrals/ReferralTracker";
import { formatTikTokCompact, type MumcyTikTokStats } from "@/lib/tiktok-stats";
import type { ClanSettings, Profile } from "@/types/database";
import { CLAN_CONFIG, ROLE_META, isClanAdmin } from "@/lib/clan-config";
import { createClient } from "@/lib/supabase/client";

interface AppShellProps {
  children: React.ReactNode;
  currentUser: Profile | null;
  settings: ClanSettings;
  registeredCount: number;
  helpedCount: number;
  tiktokStats: MumcyTikTokStats;
}

const NAV_ITEMS = [
  { href: "/", label: "HQ Home", icon: Home },
  { href: "/dashboard", label: "My Dashboard", icon: LayoutDashboard },
  { href: "/live", label: "LIVE Dashboard", icon: Radio, highlight: true },
  { href: "/live/stage", label: "TV Stage & Spin Wheel", icon: Tv, highlight: true },
  { href: "/quizzes", label: "Bible & Fun Quizzes", icon: BookOpen },
  { href: "/clinic", label: "TikTok Coach Clinic", icon: Stethoscope },
  { href: "/referrals", label: "Invite & Earn (+50 Pts)", icon: UserPlus },
  { href: "/coins", label: "TikTok Coin Market", icon: Coins },
  { href: "/cashout", label: "Coin Cash-Out Desk", icon: Banknote },
  { href: "/tutorials", label: "TikTok How-To Videos", icon: GraduationCap },
  { href: "/battles", label: "Box Games Arena", icon: Swords },
  { href: "/albums", label: "Photo Albums & Clips", icon: Images },
  { href: "/giveaways", label: "Giveaways & Raffles", icon: Gift },
  { href: "/birthdays", label: "Birthdays & Wishes", icon: Cake },
  { href: "/help", label: "Help Segment", icon: HeartHandshake },
  { href: "/gifters", label: "Gifters & Destiny Helpers", icon: Crown },
  { href: "/partners", label: "Partners & Sponsors", icon: Building2 },
  { href: "/subscribers", label: "Subscribers List", icon: Users },
  { href: "/affiliates", label: "Affiliate Creator Hub", icon: Globe2 },
  { href: "/missions", label: "Mission Center", icon: Target },
  { href: "/passport", label: "Clan Passport & Seal", icon: IdCard },
  { href: "/messages", label: "Leadership DMs", icon: MessageSquareLock },
  { href: "/advertise", label: "Advertise With TRC", icon: Megaphone },
  { href: "/download", label: "Download Mobile App", icon: Smartphone },
];

export function AppShell({
  children,
  currentUser,
  settings,
  registeredCount,
  helpedCount,
  tiktokStats,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setDrawerOpen(false);
    router.push("/");
    router.refresh();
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
      />

      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between border-b border-white/10 bg-[#0a0a0f]/95 px-4 py-3">
        <Link href="/">
          <TrcLogo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          {currentUser ? (
            <Link
              href="/passport"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{currentUser.loyalty_points.toLocaleString()} pts</span>
            </Link>
          ) : (
            <Link
              href="/auth"
              className="trc-gold-btn rounded-xl px-3.5 py-1.5 text-xs"
            >
              Join Clan
            </Link>
          )}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-200"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-3 sm:px-6 py-5 pb-24 lg:pb-10">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 flex-col justify-between sticky top-14 h-[calc(100vh-4.5rem)] pb-4">
          <div className="space-y-5 overflow-y-auto no-scrollbar pr-1">
            <div className="px-1 pt-1">
              <Link href="/">
                <TrcLogo size="md" />
              </Link>
            </div>

            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" || item.href === "/live"
                    ? pathname === item.href
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-amber-400/20 via-amber-400/10 to-transparent text-amber-200 border border-amber-400/35"
                        : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100 border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon
                        className={`h-4 w-4 ${
                          active
                            ? "text-amber-300"
                            : item.highlight
                            ? "text-rose-400"
                            : "text-zinc-400"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {item.highlight && settings.is_live_now && (
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                    )}
                  </Link>
                );
              })}

              {isClanAdmin(currentUser?.role) && (
                <Link
                  href="/admin"
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                    pathname.startsWith("/admin")
                      ? "bg-rose-500/20 text-rose-200 border border-rose-400/40"
                      : "text-rose-300 hover:bg-rose-500/10 border border-rose-500/20"
                  }`}
                >
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  <span>Command Center (Admin)</span>
                </Link>
              )}
            </nav>
          </div>

          {/* Current User / Auth Card */}
          <div className="pt-3 border-t border-white/10">
            {currentUser ? (
              <div className="trc-card rounded-2xl p-3.5">
                <div className="flex items-center gap-3">
                  <Link
                    href={`/profile/${currentUser.username}`}
                    className="h-10 w-10 shrink-0 rounded-full overflow-hidden border border-amber-400/50 bg-zinc-900 flex items-center justify-center text-sm font-bold text-amber-300"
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
                      href={`/profile/${currentUser.username}`}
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
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[11px]">
                  <div className="rounded-lg bg-black/40 py-1.5 border border-white/5">
                    <div className="font-extrabold text-amber-300">
                      {currentUser.loyalty_points.toLocaleString()}
                    </div>
                    <div className="text-[9px] text-zinc-400 uppercase">Points</div>
                  </div>
                  <div className="rounded-lg bg-black/40 py-1.5 border border-white/5">
                    <div className="font-extrabold text-emerald-300">
                      {currentUser.raffle_tickets}
                    </div>
                    <div className="text-[9px] text-zinc-400 uppercase">Tickets</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="trc-card-glow rounded-2xl p-4 text-center">
                <div className="text-xs font-bold text-white">
                  Be Counted in {CLAN_CONFIG.shortCode}
                </div>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Username + password only. Join Box Battles, Giveaways &amp; claim your Clan Passport.
                </p>
                <Link
                  href="/auth"
                  className="mt-3 w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs"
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
              className="mt-2.5 block rounded-2xl border border-amber-400/25 bg-white/[0.03] p-3 hover:border-amber-400/50 transition"
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-200">
                <span>{settings.founder_name} on TikTok</span>
                <ExternalLink className="h-3 w-3 text-amber-300" />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-lg bg-black/45 py-1.5 border border-white/5">
                  <div className="text-xs font-black text-white tabular-nums">
                    {formatTikTokCompact(tiktokStats.followerCount)}
                  </div>
                  <div className="text-[9px] text-zinc-400 uppercase">Followers</div>
                </div>
                <div className="rounded-lg bg-black/45 py-1.5 border border-white/5">
                  <div className="text-xs font-black text-rose-300 tabular-nums inline-flex items-center gap-1">
                    <Heart className="h-2.5 w-2.5 fill-rose-400/40 text-rose-400" />
                    {formatTikTokCompact(tiktokStats.heartCount)}
                  </div>
                  <div className="text-[9px] text-zinc-400 uppercase">Total Likes</div>
                </div>
              </div>
            </a>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1">{children}</main>
      </div>

      {/* Mobile Slide-Over Drawer */}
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
                className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-4 space-y-1 flex-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" || item.href === "/live"
                    ? pathname === item.href
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                      active
                        ? "bg-amber-400/15 text-amber-200 border border-amber-400/35"
                        : "text-zinc-300 hover:bg-white/5"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-amber-300" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}

              {isClanAdmin(currentUser?.role) && (
                <Link
                  href="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-rose-300 bg-rose-500/10 border border-rose-500/30"
                >
                  <ShieldAlert className="h-4 w-4 text-rose-400" />
                  <span>Command Center (Admin)</span>
                </Link>
              )}
            </nav>

            <div className="pt-4 border-t border-white/10">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-zinc-200"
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

      {/* Mobile Native-App Bottom Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 flex items-center justify-around border-t border-amber-400/20 bg-[#07070b]/95 backdrop-blur-xl px-2 py-2">
        {[
          { href: "/", label: "HQ", icon: Home },
          { href: "/live", label: "LIVE", icon: Radio },
          { href: "/battles", label: "Battles", icon: Swords },
          { href: "/giveaways", label: "Giveaways", icon: Gift },
          { href: "/passport", label: "Passport", icon: IdCard },
        ].map((tab) => {
          const Icon = tab.icon;
          const active =
            tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center gap-1 px-3 py-1 text-[10px] font-semibold transition ${
                active ? "text-amber-300" : "text-zinc-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
