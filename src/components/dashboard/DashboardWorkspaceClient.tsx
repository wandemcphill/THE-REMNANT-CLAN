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
  Calendar,
  Bus,
  Gamepad2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import { resolvePublicMediaUrl } from "@/lib/public-profile";
import { AvatarCropModal } from "@/components/profile/AvatarCropModal";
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
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { SubtleAudiencePrompt } from "@/components/crm/SubtleAudiencePrompt";
import { ProfileSocialEditor } from "@/components/profile/ProfileSocialEditor";
import type { MumcyTikTokStats } from "@/lib/tiktok-stats";
import {
  NIGERIAN_STATES_OF_ORIGIN,
  normalizeCountryLabel,
} from "@/lib/geography";
import { CitySelect, CountrySelect } from "@/components/ui/LocationPickers";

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

export type DashboardWalletSnapshot = {
  ordinary: number;
  promotional: number;
  withdrawablePrize: number;
  error: string | null;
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
  walletSnapshot?: DashboardWalletSnapshot | null;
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
  giveawayEntriesCount,
  giveawayWinsCount,
  activeMissions,
  completedMissionIdsToday: initialCompletedMissionIds,
  missionsTotal,
  postsCount,
  unreadDms,
  checkedInToday: initialCheckedIn,
  walletSnapshot = null,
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
  const [pendingAvatarCropFile, setPendingAvatarCropFile] = useState<File | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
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
        ? `Already checked in today · ${data.streak}-day streak`
        : `+20 Loyalty Points claimed · ${data?.streak}-day streak`
    );
    router.refresh();
  }

  function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProfileMsg(null);
    setPendingAvatarCropFile(file);
  }

  async function handleConfirmDashboardAvatarCrop(croppedFile: File) {
    setUploadingAvatar(true);
    setProfileMsg(null);
    try {
      const uploaded = await uploadClanMedia(croppedFile, "avatar", {
        persistProfile: true,
      });
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar_url: uploaded.url }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error || "Could not save profile photo");
      }
      setAvatarLoadError(false);
      setProfile((prev) => ({ ...prev, avatar_url: uploaded.url }));
      setPendingAvatarCropFile(null);
      setProfileMsg("✓ Profile photo cropped & published across all TRC surfaces!");
      router.refresh();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : "Avatar upload failed");
      setPendingAvatarCropFile(null);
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
      label: "Loyalty tickets",
      value: String(tickets),
      icon: Ticket,
      tone: "text-emerald-300",
      onClick: () => setTab("wallet"),
    },
    {
      label: "Daily Streak",
      value: `${streak}d`,
      icon: Flame,
      tone: "text-orange-400",
      onClick: () => setTab("overview"),
    },
    {
      label: "Clan Recruits",
      value: String(profile.referrals_count ?? 0),
      icon: UserPlus,
      tone: "text-sky-200",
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
    { href: "/wallet", label: "TRC Coin Wallet", sub: "Balances, claim, convert prize", icon: Wallet, show: true, group: "wallet" },
    { href: "/marketplace/buy", label: "Coin Marketplace", sub: "Buy and sell with verified traders", icon: Coins, show: true, group: "wallet" },
    { href: "/raffle", label: "Weekly TRC Raffle", sub: "Enter with Ordinary or Promo TRC", icon: Ticket, show: true, group: "wallet" },
    { href: "/quizzes", label: "Bible & Fun Quizzes", sub: "LIVE companion auto-scoring", icon: BookOpen, show: true, group: "play" },
    { href: "/arena", label: "Quiz Arena", sub: "1v1 / 3-player matchmaking", icon: Gamepad2, show: true, group: "play" },
    { href: "/danfo", label: "TRC Danfo", sub: "Drive a Lagos transport career", icon: Bus, show: true, group: "play" },
    { href: "/trailers", label: "Movie Trailers", sub: "Watch & full films", icon: Clapperboard, show: true, group: "community" },
    { href: "/directory", label: "Community & Diaspora", sub: "UK, Canada & Nigeria", icon: Compass, show: true, group: "community" },
    { href: "/clinic", label: "Creator Coaching", sub: "Unlock LIVE & audits", icon: Stethoscope, show: true, group: "creator" },
    { href: "/live/stage", label: "Prize Wheel", sub: "Spin wheel & scoreboard", icon: Tv, show: true, group: "play" },
    { href: "/battles", label: "Box Games", sub: "Apply, Q&A & 9:16 flyers", icon: Swords, show: true, group: "play" },
    { href: "/passport", label: "Member ID Card", sub: profile.seal_serial_code, icon: IdCard, show: true, group: "community" },
    { href: "/help", label: "Community Help", sub: "Support & requests", icon: HeartHandshake, show: true, group: "community" },
    { href: "/", label: "Publish Feed Post", sub: "Photos & ≤2m clips", icon: Megaphone, show: canPublishControlledPosts(profile.role), group: "community" },
    {
      href: "/messages",
      label: "Direct Messages",
      sub: `${unreadDms} unread`,
      icon: MessageSquareLock,
      show:
        canDirectMessageFounder(profile.role) ||
        mySubscribedCommunities.length > 0,
      group: "community",
    },
    { href: "/admin/audience", label: "Audience & Messages", sub: "Demographics & blasts", icon: BellRing, show: isClanAdmin(profile.role), group: "creator" },
    { href: "/admin", label: "Admin Center", sub: "Roles & approvals", icon: Crown, show: isClanAdmin(profile.role), group: "creator" },
  ].filter((t) => t.show);

  const quickToolGroups = [
    { id: "play", label: "Play & LIVE", description: "Games, quizzes and show experiences." },
    { id: "wallet", label: "Wallet & rewards", description: "TRC Coin, trading and prize draws." },
    { id: "community", label: "Community & account", description: "People, identity, support and messages." },
    { id: "creator", label: "Creator & leadership", description: "Specialist tools visible to your role." },
  ]
    .map((group) => ({
      ...group,
      items: quickTools.filter((tool) => tool.group === group.id),
    }))
    .filter((group) => group.items.length > 0);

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
    if (error) {
      setCheckinToast(`Could not complete mission: ${error.message}`);
      return;
    }
    if (data?.already_completed) {
      setDoneMissionIds((prev) =>
        prev.includes(mission.id) ? prev : [...prev, mission.id]
      );
      setCheckinToast("You already completed this mission today.");
      return;
    }
    if (data) {
      setDoneMissionIds((prev) =>
        prev.includes(mission.id) ? prev : [...prev, mission.id]
      );
      setPoints((p) => p + (mission.points_reward || 0));
      setTickets((t) => t + (mission.raffle_reward || 0));
      setCheckinToast(
        `Mission completed! +${mission.points_reward} Points${
          mission.raffle_reward
            ? ` & +${mission.raffle_reward} loyalty ticket`
            : ""
        }!`
      );
      router.refresh();
    }
  }

  const resolvedDashboardAvatar = avatarLoadError
    ? null
    : resolvePublicMediaUrl(profile.avatar_url);

  return (
    <div className="space-y-5 sm:space-y-6">
      <AvatarCropModal
        file={pendingAvatarCropFile}
        onCancel={() => setPendingAvatarCropFile(null)}
        onConfirm={handleConfirmDashboardAvatarCrop}
      />
      {/* 1. Executive Identity, Streak & Invite Header */}
      <section className="trc-sheet trc-texture-adire space-y-4 rounded-2xl p-5 sm:space-y-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <label
              title="Click to upload & crop a new profile picture"
              className="group relative flex h-14 w-14 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-[var(--trc-blue)] bg-[var(--trc-surface-elevated)] text-lg font-black text-[var(--trc-blue)] shadow-md sm:h-20 sm:w-20 sm:text-xl"
            >
              {resolvedDashboardAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolvedDashboardAvatar}
                  alt={profile.display_name}
                  onError={() => setAvatarLoadError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                profile.display_name.slice(0, 2).toUpperCase()
              )}
              <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                <Camera className="h-5 w-5 text-white" />
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </label>

            <div>
              <div className="trc-eyebrow inline-flex items-center gap-1.5">
                <LayoutDashboard className="h-3.5 w-3.5" /> Personal Command Workspace
              </div>
              <h1 className="trc-editorial-title font-display text-xl font-bold leading-tight text-[var(--trc-ink)] sm:text-3xl">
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
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-mono font-bold text-[var(--trc-mint)] hover:bg-emerald-500/18"
                >
                  <ShieldCheck className="h-3 w-3" /> {profile.seal_serial_code}
                </Link>
                {uploadingAvatar && (
                  <span className="text-[11px] text-[var(--trc-blue)] font-semibold">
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
          </div>
        </div>

        {checkinToast ? (
          <StatusBanner
            tone={
              checkinToast.startsWith("Already") || checkinToast.toLowerCase().includes("error")
                ? checkinToast.toLowerCase().includes("error")
                  ? "error"
                  : "info"
                : "success"
            }
            message={checkinToast}
          />
        ) : null}

        <p className="text-sm text-zinc-300">
          <Crown className={`mr-1.5 inline h-4 w-4 align-text-bottom ${tierInfo.accent}`} />
          Clan Prestige:{" "}
          <span className={`font-extrabold ${tierInfo.accent}`}>{tierInfo.name}</span>
          <span className="text-zinc-400"> · {tierInfo.nextLabel}</span>
        </p>
      </section>

      <div className="space-y-3">
        <div className="trc-chip-row">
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? "bg-amber-400 text-black shadow"
                    : "trc-btn-quiet !min-h-0 !rounded-full !px-3.5 !py-2"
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
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("settings")}
            className="trc-btn-quiet cursor-pointer"
          >
            <UserCog className="h-4 w-4 text-amber-300" />
            <span>Edit Profile</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(inviteUrl).catch(() => {});
              setCopiedInvite(true);
              setTimeout(() => setCopiedInvite(false), 2200);
            }}
            className="trc-btn-quiet cursor-pointer"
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
      </div>

      {/* TAB 1: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-6 trc-fade-in">
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {kpiTiles.slice(0, 3).map((t) => {
              const Icon = t.icon;
              const inner = (
                <div className="trc-sheet rounded-2xl p-5 sm:p-6 h-full text-left hover:border-[var(--trc-border-strong)] transition">
                  <Icon className={`h-5 w-5 ${t.tone}`} />
                  <div className="mt-3 text-3xl font-black text-[var(--trc-ink)] tabular-nums">
                    {t.value}
                  </div>
                  <div className="text-sm text-[var(--trc-ink-muted)]">{t.label}</div>
                </div>
              );
              if (t.href) {
                return (
                  <Link key={t.label} href={t.href} className="block h-full">
                    {inner}
                  </Link>
                );
              }
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={t.onClick}
                  className="h-full w-full cursor-pointer text-left"
                >
                  {inner}
                </button>
              );
            })}
          </section>

          <section className="trc-sheet trc-hairline-list rounded-2xl p-4 sm:p-5">
            {kpiTiles.slice(3).map((t) => {
              const Icon = t.icon;
              const row = (
                <>
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--trc-ink)]">
                    <Icon className={`h-4 w-4 ${t.tone}`} />
                    {t.label}
                  </span>
                  <span className="text-sm font-black tabular-nums text-[var(--trc-blue)]">
                    {t.value}
                  </span>
                </>
              );
              if (t.href) {
                return (
                  <Link
                    key={t.label}
                    href={t.href}
                    className="trc-hairline-item flex items-center justify-between gap-3 px-1 hover:text-[var(--trc-blue)] transition"
                  >
                    {row}
                  </Link>
                );
              }
              return (
                <button
                  key={t.label}
                  type="button"
                  onClick={t.onClick}
                  className="trc-hairline-item flex w-full cursor-pointer items-center justify-between gap-3 px-1 text-left hover:text-[var(--trc-blue)] transition"
                >
                  {row}
                </button>
              );
            })}
          </section>

          <SubtleAudiencePrompt existingCrm={existingCrm} />

          {/* Affiliate Host Studio & Multi-Community Subscriptions */}
          {(myAffiliate || mySubscribedCommunities.length > 0) && (
            <section className="trc-sheet trc-texture-adire rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-black text-[var(--trc-ink)] flex items-center gap-2">
                  <Crown className="h-4 w-4 text-[var(--trc-blue)]" />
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
                      className="trc-btn-primary rounded-xl px-3.5 py-2 text-xs"
                    >
                      Open My Affiliate Studio →
                    </Link>
                  )}
                  <Link
                    href="/affiliates"
                    className="trc-btn-quiet"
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
                      className="rounded-xl border border-[var(--trc-blue)]/30 bg-[var(--trc-blue)]/10 px-3 py-1.5 text-xs font-bold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/18 transition"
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
            <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                    <Target className="h-4 w-4 text-[var(--trc-blue)]" /> Today&apos;s Quick Missions ({doneMissionIds.length}/{activeMissions.length} Claimed)
                  </h2>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    {daysToNextTicket === 0
                      ? "Bonus loyalty ticket milestone reached. Keep your streak alive tomorrow."
                      : `Complete missions in 1 tap right here — ${daysToNextTicket} streak day${
                          daysToNextTicket === 1 ? "" : "s"
                        } until your next +1 bonus loyalty ticket.`}
                  </p>
                </div>
                <div className="w-40">
                  <div className="flex justify-between text-[10px] font-bold text-[var(--trc-blue)] mb-1">
                    <span>Streak Ticket Cycle</span>
                    <span>{streakCycle}/5 days</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--trc-surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)] transition-all"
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
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 text-xs ${
                        done
                          ? "border-[var(--trc-mint)]/40 bg-emerald-500/10"
                          : "border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-[var(--trc-ink)] truncate">
                          {m.title}
                        </div>
                        <div className="text-[11px] text-[var(--trc-blue)] font-bold mt-0.5">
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
                            ? "bg-emerald-500/20 text-[var(--trc-mint)] cursor-default"
                            : "trc-btn-primary"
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

          <details className="trc-sheet group rounded-2xl p-4 sm:p-5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-sm font-display font-bold text-[var(--trc-ink)]">
                  More TRC tools
                </span>
                <span className="mt-0.5 block text-xs text-[var(--trc-ink-muted)]">
                  Specialist shortcuts grouped by what you want to do.
                </span>
              </span>
              <span className="shrink-0 rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-2.5 py-1 text-[10px] font-extrabold text-[var(--trc-ink-muted)]">
                {quickTools.length} tools <span className="ml-1 text-sm group-open:inline-block group-open:rotate-45">+</span>
              </span>
            </summary>
            <div className="mt-4 space-y-4 border-t border-[var(--trc-border)] pt-4">
              {quickToolGroups.map((group) => (
                <section key={group.id} className="space-y-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[var(--trc-ink)]">{group.label}</h3>
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">{group.description}</p>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {group.items.map((t) => {
                      const Icon = t.icon;
                      return (
                        <Link
                          key={t.href + t.label}
                          href={t.href}
                          className="flex min-h-12 items-center gap-3 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/50 px-3 py-2 transition hover:border-[var(--trc-blue)] hover:text-[var(--trc-blue)]"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[var(--trc-blue)]" />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-extrabold text-[var(--trc-ink)]">
                              {t.label}
                            </span>
                            <span className="block truncate text-[11px] text-[var(--trc-ink-muted)]">
                              {t.sub}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ))}
              <p className="text-[11px] text-[var(--trc-ink-muted)]">
                Need a specific page? Press <kbd className="font-mono text-[var(--trc-blue)]">Ctrl+K</kbd> to search TRC.
              </p>
            </div>
          </details>

          <MumcyTikTokStatsBanner stats={tiktokStats} />
        </div>
      )}

      {/* TAB 2: WALLET, COINS & CASH-OUTS */}
      {tab === "wallet" && (
        <div className="space-y-5 trc-fade-in sm:space-y-6">
          <section
            className="trc-sheet trc-texture-vault rounded-2xl p-5 sm:p-6 space-y-4"
            aria-label="TRC Coin wallet tools"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-[var(--trc-blue)]" /> TRC Coin wallet
                </h2>
                <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
                  Fund via daily claim or marketplace, enter raffle / Arena, then convert or sell
                  prize winnings.
                </p>
              </div>
              <Link href="/wallet" className="trc-btn-primary rounded-xl px-3.5 py-2 text-xs">
                Open wallet
              </Link>
            </div>
            {walletSnapshot?.error ? (
              <StatusBanner
                tone="error"
                title="Wallet unavailable"
                message={walletSnapshot.error}
              />
            ) : walletSnapshot ? (
              <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5">
                <div>
                  <p className="trc-eyebrow">Ordinary</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--trc-blue)]">
                    {walletSnapshot.ordinary.toLocaleString("en-GB", {
                      maximumFractionDigits: 4,
                    })}
                  </p>
                </div>
                <div>
                  <p className="trc-eyebrow">Promotional</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--trc-flame)]">
                    {walletSnapshot.promotional.toLocaleString("en-GB", {
                      maximumFractionDigits: 4,
                    })}
                  </p>
                </div>
                <div>
                  <p className="trc-eyebrow">Withdrawable prize</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--trc-mint)]">
                    {walletSnapshot.withdrawablePrize.toLocaleString("en-GB", {
                      maximumFractionDigits: 4,
                    })}
                  </p>
                </div>
              </div>
            ) : (
              <EmptyState
                variant="inline"
                title="Wallet balances not loaded"
                description="Open the full wallet desk for Ordinary, Promotional, and Prize ledgers."
                actionLabel="Open wallet"
                actionHref="/wallet"
                className="!p-4"
              />
            )}
            <div className="flex flex-wrap gap-2" aria-label="Member money journey">
              <Link href="/wallet/claim" className="trc-btn-quiet text-xs">
                Daily claim
              </Link>
              <Link href="/marketplace/buy" className="trc-btn-quiet text-xs">
                Buy TRC
              </Link>
              <Link href="/marketplace/sell" className="trc-btn-quiet text-xs">
                Sell / cash out
              </Link>
              <Link href="/raffle" className="trc-btn-quiet text-xs">
                Raffle
              </Link>
              <Link href="/arena" className="trc-btn-quiet text-xs">
                Arena
              </Link>
              <Link href="/quizzes" className="trc-btn-quiet text-xs">
                Quizzes
              </Link>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-6">
            {/* Legacy TikTok cash-out history (desk frozen) */}
            <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-[var(--trc-ink-muted)]" /> Legacy TikTok cash-outs
                  </h2>
                  {lifetimePaidNgn > 0 && (
                    <p className="text-xs font-bold text-[var(--trc-mint)] mt-0.5">
                      Lifetime Paid Out: ₦{lifetimePaidNgn.toLocaleString()}
                    </p>
                  )}
                </div>
                <Link href="/cashout" className="trc-btn-quiet text-xs">
                  Desk status
                </Link>
              </div>
              <StatusBanner
                tone="info"
                message="TikTok coin-to-bank desk is frozen. Sell Withdrawable Prize TRC directly to verified traders on the P2P Marketplace (do not convert to Ordinary first)."
              />

              {myCashouts.length === 0 ? (
                <EmptyState
                  variant="inline"
                  title="No legacy cash-out requests"
                  description="Prior TikTok desk history would appear here. Use Sell / cash out for TRC Coin."
                  actionLabel="Sell TRC"
                  actionHref="/marketplace/sell"
                  className="!p-4"
                />
              ) : (
                <div className="trc-hairline-list">
                  {myCashouts.map((c) => {
                    const stepIdx = CASHOUT_STEPS.indexOf(c.status);
                    return (
                      <div
                        key={c.id}
                        className="trc-hairline-item space-y-2.5 px-1 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-[var(--trc-blue)]">
                            {c.reference_code}
                          </span>
                          <span className="font-black text-[var(--trc-ink)] text-sm tabular-nums">
                            {Number(c.net_payout_amount).toLocaleString()}{" "}
                            {c.payout_currency}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[var(--trc-ink-muted)]">
                          <span>
                            {c.coins_amount.toLocaleString()} coins → {c.payout_bank_name}
                          </span>
                          <span className="font-bold text-[var(--trc-mint)]">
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
                                    ? "bg-[var(--trc-mint)]"
                                    : "bg-[var(--trc-surface-elevated)]"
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
              <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                    <Gift className="h-4 w-4 text-[var(--trc-blue)]" /> Won Recharge Card PINs ({myWonPins.length})
                  </h2>
                  <Link
                    href="/giveaways"
                    className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
                  >
                    Giveaways →
                  </Link>
                </div>

                {myWonPins.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    title="No won recharge PINs yet"
                    description="Enter active Recharge Card drops on Giveaways — winning PINs unlock privately right here."
                    actionLabel="Open giveaways"
                    actionHref="/giveaways"
                    className="!p-4"
                  />
                ) : (
                  <div className="space-y-2.5">
                    {myWonPins.map((pin) => (
                      <div
                        key={pin.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--trc-mint)]/40 bg-emerald-500/10 p-3.5 text-xs"
                      >
                        <div>
                          <div className="font-extrabold text-[var(--trc-ink)]">
                            {pin.network} · {pin.denomination} Airtime PIN
                          </div>
                          <code className="mt-1 block font-mono text-sm font-black tracking-wider text-[var(--trc-mint)]">
                            {pin.secret_pin}
                          </code>
                          <div className="font-mono text-[var(--trc-ink-muted)] mt-0.5 text-[11px]">
                            Dial: {pin.dial_code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard
                              .writeText(pin.secret_pin)
                              .catch(() => {});
                            setCopiedPinId(pin.id);
                            setTimeout(() => setCopiedPinId(null), 2000);
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--trc-mint)] px-3 py-1.5 text-[11px] font-black text-zinc-950 cursor-pointer"
                        >
                          {copiedPinId === pin.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" /> Copy PIN
                            </>
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4 border-[var(--trc-blue)]/35">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                    <Coins className="h-4 w-4 text-[var(--trc-blue)]" /> TRC Coin marketplace
                  </h2>
                  <Link
                    href="/marketplace/buy"
                    className="trc-btn-primary rounded-xl px-3 py-1.5 text-xs"
                  >
                    Open marketplace
                  </Link>
                </div>
                <p className="text-xs text-[var(--trc-ink-muted)]">
                  Buy and sell through verified trader offers. Coins move into escrow when an order opens.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/marketplace/sell" className="trc-btn-quiet text-xs">
                    Sell coins
                  </Link>
                  <Link href="/trader/offers" className="trc-btn-quiet text-xs">
                    Post a trader offer
                  </Link>
                </div>
              </section>

              <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                    <Coins className="h-4 w-4 text-[var(--trc-blue)]" /> My Coin Marketplace Offers ({myListings.length})
                  </h2>
                  <Link
                    href="/trader/offers"
                    className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
                  >
                    + Post Offer →
                  </Link>
                </div>
                {myListings.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    title="No active coin listings yet"
                    description="Buy or sell TRC Coin through verified marketplace offers."
                    actionLabel="Open marketplace"
                    actionHref="/marketplace/buy"
                    className="!p-4"
                  />
                ) : (
                  <div className="trc-hairline-list">
                  {myListings.map((l) => (
                    <div
                      key={l.id}
                      className="trc-hairline-item flex items-center justify-between px-1 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-bold text-[var(--trc-ink)] truncate">
                          {l.title}
                        </div>
                        <div className="text-[11px] text-[var(--trc-ink-muted)]">
                          {l.listing_type === "sell_coins" ? "Selling" : "Buying"} ·{" "}
                          {l.coins_amount.toLocaleString()} coins · {l.status}
                        </div>
                      </div>
                      <span className="font-black text-[var(--trc-blue)] shrink-0 tabular-nums">
                        ₦{Number(l.rate_per_1000).toLocaleString()}/1k
                      </span>
                    </div>
                  ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MY ACTIVITY (BATTLES, CLINIC, HELP & WISHES) */}
      {tab === "activity" && (
        <div className="grid grid-cols-1 gap-4 trc-fade-in lg:grid-cols-2 lg:gap-5">
          <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:space-y-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                <Swords className="h-4 w-4 text-[var(--trc-flame)]" /> My Box Battle Entries ({myBattleApps.length})
              </h2>
              <Link
                href="/battles"
                className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
              >
                Box Games →
              </Link>
            </div>
            {myBattleApps.length === 0 ? (
              <EmptyState
                variant="inline"
                title="You haven't applied for a Box Battle yet."
                description="Apply for a Box Battle to publish your Q&A Spotlight Profile."
                actionLabel="Apply on Box Games"
                actionHref="/battles"
              />
            ) : (
              <div className="trc-hairline-list">
              {myBattleApps.map((app) => (
                <div
                  key={app.id}
                  className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-[var(--trc-ink)]">
                      {app.event?.title || "TRC Box Battle"}
                    </div>
                    <div className="text-[11px] text-[var(--trc-ink-muted)]">
                      {app.representing_group || app.tiktok_handle} ·{" "}
                      {app.votes_count} votes ·{" "}
                      <strong className="uppercase text-[var(--trc-flame)]">
                        {app.status}
                      </strong>
                    </div>
                  </div>
                  <Link
                    href={`/battles/contestant/${app.id}`}
                    className="rounded-xl border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-3 py-1.5 text-[11px] font-bold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/18"
                  >
                    Q&amp;A Profile →
                  </Link>
                </div>
              ))}
              </div>
            )}
          </section>

          <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                <Stethoscope className="h-4 w-4 text-[var(--trc-mint)]" /> My TikTok Coach Clinic ({myClinicBookings.length})
              </h2>
              <Link
                href="/clinic"
                className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
              >
                Book Clinic →
              </Link>
            </div>
            {myClinicBookings.length === 0 ? (
              <EmptyState
                variant="inline"
                title="No clinic bookings yet."
                description="Need help unlocking TikTok LIVE or growing your views? Book a session in the clinic."
                actionLabel="Open the clinic"
                actionHref="/clinic"
              />
            ) : (
              <div className="trc-hairline-list">
              {myClinicBookings.map((b) => (
                <div
                  key={b.id}
                  className="trc-hairline-item space-y-1.5 px-1 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[var(--trc-blue)]">
                      {b.reference_code}
                    </span>
                    <span className="uppercase text-[10px] font-extrabold text-[var(--trc-mint)]">
                      {b.status}
                    </span>
                  </div>
                  {b.scheduled_slot && (
                    <div className="inline-flex items-center gap-1.5 font-bold text-[var(--trc-mint)]">
                      <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      {b.scheduled_slot}
                    </div>
                  )}
                  {b.coach_feedback && (
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">{b.coach_feedback}</p>
                  )}
                </div>
              ))}
              </div>
            )}
          </section>

          <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                <HeartHandshake className="h-4 w-4 text-rose-400" /> My Help Requests ({myHelps.length})
              </h2>
              <Link
                href="/help"
                className="text-xs font-bold text-[var(--trc-blue)] hover:underline"
              >
                Help Segment →
              </Link>
            </div>
            {myHelps.length === 0 ? (
              <EmptyState
                variant="inline"
                title="No help requests submitted"
                description="Open the Help Segment when you need community welfare support."
                actionLabel="Open Help Segment"
                actionHref="/help"
                className="!p-4"
              />
            ) : (
              <div className="trc-hairline-list">
              {myHelps.map((h) => (
                <div
                  key={h.id}
                  className="trc-hairline-item flex items-center justify-between px-1 text-xs"
                >
                  <span className="font-bold text-[var(--trc-ink)] truncate pr-2">
                    {h.title}
                  </span>
                  <span className="rounded-full bg-[var(--trc-surface-elevated)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[var(--trc-blue)] shrink-0">
                    {h.status}
                  </span>
                </div>
              ))}
              </div>
            )}
          </section>

          <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
              <Cake className="h-4 w-4 text-rose-400" /> Birthday Wishes &amp; Posts ({postsCount} Posts)
            </h2>
            {myWishes.length === 0 ? (
              <EmptyState
                variant="inline"
                title={
                  profile.birth_day
                    ? "No birthday wishes received yet this year."
                    : "Add your birthday to get wishes."
                }
                description={
                  profile.birth_day
                    ? undefined
                    : "Add your birthday day & month in Profile Settings so the Clan can celebrate you!"
                }
              />
            ) : (
              <div className="trc-hairline-list">
              {myWishes.map((w) => (
                <div
                  key={w.id}
                  className="trc-hairline-item px-1 text-xs text-[var(--trc-ink)]"
                >
                  &ldquo;{w.wish_message}&rdquo;{" "}
                  {w.sender?.username && (
                    <span className="text-[var(--trc-blue)] font-bold">
                      — @{w.sender.username}
                    </span>
                  )}
                </div>
              ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: PASSPORT STUDIO, APPEARANCE & SETTINGS */}
      {tab === "settings" && (
        <div className="space-y-6 trc-fade-in">
          <section className="trc-sheet trc-texture-adire rounded-2xl p-5 sm:p-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2 max-w-2xl">
                <p className="trc-eyebrow">Canonical Identity Studio</p>
                <h2 className="trc-editorial-title text-xl sm:text-2xl font-bold text-[var(--trc-ink)]">
                  Clan Passport &amp; Anti-Copy Seal
                </h2>
                <p className="text-sm text-[var(--trc-ink-soft)] leading-relaxed">
                  Your Clan Passport is now the primary studio for managing your identity card, serial verification seal, avatar upload, privacy settings, and public TRC bio.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <Link
                    href="/passport"
                    className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold"
                  >
                    <span>Open Clan Passport</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/notifications" className="trc-btn-quiet">
                    Notifications Inbox
                  </Link>
                  <Link href="/alerts" className="trc-btn-quiet">
                    Live Alerts
                  </Link>
                  <Link href="/messages" className="trc-btn-quiet">
                    Direct Messages
                  </Link>
                  <Link href={`/profile/${profile.username}`} className="trc-btn-quiet">
                    Public Profile →
                  </Link>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 shrink-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)] mb-2">
                  Workspace Appearance
                </div>
                <ThemeSwitcher />
              </div>
            </div>
          </section>

          <ProfileSocialEditor
            profile={profile}
            onProfileUpdated={(updated) =>
              setProfile((prev) => ({ ...prev, ...updated }))
            }
          />

          <details className="trc-sheet rounded-2xl p-5 sm:p-6">
            <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-bold text-[var(--trc-ink)]">
                  Quick Inline Profile &amp; Business Editor
                </h3>
                <p className="text-xs text-[var(--trc-ink-muted)]">
                  Expand only if you want to edit fields directly here without opening Passport.
                </p>
              </div>
              <span className="trc-btn-quiet text-xs">Expand fields</span>
            </summary>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4 border-t border-[var(--trc-border)] pt-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="trc-field"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    TikTok @Handle
                  </label>
                  <input
                    type="text"
                    value={tiktokHandle}
                    onChange={(e) => setTiktokHandle(e.target.value)}
                    className="trc-field"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Country (Where Based)
                  </label>
                  <CountrySelect
                    value={normalizeCountryLabel(country) === "Unspecified" ? country : normalizeCountryLabel(country)}
                    onChange={(nextCountry) => {
                      setCountry(nextCountry);
                      setCity("");
                    }}
                    className="trc-field"
                    ariaLabel="Country Where Based"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    City / State Where You Live
                  </label>
                  <CitySelect
                    country={country}
                    value={city}
                    onChange={setCity}
                    className="trc-field"
                    ariaLabel="City or State Where You Live"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    State of Origin
                  </label>
                  <select
                    value={stateOfOrigin}
                    onChange={(e) => setStateOfOrigin(e.target.value)}
                    className="trc-field"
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
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Birthday Day
                  </label>
                  <select
                    value={birthDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                    className="trc-field"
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
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Birthday Month
                  </label>
                  <select
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                    className="trc-field"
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
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Website / Social Link
                  </label>
                  <input
                    type="url"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://..."
                    className="trc-field"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                  Short Bio
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="trc-field"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Business / Brand Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Shown on Gifter / Partner pages"
                    className="trc-field"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                    Business Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={businessDesc}
                    onChange={(e) => setBusinessDesc(e.target.value)}
                    placeholder="What products or services do you offer?"
                    className="trc-field"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingProfile ? "Saving..." : "Save Profile Changes"}</span>
                </button>
              </div>

              {profileMsg ? (
                <StatusBanner
                  tone={
                    profileMsg.startsWith("Error") ||
                    profileMsg.toLowerCase().includes("failed")
                      ? "error"
                      : "success"
                  }
                  message={profileMsg.replace(/^[✓]\s*/, "")}
                />
              ) : null}
            </form>
          </details>

          <SubtleAudiencePrompt existingCrm={existingCrm} alwaysExpanded />
        </div>
      )}
    </div>
  );
}
