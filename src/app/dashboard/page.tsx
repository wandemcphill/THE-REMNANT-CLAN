import Link from "next/link";
import { redirect } from "next/navigation";
import {
  LayoutDashboard,
  Sparkles,
  Ticket,
  Flame,
  Banknote,
  Coins,
  HeartHandshake,
  Gift,
  Trophy,
  Cake,
  Target,
  Crown,
  ArrowRight,
  IdCard,
  MessageSquareLock,
  Megaphone,
  Swords,
  ShieldAlert,
  Palette,
  UserPlus,
  Stethoscope,
  Tv,
  BookOpen,
  BellRing,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type {
  AdCampaign,
  AffiliateCommunity,
  CoinCashoutRequest,
  CoinListing,
  HelpRequest,
  MemberAudienceCrm,
  Profile,
} from "@/types/database";
import {
  canDirectMessageFounder,
  canPublishControlledPosts,
  isClanAdmin,
  isClanStaff,
  ROLE_META,
} from "@/lib/clan-config";
import { CheckinButton } from "@/components/dashboard/CheckinButton";
import { RoleToolsWorkbench } from "@/components/dashboard/RoleToolsWorkbench";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { SubtleAudiencePrompt } from "@/components/crm/SubtleAudiencePrompt";
import { getMumcyTikTokStats } from "@/lib/tiktok-stats";

const CASHOUT_LABEL: Record<string, string> = {
  pending_transfer: "Awaiting coins",
  verifying: "Verifying",
  processing_payout: "Paying out",
  paid: "Paid",
  declined: "Declined",
  cancelled: "Cancelled",
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth");

  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: me },
    { data: cashouts },
    { data: listings },
    { data: helps },
    { data: entries },
    { data: pins },
    { data: wishes },
    { data: missionsDone },
    { count: missionsTotal },
    { count: postsCount },
    { count: unreadDms },
    { data: myCampaigns },
    { data: myAffiliate },
    { count: openAdminCashouts },
    { count: pendingVerifications },
    { count: pendingHelps },
    tiktokStats,
    { data: crmRow },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase
      .from("coin_cashout_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("coin_listings")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("help_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("giveaway_entries").select("id, is_winner").eq("user_id", user.id),
    supabase.from("recharge_pins").select("id").eq("winner_user_id", user.id),
    supabase
      .from("birthday_wishes")
      .select("id, wish_message, sender:profiles!birthday_wishes_sender_id_fkey(username)")
      .eq("celebrant_id", user.id)
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("user_missions")
      .select("id", { count: "exact", head: false })
      .eq("user_id", user.id)
      .eq("completed_date", today),
    supabase
      .from("missions")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("author_id", user.id),
    supabase
      .from("dm_messages")
      .select("id", { count: "exact", head: true })
      .eq("is_read", false)
      .neq("sender_id", user.id),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("partner_id", user.id),
    supabase
      .from("affiliate_communities")
      .select("*")
      .eq("owner_id", user.id)
      .maybeSingle(),
    supabase
      .from("coin_cashout_requests")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending_transfer", "verifying", "processing_payout"]),
    supabase
      .from("verification_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("help_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    getMumcyTikTokStats(),
    supabase
      .from("member_audience_crm")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const profile = me as Profile | null;
  if (!profile) redirect("/auth");

  const myCashouts = (cashouts || []) as CoinCashoutRequest[];
  const myListings = (listings || []) as CoinListing[];
  const myHelps = (helps || []) as HelpRequest[];
  const wins = (entries || []).filter((e) => e.is_winner).length;
  const doneToday = (missionsDone || []).length;
  const checkedInToday = profile.last_checkin_date === today;
  const lifetimePaid = myCashouts
    .filter((c) => c.status === "paid")
    .reduce((s, c) => s + Number(c.net_payout_amount), 0);

  const tiles = [
    { label: "Loyalty Points", value: profile.loyalty_points.toLocaleString(), icon: Sparkles, tone: "text-amber-300" },
    { label: "Raffle Tickets", value: String(profile.raffle_tickets), icon: Ticket, tone: "text-emerald-300" },
    { label: "Day Streak", value: `${profile.daily_streak}🔥`, icon: Flame, tone: "text-orange-400" },
    { label: "Members Recruited", value: String(profile.referrals_count ?? 0), icon: UserPlus, tone: "text-purple-300" },
    { label: "Giveaway Entries / Wins", value: `${(entries || []).length} / ${wins}`, icon: Gift, tone: "text-rose-300" },
    { label: "Missions Today", value: `${doneToday}/${missionsTotal ?? 0}`, icon: Target, tone: "text-sky-300" },
  ];

  const tools = [
    { href: "/quizzes", label: "Bible & Fun Quizzes", icon: BookOpen, show: true },
    { href: "/referrals", label: "Invite & Earn (+50 Pts)", icon: UserPlus, show: true },
    { href: "/clinic", label: "TikTok Coach Clinic", icon: Stethoscope, show: true },
    { href: "/live/stage", label: "TV Stage & Spin Wheel", icon: Tv, show: true },
    { href: "/alerts", label: "WhatsApp / Email Alerts", icon: BellRing, show: true },
    { href: "/cashout", label: "Cash Out TikTok Coins", icon: Banknote, show: true },
    { href: "/coins", label: "Coin Marketplace", icon: Coins, show: true },
    { href: "/passport", label: "Clan Passport & Seal", icon: IdCard, show: true },
    { href: "/missions", label: "Mission Center", icon: Target, show: true },
    { href: "/help", label: "Request Help", icon: HeartHandshake, show: true },
    { href: "/battles", label: "Box Games Arena", icon: Swords, show: true },
    { href: "/", label: "Publish to Clan Feed", icon: Megaphone, show: canPublishControlledPosts(profile.role) },
    { href: "/messages", label: "Leadership Inbox", icon: MessageSquareLock, show: canDirectMessageFounder(profile.role) },
    { href: "/admin/cashouts", label: "Coin Cash Desk (Staff)", icon: ShieldAlert, show: isClanAdmin(profile.role) },
    { href: "/admin", label: "Command Center", icon: Crown, show: isClanAdmin(profile.role) },
  ].filter((t) => t.show);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900 flex items-center justify-center text-xl font-black text-amber-300">
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={profile.avatar_url} alt={profile.display_name} className="h-full w-full object-cover" />
              ) : (
                profile.display_name.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                <LayoutDashboard className="h-3.5 w-3.5" /> My Workspace
              </div>
              <h1 className="text-xl sm:text-3xl font-black text-white">
                Welcome back, {profile.display_name}
              </h1>
              <span className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${ROLE_META[profile.role].badgeClass}`}>
                {ROLE_META[profile.role].label}
                {profile.is_subscriber && profile.role === "member" ? " · Subscriber" : ""}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-3">
            <CheckinButton alreadyClaimedToday={checkedInToday} />
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              <Palette className="h-3.5 w-3.5 text-amber-300" /> Theme:
              <ThemeSwitcher compact />
            </div>
          </div>
        </div>
      </section>

      {/* Mumcy Imisi Official TikTok Followers & Total Likes */}
      <MumcyTikTokStatsBanner stats={tiktokStats} />

      {/* Subtle Audience Demographics & Direct WhatsApp/Email LIVE Link Opt-In */}
      <SubtleAudiencePrompt existingCrm={(crmRow as MemberAudienceCrm | null) ?? null} />

      {/* KPI tiles */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <div key={t.label} className="trc-card rounded-2xl p-4">
              <Icon className={`h-4 w-4 ${t.tone}`} />
              <div className="mt-2 text-xl font-black text-white tabular-nums">{t.value}</div>
              <div className="text-[11px] text-zinc-400">{t.label}</div>
            </div>
          );
        })}
      </section>

      {/* Role-Adaptive Interactive Workbench Tools */}
      <RoleToolsWorkbench
        profile={profile}
        myListings={myListings}
        myCampaigns={(myCampaigns || []) as AdCampaign[]}
        myAffiliate={(myAffiliate as AffiliateCommunity | null) ?? null}
        openAdminCounts={
          isClanAdmin(profile.role)
            ? {
                openCashouts: openAdminCashouts ?? 0,
                pendingVerifications: pendingVerifications ?? 0,
                pendingHelps: pendingHelps ?? 0,
              }
            : undefined
        }
      />

      {/* Quick tools */}
      <section>
        <h2 className="text-sm font-extrabold text-white mb-2.5">Your Tools</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {tools.map((t) => {
            const Icon = t.icon;
            return (
              <Link
                key={t.href + t.label}
                href={t.href}
                className="trc-card rounded-xl p-3.5 flex items-center gap-2.5 hover:border-amber-400/50 transition"
              >
                <Icon className="h-4 w-4 text-amber-300 shrink-0" />
                <span className="text-xs font-bold text-white leading-tight">{t.label}</span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cash-outs */}
        <section className="trc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Banknote className="h-4 w-4 text-emerald-400" /> Coin Cash-Outs
            </h2>
            <Link href="/cashout" className="text-[11px] font-bold text-amber-300 hover:underline">
              New request →
            </Link>
          </div>
          {lifetimePaid > 0 && (
            <div className="text-xs text-emerald-300 font-bold">
              Lifetime paid out: ₦{lifetimePaid.toLocaleString()} (NGN requests shown)
            </div>
          )}
          {myCashouts.length === 0 ? (
            <p className="text-xs text-zinc-400">No cash-outs yet — convert your TikTok coins to cash in minutes.</p>
          ) : (
            myCashouts.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs">
                <div>
                  <div className="font-mono font-bold text-amber-300">{c.reference_code}</div>
                  <div className="text-[11px] text-zinc-400">{c.coins_amount.toLocaleString()} coins</div>
                </div>
                <div className="text-right">
                  <div className="font-black text-white">{Number(c.net_payout_amount).toLocaleString()} {c.payout_currency}</div>
                  <div className="text-[11px] text-zinc-400">{CASHOUT_LABEL[c.status]}</div>
                </div>
              </div>
            ))
          )}
        </section>

        {/* Coin listings */}
        <section className="trc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Coins className="h-4 w-4 text-amber-300" /> My Coin Marketplace Listings
            </h2>
            <Link href="/coins" className="text-[11px] font-bold text-amber-300 hover:underline">
              Marketplace →
            </Link>
          </div>
          {myListings.length === 0 ? (
            <p className="text-xs text-zinc-400">You have no active buy/sell listings.</p>
          ) : (
            myListings.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs">
                <div className="min-w-0 pr-2">
                  <div className="font-bold text-white truncate">{l.title}</div>
                  <div className="text-[11px] text-zinc-400">
                    {l.listing_type === "sell_coins" ? "Selling" : "Buying"} · {l.coins_amount.toLocaleString()} coins
                  </div>
                </div>
                <span className="font-black text-amber-300 shrink-0">₦{Number(l.rate_per_1000).toLocaleString()}/1k</span>
              </div>
            ))
          )}
        </section>

        {/* Help */}
        <section className="trc-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
              <HeartHandshake className="h-4 w-4 text-rose-400" /> My Help Requests
            </h2>
            <Link href="/help" className="text-[11px] font-bold text-amber-300 hover:underline">
              Help queue →
            </Link>
          </div>
          {myHelps.length === 0 ? (
            <p className="text-xs text-zinc-400">No help requests submitted.</p>
          ) : (
            myHelps.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs">
                <span className="font-bold text-white truncate pr-2">{h.title}</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200 shrink-0">
                  {h.status}
                </span>
              </div>
            ))
          )}
        </section>

        {/* Activity */}
        <section className="trc-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-300" /> Activity &amp; Rewards
          </h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-black/40 border border-white/10 py-2.5">
              <div className="text-base font-black text-white">{pins?.length ?? 0}</div>
              <div className="text-[10px] text-zinc-400">PINs Won</div>
            </div>
            <div className="rounded-xl bg-black/40 border border-white/10 py-2.5">
              <div className="text-base font-black text-white">{postsCount ?? 0}</div>
              <div className="text-[10px] text-zinc-400">Posts</div>
            </div>
            <div className="rounded-xl bg-black/40 border border-white/10 py-2.5">
              <div className="text-base font-black text-white">{unreadDms ?? 0}</div>
              <div className="text-[10px] text-zinc-400">Unread DMs</div>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <Cake className="h-4 w-4 text-rose-300" /> Birthday wishes received
          </div>
          {(wishes || []).length === 0 ? (
            <p className="text-xs text-zinc-400">
              {profile.birth_day ? "No wishes yet." : "Add your birthday in your Passport so the Clan can celebrate you."}
            </p>
          ) : (
            (wishes || []).map((w) => (
              <p key={w.id} className="text-[11px] text-zinc-300 rounded-lg bg-black/40 border border-white/5 px-3 py-1.5">
                {w.wish_message}
              </p>
            ))
          )}
          {isClanStaff(profile.role) && (
            <Link href="/battles" className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline">
              Moderation queue in Arena <ArrowRight className="h-3 w-3" />
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}
