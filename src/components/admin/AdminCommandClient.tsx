"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldAlert,
  Radio,
  Users,
  Megaphone,
  Globe2,
  Send,
  CheckCircle2,
  Search,
  RefreshCw,
  Crown,
  MessageSquareLock,
  Upload,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import type { AdCampaign, ClanRole, ClanSettings, Profile } from "@/types/database";
import { ROLE_META, canDirectMessageFounder } from "@/lib/clan-config";
import {
  DEFAULT_HOST_FORMATS,
  TIKTOK_LIVE_FORMATS,
  getFormatSpec,
} from "@/lib/tiktok-formats";

interface AdInquiryRow {
  id: string;
  company_or_name: string;
  contact_method: string;
  desired_tier: string;
  social_or_website: string | null;
  campaign_goals: string;
  status: string;
  created_at: string;
}

interface VerificationReqRow {
  id: string;
  request_type: string;
  tiktok_handle: string;
  community_name?: string | null;
  subscribed_formats?: string[] | null;
  community_member_count: number | null;
  note: string | null;
  created_at: string;
  user?: { username: string; display_name: string };
}

type AdminTab = "studio" | "members" | "approvals" | "affiliates";

export function AdminCommandClient({
  currentUser,
  settings,
  members: initialMembers,
  inquiries,
  pendingVerifications = [],
  campaigns: initialCampaigns = [],
}: {
  currentUser: Profile;
  settings: ClanSettings;
  members: Profile[];
  inquiries: AdInquiryRow[];
  pendingVerifications?: VerificationReqRow[];
  campaigns?: AdCampaign[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("studio");
  const [members, setMembers] = useState<Profile[]>(initialMembers);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>(initialCampaigns);
  const [memberSearch, setMemberSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [syncingTikTok, setSyncingTikTok] = useState(false);

  const [isLive, setIsLive] = useState(settings.is_live_now);
  const [liveTitle, setLiveTitle] = useState(settings.live_title);
  const [liveUrl, setLiveUrl] = useState(settings.live_stream_url);
  const [hostFormats, setHostFormats] = useState<string[]>(
    settings.subscribed_formats && settings.subscribed_formats.length > 0
      ? settings.subscribed_formats
      : DEFAULT_HOST_FORMATS
  );
  const [toast, setToast] = useState<string | null>(null);

  // Broadcast composer
  const [bcTitle, setBcTitle] = useState("");
  const [bcBody, setBcBody] = useState("");
  const [bcCategory, setBcCategory] = useState<
    "general" | "live" | "battle" | "giveaway" | "urgent"
  >("live");

  // Add Affiliate Community
  const [affName, setAffName] = useState("");
  const [affHost, setAffHost] = useState("");
  const [affHandle, setAffHandle] = useState("");
  const [affCount, setAffCount] = useState("5000");
  const [affWhat, setAffWhat] = useState("");

  // Exclusive TRC HQ Commercial Sponsor Campaign Publisher (Actual File Upload)
  const [adBrand, setAdBrand] = useState("");
  const [adTier, setAdTier] = useState<AdCampaign["tier"]>("gold");
  const [adPlacement, setAdPlacement] =
    useState<AdCampaign["placement"]>("homepage_hero");
  const [adHeadline, setAdHeadline] = useState("");
  const [adBody, setAdBody] = useState("");
  const [adCta, setAdCta] = useState("Explore Offer");
  const [adTargetUrl, setAdTargetUrl] = useState("");
  const [adPlatform, setAdPlatform] =
    useState<AdCampaign["social_platform"]>("whatsapp");
  const [adMediaUrl, setAdMediaUrl] = useState<string | null>(null);
  const [uploadingAdFile, setUploadingAdFile] = useState(false);

  async function handleAdBannerFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAdFile(true);
    try {
      const uploaded = await uploadClanMedia(file, "ad");
      setAdMediaUrl(uploaded.url);
    } finally {
      setUploadingAdFile(false);
      e.target.value = "";
    }
  }

  async function handleCreateAdCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!adBrand.trim() || !adHeadline.trim() || !adTargetUrl.trim()) return;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("ad_campaigns")
      .insert({
        partner_id: null,
        brand_name: adBrand.trim(),
        tier: adTier,
        placement: adPlacement,
        headline: adHeadline.trim(),
        body: adBody.trim() || "Official TRC Corporate Sponsor",
        media_url: adMediaUrl,
        cta_label: adCta.trim() || "Visit Sponsor",
        target_url: adTargetUrl.trim(),
        social_platform: adPlatform,
        is_active: true,
      })
      .select("*")
      .single();

    if (!error && data) {
      setCampaigns((prev) => [data as AdCampaign, ...prev]);
      setAdBrand("");
      setAdHeadline("");
      setAdBody("");
      setAdTargetUrl("");
      setAdMediaUrl(null);
      setToast("✓ Exclusive TRC Sponsor Ad Campaign published live!");
      router.refresh();
    }
  }

  async function toggleCampaignActive(campaign: AdCampaign) {
    const supabase = createClient();
    const next = !campaign.is_active;
    const { error } = await supabase
      .from("ad_campaigns")
      .update({ is_active: next })
      .eq("id", campaign.id);
    if (!error) {
      setCampaigns((prev) =>
        prev.map((c) => (c.id === campaign.id ? { ...c, is_active: next } : c))
      );
      router.refresh();
    }
  }

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        m.display_name.toLowerCase().includes(q) ||
        (m.tiktok_handle || "").toLowerCase().includes(q) ||
        m.seal_serial_code.toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch, roleFilter]);

  function toggleHostFormat(fid: string) {
    setHostFormats((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  }

  async function saveLiveSettings(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase
      .from("clan_settings")
      .update({
        is_live_now: isLive,
        live_title: liveTitle.trim(),
        live_stream_url: liveUrl.trim(),
        subscribed_formats: hostFormats,
      })
      .eq("id", "trc");

    if (!error) {
      setToast("✓ LIVE Broadcast banner, TikTok link & Subscribed Formats updated!");
      router.refresh();
    }
  }

  async function updateMemberRoleOrSub(
    memberId: string,
    updates: {
      role?: ClanRole;
      is_subscriber?: boolean;
      is_verified?: boolean;
      is_destiny_helper?: boolean;
    }
  ) {
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", memberId);
    if (!error) {
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, ...updates } : m))
      );
      setToast("✓ Member role / badge updated!");
      router.refresh();
    }
  }

  async function publishBroadcast(e: React.FormEvent) {
    e.preventDefault();
    if (!bcTitle.trim() || !bcBody.trim()) return;
    const supabase = createClient();
    const { error } = await supabase.from("broadcasts").insert({
      author_id: currentUser.id,
      title: bcTitle.trim(),
      body: bcBody.trim(),
      category: bcCategory,
      is_live_ticker: bcCategory === "live",
      action_label: "Open LIVE Dashboard",
      action_url: "/live",
    });
    if (!error) {
      setBcTitle("");
      setBcBody("");
      setToast("✓ Official Clan Broadcast published!");
      router.refresh();
    }
  }

  async function createAffiliateHost(e: React.FormEvent) {
    e.preventDefault();
    if (!affName.trim() || !affHandle.trim()) return;
    const supabase = createClient();
    const cleanHandle = affHandle.trim().startsWith("@")
      ? affHandle.trim()
      : `@${affHandle.trim()}`;
    const slug = affName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    const { error } = await supabase.from("affiliate_communities").insert({
      slug: `${slug}-${Date.now().toString(36).slice(-3)}`,
      community_name: affName.trim(),
      host_name: affHost.trim() || cleanHandle,
      tiktok_handle: cleanHandle,
      tiktok_url: `https://www.tiktok.com/${cleanHandle}`,
      bio: `${affName.trim()} — Official TRC Affiliate Box Host on TikTok.`,
      what_they_do: affWhat.trim() || "Hosts Community Box Battles on TikTok.",
      community_member_count: Math.max(0, parseInt(affCount, 10) || 0),
    });

    if (!error) {
      setAffName("");
      setAffHost("");
      setAffHandle("");
      setAffWhat("");
      setToast("✓ New Affiliate Host Page added to Affiliate Creator Hub!");
      router.refresh();
    }
  }

  async function approveVerification(req: VerificationReqRow) {
    const supabase = createClient();
    const { error } =
      req.request_type === "affiliate"
        ? await supabase.rpc("approve_affiliate_verification", {
            p_request_id: req.id,
          })
        : await supabase.rpc("approve_verification_request", {
            p_request_id: req.id,
          });
    if (!error) {
      if (req.request_type === "affiliate") {
        void fetch("/api/automation/sync-tiktok", { method: "POST" });
        setToast(
          "✓ Affiliate approved! Dedicated Landing Hub, subscribed game tools & TikTok sync activated!"
        );
      } else {
        setToast("✓ Verification approved & role/subscriber badge unlocked!");
      }
      router.refresh();
    }
  }

  async function handleSyncAllTikTok() {
    setSyncingTikTok(true);
    try {
      const res = await fetch("/api/automation/sync-tiktok", { method: "POST" });
      const data = await res.json();
      setToast(
        `✓ Synced TikTok Followers & Likes for ${data.synced ?? 0} Leaders, Moderators & Gifters!`
      );
      router.refresh();
    } finally {
      setSyncingTikTok(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Executive Tabs */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" /> Sovereign Control Panel
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
              Executive Command Center
            </h1>
            <p className="mt-1 text-xs text-zinc-400 max-w-2xl">
              Control TikTok LIVE status, manage roles &amp; Destiny Helpers, approve verifications, publish broadcasts, and sync TikTok follower metrics.
            </p>
          </div>

          <button
            type="button"
            disabled={syncingTikTok}
            onClick={handleSyncAllTikTok}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-extrabold text-amber-200 hover:bg-amber-400/20 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncingTikTok ? "animate-spin" : ""}`}
            />
            <span>
              {syncingTikTok ? "Syncing TikTok..." : "Sync All Leader TikToks"}
            </span>
          </button>
        </div>

        <div className="inline-flex flex-wrap rounded-2xl border border-white/10 bg-black/45 p-1 gap-1">
          {(
            [
              { id: "studio", label: "Live & Broadcast Studio", icon: Radio },
              {
                id: "members",
                label: `Members & Roles (${members.length})`,
                icon: Users,
              },
              {
                id: "approvals",
                label: `Verifications & Ads (${
                  pendingVerifications.length + inquiries.length
                })`,
                icon: Megaphone,
              },
              {
                id: "affiliates",
                label: "Onboard Affiliate Host",
                icon: Globe2,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? "bg-amber-400 text-black shadow"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {toast}
        </div>
      )}

      {/* TAB 1: LIVE & BROADCAST STUDIO */}
      {tab === "studio" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 trc-fade-in">
          <form
            onSubmit={saveLiveSettings}
            className="trc-card rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                <Radio className="h-4 w-4 text-rose-400" /> TikTok LIVE Banner Control
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLive}
                  onChange={(e) => setIsLive(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>LIVE Active</span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Headline LIVE Title
              </label>
              <input
                type="text"
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Headline LIVE Title"
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                TikTok LIVE Stream URL
              </label>
              <input
                type="url"
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="https://www.tiktok.com/@mumcyimisiioluwa/live"
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1.5">
                Mumcy Imisi Subscribed TikTok LIVE Formats (Auto-Unlocks Tools)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TIKTOK_LIVE_FORMATS.map((fmt) => {
                  const activeFmt = hostFormats.includes(fmt.id);
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => toggleHostFormat(fmt.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                        activeFmt
                          ? "border-amber-400 bg-amber-400/20 text-amber-200"
                          : "border-white/10 bg-black/40 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {activeFmt ? "✓ " : "+ "}
                      {fmt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Link
                href="/admin/audience"
                className="text-xs font-bold text-emerald-300 hover:underline"
              >
                Need to send Email/WhatsApp LIVE links? →
              </Link>
              <button
                type="submit"
                className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
              >
                Save LIVE Banner
              </button>
            </div>
          </form>

          <form
            onSubmit={publishBroadcast}
            className="trc-card rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <Send className="h-4 w-4 text-amber-300" /> Publish Clan Announcement
            </h2>
            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={bcTitle}
                onChange={(e) => setBcTitle(e.target.value)}
                placeholder="Broadcast Headline *"
                className="col-span-2 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
              />
              <select
                value={bcCategory}
                onChange={(e) =>
                  setBcCategory(
                    e.target.value as
                      | "general"
                      | "live"
                      | "battle"
                      | "giveaway"
                      | "urgent"
                  )
                }
                className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white"
              >
                <option value="live">LIVE Alert</option>
                <option value="battle">Box Battle</option>
                <option value="giveaway">Giveaway</option>
                <option value="general">General</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              value={bcBody}
              onChange={(e) => setBcBody(e.target.value)}
              placeholder="Message shown on HQ & LIVE Dashboard..."
              className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
            />
            <button
              type="submit"
              className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
            >
              Publish Broadcast Now
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: MEMBERS, ROLES, SUBSCRIBERS & DESTINY HELPERS */}
      {tab === "members" && (
        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4 trc-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search by @username, display name, TikTok handle, or seal code..."
                className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-4 py-2 text-xs text-white"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2 text-xs font-bold text-white"
            >
              <option value="all">All Roles ({members.length})</option>
              {(Object.keys(ROLE_META) as ClanRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-zinc-400">
                <tr>
                  <th className="py-2.5 pr-3">Member</th>
                  <th className="py-2.5 px-3">Seal Code</th>
                  <th className="py-2.5 px-3">Assigned Role</th>
                  <th className="py-2.5 px-3">Badges</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3">
                      <Link
                        href={`/profile/${m.username}`}
                        className="font-bold text-white hover:text-amber-300"
                      >
                        {m.display_name}
                      </Link>
                      <div className="text-[11px] text-zinc-400">
                        @{m.username}{" "}
                        {m.tiktok_handle ? `· ${m.tiktok_handle}` : ""}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-amber-300">
                      {m.seal_serial_code}
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={m.role}
                        disabled={
                          m.role === "mumcy_imisi" && currentUser.id !== m.id
                        }
                        onChange={(e) =>
                          updateMemberRoleOrSub(m.id, {
                            role: e.target.value as ClanRole,
                            is_verified: e.target.value !== "member",
                          })
                        }
                        className="rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        {(Object.keys(ROLE_META) as ClanRole[]).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_META[r].label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateMemberRoleOrSub(m.id, {
                              is_subscriber: !m.is_subscriber,
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                            m.is_subscriber
                              ? "border-amber-400/45 bg-amber-400/20 text-amber-200"
                              : "border-white/10 bg-white/5 text-zinc-400"
                          }`}
                        >
                          {m.is_subscriber ? "★ Subscriber" : "+ Subscriber"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateMemberRoleOrSub(m.id, {
                              is_destiny_helper: !m.is_destiny_helper,
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                            m.is_destiny_helper
                              ? "border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
                              : "border-white/10 bg-white/5 text-zinc-400"
                          }`}
                        >
                          <Crown className="h-2.5 w-2.5" />
                          {m.is_destiny_helper
                            ? "Destiny Helper"
                            : "+ Destiny Helper"}
                        </button>
                        {m.id !== currentUser.id &&
                          ((currentUser.role === "mumcy_imisi" &&
                            canDirectMessageFounder(m.role)) ||
                            (m.role === "mumcy_imisi" &&
                              canDirectMessageFounder(currentUser.role))) && (
                            <Link
                              href={`/messages?partner=${m.id}`}
                              className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[10px] font-bold text-sky-200 hover:bg-sky-500/25 inline-flex items-center gap-1"
                            >
                              <MessageSquareLock className="h-2.5 w-2.5" />
                              <span>DM</span>
                            </Link>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: VERIFICATIONS & AD INQUIRIES */}
      {tab === "approvals" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 trc-fade-in">
          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-black text-white">
              Pending Subscriber &amp; Affiliate Verifications ({pendingVerifications.length})
            </h2>
            {pendingVerifications.length === 0 ? (
              <p className="text-xs text-zinc-400">
                All caught up! Zero pending verification requests.
              </p>
            ) : (
              pendingVerifications.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl bg-black/45 border border-white/10 p-4 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="uppercase text-[10px] font-extrabold text-amber-300">
                      {req.request_type} request
                    </span>
                    <div className="font-bold text-white mt-0.5">
                      @{req.user?.username} → TikTok: {req.tiktok_handle}
                    </div>
                    {req.community_name && (
                      <div className="text-[11px] font-bold text-amber-200 mt-0.5">
                        Hub Name: {req.community_name}
                      </div>
                    )}
                    {req.community_member_count !== null && (
                      <div className="text-[11px] text-sky-300">
                        Community Members:{" "}
                        {req.community_member_count.toLocaleString()}
                      </div>
                    )}
                    {req.subscribed_formats && req.subscribed_formats.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {req.subscribed_formats.map((fid) => (
                          <span
                            key={fid}
                            className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-zinc-200"
                          >
                            {getFormatSpec(fid)?.shortLabel || fid}
                          </span>
                        ))}
                      </div>
                    )}
                    {req.note && (
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        {req.note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => approveVerification(req)}
                    className="trc-gold-btn rounded-xl px-4 py-2 text-xs shrink-0 cursor-pointer"
                  >
                    Approve ✓
                  </button>
                </div>
              ))
            )}
          </section>

          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-black text-white">
              Incoming Advertising Proposals ({inquiries.length})
            </h2>
            {inquiries.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No new ad proposals yet. Sponsors apply via{" "}
                <Link href="/advertise" className="text-amber-300 underline">
                  /advertise
                </Link>
                .
              </p>
            ) : (
              <div className="space-y-2.5 max-h-96 overflow-y-auto">
                {inquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="rounded-2xl bg-black/45 border border-white/10 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">
                        {inq.company_or_name}
                      </span>
                      <span className="uppercase text-[10px] font-extrabold text-amber-300">
                        {inq.desired_tier}
                      </span>
                    </div>
                    <div className="text-[11px] text-emerald-300 mt-0.5">
                      Contact: {inq.contact_method}
                    </div>
                    <p className="mt-1 text-zinc-300">{inq.campaign_goals}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Exclusive TRC Commercial Ad Campaign Publisher (Actual Banner File Upload) */}
            <div className="pt-4 mt-4 border-t border-white/10 space-y-3">
              <div className="text-sm font-black text-amber-300 flex items-center gap-1.5">
                <Megaphone className="h-4 w-4" /> Publish Official Sponsor Ad
                Campaign (TRC Exclusive Monopoly)
              </div>

              <form onSubmit={handleCreateAdCampaign} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={adBrand}
                    onChange={(e) => setAdBrand(e.target.value)}
                    placeholder="Sponsor Brand Name *"
                    className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                  />
                  <select
                    value={adTier}
                    onChange={(e) =>
                      setAdTier(e.target.value as AdCampaign["tier"])
                    }
                    className="rounded-xl border border-white/15 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="platinum">Platinum Takeover</option>
                    <option value="gold">Gold Arena Sponsor</option>
                    <option value="silver">Silver Spotlight</option>
                    <option value="bronze">Bronze Feed Card</option>
                  </select>
                  <select
                    value={adPlacement}
                    onChange={(e) =>
                      setAdPlacement(e.target.value as AdCampaign["placement"])
                    }
                    className="rounded-xl border border-white/15 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="homepage_hero">Homepage Hero Stage</option>
                    <option value="top_banner">Top Ticker Banner</option>
                    <option value="feed_card">Clan Feed Card</option>
                    <option value="arena_sponsor">Box Arena Sponsor</option>
                    <option value="giveaway_sponsor">Giveaway Sponsor</option>
                  </select>
                </div>

                <input
                  type="text"
                  required
                  value={adHeadline}
                  onChange={(e) => setAdHeadline(e.target.value)}
                  placeholder="Campaign Headline *"
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />

                <textarea
                  rows={2}
                  value={adBody}
                  onChange={(e) => setAdBody(e.target.value)}
                  placeholder="Short promotional copy..."
                  className="w-full rounded-xl border border-white/15 bg-black/50 p-2.5 text-xs text-white"
                />

                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-amber-400/45 bg-black/50 hover:border-amber-400 p-3 text-xs text-amber-200 cursor-pointer transition">
                  <Upload className="h-4 w-4" />
                  <span>
                    {uploadingAdFile
                      ? "Uploading Banner File..."
                      : adMediaUrl
                      ? "✓ Creative Banner File Uploaded — Tap to Replace"
                      : "Upload Sponsor Banner Image / Video File (Optional)"}
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    onChange={handleAdBannerFileChange}
                    className="hidden"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={adCta}
                    onChange={(e) => setAdCta(e.target.value)}
                    placeholder="CTA Label (Shop Now)"
                    className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="url"
                    required
                    value={adTargetUrl}
                    onChange={(e) => setAdTargetUrl(e.target.value)}
                    placeholder="Sponsor Destination URL (https://...) *"
                    className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                  />
                  <select
                    value={adPlatform}
                    onChange={(e) =>
                      setAdPlatform(
                        e.target.value as AdCampaign["social_platform"]
                      )
                    }
                    className="rounded-xl border border-white/15 bg-zinc-950 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="website">Website</option>
                    <option value="tiktok">TikTok</option>
                    <option value="instagram">Instagram</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={uploadingAdFile}
                  className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  Publish Sponsor Ad Campaign
                </button>
              </form>

              {campaigns.length > 0 && (
                <div className="space-y-1.5 pt-2 max-h-56 overflow-y-auto">
                  {campaigns.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/45 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {c.brand_name} — {c.headline}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          {c.impressions_count.toLocaleString()} views ·{" "}
                          {c.clicks_count.toLocaleString()} clicks ·{" "}
                          <span className="uppercase">{c.tier}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void toggleCampaignActive(c)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                          c.is_active
                            ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {c.is_active ? "Active ✓" : "Paused"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: ONBOARD AFFILIATE HOST */}
      {tab === "affiliates" && (
        <form
          onSubmit={createAffiliateHost}
          className="trc-card rounded-3xl p-6 space-y-4 max-w-2xl trc-fade-in"
        >
          <div>
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-sky-400" /> Add Affiliate TikTok Creator Community
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Creates a dedicated host page inside the Affiliate Creator Hub with numeric community count and 1-tap TikTok link.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={affName}
              onChange={(e) => setAffName(e.target.value)}
              placeholder="Community Name *"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
            <input
              type="text"
              required
              value={affHandle}
              onChange={(e) => setAffHandle(e.target.value)}
              placeholder="TikTok @handle *"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={affHost}
              onChange={(e) => setAffHost(e.target.value)}
              placeholder="Host Display Name"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
            <input
              type="number"
              min="0"
              value={affCount}
              onChange={(e) => setAffCount(e.target.value)}
              placeholder="Member Count (Number Only)"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
          </div>
          <input
            type="text"
            value={affWhat}
            onChange={(e) => setAffWhat(e.target.value)}
            placeholder="What box games or shows do they host?"
            className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
          />
          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            Publish Affiliate Host Page
          </button>
        </form>
      )}
    </div>
  );
}
