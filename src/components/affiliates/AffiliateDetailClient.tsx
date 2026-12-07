"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crown,
  ExternalLink,
  Flame,
  Globe2,
  Heart,
  Loader2,
  MapPin,
  MessageSquareLock,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Settings2,
  Share2,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import { formatTikTokCompact } from "@/lib/tiktok-stats";
import { isFillerMedia } from "@/lib/presentation";
import {
  DEFAULT_HOST_FORMATS,
  TIKTOK_LIVE_FORMATS,
  getFormatSpec,
} from "@/lib/tiktok-formats";
import {
  COUNTRIES_AND_DIASPORA,
  NIGERIAN_STATES_OF_ORIGIN,
  getCountryFlag,
  hasCompletedCommunityProfile,
  normalizeCountryLabel,
} from "@/lib/geography";
import { MediaComposer } from "@/components/feed/MediaComposer";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { BattlesArenaClient } from "@/components/battles/BattlesArenaClient";
import { FollowTrainClient } from "@/components/live/FollowTrainClient";
import { InteractiveBoxToolsClient } from "@/components/live/InteractiveBoxToolsClient";
import { QuizArenaClient } from "@/components/quizzes/QuizArenaClient";
import type {
  AffiliateCommunity,
  AffiliateCommunityMember,
  AffiliateModerator,
  BoxCategory,
  BoxEvent,
  FollowTrainEntry,
  LiveInteractiveSession,
  Post,
  PostComment,
  Profile,
  QuizQuestion,
  QuizScore,
  QuizSession,
  TikTokGiftEvent,
} from "@/types/database";

type HubTab =
  | "overview"
  | "battles"
  | "tools"
  | "gifters_mods"
  | "members"
  | "studio";

type GifterWindow = "weekly" | "monthly" | "all_time";

