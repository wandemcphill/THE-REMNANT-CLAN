"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
  UserPlus,
  Stethoscope,
  Tv,
  BookOpen,
  BellRing,
  Copy,
  Check,
  Camera,
  UserCog,
  Wallet,
  Activity,
  Save,
  ShieldCheck,
  Clapperboard,
  Compass,
  CalendarClock,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type {
  AdCampaign,
  AffiliateCommunity,
  BoxApplication,
  CoachingBooking,
  CoinCashoutRequest,
  CoinListing,
  CoinTraderSubscription,
  HelpRequest,
  MemberAudienceCrm,
  Mission,
  Profile,
  RechargePin,
} from "@/types/database";
import {
  canDirectMessageFounder,
  canPublishControlledPosts,
  isClanAdmin,
  MONTH_NAMES,
  ROLE_META,
} from "@/lib/clan-config";
import { RoleToolsWorkbench } from "@/components/dashboard/RoleToolsWorkbench";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { SubtleAudiencePrompt } from "@/components/crm/SubtleAudiencePrompt";
import type { MumcyTikTokStats } from "@/lib/tiktok-stats";
import {
  COUNTRIES_AND_DIASPORA,
  NIGERIAN_STATES_OF_ORIGIN,
} from "@/lib/geography";

type WorkspaceTab = "overview" | "wallet" | "activity" | "settings";

const CASHOUT_STEPS: CoinCashoutRequest["status"][] = [
  "pending_transfer",
  "verifying",
  "processing_payout",
  "paid",
];

const CASHOUT_LABEL: Record<string, string> = {
  pending_transfer: "Awaiting Coins",
  verifying: "Verifying Transfer",
  processing_payout: "Sending Bank Payout",
  paid: "Paid Out ✓",
  declined: "Declined",
  cancelled: "Cancelled",
};

interface DashboardWorkspaceClientProps {
  profile: Profile;
  tiktokStats: MumcyTikTokStats;
  existingCrm: MemberAudienceCrm | null;
  myCashouts: CoinCashoutRequest[];
  myListings: CoinListing[];
  myHelps: HelpRequest[];
  myWonPins: RechargePin[];
  myBattleApps: (BoxApplication & { event?: { title: string } | null })[];
  myClinicBookings: CoachingBooking[];
  myWishes: { id: string; wish_message: string; sender?: { username: string } | null }[];
  myCampaigns: AdCampaign[];
  myAffiliate: AffiliateCommunity | null;
  mySubscribedCommunities?: {
    id: string;
    slug: string;
    community_name: string;
    host_name: string;
  }[];
  myCoinSubscription?: CoinTraderSubscription | null;
  giveawayEntriesCount: number;
  giveawayWinsCount: number;
  activeMissions: Mission[];
  completedMissionIdsToday: string[];
  missionsDoneToday: number;
  missionsTotal: number;
  postsCount: number;
  unreadDms: number;
  checkedInToday: boolean;
  openAdminCounts?: {
    openCashouts: number;
    pendingVerifications: number;
    pendingHelps: number;
    totalMembers?: number;
    optedInContacts?: number;
    publishedSpotlights?: number;
    openClinicBookings?: number;
  };
}

