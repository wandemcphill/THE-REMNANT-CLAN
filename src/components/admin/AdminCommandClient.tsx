"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Radio,
  Users,
  Megaphone,
  Globe2,
  Send,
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
import { canAssignClanRoles } from "@/lib/auth/profile-privilege";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import {
  DEFAULT_HOST_FORMATS,
  TIKTOK_LIVE_FORMATS,
  getFormatSpec,
} from "@/lib/tiktok-formats";
import {
  canTransitionAdInquiryStatus,
  surfacesForPlacement,
  type AdCampaignPlacement,
  type AdInquiryStatus,
} from "@/lib/monetization/ad-inventory";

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

interface SponsorOption {
  id: string;
  company_name: string;
  slug: string;
  is_active: boolean;
}

interface SponsorshipEntitlementRow {
  id: string;
  sponsor_id: string;
  ad_campaign_id: string | null;
  tier: "principal" | "supporting";
  category_key: string;
  exclusive_category: boolean;
  allowed_surfaces: string[];
  starts_at: string;
  ends_at: string;
  approved_at: string | null;
}

interface AdSettlementRow {
  id: string;
  sponsor_id: string | null;
  ad_campaign_id: string | null;
  external_reference: string;
  projected_ngn: number | string;
  reconciled_ngn: number | string;
  status: string;
  reconciled_at: string | null;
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
  initialTab = "studio",
  settings,
  members: initialMembers,
  inquiries: initialInquiries,
  pendingVerifications = [],
  campaigns: initialCampaigns = [],
  sponsors = [],
  entitlements: initialEntitlements = [],
  settlements: initialSettlements = [],
}: {
  currentUser: Profile;
  initialTab?: AdminTab;
  settings: ClanSettings;
  members: Profile[];
  inquiries: AdInquiryRow[];
  pendingVerifications?: VerificationReqRow[];
  campaigns?: AdCampaign[];
  sponsors?: SponsorOption[];
  entitlements?: SponsorshipEntitlementRow[];
  settlements?: AdSettlementRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [members, setMembers] = useState<Profile[]>(initialMembers);
  const [verifications, setVerifications] = useState<VerificationReqRow[]>(pendingVerifications);
  const [busyVerificationId, setBusyVerificationId] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>(initialCampaigns);
  const [inquiries, setInquiries] = useState<AdInquiryRow[]>(initialInquiries);
  const [entitlements, setEntitlements] =
    useState<SponsorshipEntitlementRow[]>(initialEntitlements);
  const [settlements, setSettlements] =
    useState<AdSettlementRow[]>(initialSettlements);
  const [memberSearch, setMemberSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [syncingTikTok, setSyncingTikTok] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setVerifications(pendingVerifications);
  }, [pendingVerifications]);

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
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [adPartnerId, setAdPartnerId] = useState("");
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
  const [adSponsorId, setAdSponsorId] = useState("");
  const [adEntitlementDays, setAdEntitlementDays] = useState("30");
  const [adApproveEntitlement, setAdApproveEntitlement] = useState(true);
  const [billingCampaignId, setBillingCampaignId] = useState("");
  const [billingSponsorId, setBillingSponsorId] = useState("");
  const [billingRef, setBillingRef] = useState("");
  const [billingProjected, setBillingProjected] = useState("");
  const [billingBusy, setBillingBusy] = useState(false);

  const partnerMembers = useMemo(
    () => members.filter((m) => m.role === "partner"),
    [members]
  );

  function resetAdForm() {
    setEditingAdId(null);
    setAdPartnerId("");
    setAdBrand("");
    setAdTier("gold");
    setAdPlacement("homepage_hero");
    setAdHeadline("");
    setAdBody("");
    setAdCta("Explore Offer");
    setAdTargetUrl("");
    setAdPlatform("whatsapp");
    setAdMediaUrl(null);
  }

  function startEditAdCampaign(c: AdCampaign) {
    setEditingAdId(c.id);
    setAdPartnerId(c.partner_id || "");
    setAdBrand(c.brand_name);
    setAdTier(c.tier);
    setAdPlacement(c.placement);
    setAdHeadline(c.headline);
    setAdBody(c.body || "");
    setAdCta(c.cta_label || "Explore Offer");
    setAdTargetUrl(c.target_url);
    setAdPlatform(c.social_platform);
    setAdMediaUrl(c.media_url || null);
    setToast(`Editing ad campaign "${c.brand_name}" — save changes below.`);
  }

  async function handleAdBannerFileChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAdFile(true);
    try {
      const uploaded = await uploadClanMedia(file, "ad");
      setAdMediaUrl(uploaded.url);
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not upload banner file.");
    } finally {
      setUploadingAdFile(false);
      e.target.value = "";
    }
  }

  async function setInquiryStatus(inquiry: AdInquiryRow, next: AdInquiryStatus) {
    const from = inquiry.status as AdInquiryStatus;
    if (!canTransitionAdInquiryStatus(from, next)) {
      setToast(`Cannot move inquiry from ${from} to ${next}`);
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_ad_inquiry_set_status", {
      p_inquiry_id: inquiry.id,
      p_status: next,
    });
    if (error) {
      setToast(error.message);
      return;
    }
    const status = (data?.status as string) || next;
    setInquiries((prev) =>
      prev.map((row) => (row.id === inquiry.id ? { ...row, status } : row))
    );
    setToast(`✓ Inquiry marked ${status}`);
    router.refresh();
  }

  async function handleCreateAdCampaign(e: React.FormEvent) {
    e.preventDefault();
    if (!adBrand.trim() || !adHeadline.trim() || !adTargetUrl.trim()) return;
    if (!/^https?:\/\//i.test(adTargetUrl.trim())) {
      setToast("Target URL must start with http:// or https://");
      return;
    }
    const supabase = createClient();

    if (editingAdId) {
      const { data, error } = await supabase
        .from("ad_campaigns")
        .update({
          partner_id: adPartnerId || null,
          brand_name: adBrand.trim(),
          tier: adTier,
          placement: adPlacement,
          headline: adHeadline.trim(),
          body: adBody.trim() || "Official TRC Corporate Sponsor",
          media_url: adMediaUrl,
          cta_label: adCta.trim() || "Visit Sponsor",
          target_url: adTargetUrl.trim(),
          social_platform: adPlatform,
        })
        .eq("id", editingAdId)
        .select("*")
        .single();
      if (error || !data) {
        setToast(error?.message || "Could not update ad campaign");
        return;
      }
      const updated = data as AdCampaign;
      setCampaigns((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      resetAdForm();
      setToast(`✓ Updated ad campaign "${updated.brand_name}"`);
      router.refresh();
      return;
    }

    const { data, error } = await supabase
      .from("ad_campaigns")
      .insert({
        partner_id: adPartnerId || null,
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

    if (error || !data) {
      setToast(error?.message || "Could not publish ad campaign");
      return;
    }

    const created = data as AdCampaign;
    setCampaigns((prev) => [created, ...prev]);

    let entitlementNote = "";
    if (adSponsorId) {
      const days = Math.max(1, Number(adEntitlementDays) || 30);
      const starts = new Date();
      const ends = new Date(starts.getTime() + days * 24 * 60 * 60 * 1000);
      const surfaces = surfacesForPlacement(adPlacement as AdCampaignPlacement);
      const { data: entData, error: entError } = await supabase.rpc(
        "trc_sponsorship_entitlement_upsert",
        {
          p_payload: {
            sponsor_id: adSponsorId,
            ad_campaign_id: created.id,
            tier: adTier === "platinum" || adTier === "gold" ? "principal" : "supporting",
            category_key: adPlacement,
            exclusive_category: false,
            allowed_surfaces: [...surfaces],
            starts_at: starts.toISOString(),
            ends_at: ends.toISOString(),
            approve_now: adApproveEntitlement,
          },
        }
      );
      if (entData && !entError) {
        setEntitlements((prev) => [
          {
            id: String(entData.id),
            sponsor_id: adSponsorId,
            ad_campaign_id: created.id,
            tier: (entData.tier as "principal" | "supporting") || "supporting",
            category_key: String(entData.category_key || adPlacement),
            exclusive_category: false,
            allowed_surfaces: Array.isArray(entData.allowed_surfaces)
              ? (entData.allowed_surfaces as string[])
              : [...surfaces],
            starts_at: String(entData.starts_at || starts.toISOString()),
            ends_at: String(entData.ends_at || ends.toISOString()),
            approved_at: entData.approved_at ? String(entData.approved_at) : null,
          },
          ...prev,
        ]);
      }
      entitlementNote = entError
        ? ` (entitlement failed: ${entError.message})`
        : adApproveEntitlement
          ? " · entitlement approved"
          : " · entitlement drafted";
    }

    resetAdForm();
    setToast(`✓ Sponsor ad published${entitlementNote}`);
    router.refresh();
  }

  async function toggleEntitlementApproval(
    ent: SponsorshipEntitlementRow,
    approve: boolean
  ) {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_sponsorship_entitlement_upsert", {
      p_payload: {
        id: ent.id,
        sponsor_id: ent.sponsor_id,
        ad_campaign_id: ent.ad_campaign_id,
        tier: ent.tier,
        category_key: ent.category_key,
        exclusive_category: ent.exclusive_category,
        allowed_surfaces: ent.allowed_surfaces,
        starts_at: ent.starts_at,
        ends_at: ent.ends_at,
        approve_now: approve,
        clear_approval: !approve,
      },
    });
    if (error) {
      setToast(error.message);
      return;
    }
    const nextApprovedAt = data?.approved_at ? String(data.approved_at) : null;
    setEntitlements((prev) =>
      prev.map((row) =>
        row.id === ent.id ? { ...row, approved_at: nextApprovedAt } : row
      )
    );
    setToast(approve ? "✓ Placement entitlement approved" : "Placement entitlement paused");
    router.refresh();
  }

  async function submitBillingDraft(e: React.FormEvent) {
    e.preventDefault();
    setBillingBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_ad_revenue_settlement_draft", {
      p_payload: {
        sponsor_id: billingSponsorId || null,
        ad_campaign_id: billingCampaignId || null,
        external_reference: billingRef.trim(),
        projected_ngn: Number(billingProjected) || 0,
        status: "projected",
        notes: "Admin billing draft — not reconciled cash",
      },
    });
    setBillingBusy(false);
    if (error) {
      setToast(error.message);
      return;
    }
    if (data?.id) {
      setSettlements((prev) => [
        {
          id: String(data.id),
          sponsor_id: billingSponsorId || null,
          ad_campaign_id: billingCampaignId || null,
          external_reference: String(data.external_reference || billingRef.trim()),
          projected_ngn: Number(data.projected_ngn ?? billingProjected) || 0,
          reconciled_ngn: Number(data.reconciled_ngn ?? 0) || 0,
          status: String(data.status || "projected"),
          reconciled_at: null,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    }
    setBillingRef("");
    setBillingProjected("");
    setToast(
      `✓ Billing draft ${data?.external_reference || ""} saved (prize guarantee still false)`
    );
    router.refresh();
  }

  async function toggleCampaignActive(campaign: AdCampaign) {
    const supabase = createClient();
    const next = !campaign.is_active;
    const { error } = await supabase
      .from("ad_campaigns")
      .update({ is_active: next })
      .eq("id", campaign.id);
    if (error) {
      setToast(error.message || "Could not update campaign status");
      return;
    }
    setCampaigns((prev) =>
      prev.map((c) => (c.id === campaign.id ? { ...c, is_active: next } : c))
    );
    setToast(next ? `✓ Activated "${campaign.brand_name}"` : `Paused "${campaign.brand_name}"`);
    router.refresh();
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

    if (error) {
      setToast(error.message || "Could not update LIVE banner settings.");
      return;
    }
    setToast("LIVE Broadcast banner, TikTok link & Subscribed Formats updated.");
    router.refresh();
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
    if (updates.role !== undefined && !canAssignClanRoles(currentUser.role)) {
      setToast("Only Mumcy Imisi can change assigned roles.");
      return;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", memberId);
    if (error) {
      setToast(error.message || "Member update was blocked by the server.");
      return;
    }
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, ...updates } : m))
    );
    setToast("Member role / badge updated.");
    router.refresh();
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
    if (error) {
      setToast(error.message || "Could not publish broadcast.");
      return;
    }
    setBcTitle("");
    setBcBody("");
    setToast("Official Clan Broadcast published.");
    router.refresh();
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

    if (error) {
      setToast(error.message || "Could not add affiliate host page.");
      return;
    }
    setAffName("");
    setAffHost("");
    setAffHandle("");
    setAffWhat("");
    setToast("New Affiliate Host Page added to Affiliate Creator Hub.");
    router.refresh();
  }

  async function approveVerification(req: VerificationReqRow) {
    if (busyVerificationId) return;
    setBusyVerificationId(req.id);
    try {
      const supabase = createClient();
      const { error } =
        req.request_type === "affiliate"
          ? await supabase.rpc("approve_affiliate_verification", {
              p_request_id: req.id,
            })
          : await supabase.rpc("approve_verification_request", {
              p_request_id: req.id,
            });
      if (error) {
        setToast(error.message || "Could not approve verification request.");
        return;
      }
      setVerifications((prev) => prev.filter((item) => item.id !== req.id));
      if (req.request_type === "affiliate") {
        void fetch("/api/automation/sync-tiktok", { method: "POST" }).catch(() => {});
        setToast(
          "Affiliate approved. Dedicated Landing Hub, subscribed game tools & TikTok sync activated."
        );
      } else {
        setToast("Verification approved & role/subscriber badge unlocked.");
      }
      router.refresh();
    } catch {
      setToast("Network error approving verification request.");
    } finally {
      setBusyVerificationId(null);
    }
  }

  async function declineVerification(req: VerificationReqRow) {
    if (busyVerificationId) return;
    setBusyVerificationId(req.id);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("verification_requests")
        .update({ status: "declined", reviewed_by: currentUser.id })
        .eq("id", req.id);
      if (error) {
        setToast(error.message || "Could not decline verification request.");
        return;
      }
      setVerifications((prev) => prev.filter((item) => item.id !== req.id));
      setToast(`Declined ${req.request_type} request for @${req.user?.username || req.tiktok_handle}.`);
      router.refresh();
    } catch {
      setToast("Network error declining verification request.");
    } finally {
      setBusyVerificationId(null);
    }
  }

  async function handleSyncAllTikTok() {
    setSyncingTikTok(true);
    try {
      const res = await fetch("/api/automation/sync-tiktok", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast(data.error || "Could not sync TikTok stats.");
        return;
      }
      setToast(
        `Synced TikTok Followers & Likes for ${data.synced ?? 0} Leaders, Moderators & Gifters.`
      );
      router.refresh();
    } catch {
      setToast("Network error syncing TikTok stats.");
    } finally {
      setSyncingTikTok(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="trc-eyebrow">Studio</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[var(--trc-ink)]">
            Command tools
          </h2>
          <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
            LIVE banner, roles, Destiny Helpers, verifications, broadcasts, and TikTok sync.
          </p>
        </div>
        <button
          type="button"
          disabled={syncingTikTok}
          onClick={handleSyncAllTikTok}
          className="trc-btn-quiet cursor-pointer disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${syncingTikTok ? "animate-spin" : ""}`}
          />
          <span>
            {syncingTikTok ? "Syncing TikTok..." : "Sync All Leader TikToks"}
          </span>
        </button>
      </div>

      <div className="trc-chip-row" role="tablist" aria-label="Command sections">
        {(
          [
            { id: "studio", label: "Studio", icon: Radio },
            {
              id: "members",
              label: `Members (${members.length})`,
              icon: Users,
            },
            {
              id: "approvals",
              label: `Approvals (${verifications.length + inquiries.length})`,
              icon: Megaphone,
            },
            {
              id: "affiliates",
              label: "Affiliates",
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
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                active
                  ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow"
                  : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {toast ? (
        <StatusBanner tone={feedbackTone(toast)} message={toast} />
      ) : null}

      {/* TAB 1: LIVE & BROADCAST STUDIO */}
      {tab === "studio" && (
        <div className="space-y-6 trc-fade-in">
          <form
            onSubmit={saveLiveSettings}
            className="trc-sheet trc-texture-vault rounded-2xl p-6 sm:p-8 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
                <Radio className="h-4 w-4 text-rose-400" /> TikTok LIVE Banner Control
              </h2>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[var(--trc-blue)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLive}
                  onChange={(e) => setIsLive(e.target.checked)}
                  className="accent-[var(--trc-blue)]"
                />
                <span>LIVE Active</span>
              </label>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                Headline LIVE Title
              </label>
              <input
                type="text"
                value={liveTitle}
                onChange={(e) => setLiveTitle(e.target.value)}
                placeholder="Headline LIVE Title"
                className="trc-field"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                TikTok LIVE Stream URL
              </label>
              <input
                type="url"
                value={liveUrl}
                onChange={(e) => setLiveUrl(e.target.value)}
                placeholder="https://www.tiktok.com/@mumcyimisiioluwa/live"
                className="trc-field"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1.5">
                Mumcy Imisi Subscribed TikTok LIVE Formats (Auto-Unlocks Tools)
              </label>
              <div className="trc-chip-row">
                {TIKTOK_LIVE_FORMATS.map((fmt) => {
                  const activeFmt = hostFormats.includes(fmt.id);
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => toggleHostFormat(fmt.id)}
                      className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
                        activeFmt
                          ? "border-[var(--trc-blue)] bg-[var(--trc-blue)]/15 text-[var(--trc-blue)]"
                          : "border-[var(--trc-border)] text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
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
                className="text-xs font-bold text-[var(--trc-mint)] hover:underline"
              >
                Need to send Email/WhatsApp LIVE links? →
              </Link>
              <button
                type="submit"
                className="trc-btn-primary rounded-xl px-5 py-2.5 text-xs cursor-pointer"
              >
                Save LIVE Banner
              </button>
            </div>
          </form>

          <form
            onSubmit={publishBroadcast}
            className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <h2 className="text-sm sm:text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
              <Send className="h-4 w-4 text-[var(--trc-blue)]" /> Publish Clan Announcement
            </h2>
            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={bcTitle}
                onChange={(e) => setBcTitle(e.target.value)}
                placeholder="Broadcast Headline *"
                className="trc-field col-span-2"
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
                className="trc-field"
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
              className="trc-field"
            />
            <button
              type="submit"
              className="trc-btn-quiet cursor-pointer"
            >
              Publish Broadcast Now
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: MEMBERS, ROLES, SUBSCRIBERS & DESTINY HELPERS */}
      {tab === "members" && (
        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4 trc-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[var(--trc-ink-muted)]" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search by @username, display name, TikTok handle, or seal code..."
                className="trc-field pl-10"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="trc-field font-bold max-w-xs"
            >
              <option value="all">All Roles ({members.length})</option>
              {(Object.keys(ROLE_META) as ClanRole[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_META[r].label}
                </option>
              ))}
            </select>
          </div>

          {filteredMembers.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No members match this filter"
              description="Clear search or switch the role filter to see the roster."
            />
          ) : (
            <div className="overflow-x-auto -mx-1 px-1">
              <table className="trc-data-table min-w-[640px]">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Seal</th>
                    <th>Role</th>
                    <th>Badges</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <Link
                          href={`/profile/${m.username}`}
                          className="font-bold text-[var(--trc-ink)] hover:text-[var(--trc-blue)]"
                        >
                          {m.display_name}
                        </Link>
                        <div className="text-[11px] text-[var(--trc-ink-muted)]">
                          @{m.username}{" "}
                          {m.tiktok_handle ? `· ${m.tiktok_handle}` : ""}
                        </div>
                      </td>
                      <td className="font-mono text-[11px] text-[var(--trc-blue)] tabular">
                        {m.seal_serial_code}
                      </td>
                      <td>
                        {canAssignClanRoles(currentUser.role) ? (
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
                            className="trc-field text-xs"
                          >
                            {(Object.keys(ROLE_META) as ClanRole[]).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_META[r].label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-semibold text-[var(--trc-ink)]">
                            {ROLE_META[m.role]?.label ?? m.role}
                          </span>
                        )}
                      </td>
                      <td>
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
                                ? "border-[var(--trc-blue)]/45 bg-[var(--trc-blue)]/15 text-[var(--trc-blue)]"
                                : "border-[var(--trc-border)] text-[var(--trc-ink-muted)]"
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
                                ? "border-[var(--trc-mint)]/45 bg-emerald-500/15 text-[var(--trc-mint)]"
                                : "border-[var(--trc-border)] text-[var(--trc-ink-muted)]"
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
          )}
        </section>
      )}

      {/* TAB 3: VERIFICATIONS & AD INQUIRIES */}
      {tab === "approvals" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 trc-fade-in">
          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-display font-bold text-[var(--trc-ink)]">
              Pending Subscriber &amp; Affiliate Verifications ({verifications.length})
            </h2>
            {verifications.length === 0 ? (
              <EmptyState
                title="All caught up"
                description="Zero pending verification requests."
              />
            ) : (
              verifications.map((req) => (
                <div
                  key={req.id}
                  className="trc-row flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="uppercase text-[10px] font-extrabold text-[var(--trc-blue)]">
                      {req.request_type} request
                    </span>
                    <div className="font-bold text-[var(--trc-ink)] mt-0.5">
                      @{req.user?.username} → TikTok: {req.tiktok_handle}
                    </div>
                    {req.community_name && (
                      <div className="text-[11px] font-bold text-[var(--trc-blue)] mt-0.5">
                        Hub Name: {req.community_name}
                      </div>
                    )}
                    {req.community_member_count !== null && (
                      <div className="text-[11px] text-[var(--trc-ink-soft)]">
                        Community Members:{" "}
                        {req.community_member_count.toLocaleString()}
                      </div>
                    )}
                    {req.subscribed_formats && req.subscribed_formats.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {req.subscribed_formats.map((fid) => (
                          <span
                            key={fid}
                            className="inline-flex rounded-md border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--trc-ink)]"
                          >
                            {getFormatSpec(fid)?.shortLabel || fid}
                          </span>
                        ))}
                      </div>
                    )}
                    {req.note && (
                      <p className="text-[11px] text-[var(--trc-ink-muted)] mt-0.5">
                        {req.note}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyVerificationId === req.id}
                      onClick={() => void approveVerification(req)}
                      className="trc-gold-btn rounded-xl px-3.5 py-2 text-xs shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {busyVerificationId === req.id ? "Working..." : "Approve"}
                    </button>
                    <button
                      type="button"
                      disabled={busyVerificationId === req.id}
                      onClick={() => void declineVerification(req)}
                      className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-base font-display font-bold text-[var(--trc-ink)]">
              Incoming Advertising Proposals ({inquiries.length})
            </h2>
            {inquiries.length === 0 ? (
              <EmptyState
                title="No ad proposals yet"
                description="Sponsors apply via the public advertise form."
                actionLabel="Open advertise"
                actionHref="/advertise"
              />
            ) : (
              <div className="space-y-2.5 max-h-96 overflow-y-auto">
                {inquiries.map((inq) => {
                  const status = (inq.status || "new") as AdInquiryStatus;
                  const actions: AdInquiryStatus[] = [
                    "reviewing",
                    "approved",
                    "archived",
                    "new",
                  ].filter((next) =>
                    canTransitionAdInquiryStatus(status, next as AdInquiryStatus)
                  ) as AdInquiryStatus[];
                  return (
                    <div key={inq.id} className="trc-row text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-white">
                          {inq.company_or_name}
                        </span>
                        <span className="uppercase text-[10px] font-extrabold text-amber-300">
                          {inq.desired_tier} · {status}
                        </span>
                      </div>
                      <div className="text-[11px] text-emerald-300">
                        Contact: {inq.contact_method}
                      </div>
                      {inq.social_or_website ? (
                        <div className="text-[11px] text-zinc-400 truncate">
                          {inq.social_or_website}
                        </div>
                      ) : null}
                      <p className="text-zinc-300">{inq.campaign_goals}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {actions
                          .filter((next) => next !== status)
                          .map((next) => (
                            <button
                              key={next}
                              type="button"
                              onClick={() => void setInquiryStatus(inq, next)}
                              className="rounded-lg border border-amber-400/35 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-100 hover:bg-amber-400/10 cursor-pointer"
                            >
                              Mark {next}
                            </button>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Exclusive TRC Commercial Ad Campaign Publisher (Actual Banner File Upload) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display text-sm font-bold text-amber-300 flex items-center gap-1.5">
                  <Megaphone className="h-4 w-4" />{" "}
                  {editingAdId
                    ? "Edit Official Sponsor Ad Campaign"
                    : "Publish Official Sponsor Ad Campaign (TRC Exclusive Monopoly)"}
                </div>
                {editingAdId ? (
                  <button
                    type="button"
                    onClick={resetAdForm}
                    className="trc-btn-quiet !min-h-0 !px-2.5 !py-1 text-[11px]"
                  >
                    Cancel edit
                  </button>
                ) : null}
              </div>

              <form onSubmit={handleCreateAdCampaign} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={adBrand}
                    onChange={(e) => setAdBrand(e.target.value)}
                    placeholder="Sponsor Brand Name *"
                    className="trc-field"
                  />
                  <select
                    value={adTier}
                    onChange={(e) =>
                      setAdTier(e.target.value as AdCampaign["tier"])
                    }
                    className="trc-field"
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
                    className="trc-field"
                  >
                    <option value="homepage_hero">Homepage Hero Stage</option>
                    <option value="top_banner">Top Ticker Banner</option>
                    <option value="feed_card">Clan Feed Card</option>
                    <option value="arena_sponsor">Box Arena Sponsor</option>
                    <option value="giveaway_sponsor">Giveaway Sponsor</option>
                  </select>
                </div>

                <select
                  aria-label="Partner account analytics owner"
                  value={adPartnerId}
                  onChange={(e) => setAdPartnerId(e.target.value)}
                  className="w-full trc-field"
                >
                  <option value="">
                    Partner account for /dashboard analytics (optional)
                  </option>
                  {partnerMembers.map((p) => (
                    <option key={p.id} value={p.id}>
                      @{p.username} · {p.display_name}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  required
                  value={adHeadline}
                  onChange={(e) => setAdHeadline(e.target.value)}
                  placeholder="Campaign Headline *"
                  className="w-full trc-field"
                />

                <textarea
                  rows={2}
                  value={adBody}
                  onChange={(e) => setAdBody(e.target.value)}
                  placeholder="Short promotional copy..."
                  className="trc-field"
                />

                <label className="trc-empty flex items-center justify-center gap-2 text-xs text-amber-200 cursor-pointer transition hover:border-amber-400">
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
                    className="trc-field"
                  />
                  <input
                    type="url"
                    required
                    value={adTargetUrl}
                    onChange={(e) => setAdTargetUrl(e.target.value)}
                    placeholder="Sponsor Destination URL (https://...) *"
                    className="trc-field"
                  />
                  <select
                    value={adPlatform}
                    onChange={(e) =>
                      setAdPlatform(
                        e.target.value as AdCampaign["social_platform"]
                      )
                    }
                    className="trc-field"
                  >
                    <option value="whatsapp">WhatsApp</option>
                    <option value="website">Website</option>
                    <option value="tiktok">TikTok</option>
                    <option value="instagram">Instagram</option>
                  </select>
                </div>

                {!editingAdId && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={adSponsorId}
                    onChange={(e) => setAdSponsorId(e.target.value)}
                    className="trc-field"
                  >
                    <option value="">Link sponsor company (optional)</option>
                    {sponsors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.company_name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={adEntitlementDays}
                    onChange={(e) => setAdEntitlementDays(e.target.value)}
                    placeholder="Flight days"
                    className="trc-field"
                    disabled={!adSponsorId}
                  />
                  <label className="trc-field flex items-center gap-2 text-xs text-[var(--trc-ink)]">
                    <input
                      type="checkbox"
                      checked={adApproveEntitlement}
                      onChange={(e) => setAdApproveEntitlement(e.target.checked)}
                      disabled={!adSponsorId}
                    />
                    Approve placement entitlement now
                  </label>
                </div>
                )}

                <button
                  type="submit"
                  disabled={uploadingAdFile}
                  className="w-full trc-gold-btn rounded-xl py-2.5 text-xs cursor-pointer disabled:opacity-50"
                >
                  {editingAdId ? "Save Sponsor Ad Changes" : "Publish Sponsor Ad Campaign"}
                </button>
              </form>

              <form onSubmit={submitBillingDraft} className="space-y-2.5 border-t border-white/5 pt-3">
                <div className="font-display text-sm font-bold text-amber-300">
                  Billing draft (projected only — no prize guarantee)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={billingSponsorId}
                    onChange={(e) => setBillingSponsorId(e.target.value)}
                    className="trc-field"
                  >
                    <option value="">Sponsor (optional)</option>
                    {sponsors.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.company_name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={billingCampaignId}
                    onChange={(e) => setBillingCampaignId(e.target.value)}
                    className="trc-field"
                  >
                    <option value="">Ad campaign (optional)</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.brand_name} · {c.placement}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={billingRef}
                    onChange={(e) => setBillingRef(e.target.value)}
                    placeholder="Invoice / external ref *"
                    className="trc-field"
                  />
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={billingProjected}
                    onChange={(e) => setBillingProjected(e.target.value)}
                    placeholder="Projected ₦"
                    className="trc-field"
                  />
                </div>
                <button
                  type="submit"
                  disabled={billingBusy || billingRef.trim().length < 4}
                  className="trc-btn-quiet rounded-xl px-4 py-2 text-xs disabled:opacity-50 cursor-pointer"
                >
                  Save projected settlement draft
                </button>
              </form>

              {campaigns.length > 0 && (
                <div className="space-y-1.5 pt-2 max-h-56 overflow-y-auto">
                  {campaigns.map((c) => {
                    const ctr =
                      c.impressions_count > 0
                        ? ((c.clicks_count / c.impressions_count) * 100).toFixed(1)
                        : "0.0";
                    return (
                      <div
                        key={c.id}
                        className="trc-row flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            {c.brand_name} — {c.headline}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {c.placement} · {c.impressions_count.toLocaleString()} views ·{" "}
                            {c.clicks_count.toLocaleString()} clicks ({ctr}% CTR) ·{" "}
                            <span className="uppercase">{c.tier}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditAdCampaign(c)}
                            className="rounded-lg border border-sky-400/35 px-2 py-1 text-[10px] font-bold text-sky-200 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleCampaignActive(c)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                              c.is_active
                                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                                : "trc-btn-quiet !min-h-0 !px-2.5 !py-1 !text-[10px]"
                            }`}
                          >
                            {c.is_active ? "Active ✓" : "Paused"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {entitlements.length > 0 ? (
                <div className="space-y-1.5 border-t border-white/5 pt-3">
                  <p className="text-xs font-bold text-amber-200">
                    Placement entitlements ({entitlements.length})
                  </p>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto">
                    {entitlements.map((ent) => {
                      const sp = sponsors.find((s) => s.id === ent.sponsor_id);
                      const approved = Boolean(ent.approved_at);
                      return (
                        <div
                          key={ent.id}
                          className="trc-row flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-zinc-100">
                              {sp?.company_name || ent.sponsor_id.slice(0, 8)} · {ent.tier} ·{" "}
                              {ent.category_key}
                            </p>
                            <p className="text-[10px] text-zinc-400">
                              {new Date(ent.starts_at).toLocaleDateString()} →{" "}
                              {new Date(ent.ends_at).toLocaleDateString()} ·{" "}
                              {approved ? "Approved" : "Pending approval"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void toggleEntitlementApproval(ent, !approved)}
                            className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                              approved
                                ? "border border-rose-400/35 text-rose-200"
                                : "border border-emerald-400/40 text-emerald-200"
                            }`}
                          >
                            {approved ? "Revoke" : "Approve"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {settlements.length > 0 ? (
                <div className="space-y-1.5 border-t border-white/5 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-amber-200">
                      Ad revenue settlements ({settlements.length})
                    </p>
                    <Link
                      href="/admin/finance#arena-prize-desk"
                      className="text-[10px] font-semibold text-amber-300 hover:underline"
                    >
                      Reconcile in Finance Tower →
                    </Link>
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {settlements.map((st) => (
                      <div
                        key={st.id}
                        className="trc-row flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate font-mono text-zinc-200">
                          {st.external_reference}
                        </span>
                        <span className="shrink-0 text-[10px] text-zinc-400">
                          proj ₦{Number(st.projected_ngn).toLocaleString()} · rec ₦
                          {Number(st.reconciled_ngn).toLocaleString()} ·{" "}
                          <strong className="text-amber-200">{st.status}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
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
            <h2 className="text-base font-display font-bold text-[var(--trc-ink)] flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-[var(--trc-blue)]" /> Add Affiliate TikTok Creator Community
            </h2>
            <p className="text-xs text-[var(--trc-ink-muted)] mt-0.5">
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
              className="trc-field"
            />
            <input
              type="text"
              required
              value={affHandle}
              onChange={(e) => setAffHandle(e.target.value)}
              placeholder="TikTok @handle *"
              className="trc-field"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={affHost}
              onChange={(e) => setAffHost(e.target.value)}
              placeholder="Host Display Name"
              className="trc-field"
            />
            <input
              type="number"
              min="0"
              value={affCount}
              onChange={(e) => setAffCount(e.target.value)}
              placeholder="Member Count (Number Only)"
              className="trc-field"
            />
          </div>
          <input
            type="text"
            value={affWhat}
            onChange={(e) => setAffWhat(e.target.value)}
            placeholder="What box games or shows do they host?"
            className="trc-field"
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