export function AffiliateDetailClient({
  affiliate,
  currentUser,
  isOwner,
  isAffiliateStaff,
  initialTab,
  autoOpenJoin = false,
  moderators: initialModerators,
  communityMembers: initialMembers,
  categories,
  events,
  myAppliedEventIds,
  myVotesByEvent,
  posts,
  commentsByPost,
  myLikedPostIds,
  giftEvents: initialGiftEvents,
  followTrainEntries,
  myPledgedEntryIds,
  interactiveSessions,
  myInteractiveVotes,
  quizSessions,
  quizQuestions,
  quizScores,
  myQuizAnswers,
}: {
  affiliate: AffiliateCommunity;
  currentUser: Profile | null;
  isOwner: boolean;
  isAffiliateStaff: boolean;
  initialTab?: string;
  autoOpenJoin?: boolean;
  moderators: AffiliateModerator[];
  communityMembers: AffiliateCommunityMember[];
  categories: BoxCategory[];
  events: BoxEvent[];
  myAppliedEventIds: string[];
  myVotesByEvent: Record<string, string>;
  posts: Post[];
  commentsByPost: Record<string, PostComment[]>;
  myLikedPostIds: string[];
  giftEvents: TikTokGiftEvent[];
  followTrainEntries: FollowTrainEntry[];
  myPledgedEntryIds: string[];
  interactiveSessions: LiveInteractiveSession[];
  myInteractiveVotes: Record<string, "a" | "b">;
  quizSessions: QuizSession[];
  quizQuestions: QuizQuestion[];
  quizScores: QuizScore[];
  myQuizAnswers: Record<string, { selectedIndex: number; isCorrect: boolean }>;
}) {
  const router = useRouter();
  const validInitialTab: HubTab =
    initialTab === "studio" && isAffiliateStaff
      ? "studio"
      : initialTab === "battles" ||
        initialTab === "tools" ||
        initialTab === "gifters_mods" ||
        initialTab === "members"
      ? initialTab
      : "overview";

  const [tab, setTab] = useState<HubTab>(validInitialTab);
  const [moderators, setModerators] =
    useState<AffiliateModerator[]>(initialModerators);
  const [members, setMembers] =
    useState<AffiliateCommunityMember[]>(initialMembers);
  const [giftEvents, setGiftEvents] =
    useState<TikTokGiftEvent[]>(initialGiftEvents);
  const [gifterWindow, setGifterWindow] = useState<GifterWindow>("all_time");

  const subscribedFormats =
    affiliate.subscribed_formats && affiliate.subscribed_formats.length > 0
      ? affiliate.subscribed_formats
      : DEFAULT_HOST_FORMATS;

  const isSubscribedMember = useMemo(
    () =>
      Boolean(
        currentUser && members.some((m) => m.user_id === currentUser.id)
      ),
    [currentUser, members]
  );

  // Shareable URL copy state
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  useEffect(() => {
    setShareUrl(`${window.location.origin}/affiliates/${affiliate.slug}?join=1`);
  }, [affiliate.slug]);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Join Community / Profile Gate Modal
  const [joinModalOpen, setJoinModalOpen] = useState<boolean>(
    Boolean(autoOpenJoin && currentUser && !isSubscribedMember)
  );
  const [profDisplayName, setProfDisplayName] = useState(
    currentUser?.display_name || ""
  );
  const [profHandle, setProfHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [profCountry, setProfCountry] = useState(
    currentUser?.country || "Nigeria"
  );
  const [profCity, setProfCity] = useState(currentUser?.city || "");
  const [profOrigin, setProfOrigin] = useState(
    currentUser?.state_of_origin || "Lagos"
  );
  const [profBio, setProfBio] = useState(currentUser?.bio || "");
  const [joiningCommunity, setJoiningCommunity] = useState(false);

  // Community directory search & country filter
  const [memberSearch, setMemberSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState<string>("all");

  // Studio states
  const [studioFormats, setStudioFormats] =
    useState<string[]>(subscribedFormats);
  const [isLiveNow, setIsLiveNow] = useState(Boolean(affiliate.is_live_now));
  const [liveTitle, setLiveTitle] = useState(
    affiliate.live_title || `${affiliate.community_name} LIVE`
  );
  const [liveUrl, setLiveUrl] = useState(
    affiliate.live_stream_url || `${affiliate.tiktok_url}/live`
  );
  const [nextSessionAt, setNextSessionAt] = useState(
    affiliate.next_session_at ? affiliate.next_session_at.slice(0, 16) : ""
  );
  const [memberReach, setMemberReach] = useState(
    String(affiliate.community_member_count)
  );
  const [bioText, setBioText] = useState(affiliate.bio);
  const [whatTheyDo, setWhatTheyDo] = useState(affiliate.what_they_do);
  const [newGameTitle, setNewGameTitle] = useState("");
  const [newGameDate, setNewGameDate] = useState("");
  const [newSlotDay, setNewSlotDay] = useState("Friday");
  const [newSlotTime, setNewSlotTime] = useState("8:30 PM WAT");
  const [newSlotShow, setNewSlotShow] = useState("");
  const [savingStudio, setSavingStudio] = useState(false);
  const [syncingTikTok, setSyncingTikTok] = useState(false);
  const [hubAvatarUrl, setHubAvatarUrl] = useState<string | null>(
    affiliate.avatar_url
  );
  const [hubBannerUrl, setHubBannerUrl] = useState<string | null>(
    affiliate.banner_url
  );
  const [uploadingHubMedia, setUploadingHubMedia] = useState(false);

  async function handleHubImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    target: "avatar" | "banner"
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingHubMedia(true);
    setError(null);
    try {
      const res = await uploadClanMedia(file, "affiliate");
      if (target === "avatar") setHubAvatarUrl(res.url);
      else setHubBannerUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploadingHubMedia(false);
      e.target.value = "";
    }
  }

  // Studio: Add Moderator & Add Community Member
  const [modUsername, setModUsername] = useState("");
  const [modTitle, setModTitle] = useState("Community Moderator");
  const [inviteUsername, setInviteUsername] = useState("");

  // Log Affiliate Stream Gift
  const [giftSenderHandle, setGiftSenderHandle] = useState("");
  const [giftSenderName, setGiftSenderName] = useState("");
  const [giftCoins, setGiftCoins] = useState("500");
  const [giftName, setGiftName] = useState("Galaxy");
  const [loggingGift, setLoggingGift] = useState(false);

  const selectedCountryOption = useMemo(
    () =>
      COUNTRIES_AND_DIASPORA.find((c) => c.name === profCountry) ||
      COUNTRIES_AND_DIASPORA[0],
    [profCountry]
  );

  const likedSet = useMemo(() => new Set(myLikedPostIds), [myLikedPostIds]);

  function handleTikTokJump() {
    const supabase = createClient();
    void supabase.rpc("track_affiliate_click", {
      p_affiliate_id: affiliate.id,
    });
  }

  function handleCopyShareUrl(withJoinFlag = false) {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/affiliates/${affiliate.slug}${
      withJoinFlag ? "?join=1" : ""
    }`;
    void navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  }

  async function handleJoinClick() {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (hasCompletedCommunityProfile(currentUser)) {
      setJoiningCommunity(true);
      setError(null);
      const supabase = createClient();
      const { data, error: joinErr } = await supabase
        .from("affiliate_community_members")
        .insert({
          affiliate_id: affiliate.id,
          user_id: currentUser.id,
          joined_via: autoOpenJoin ? "share_link" : "self_subscribe",
        })
        .select("*, member:profiles!affiliate_community_members_user_id_fkey(*)")
        .single();
      setJoiningCommunity(false);

      if (joinErr) {
        if (joinErr.code === "23505") {
          router.refresh();
          return;
        }
        setJoinModalOpen(true);
        return;
      }
      if (data) {
        setMembers((prev) => [data as AffiliateCommunityMember, ...prev]);
        setToast(
          `✓ Welcome to ${affiliate.community_name}! Direct messaging with the Host & Moderators is now unlocked.`
        );
        router.refresh();
      }
    } else {
      setJoinModalOpen(true);
    }
  }

  async function handleCompleteProfileAndJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    if (!profDisplayName.trim() || !profCity.trim() || !profCountry.trim() || !profOrigin.trim()) {
      setError("Please fill in your Display Name, Country, City/State, and State of Origin.");
      return;
    }

    setJoiningCommunity(true);
    setError(null);
    const supabase = createClient();

    const cleanHandle = profHandle.trim()
      ? profHandle.trim().startsWith("@")
        ? profHandle.trim()
        : `@${profHandle.trim()}`
      : null;

    const { error: profErr } = await supabase
      .from("profiles")
      .update({
        display_name: profDisplayName.trim(),
        tiktok_handle: cleanHandle,
        country: profCountry.trim(),
        city: profCity.trim(),
        residence_state: profCity.trim(),
        state_of_origin: profOrigin.trim(),
        bio: profBio.trim() || null,
      })
      .eq("id", currentUser.id);

    if (profErr) {
      setJoiningCommunity(false);
      setError(profErr.message);
      return;
    }

    const { data, error: joinErr } = await supabase
      .from("affiliate_community_members")
      .insert({
        affiliate_id: affiliate.id,
        user_id: currentUser.id,
        joined_via: autoOpenJoin ? "share_link" : "self_subscribe",
      })
      .select("*, member:profiles!affiliate_community_members_user_id_fkey(*)")
      .single();

    setJoiningCommunity(false);
    if (joinErr && joinErr.code !== "23505") {
      setError(joinErr.message);
      return;
    }

    if (data) {
      setMembers((prev) => [data as AffiliateCommunityMember, ...prev]);
    }
    setJoinModalOpen(false);
    setToast(
      `✓ Profile saved & subscribed to ${affiliate.community_name}! You can now browse and DM the Host & Moderators.`
    );
    router.refresh();
  }

  async function handleLeaveCommunity() {
    if (!currentUser) return;
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from("affiliate_community_members")
      .delete()
      .eq("affiliate_id", affiliate.id)
      .eq("user_id", currentUser.id);
    if (!delErr) {
      setMembers((prev) => prev.filter((m) => m.user_id !== currentUser.id));
      setToast(`Unsubscribed from ${affiliate.community_name}.`);
      router.refresh();
    }
  }

  // Affiliate Top Gifters leaderboard calculation
  const rankedGifters = useMemo(() => {
    const now = Date.now();
    const cutoff =
      gifterWindow === "weekly"
        ? now - 7 * 86400_000
        : gifterWindow === "monthly"
        ? now - 30 * 86400_000
        : 0;

    const map = new Map<
      string,
      {
        handle: string;
        displayName: string;
        totalCoins: number;
        giftsCount: number;
      }
    >();

    for (const ev of giftEvents) {
      if (cutoff > 0 && new Date(ev.gifted_at).getTime() < cutoff) continue;
      const key = ev.sender_tiktok_handle.toLowerCase();
      const cur = map.get(key) || {
        handle: ev.sender_tiktok_handle,
        displayName: ev.sender_display_name,
        totalCoins: 0,
        giftsCount: 0,
      };
      cur.totalCoins += ev.coins_spent;
      cur.giftsCount += 1;
      map.set(key, cur);
    }

    return [...map.values()].sort((a, b) => b.totalCoins - a.totalCoins);
  }, [giftEvents, gifterWindow]);

  // Community Members Nationality / Diaspora summary
  const diasporaSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of members) {
      const c = normalizeCountryLabel(m.member?.country);
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((row) => {
      const p = row.member;
      if (!p) return false;
      if (
        countryFilter !== "all" &&
        normalizeCountryLabel(p.country) !== countryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        p.display_name,
        p.username,
        p.tiktok_handle,
        p.city,
        p.country,
        p.state_of_origin,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [members, countryFilter, memberSearch]);

  async function handleLogAffiliateGift(e: React.FormEvent) {
    e.preventDefault();
    if (!isAffiliateStaff || !giftSenderHandle.trim()) return;
    setLoggingGift(true);
    setError(null);

    const coins = Math.max(1, parseInt(giftCoins, 10) || 0);
    const supabase = createClient();
    const { error: rpcErr } = await supabase.rpc(
      "record_affiliate_gift_event",
      {
        p_affiliate_id: affiliate.id,
        p_sender_handle: giftSenderHandle.trim(),
        p_sender_display_name:
          giftSenderName.trim() || giftSenderHandle.trim(),
        p_coins_spent: coins,
        p_gift_name: giftName.trim() || "TikTok Gift",
        p_source: "moderator_log",
      }
    );

    setLoggingGift(false);
    if (rpcErr) {
      setError(rpcErr.message);
      return;
    }

    const cleanH = giftSenderHandle.trim().startsWith("@")
      ? giftSenderHandle.trim()
      : `@${giftSenderHandle.trim()}`;
    setGiftEvents((prev) => [
      {
        id: crypto.randomUUID(),
        affiliate_id: affiliate.id,
        sender_user_id: null,
        sender_tiktok_handle: cleanH,
        sender_display_name: giftSenderName.trim() || cleanH,
        sender_avatar_url: null,
        sender_followers: 0,
        sender_likes: 0,
        gift_scope: "host_stream",
        recipient_handle: affiliate.tiktok_handle,
        people_blessed_count: 1,
        gift_name: giftName.trim() || "TikTok Gift",
        coins_spent: coins,
        source: "moderator_log",
        external_event_id: null,
        gifted_at: new Date().toISOString(),
      },
      ...prev,
    ]);
    setGiftSenderHandle("");
    setGiftSenderName("");
    setToast("✓ Gifter contribution logged to your Top Gifters Hall!");
    router.refresh();
  }

  function toggleStudioFormat(fid: string) {
    setStudioFormats((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  }

  async function handleSaveStudio(e: React.FormEvent) {
    e.preventDefault();
    if (!isAffiliateStaff) return;
    setSavingStudio(true);
    setError(null);

    const updatedGames = newGameTitle.trim()
      ? [
          ...(affiliate.upcoming_games || []),
          {
            title: newGameTitle.trim(),
            date: newGameDate.trim() || "Upcoming",
          },
        ]
      : affiliate.upcoming_games;

    const updatedSchedule = newSlotShow.trim()
      ? [
          ...(affiliate.weekly_schedule || []),
          { day: newSlotDay, time: newSlotTime, show: newSlotShow.trim() },
        ]
      : affiliate.weekly_schedule;

    const supabase = createClient();
    const { error: upErr } = await supabase
      .from("affiliate_communities")
      .update({
        subscribed_formats:
          studioFormats.length > 0 ? studioFormats : DEFAULT_HOST_FORMATS,
        is_live_now: isLiveNow,
        live_title: liveTitle.trim(),
        live_stream_url: liveUrl.trim(),
        next_session_at: nextSessionAt ? new Date(nextSessionAt).toISOString() : null,
        avatar_url: hubAvatarUrl,
        banner_url: hubBannerUrl,
        community_member_count: Math.max(0, parseInt(memberReach, 10) || 0),
        bio: bioText.trim(),
        what_they_do: whatTheyDo.trim(),
        upcoming_games: updatedGames,
        weekly_schedule: updatedSchedule,
      })
      .eq("id", affiliate.id);

    setSavingStudio(false);
    if (upErr) {
      setError(upErr.message);
      return;
    }

    setNewGameTitle("");
    setNewGameDate("");
    setNewSlotShow("");
    setToast("✓ Affiliate Hub settings, LIVE status & subscribed tools saved!");
    router.refresh();
  }

  async function handleSyncTikTokNow() {
    setSyncingTikTok(true);
    try {
      await fetch("/api/automation/sync-tiktok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ affiliateId: affiliate.id }),
      });
      setToast("✓ Synced latest TikTok Followers, Likes & Profile!");
      router.refresh();
    } finally {
      setSyncingTikTok(false);
    }
  }

  async function handleAddModerator(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwner || !modUsername.trim() || !currentUser) return;
    setError(null);
    const clean = modUsername.trim().replace(/^@/, "").toLowerCase();

    const supabase = createClient();
    const { data: targetUser } = await supabase
      .from("profiles")
      .select("*")
      .ilike("username", clean)
      .maybeSingle();

    if (!targetUser) {
      setError(`No registered TRC user found with username @${clean}.`);
      return;
    }

    const { data: added, error: modErr } = await supabase
      .from("affiliate_moderators")
      .insert({
        affiliate_id: affiliate.id,
        user_id: targetUser.id,
        title: modTitle.trim() || "Community Moderator",
        added_by: currentUser.id,
      })
      .select("*, moderator:profiles!affiliate_moderators_user_id_fkey(*)")
      .single();

    if (modErr) {
      setError(
        modErr.code === "23505"
          ? `@${clean} is already a Moderator for ${affiliate.community_name}.`
          : modErr.message
      );
      return;
    }

    if (added) {
      setModerators((prev) => [...prev, added as AffiliateModerator]);
      setModUsername("");
      setToast(`✓ Appointed @${targetUser.username} as Community Moderator!`);
      router.refresh();
    }
  }

  async function handleRemoveModerator(modRowId: string) {
    if (!isOwner) return;
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from("affiliate_moderators")
      .delete()
      .eq("id", modRowId);
    if (!delErr) {
      setModerators((prev) => prev.filter((m) => m.id !== modRowId));
      router.refresh();
    }
  }

  async function handleInviteMemberByUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!isAffiliateStaff || !inviteUsername.trim()) return;
    setError(null);
    const clean = inviteUsername.trim().replace(/^@/, "").toLowerCase();

    const supabase = createClient();
    const { data: targetUser } = await supabase
      .from("profiles")
      .select("*")
      .ilike("username", clean)
      .maybeSingle();

    if (!targetUser) {
      setError(`No registered TRC member found with @${clean}.`);
      return;
    }

    const { data: added, error: invErr } = await supabase
      .from("affiliate_community_members")
      .insert({
        affiliate_id: affiliate.id,
        user_id: targetUser.id,
        joined_via: "affiliate_invite",
      })
      .select("*, member:profiles!affiliate_community_members_user_id_fkey(*)")
      .single();

    if (invErr) {
      setError(
        invErr.code === "23505"
          ? `@${clean} is already in your community.`
          : invErr.message
      );
      return;
    }
    if (added) {
      setMembers((prev) => [added as AffiliateCommunityMember, ...prev]);
      setInviteUsername("");
      setToast(`✓ Added @${targetUser.username} to ${affiliate.community_name}!`);
      router.refresh();
    }
  }

  const canMessageHost = Boolean(
    currentUser &&
      affiliate.owner_id &&
      currentUser.id !== affiliate.owner_id &&
      (isSubscribedMember ||
        isAffiliateStaff ||
        ["mumcy_imisi", "chief_moderator", "moderator"].includes(
          currentUser.role
        ))
  );

  const navTabs: {
    id: HubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    show: boolean;
  }[] = [
    { id: "overview", label: "Hub & Feed", icon: Globe2, show: true },
    {
      id: "battles",
      label: `Box Games (${events.filter((e) => e.status !== "completed").length})`,
      icon: Swords,
      show:
        subscribedFormats.includes("rep_box_battles") || events.length > 0,
    },
    {
      id: "tools",
      label: "LIVE Tools & F4F",
      icon: Flame,
      show: true,
    },
    {
      id: "gifters_mods",
      label: `Top Gifters & Mods (${moderators.length})`,
      icon: Crown,
      show: true,
    },
    {
      id: "members",
      label: `Community (${members.length})`,
      icon: Users,
      show: true,
    },
    {
      id: "studio",
      label: "Host & Mod Studio",
      icon: Settings2,
      show: isAffiliateStaff,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner & Landing Identity */}
      <section className="trc-card-glow rounded-3xl">
        <div className="h-44 sm:h-56 relative overflow-hidden rounded-t-3xl bg-gradient-to-r from-[#1a1408] via-[#121018] to-[#1a120c]">
          {affiliate.banner_url && !isFillerMedia(affiliate.banner_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={affiliate.banner_url}
              alt=""
              className="h-full w-full object-cover object-top"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d14] via-transparent to-transparent" />
          <div className="absolute left-5 bottom-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-500/25 border border-indigo-400/50 px-3 py-1 text-[10px] font-extrabold text-indigo-100 backdrop-blur-md">
              OFFICIAL TRC AFFILIATE HUB
            </span>
            {affiliate.is_live_now && (
              <a
                href={affiliate.live_stream_url || `${affiliate.tiktok_url}/live`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-[10px] font-black text-white shadow-lg"
              >
                <Radio className="h-3 w-3 animate-pulse" />
                <span>LIVE NOW — JOIN STREAM ↗</span>
              </a>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-7 py-6 relative space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              <div className="h-24 w-24 rounded-3xl overflow-hidden border-4 border-amber-400 bg-zinc-900 shrink-0 flex items-center justify-center text-xl font-black text-amber-300">
                {affiliate.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={affiliate.avatar_url}
                    alt={affiliate.host_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  affiliate.community_name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-black text-white text-balance">
                  {affiliate.community_name}
                </h1>
                <div className="text-xs sm:text-sm text-amber-300 font-bold">
                  Community Head: {affiliate.host_name} ({affiliate.tiktok_handle})
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-zinc-300">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-amber-300" />
                    <strong>
                      {(
                        affiliate.community_member_count + members.length
                      ).toLocaleString()}
                    </strong>{" "}
                    Reach ({members.length} Subscribed on TRC)
                  </span>
                  {Number(affiliate.tiktok_followers) > 0 && (
                    <span>
                      ·{" "}
                      <strong className="text-white">
                        {formatTikTokCompact(
                          Number(affiliate.tiktok_followers || 0)
                        )}
                      </strong>{" "}
                      TikTok Followers
                    </span>
                  )}
                  {Number(affiliate.tiktok_likes) > 0 && (
                    <span className="inline-flex items-center gap-1 text-rose-200">
                      <Heart className="h-3 w-3 text-rose-400" />
                      <strong>
                        {formatTikTokCompact(Number(affiliate.tiktok_likes || 0))}
                      </strong>{" "}
                      Likes
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons: Subscribe, DM Host, Share Link, TikTok */}
            <div className="flex flex-wrap items-center gap-2">
              {isSubscribedMember ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-extrabold text-emerald-200">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Subscribed Member</span>
                  {currentUser?.id !== affiliate.owner_id && (
                    <button
                      type="button"
                      onClick={() => void handleLeaveCommunity()}
                      className="ml-1.5 text-[10px] text-zinc-400 hover:text-rose-300 underline cursor-pointer"
                    >
                      Leave
                    </button>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={joiningCommunity}
                  onClick={() => void handleJoinClick()}
                  className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  {joiningCommunity ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserPlus className="h-4 w-4" />
                  )}
                  <span>Subscribe to Community</span>
                </button>
              )}

              {canMessageHost && affiliate.owner_id && (
                <Link
                  href={`/messages?partner=${affiliate.owner_id}&affiliate=${affiliate.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/15 px-3.5 py-2.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 transition"
                >
                  <MessageSquareLock className="h-4 w-4" />
                  <span>DM Community Head</span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => handleCopyShareUrl(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20 transition cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Hub Link Copied!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share Hub URL</span>
                  </>
                )}
              </button>

              <a
                href={affiliate.tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleTikTokJump}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white hover:border-amber-400/45 transition"
              >
                <span>TikTok</span>
                <ExternalLink className="h-3.5 w-3.5 text-amber-300" />
              </a>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed max-w-3xl">
            {affiliate.bio}
          </p>

          {/* Subscribed Formats Badges */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 mr-1">
              Subscribed Formats:
            </span>
            {subscribedFormats.map((fid) => {
              const spec = getFormatSpec(fid);
              return (
                <span
                  key={fid}
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    spec?.accentClass ||
                    "border-white/15 bg-white/5 text-zinc-200"
                  }`}
                >
                  {spec?.shortLabel || fid}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-200 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Hub Navigation Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-2xl border border-white/10 bg-black/50 p-1.5">
        {navTabs
          .filter((t) => t.show)
          .map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? "bg-amber-400 text-black shadow"
                    : "text-zinc-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
      </div>

      {/* TAB 1: HUB OVERVIEW, SCHEDULE & SCOPED FEED */}
      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <MediaComposer
              currentUser={currentUser}
              affiliateScope={{
                affiliateId: affiliate.id,
                communityName: affiliate.community_name,
                canPublish: isAffiliateStaff,
              }}
            />

            {posts.length === 0 ? (
              <div className="trc-card rounded-2xl p-8 text-center space-y-2">
                <Sparkles className="h-6 w-6 text-amber-300 mx-auto" />
                <div className="text-sm font-extrabold text-white">
                  {affiliate.community_name} Updates &amp; Highlights
                </div>
                <p className="text-sm text-zinc-300 max-w-md mx-auto">
                  Highlights will appear here.
                </p>
              </div>
            ) : (
              posts.map((post) => (
                <FeedPostCard
                  key={post.id}
                  post={post}
                  currentUser={currentUser}
                  initiallyLiked={likedSet.has(post.id)}
                  initialComments={commentsByPost[post.id] || []}
                />
              ))
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            {/* Shareable Direct Landing Link Card */}
            <section className="trc-card rounded-2xl p-5 space-y-2.5 border border-amber-400/30">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Copy className="h-3.5 w-3.5" /> Direct Landing Page URL
              </div>
              <p className="text-xs text-zinc-300">
                Share this link on TikTok or WhatsApp — visitors land directly on{" "}
                <strong>{affiliate.community_name}</strong> to apply for Box
                Games and join your community.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-amber-200">
                  {shareUrl || "Preparing the full link…"}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopyShareUrl(true)}
                  className="trc-gold-btn rounded-xl px-3.5 py-2 text-xs cursor-pointer"
                >
                  {copiedLink ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </section>

            {/* Weekly Schedule */}
            <section className="trc-card rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Calendar className="h-4 w-4 text-amber-300" /> Official Weekly
                Schedule
              </h2>
              <div className="space-y-2">
                {(affiliate.weekly_schedule || []).length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Schedule slots will be posted by the host.
                  </p>
                ) : (
                  (affiliate.weekly_schedule || []).map((slot, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-xl bg-black/40 border border-white/5 px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-bold text-white">{slot.show}</span>
                      <span className="text-amber-300 font-semibold">
                        {slot.day} · {slot.time}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Quick Box Games Preview */}
            <section className="trc-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Swords className="h-4 w-4 text-rose-400" /> Internal Box Games
                </h2>
                <button
                  type="button"
                  onClick={() => setTab("battles")}
                  className="text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
                >
                  Open Arena →
                </button>
              </div>
              <div className="space-y-2">
                {events.slice(0, 3).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setTab("battles")}
                    className="w-full text-left flex items-center justify-between rounded-xl bg-black/40 border border-white/5 hover:border-amber-400/40 px-3.5 py-2.5 text-xs transition cursor-pointer"
                  >
                    <div>
                      <div className="font-bold text-white">{ev.title}</div>
                      <div className="text-[11px] text-zinc-400">
                        {new Date(ev.starts_at).toLocaleDateString()} ·{" "}
                        {(ev.applications || []).length} applied
                      </div>
                    </div>
                    <span className="rounded-lg bg-amber-400/15 border border-amber-400/35 px-2.5 py-1 text-[10px] font-bold text-amber-200">
                      Apply / Vote
                    </span>
                  </button>
                ))}
                {(affiliate.upcoming_games || []).map((g, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl bg-black/40 border border-white/5 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{g.title}</div>
                      <div className="text-[11px] text-zinc-400">{g.date}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab("battles")}
                      className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-1 text-[10px] font-bold text-zinc-200 cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: INTERNAL BOX GAMES & VOTING */}
      {tab === "battles" && (
        <BattlesArenaClient
          currentUser={currentUser}
          categories={categories}
          events={events}
          myAppliedEventIds={myAppliedEventIds}
          myVotesByEvent={myVotesByEvent}
          affiliateScope={{
            affiliateId: affiliate.id,
            communityName: affiliate.community_name,
            canManage: isAffiliateStaff,
          }}
        />
      )}

      {/* TAB 3: SUBSCRIBED LIVE TOOLS, FOLLOW-FOR-FOLLOW & QUIZZES */}
      {tab === "tools" && (
        <div className="space-y-8">
          {subscribedFormats.includes("follow_for_follow") && (
            <FollowTrainClient
              currentUser={currentUser}
              initialEntries={followTrainEntries}
              myPledgedEntryIds={myPledgedEntryIds}
              affiliateScope={{
                affiliateId: affiliate.id,
                communityName: affiliate.community_name,
              }}
              canModerate={isAffiliateStaff}
            />
          )}

          <InteractiveBoxToolsClient
            currentUser={currentUser}
            subscribedFormats={subscribedFormats}
            initialSessions={interactiveSessions}
            myVotesBySession={myInteractiveVotes}
            affiliateScope={{
              affiliateId: affiliate.id,
              communityName: affiliate.community_name,
            }}
            canManage={isAffiliateStaff}
          />

          {subscribedFormats.includes("quiz_trivia") && (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-sky-300">
                <BookOpen className="h-4 w-4" /> {affiliate.community_name} Live
                Quiz &amp; Trivia Arena
              </div>
              <QuizArenaClient
                currentUser={currentUser}
                initialSessions={quizSessions}
                initialQuestions={quizQuestions}
                initialScores={quizScores}
                myAnsweredMap={myQuizAnswers}
                affiliateScope={{
                  affiliateId: affiliate.id,
                  communityName: affiliate.community_name,
                  canHost: isAffiliateStaff,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AFFILIATE TOP GIFTERS & UNLIMITED COMMUNITY MODERATORS */}
      {tab === "gifters_mods" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Crown className="h-3.5 w-3.5" /> Hub Supporters Leaderboard
                </div>
                <h2 className="text-lg font-black text-white">
                  {affiliate.community_name} — Top Gifters
                </h2>
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/50 p-1">
                {(
                  [
                    { id: "weekly", label: "Weekly" },
                    { id: "monthly", label: "Monthly" },
                    { id: "all_time", label: "All-Time" },
                  ] as { id: GifterWindow; label: string }[]
                ).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setGifterWindow(w.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                      gifterWindow === w.id
                        ? "bg-amber-400 text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            {isAffiliateStaff && (
              <form
                onSubmit={handleLogAffiliateGift}
                className="rounded-2xl border border-amber-400/30 bg-black/45 p-3.5 space-y-2.5"
              >
                <div className="text-[11px] font-extrabold uppercase text-amber-300">
                  Log Stream Gift to Leaderboard
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    required
                    value={giftSenderHandle}
                    onChange={(e) => setGiftSenderHandle(e.target.value)}
                    placeholder="@gifter_handle *"
                    className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={giftSenderName}
                    onChange={(e) => setGiftSenderName(e.target.value)}
                    placeholder="Display Name"
                    className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    min="1"
                    required
                    value={giftCoins}
                    onChange={(e) => setGiftCoins(e.target.value)}
                    placeholder="Coins"
                    className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={giftName}
                    onChange={(e) => setGiftName(e.target.value)}
                    placeholder="Gift (e.g. Lion)"
                    className="rounded-xl border border-white/15 bg-black/60 px-2.5 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingGift}
                  className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer disabled:opacity-50"
                >
                  {loggingGift ? "Logging..." : "+ Record Affiliate Gift"}
                </button>
              </form>
            )}

            {rankedGifters.length === 0 ? (
              <div className="rounded-2xl border border-white/5 bg-black/30 p-6 text-center text-xs text-zinc-400">
                No stream gifts recorded in this window yet.
              </div>
            ) : (
              <div className="space-y-2">
                {rankedGifters.map((g, idx) => (
                  <div
                    key={g.handle}
                    className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`h-7 w-7 shrink-0 rounded-xl flex items-center justify-center font-black ${
                          idx === 0
                            ? "bg-amber-400 text-black"
                            : idx === 1
                            ? "bg-zinc-300 text-black"
                            : idx === 2
                            ? "bg-amber-700 text-white"
                            : "bg-white/10 text-zinc-300"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-extrabold text-white truncate">
                          {g.displayName}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {g.handle} · {g.giftsCount} gift
                          {g.giftsCount === 1 ? "" : "s"}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-amber-300 tabular-nums">
                        {g.totalCoins.toLocaleString()}
                      </div>
                      <div className="text-[10px] text-zinc-500 uppercase">
                        Coins
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Affiliate Community Moderators */}
          <section className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                <Shield className="h-3.5 w-3.5" /> Community Moderation Desk
              </div>
              <h2 className="text-lg font-black text-white">
                {affiliate.community_name} Moderators
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Subscribed Community Members can message any Moderator below or
                the Community Head directly.
              </p>
            </div>

            <div className="space-y-2.5">
              {moderators.length === 0 ? (
                <div className="rounded-2xl border border-white/5 bg-black/30 p-5 text-center text-xs text-zinc-400">
                  No additional moderators appointed yet — the Community Head
                  manages this hub directly.
                </div>
              ) : (
                moderators.map((m) => {
                  const prof = m.moderator;
                  if (!prof) return null;
                  const canDmMod = Boolean(
                    currentUser &&
                      currentUser.id !== prof.id &&
                      (isSubscribedMember || isAffiliateStaff)
                  );

                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/40 p-3.5 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/profile/${prof.username}`}
                          className="font-extrabold text-white hover:text-amber-300 truncate block"
                        >
                          {prof.display_name}
                        </Link>
                        <div className="text-[11px] text-emerald-300 font-semibold">
                          @{prof.username} · {m.title}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canDmMod && (
                          <Link
                            href={`/messages?partner=${prof.id}&affiliate=${affiliate.id}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                          >
                            <MessageSquareLock className="h-3 w-3" />
                            <span>DM</span>
                          </Link>
                        )}
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveModerator(m.id)}
                            title="Remove Moderator"
                            className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: COMMUNITY MEMBERS DIRECTORY & DIASPORA BREAKDOWN */}
      {tab === "members" && (
        <section className="space-y-4">
          <div className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  <Users className="h-3.5 w-3.5" /> Verified Community Profiles
                </div>
                <h2 className="text-lg sm:text-xl font-black text-white">
                  {affiliate.community_name} — Subscribed Members ({members.length})
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Every member below is part of TRC&apos;s global network and
                  subscribed to {affiliate.community_name}.
                </p>
              </div>

              {!isSubscribedMember && (
                <button
                  type="button"
                  onClick={() => void handleJoinClick()}
                  className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Join &amp; List My Profile</span>
                </button>
              )}
            </div>

            {/* Nationality / Where Based Pills */}
            {diasporaSummary.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                <button
                  type="button"
                  onClick={() => setCountryFilter("all")}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer ${
                    countryFilter === "all"
                      ? "bg-amber-400 text-black border-amber-400"
                      : "border-white/15 bg-white/5 text-zinc-300"
                  }`}
                >
                  All Locations ({members.length})
                </button>
                {diasporaSummary.map(([country, count]) => (
                  <button
                    key={country}
                    type="button"
                    onClick={() => setCountryFilter(country)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold border cursor-pointer ${
                      countryFilter === country
                        ? "bg-amber-400 text-black border-amber-400"
                        : "border-white/15 bg-white/5 text-zinc-300"
                    }`}
                  >
                    {getCountryFlag(country)} {country} ({count})
                  </button>
                ))}
              </div>
            )}

            <div className="relative max-w-md">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search by name, @handle, Lagos, UK, Canada, State of Origin..."
                className="w-full rounded-xl border border-white/15 bg-black/50 pl-9 pr-3.5 py-2 text-xs text-white"
              />
            </div>

            {filteredMembers.length === 0 ? (
              <div className="rounded-2xl border border-white/5 bg-black/30 p-8 text-center text-xs text-zinc-400">
                No matching community profiles found.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredMembers.map((row) => {
                  const p = row.member;
                  if (!p) return null;
                  const canDmMember = Boolean(
                    currentUser &&
                      currentUser.id !== p.id &&
                      isAffiliateStaff
                  );

                  return (
                    <div
                      key={row.id}
                      className="rounded-2xl border border-white/10 bg-black/45 p-4 flex flex-col justify-between gap-3 hover:border-amber-400/35 transition"
                    >
                      <div>
                        <div className="flex items-center gap-3">
                          <Link
                            href={`/profile/${p.username}`}
                            className="h-11 w-11 shrink-0 rounded-2xl overflow-hidden border border-amber-400/40 bg-zinc-900 flex items-center justify-center text-xs font-black text-amber-300"
                          >
                            {p.avatar_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={p.avatar_url}
                                alt={p.display_name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              p.display_name.slice(0, 2).toUpperCase()
                            )}
                          </Link>
                          <div className="min-w-0">
                            <Link
                              href={`/profile/${p.username}`}
                              className="font-extrabold text-sm text-white hover:text-amber-300 truncate block"
                            >
                              {p.display_name}
                            </Link>
                            <div className="text-[11px] text-zinc-400 truncate">
                              @{p.username}{" "}
                              {p.tiktok_handle ? `· ${p.tiktok_handle}` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1 text-[11px] text-zinc-300">
                          {(p.city || p.country) && (
                            <div className="flex items-center gap-1.5">
                              <MapPin className="h-3 w-3 text-amber-400 shrink-0" />
                              <span className="truncate">
                                Based in{" "}
                                <strong>
                                  {getCountryFlag(p.country)}{" "}
                                  {[p.city, p.country]
                                    .filter(Boolean)
                                    .join(", ")}
                                </strong>
                              </span>
                            </div>
                          )}
                          {p.state_of_origin && (
                            <div className="flex items-center gap-1.5 text-zinc-400">
                              <Compass className="h-3 w-3 text-emerald-400 shrink-0" />
                              <span className="truncate">
                                Origin: <strong>{p.state_of_origin}</strong>
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-white/5">
                        <Link
                          href={`/profile/${p.username}`}
                          className="flex-1 text-center rounded-xl border border-white/10 bg-white/5 hover:border-amber-400/40 py-1.5 text-[11px] font-bold text-zinc-200"
                        >
                          View Profile
                        </Link>
                        {canDmMember && (
                          <Link
                            href={`/messages?partner=${p.id}&affiliate=${affiliate.id}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
                          >
                            <MessageSquareLock className="h-3 w-3" />
                            <span>DM</span>
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 6: AUTONOMOUS AFFILIATE HOST & MOD STUDIO */}
      {tab === "studio" && isAffiliateStaff && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-indigo-400/35 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-100 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Affiliate Autonomy Policy:</strong> You have full control
              over your Hub URL, internal Box Games, LIVE tools, Quizzes,
              Follow-for-Follow, Top Gifters, Moderators &amp; Community Members.
              Paid commercial brand advertising remains exclusively managed by
              TRC HQ.
            </span>
            <button
              type="button"
              disabled={syncingTikTok}
              onClick={() => void handleSyncTikTokNow()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 text-xs font-extrabold text-amber-200 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingTikTok ? "animate-spin" : ""}`}
              />
              <span>Sync My TikTok Profile Now</span>
            </button>
          </div>

          <form
            onSubmit={handleSaveStudio}
            className="trc-card rounded-3xl p-5 sm:p-6 space-y-5 border border-amber-400/35"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-white">
                  1. Subscribed TikTok LIVE Formats &amp; Hub Settings
                </h2>
                <p className="text-xs text-zinc-400">
                  Toggle any game or community format below to immediately
                  activate its tools on your landing page.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs font-extrabold text-rose-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLiveNow}
                  onChange={(e) => setIsLiveNow(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>Show “LIVE NOW” Badge</span>
              </label>
            </div>
            <label className="block text-xs text-zinc-300">
              Next session
              <input
                type="datetime-local"
                value={nextSessionAt}
                onChange={(e) => setNextSessionAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-black px-3 py-2 text-xs text-white"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TIKTOK_LIVE_FORMATS.map((fmt) => {
                const activeFmt = studioFormats.includes(fmt.id);
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => toggleStudioFormat(fmt.id)}
                    className={`text-left rounded-2xl border p-3 transition cursor-pointer ${
                      activeFmt
                        ? "border-amber-400 bg-amber-400/15"
                        : "border-white/10 bg-black/40 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-white">
                        {fmt.shortLabel}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-black ${
                          activeFmt
                            ? "bg-amber-400 text-black"
                            : "bg-white/10 text-zinc-400"
                        }`}
                      >
                        {activeFmt ? "Subscribed ✓" : "Subscribe"}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] text-zinc-400">
                      {fmt.tagline}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10">
              <label className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-amber-400/40 bg-black/50 hover:border-amber-400 p-3 text-xs text-amber-200 cursor-pointer transition">
                <Upload className="h-4 w-4" />
                <span>
                  {uploadingHubMedia
                    ? "Uploading Image File..."
                    : hubAvatarUrl
                    ? "✓ Hub Avatar Ready — Tap to Upload New File"
                    : "Upload Hub Avatar Image File"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleHubImageUpload(e, "avatar")}
                  className="hidden"
                />
              </label>

              <label className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-black/50 hover:border-amber-400/50 p-3 text-xs text-zinc-200 cursor-pointer transition">
                <Upload className="h-4 w-4" />
                <span>
                  {uploadingHubMedia
                    ? "Uploading Image File..."
                    : hubBannerUrl
                    ? "✓ Hub Cover Banner Ready — Tap to Upload New File"
                    : "Upload Hub Cover Banner Image File"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleHubImageUpload(e, "banner")}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-white/10">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  LIVE Headline Title
                </label>
                <input
                  type="text"
                  value={liveTitle}
                  onChange={(e) => setLiveTitle(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  TikTok LIVE Stream URL
                </label>
                <input
                  type="url"
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  External TikTok Community Size
                </label>
                <input
                  type="number"
                  min="0"
                  value={memberReach}
                  onChange={(e) => setMemberReach(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Community Bio
                </label>
                <textarea
                  rows={2}
                  value={bioText}
                  onChange={(e) => setBioText(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  What We Do / Show Focus
                </label>
                <textarea
                  rows={2}
                  value={whatTheyDo}
                  onChange={(e) => setWhatTheyDo(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
              <input
                type="text"
                value={newGameTitle}
                onChange={(e) => setNewGameTitle(e.target.value)}
                placeholder="Optional: Add Quick Upcoming Box Game Notice"
                className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newGameDate}
                onChange={(e) => setNewGameDate(e.target.value)}
                placeholder="Date & Time (e.g. Saturday · 9:00 PM WAT)"
                className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={newSlotDay}
                onChange={(e) => setNewSlotDay(e.target.value)}
                placeholder="Day (e.g. Friday)"
                className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newSlotTime}
                onChange={(e) => setNewSlotTime(e.target.value)}
                placeholder="Time (e.g. 9:00 PM WAT)"
                className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newSlotShow}
                onChange={(e) => setNewSlotShow(e.target.value)}
                placeholder="Optional: Add Weekly Show Slot"
                className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingStudio}
              className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer disabled:opacity-50"
            >
              {savingStudio ? "Saving Hub..." : "Save Affiliate Hub & Formats"}
            </button>
          </form>

          {/* 2. Unlimited Moderators & Member Addition */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {isOwner && (
              <form
                onSubmit={handleAddModerator}
                className="trc-card rounded-3xl p-5 space-y-3"
              >
                <div className="text-sm font-black text-white flex items-center gap-2">
                  <Shield className="h-4 w-4 text-emerald-400" /> Appoint
                  Community Moderators (Unlimited)
                </div>
                <p className="text-xs text-zinc-400">
                  Add as many Moderators as you need for your community. Your
                  Moderators can help manage your Box Games, Quizzes, Gifts, and
                  message Community Members.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={modUsername}
                    onChange={(e) => setModUsername(e.target.value)}
                    placeholder="Registered TRC @username *"
                    className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={modTitle}
                    onChange={(e) => setModTitle(e.target.value)}
                    placeholder="Title (e.g. Box Moderator)"
                    className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Moderator</span>
                </button>
              </form>
            )}

            <form
              onSubmit={handleInviteMemberByUsername}
              className="trc-card rounded-3xl p-5 space-y-3"
            >
              <div className="text-sm font-black text-white flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-amber-300" /> Add Registered
                Member to Your Community
              </div>
              <p className="text-xs text-zinc-400">
                Add any registered TRC user directly into{" "}
                <strong>{affiliate.community_name}</strong> by their `@username`
                (or share your Hub URL so they can self-subscribe!).
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={inviteUsername}
                  onChange={(e) => setInviteUsername(e.target.value)}
                  placeholder="Enter TRC @username..."
                  className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
                >
                  + Add Member
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Community Member Profile Completion Modal */}
      {joinModalOpen && currentUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
          <div className="trc-card-glow relative w-full max-w-lg rounded-3xl p-6 space-y-4 my-8">
            <button
              type="button"
              onClick={() => setJoinModalOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div>
              <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                COMMUNITY MEMBER PROFILE REQUIRED
              </span>
              <h3 className="mt-1.5 text-lg font-black text-white">
                Complete Your Visible Profile to Join {affiliate.community_name}
              </h3>
              <p className="mt-1 text-xs text-zinc-300 leading-relaxed">
                Community Members have a browsable profile and can DM{" "}
                <strong>{affiliate.host_name}</strong> and their Moderators. No
                street address needed — just your State of Origin and the
                City/Country where you are based!
              </p>
            </div>

            <form onSubmit={handleCompleteProfileAndJoin} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Display Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={profDisplayName}
                    onChange={(e) => setProfDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    TikTok @Handle
                  </label>
                  <input
                    type="text"
                    value={profHandle}
                    onChange={(e) => setProfHandle(e.target.value)}
                    placeholder="@yourhandle"
                    className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Country Where You Are Based *
                  </label>
                  <select
                    value={profCountry}
                    onChange={(e) => {
                      setProfCountry(e.target.value);
                      setProfCity("");
                    }}
                    className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                  >
                    {COUNTRIES_AND_DIASPORA.map((c) => (
                      <option key={c.code} value={c.name}>
                        {c.flag} {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    State of Origin *
                  </label>
                  <select
                    value={profOrigin}
                    onChange={(e) => setProfOrigin(e.target.value)}
                    className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                  >
                    {NIGERIAN_STATES_OF_ORIGIN.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  City / State Where You Live (e.g. Lagos, London, Toronto) *
                </label>
                <input
                  type="text"
                  required
                  value={profCity}
                  onChange={(e) => setProfCity(e.target.value)}
                  placeholder="Enter your city or state..."
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
                />
                {selectedCountryOption.popularCities.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {selectedCountryOption.popularCities
                      .slice(0, 6)
                      .map((city) => (
                        <button
                          key={city}
                          type="button"
                          onClick={() => setProfCity(city)}
                          className="rounded-lg border border-white/10 bg-white/5 hover:border-amber-400/40 px-2 py-0.5 text-[10px] text-zinc-300 cursor-pointer"
                        >
                          {city}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Short Community Intro (Optional)
                </label>
                <textarea
                  rows={2}
                  value={profBio}
                  onChange={(e) => setProfBio(e.target.value)}
                  placeholder="Say hello to the community..."
                  className="w-full rounded-xl border border-white/15 bg-black/60 p-2.5 text-xs text-white"
                />
              </div>

              <button
                type="submit"
                disabled={joiningCommunity}
                className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer disabled:opacity-50"
              >
                {joiningCommunity
                  ? "Saving Profile & Subscribing..."
                  : `Save Profile & Subscribe to ${affiliate.community_name}`}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