export function DashboardWorkspaceClient({
  profile: initialProfile,
  tiktokStats,
  existingCrm,
  myCashouts,
  myListings,
  myHelps,
  myWonPins,
  myBattleApps,
  myClinicBookings,
  myWishes,
  myCampaigns,
  myAffiliate,
  mySubscribedCommunities = [],
  myCoinSubscription = null,
  giveawayEntriesCount,
  giveawayWinsCount,
  activeMissions,
  completedMissionIdsToday: initialCompletedMissionIds,
  missionsTotal,
  postsCount,
  unreadDms,
  checkedInToday: initialCheckedIn,
  openAdminCounts,
}: DashboardWorkspaceClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<WorkspaceTab>("overview");
  const [profile, setProfile] = useState<Profile>(initialProfile);

  // Optimistic Daily Check-In & Inline Missions State
  const [checkedIn, setCheckedIn] = useState(initialCheckedIn);
  const [points, setPoints] = useState(initialProfile.loyalty_points);
  const [tickets, setTickets] = useState(initialProfile.raffle_tickets);
  const [streak, setStreak] = useState(initialProfile.daily_streak);
  const [doneMissionIds, setDoneMissionIds] = useState<string[]>(
    initialCompletedMissionIds
  );
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [checkinToast, setCheckinToast] = useState<string | null>(null);

  // Personal Invite Link Copy
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copiedPinId, setCopiedPinId] = useState<string | null>(null);

  // Self-Service Profile & Avatar Editor State
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [displayName, setDisplayName] = useState(initialProfile.display_name);
  const [tiktokHandle, setTiktokHandle] = useState(
    initialProfile.tiktok_handle || `@${initialProfile.username}`
  );
  const [city, setCity] = useState(initialProfile.city || "");
  const [country, setCountry] = useState(initialProfile.country || "Nigeria");
  const [stateOfOrigin, setStateOfOrigin] = useState(
    initialProfile.state_of_origin || ""
  );
  const [birthDay, setBirthDay] = useState(
    initialProfile.birth_day ? String(initialProfile.birth_day) : ""
  );
  const [birthMonth, setBirthMonth] = useState(
    initialProfile.birth_month ? String(initialProfile.birth_month) : ""
  );
  const [bio, setBio] = useState(initialProfile.bio || "");
  const [businessName, setBusinessName] = useState(
    initialProfile.business_name || ""
  );
  const [businessDesc, setBusinessDesc] = useState(
    initialProfile.business_description || ""
  );
  const [websiteUrl, setWebsiteUrl] = useState(
    initialProfile.social_links?.website || ""
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const inviteUrl = `${origin}/auth?ref=${encodeURIComponent(profile.username)}`;

  async function handleClaimCheckin() {
    setCheckinBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("claim_daily_checkin");
    setCheckinBusy(false);
    if (error) {
      setCheckinToast(error.message);
      return;
    }
    setCheckedIn(true);
    if (typeof data?.loyalty_points === "number") {
      setPoints(data.loyalty_points);
    } else if (!data?.already_claimed) {
      setPoints((p) => p + 20);
    }
    if (typeof data?.streak === "number") {
      setStreak(data.streak);
    }
    setCheckinToast(
      data?.already_claimed
        ? `Already checked in today · 🔥 ${data.streak}-day streak`
        : `+20 Loyalty Points claimed! · 🔥 ${data?.streak}-day streak`
    );
    router.refresh();
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadClanMedia(file, "avatar");
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: uploaded.url })
        .eq("id", profile.id);
      if (!error) {
        setProfile((prev) => ({ ...prev, avatar_url: uploaded.url }));
        setProfileMsg("✓ Profile photo updated!");
        router.refresh();
      }
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : "Avatar upload failed");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    const supabase = createClient();
    const cleanHandle = tiktokHandle.trim().startsWith("@")
      ? tiktokHandle.trim()
      : `@${tiktokHandle.trim()}`;

    const updates = {
      display_name: displayName.trim() || profile.username,
      tiktok_handle: cleanHandle,
      city: city.trim() || null,
      residence_state: city.trim() || null,
      country: country.trim() || null,
      state_of_origin: stateOfOrigin.trim() || null,
      birth_day: birthDay ? parseInt(birthDay, 10) : null,
      birth_month: birthMonth ? parseInt(birthMonth, 10) : null,
      bio: bio.trim() || null,
      business_name: businessName.trim() || null,
      business_description: businessDesc.trim() || null,
      social_links: {
        ...profile.social_links,
        website: websiteUrl.trim() || undefined,
      },
    };

    const { error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", profile.id);

    setSavingProfile(false);
    if (error) {
      setProfileMsg(`Error: ${error.message}`);
      return;
    }
    setProfile((prev) => ({ ...prev, ...updates }));
    setProfileMsg("✓ Profile details saved & live across TRC!");
    router.refresh();
  }

  const kpiTiles = [
    {
      label: "Loyalty Points",
      value: points.toLocaleString(),
      icon: Sparkles,
      tone: "text-amber-300",
      onClick: () => setTab("wallet"),
    },
    {
      label: "Raffle Tickets",
      value: String(tickets),
      icon: Ticket,
      tone: "text-emerald-300",
      onClick: () => setTab("wallet"),
    },
    {
      label: "Daily Streak",
      value: `${streak}🔥`,
      icon: Flame,
      tone: "text-orange-400",
      onClick: () => setTab("overview"),
    },
    {
      label: "Clan Recruits",
      value: String(profile.referrals_count ?? 0),
      icon: UserPlus,
      tone: "text-purple-300",
      href: "/referrals",
    },
    {
      label: "Giveaways / Wins",
      value: `${giveawayEntriesCount} / ${giveawayWinsCount}`,
      icon: Gift,
      tone: "text-rose-300",
      href: "/giveaways",
    },
    {
      label: "Missions Today",
      value: `${doneMissionIds.length}/${missionsTotal}`,
      icon: Target,
      tone: "text-sky-300",
      href: "/missions",
    },
  ];

  const quickTools = [
    { href: "/quizzes", label: "Bible & Fun Quizzes", sub: "Live auto-scoring", icon: BookOpen, show: true },
    { href: "/trailers", label: "Movie Trailers", sub: "Watch & full films", icon: Clapperboard, show: true },
    { href: "/cashout", label: "Cash Out Coins", sub: "Convert to NGN/USD/GBP", icon: Banknote, show: true },
    { href: "/coins", label: "Coin Marketplace", sub: "₦3k/mo buy & sell pass", icon: Coins, show: true },
    { href: "/directory", label: "Community & Diaspora", sub: "UK, Canada & Nigeria", icon: Compass, show: true },
    { href: "/clinic", label: "TikTok Coach Clinic", sub: "Unlock LIVE & audits", icon: Stethoscope, show: true },
    { href: "/live/stage", label: "TV Stage & Wheel", sub: "Spin wheel & scoreboard", icon: Tv, show: true },
    { href: "/battles", label: "Box Games Arena", sub: "Apply, Q&A & 9:16 flyers", icon: Swords, show: true },
    { href: "/passport", label: "Passport & Seal", sub: profile.seal_serial_code, icon: IdCard, show: true },
    { href: "/help", label: "Help Segment", sub: "Community welfare", icon: HeartHandshake, show: true },
    { href: "/", label: "Publish Feed Post", sub: "Photos & ≤2m clips", icon: Megaphone, show: canPublishControlledPosts(profile.role) },
    {
      href: "/messages",
      label: "Direct Messages",
      sub: `${unreadDms} unread`,
      icon: MessageSquareLock,
      show:
        canDirectMessageFounder(profile.role) ||
        mySubscribedCommunities.length > 0,
    },
    { href: "/admin/audience", label: "Audience CRM & Blast", sub: "Gender/Age & LIVE URL", icon: BellRing, show: isClanAdmin(profile.role) },
    { href: "/admin", label: "Command Center", sub: "Roles & verifications", icon: Crown, show: isClanAdmin(profile.role) },
  ].filter((t) => t.show);

  const lifetimePaidNgn = myCashouts
    .filter((c) => c.status === "paid" && c.payout_currency === "NGN")
    .reduce((sum, c) => sum + Number(c.net_payout_amount), 0);

  const walletCount = myCashouts.length + myListings.length + myWonPins.length;
  const activityCount =
    myBattleApps.length + myClinicBookings.length + myHelps.length;
  const streakCycle =
    streak % 5 === 0 ? (checkedIn ? 5 : 0) : streak % 5;
  const daysToNextTicket =
    streak % 5 === 0 && checkedIn ? 0 : 5 - (streak % 5);

  const tierInfo =
    points >= 5000
      ? {
          name: "Royal Sovereign",
          nextLabel: "Max Clan Prestige Reached",
          pct: 100,
          accent: "text-amber-300",
        }
      : points >= 1000
      ? {
          name: "Gold Pillar",
          nextLabel: `${(5000 - points).toLocaleString()} pts to Royal Sovereign`,
          pct: Math.round(((points - 1000) / 4000) * 100),
          accent: "text-amber-200",
        }
      : points >= 250
      ? {
          name: "Silver Vanguard",
          nextLabel: `${(1000 - points).toLocaleString()} pts to Gold Pillar`,
          pct: Math.round(((points - 250) / 750) * 100),
          accent: "text-sky-300",
        }
      : {
          name: "Bronze Initiate",
          nextLabel: `${(250 - points).toLocaleString()} pts to Silver Vanguard`,
          pct: Math.round((points / 250) * 100),
          accent: "text-emerald-300",
        };

  async function handleQuickClaimMission(mission: Mission) {
    if (doneMissionIds.includes(mission.id)) return;
    setClaimingMissionId(mission.id);
    if (mission.action_url && mission.action_url.startsWith("http")) {
      window.open(mission.action_url, "_blank", "noopener,noreferrer");
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("complete_clan_mission", {
      p_mission_id: mission.id,
      p_proof: "dashboard_quick_claim",
    });
    setClaimingMissionId(null);
    if (!error && !data?.already_completed) {
      setDoneMissionIds((prev) => [...prev, mission.id]);
      setPoints((p) => p + (mission.points_reward || 0));
      setTickets((t) => t + (mission.raffle_reward || 0));
      setCheckinToast(
        `✓ Mission completed! +${mission.points_reward} Points${
          mission.raffle_reward ? ` & +${mission.raffle_reward} Raffle Ticket` : ""
        }!`
      );
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Executive Identity, Streak & Invite Header */}
      <section className="trc-card-glow rounded-3xl p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <label
              title="Click to upload a new profile picture"
              className="group relative h-16 w-16 sm:h-20 sm:w-20 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900 flex items-center justify-center text-xl font-black text-amber-300 cursor-pointer shrink-0 shadow-xl"
            >
              {profile.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatar_url}
                  alt={profile.display_name}
                  className="h-full w-full object-cover"
                />
              ) : (
                profile.display_name.slice(0, 2).toUpperCase()
              )}
              <span className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                <Camera className="h-5 w-5 text-amber-300" />
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </label>

            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-amber-300">
                <LayoutDashboard className="h-3.5 w-3.5" /> Personal Command Workspace
              </div>
              <h1 className="text-xl sm:text-3xl font-black text-white leading-tight">
                {profile.display_name}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                    ROLE_META[profile.role].badgeClass
                  }`}
                >
                  {ROLE_META[profile.role].label}
                  {profile.is_subscriber && profile.role === "member"
                    ? " · Subscriber"
                    : ""}
                </span>
                <Link
                  href={`/verify/${profile.seal_serial_code}`}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-mono font-bold text-emerald-300 hover:bg-emerald-500/20"
                >
                  <ShieldCheck className="h-3 w-3" /> {profile.seal_serial_code}
                </Link>
                {uploadingAvatar && (
                  <span className="text-[11px] text-amber-300 font-semibold">
                    Uploading photo...
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={checkinBusy}
              onClick={handleClaimCheckin}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer disabled:opacity-60"
            >
              <Flame className="h-4 w-4" />
              <span>
                {checkedIn ? "Checked In Today ✓" : "Daily Check-In (+20 Pts)"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab("settings")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-zinc-200 hover:border-amber-400/45 cursor-pointer"
            >
              <UserCog className="h-4 w-4 text-amber-300" />
              <span>Edit Profile</span>
            </button>
          </div>
        </div>

        {checkinToast && (
          <p className="text-xs font-bold text-emerald-300">{checkinToast}</p>
        )}

        {/* Clan Prestige Tier & XP Progress Bar */}
        <div className="rounded-2xl border border-white/10 bg-black/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Crown className={`h-4 w-4 ${tierInfo.accent}`} />
            <span className="font-extrabold text-white">
              Clan Prestige: <span className={tierInfo.accent}>{tierInfo.name}</span>
            </span>
            <span className="text-zinc-400 hidden sm:inline">
              · {tierInfo.nextLabel}
            </span>
          </div>
          <div className="w-full sm:w-52">
            <div className="h-2 rounded-full bg-black/60 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-amber-300 to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.max(6, tierInfo.pct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Compact Invite Link Bar + Workspace Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
          <div className="inline-flex flex-wrap rounded-2xl border border-white/10 bg-black/45 p-1 gap-1">
            {(
              [
                { id: "overview", label: "Overview", badge: 0, icon: LayoutDashboard },
                {
                  id: "wallet",
                  label: "Wallet & Coins",
                  badge: walletCount,
                  icon: Wallet,
                },
                {
                  id: "activity",
                  label: "My Activity",
                  badge: activityCount,
                  icon: Activity,
                },
                {
                  id: "settings",
                  label: "Profile & Preferences",
                  badge: 0,
                  icon: UserCog,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? "bg-amber-400 text-black shadow"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums ${
                        active
                          ? "bg-black/20 text-black"
                          : "bg-amber-400/20 text-amber-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteUrl).catch(() => {});
              setCopiedInvite(true);
              setTimeout(() => setCopiedInvite(false), 2200);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20 cursor-pointer"
          >
            {copiedInvite ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Invite Link Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-amber-300" />
                <span>Copy Invite Link (+50 Pts)</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-6 trc-fade-in">
          {/* 6 Interactive KPI Tiles */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {kpiTiles.map((t) => {
              const Icon = t.icon;
              const inner = (
                <div className="trc-card rounded-2xl p-4 h-full hover:border-amber-400/45 transition text-left">
                  <Icon className={`h-4 w-4 ${t.tone}`} />
                  <div className="mt-2 text-xl font-black text-white tabular-nums">
                    {t.value}
                  </div>
                  <div className="text-[11px] text-zinc-400">{t.label}</div>
                </div>
              );
              if (t.href) {
                return (
                  <Link key={t.label} href={t.href}>
                    {inner}
                  </Link>
                );
              }
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={t.onClick}
                  className="cursor-pointer text-left"
                >
                  {inner}
                </button>
              );
            })}
          </section>

          <SubtleAudiencePrompt existingCrm={existingCrm} />

          {/* Affiliate Host Studio & Multi-Community Subscriptions */}
          {(myAffiliate || mySubscribedCommunities.length > 0) && (
            <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3 border border-indigo-400/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-black text-white flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-300" />
                  <span>
                    {myAffiliate
                      ? `My Affiliate Hub: ${myAffiliate.community_name}`
                      : `My Subscribed Affiliate Communities (${mySubscribedCommunities.length})`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {myAffiliate && (
                    <Link
                      href={`/affiliates/${myAffiliate.slug}?tab=studio`}
                      className="trc-gold-btn rounded-xl px-3.5 py-2 text-xs"
                    >
                      Open My Affiliate Studio →
                    </Link>
                  )}
                  <Link
                    href="/affiliates"
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-amber-400/40"
                  >
                    Explore All Hubs
                  </Link>
                </div>
              </div>
              {mySubscribedCommunities.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {mySubscribedCommunities.map((c) => (
                    <Link
                      key={c.id}
                      href={`/affiliates/${c.slug}`}
                      className="rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3 py-1.5 text-xs font-bold text-indigo-100 hover:bg-indigo-500/25 transition"
                    >
                      {c.community_name} ({c.host_name})
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Streak Milestone + Inline 1-Tap Daily Missions Deck */}
          {activeMissions.length > 0 && (
            <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                    <Target className="h-4 w-4 text-sky-400" /> Today&apos;s Quick Missions ({doneMissionIds.length}/{activeMissions.length} Claimed)
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {daysToNextTicket === 0
                      ? "🎉 Bonus Raffle Ticket milestone reached! Keep your streak alive tomorrow."
                      : `Complete missions in 1 tap right here — ${daysToNextTicket} streak day${
                          daysToNextTicket === 1 ? "" : "s"
                        } until your next +1 Bonus Raffle Ticket.`}
                  </p>
                </div>
                <div className="w-40">
                  <div className="flex justify-between text-[10px] font-bold text-amber-300 mb-1">
                    <span>Streak Ticket Cycle</span>
                    <span>{streakCycle}/5🔥</span>
                  </div>
                  <div className="h-2 rounded-full bg-black/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all"
                      style={{ width: `${(streakCycle / 5) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {activeMissions.slice(0, 4).map((m) => {
                  const done = doneMissionIds.includes(m.id);
                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 text-xs ${
                        done
                          ? "border-emerald-400/40 bg-emerald-500/10"
                          : "border-white/10 bg-black/40"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-white truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-amber-300 font-bold mt-0.5">
                          +{m.points_reward} pts
                          {m.raffle_reward ? ` · +${m.raffle_reward} Ticket` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={done || claimingMissionId === m.id}
                        onClick={() => handleQuickClaimMission(m)}
                        className={`shrink-0 rounded-xl px-3.5 py-2 text-[11px] font-extrabold transition cursor-pointer ${
                          done
                            ? "bg-emerald-500/20 text-emerald-300 cursor-default"
                            : "trc-gold-btn"
                        }`}
                      >
                        {done
                          ? "Claimed ✓"
                          : claimingMissionId === m.id
                          ? "Claiming..."
                          : m.action_label || "Claim"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <RoleToolsWorkbench
            profile={profile}
            myListings={myListings}
            myCampaigns={myCampaigns}
            myAffiliate={myAffiliate}
            openAdminCounts={openAdminCounts}
          />

          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-extrabold text-white">
                All Platform Tools
              </h2>
              <span className="text-[11px] text-zinc-400">
                Press <kbd className="font-mono text-amber-300">Ctrl+K</kbd> anytime to search
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {quickTools.map((t) => {
                const Icon = t.icon;
                return (
                  <Link
                    key={t.href + t.label}
                    href={t.href}
                    className="trc-card rounded-2xl p-3.5 flex items-start gap-3 hover:border-amber-400/50 hover:-translate-y-0.5 transition"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 border border-amber-400/25 text-amber-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white truncate">
                        {t.label}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {t.sub}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          <MumcyTikTokStatsBanner stats={tiktokStats} />
        </div>
      )}

      {/* TAB 2: WALLET, COINS & CASH-OUTS */}
      {tab === "wallet" && (
        <div className="space-y-6 trc-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Coin Cash-Out Tracker with Visual Progress */}
            <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-emerald-400" /> Coin-to-Cash Withdrawals
                  </h2>
                  {lifetimePaidNgn > 0 && (
                    <p className="text-xs font-bold text-emerald-300 mt-0.5">
                      Lifetime Paid Out: ₦{lifetimePaidNgn.toLocaleString()}
                    </p>
                  )}
                </div>
                <Link
                  href="/cashout"
                  className="trc-gold-btn rounded-xl px-3.5 py-2 text-xs"
                >
                  + Cash Out Coins
                </Link>
              </div>

              {myCashouts.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-black/40 p-5 text-center space-y-2">
                  <p className="text-xs text-zinc-400">
                    No coin withdrawal requests yet. Convert your TikTok coins to NGN, USD, or GBP in minutes.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {myCashouts.map((c) => {
                    const stepIdx = CASHOUT_STEPS.indexOf(c.status);
                    return (
                      <div
                        key={c.id}
                        className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-amber-300">
                            {c.reference_code}
                          </span>
                          <span className="font-black text-white text-sm tabular-nums">
                            {Number(c.net_payout_amount).toLocaleString()}{" "}
                            {c.payout_currency}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span>
                            {c.coins_amount.toLocaleString()} coins → {c.payout_bank_name}
                          </span>
                          <span className="font-bold text-emerald-300">
                            {CASHOUT_LABEL[c.status]}
                          </span>
                        </div>
                        {stepIdx >= 0 && (
                          <div className="grid grid-cols-4 gap-1.5 pt-1">
                            {CASHOUT_STEPS.map((st, idx) => (
                              <div
                                key={st}
                                className={`h-1.5 rounded-full ${
                                  idx <= stepIdx
                                    ? "bg-emerald-400"
                                    : "bg-white/10"
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Won Recharge Card PIN Vault & Coin Marketplace Offers */}
            <div className="space-y-6">
              <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Gift className="h-4 w-4 text-amber-300" /> Won Recharge Card PINs ({myWonPins.length})
                  </h2>
                  <Link
                    href="/giveaways"
                    className="text-xs font-bold text-amber-300 hover:underline"
                  >
                    Giveaways →
                  </Link>
                </div>

                {myWonPins.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Enter active Recharge Card drops on{" "}
                    <Link href="/giveaways" className="text-amber-300 underline">
                      /giveaways
                    </Link>{" "}
                    — winning PINs unlock privately right here!
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {myWonPins.map((pin) => (
                      <div
                        key={pin.id}
                        className="flex items-center justify-between rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-3.5 text-xs"
                      >
                        <div>
                          <div className="font-extrabold text-white">
                            {pin.network} · {pin.denomination}
                          </div>
                          <div className="font-mono text-emerald-200 mt-0.5">
                            Dial: {pin.dial_code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard
                              .writeText(pin.dial_code)
                              .catch(() => {});
                            setCopiedPinId(pin.id);
                            setTimeout(() => setCopiedPinId(null), 2000);
                          }}
                          className="rounded-xl bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-black cursor-pointer"
                        >
                          {copiedPinId === pin.id ? "Copied!" : "Copy Code"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3 border border-amber-400/35">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-amber-300" /> ₦3,000
                    / Month Coin Trading Pass
                  </h2>
                  <Link
                    href="/coins"
                    className="trc-gold-btn rounded-xl px-3 py-1.5 text-xs"
                  >
                    {profile.role === "mumcy_imisi"
                      ? "Open Coin Desk →"
                      : myCoinSubscription &&
                        myCoinSubscription.status === "active" &&
                        new Date(myCoinSubscription.expires_at).getTime() >
                          Date.now()
                      ? "Renew (+30d) →"
                      : "Subscribe ₦3,000 →"}
                  </Link>
                </div>
                {profile.role === "mumcy_imisi" ? (
                  <p className="text-xs text-emerald-300 font-semibold">
                    ✓ Permanent Founder Coin Marketplace Pass Active.
                  </p>
                ) : myCoinSubscription &&
                  myCoinSubscription.status === "active" &&
                  new Date(myCoinSubscription.expires_at).getTime() >
                    Date.now() ? (
                  <p className="text-xs text-emerald-300 font-semibold">
                    ✓ Active Pass ·{" "}
                    {Math.max(
                      1,
                      Math.ceil(
                        (new Date(myCoinSubscription.expires_at).getTime() -
                          Date.now()) /
                          86400_000
                      )
                    )}{" "}
                    days left (expires{" "}
                    {new Date(
                      myCoinSubscription.expires_at
                    ).toLocaleDateString()}
                    )
                  </p>
                ) : myCoinSubscription?.status === "expired" ? (
                  <p className="text-xs text-rose-300 font-semibold">
                    ⛔ Pass Expired — Coin listings were automatically unlisted.
                    Renew on /coins to re-list immediately!
                  </p>
                ) : (
                  <p className="text-xs text-zinc-400">
                    Subscribe for ₦3,000/month on{" "}
                    <Link href="/coins" className="text-amber-300 underline">
                      /coins
                    </Link>{" "}
                    to unlock direct buying and selling of TikTok coins.
                  </p>
                )}
              </section>

              <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black text-white flex items-center gap-2">
                    <Coins className="h-4 w-4 text-amber-300" /> My Coin Marketplace Offers ({myListings.length})
                  </h2>
                  <Link
                    href="/coins"
                    className="text-xs font-bold text-amber-300 hover:underline"
                  >
                    + Post Offer →
                  </Link>
                </div>
                {myListings.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    No active coin buy/sell listings yet.
                  </p>
                ) : (
                  myListings.map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-white truncate">
                          {l.title}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {l.listing_type === "sell_coins" ? "Selling" : "Buying"} ·{" "}
                          {l.coins_amount.toLocaleString()} coins · {l.status}
                        </div>
                      </div>
                      <span className="font-black text-amber-300 shrink-0 tabular-nums">
                        ₦{Number(l.rate_per_1000).toLocaleString()}/1k
                      </span>
                    </div>
                  ))
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MY ACTIVITY (BATTLES, CLINIC, HELP & WISHES) */}
      {tab === "activity" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 trc-fade-in">
          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Swords className="h-4 w-4 text-amber-300" /> My Box Battle Entries ({myBattleApps.length})
              </h2>
              <Link
                href="/battles"
                className="text-xs font-bold text-amber-300 hover:underline"
              >
                Arena →
              </Link>
            </div>
            {myBattleApps.length === 0 ? (
              <p className="text-xs text-zinc-400">
                You haven&apos;t applied for a Box Battle yet. Apply on{" "}
                <Link href="/battles" className="text-amber-300 underline">
                  /battles
                </Link>{" "}
                to publish your Q&amp;A Spotlight Profile!
              </p>
            ) : (
              myBattleApps.map((app) => (
                <div
                  key={app.id}
                  className="rounded-2xl border border-white/10 bg-black/40 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-white">
                      {app.event?.title || "TRC Box Battle"}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {app.representing_group || app.tiktok_handle} ·{" "}
                      {app.votes_count} votes ·{" "}
                      <strong className="uppercase text-amber-300">
                        {app.status}
                      </strong>
                    </div>
                  </div>
                  <Link
                    href={`/battles/contestant/${app.id}`}
                    className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20"
                  >
                    Q&amp;A Profile →
                  </Link>
                </div>
              ))
            )}
          </section>

          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Stethoscope className="h-4 w-4 text-emerald-300" /> My TikTok Coach Clinic ({myClinicBookings.length})
              </h2>
              <Link
                href="/clinic"
                className="text-xs font-bold text-amber-300 hover:underline"
              >
                Book Clinic →
              </Link>
            </div>
            {myClinicBookings.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Need help unlocking TikTok LIVE or growing your views? Book a session in{" "}
                <Link href="/clinic" className="text-amber-300 underline">
                  /clinic
                </Link>
                .
              </p>
            ) : (
              myClinicBookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-2xl border border-white/10 bg-black/40 p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-amber-300">
                      {b.reference_code}
                    </span>
                    <span className="uppercase text-[10px] font-extrabold text-emerald-300">
                      {b.status}
                    </span>
                  </div>
                  {b.scheduled_slot && (
                    <div className="text-emerald-200 font-bold">
                      📅 {b.scheduled_slot}
                    </div>
                  )}
                  {b.coach_feedback && (
                    <p className="text-[11px] text-zinc-300">{b.coach_feedback}</p>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-rose-400" /> My Help Requests ({myHelps.length})
              </h2>
              <Link
                href="/help"
                className="text-xs font-bold text-amber-300 hover:underline"
              >
                Help Segment →
              </Link>
            </div>
            {myHelps.length === 0 ? (
              <p className="text-xs text-zinc-400">No help requests submitted.</p>
            ) : (
              myHelps.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold text-white truncate pr-2">
                    {h.title}
                  </span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-200 shrink-0">
                    {h.status}
                  </span>
                </div>
              ))
            )}
          </section>

          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <Cake className="h-4 w-4 text-rose-300" /> Birthday Wishes &amp; Posts ({postsCount} Posts)
            </h2>
            {myWishes.length === 0 ? (
              <p className="text-xs text-zinc-400">
                {profile.birth_day
                  ? "No birthday wishes received yet this year."
                  : "Add your birthday day & month in Profile Settings so the Clan can celebrate you!"}
              </p>
            ) : (
              myWishes.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs text-zinc-200"
                >
                  &ldquo;{w.wish_message}&rdquo;{" "}
                  {w.sender?.username && (
                    <span className="text-amber-300 font-bold">
                      — @{w.sender.username}
                    </span>
                  )}
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* TAB 4: SELF-SERVICE PROFILE, THEME & ALERT SETTINGS */}
      {tab === "settings" && (
        <div className="space-y-6 trc-fade-in">
          <form
            onSubmit={handleSaveProfile}
            className="trc-card-glow rounded-3xl p-6 sm:p-7 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-white">
                  Edit My TRC Profile &amp; Business Showcase
                </h2>
                <p className="text-xs text-zinc-400">
                  Update your display name, TikTok @handle, birthday, location, bio, and business details anytime.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <span>Platform Theme:</span>
                <ThemeSwitcher />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  TikTok @Handle
                </label>
                <input
                  type="text"
                  value={tiktokHandle}
                  onChange={(e) => setTiktokHandle(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Country (Where Based)
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
                >
                  {COUNTRIES_AND_DIASPORA.map((c) => (
                    <option key={c.code} value={c.name}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  City / State Where You Live
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Lagos, London, Toronto"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  State of Origin
                </label>
                <select
                  value={stateOfOrigin}
                  onChange={(e) => setStateOfOrigin(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
                >
                  <option value="">Select origin...</option>
                  {NIGERIAN_STATES_OF_ORIGIN.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Birthday Day
                </label>
                <select
                  value={birthDay}
                  onChange={(e) => setBirthDay(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
                >
                  <option value="">Day</option>
                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Birthday Month
                </label>
                <select
                  value={birthMonth}
                  onChange={(e) => setBirthMonth(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
                >
                  <option value="">Month</option>
                  {MONTH_NAMES.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Website / Social Link
                </label>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Short Bio
              </label>
              <textarea
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Business / Brand Name (Optional)
                </label>
                <input
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Shown on Gifter / Partner pages"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Business Description (Optional)
                </label>
                <input
                  type="text"
                  value={businessDesc}
                  onChange={(e) => setBusinessDesc(e.target.value)}
                  placeholder="What products or services do you offer?"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Link
                href={`/profile/${profile.username}`}
                className="text-xs font-bold text-amber-300 hover:underline inline-flex items-center gap-1"
              >
                View My Public TRC Profile <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                type="submit"
                disabled={savingProfile}
                className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs cursor-pointer disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingProfile ? "Saving..." : "Save Profile Changes"}</span>
              </button>
            </div>

            {profileMsg && (
              <p className="text-xs font-bold text-emerald-300">{profileMsg}</p>
            )}
          </form>

          <SubtleAudiencePrompt existingCrm={existingCrm} alwaysExpanded />
        </div>
      )}
    </div>
  );
}
