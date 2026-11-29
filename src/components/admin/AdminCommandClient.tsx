"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldAlert,
  Radio,
  Users,
  Megaphone,
  Globe2,
  Send,
  CheckCircle2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ClanRole, ClanSettings, Profile } from "@/types/database";
import { ROLE_META } from "@/lib/clan-config";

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
  community_member_count: number | null;
  note: string | null;
  created_at: string;
  user?: { username: string; display_name: string };
}

export function AdminCommandClient({
  currentUser,
  settings,
  members,
  inquiries,
  pendingVerifications = [],
}: {
  currentUser: Profile;
  settings: ClanSettings;
  members: Profile[];
  inquiries: AdInquiryRow[];
  pendingVerifications?: VerificationReqRow[];
}) {
  const router = useRouter();
  const [isLive, setIsLive] = useState(settings.is_live_now);
  const [liveTitle, setLiveTitle] = useState(settings.live_title);
  const [liveUrl, setLiveUrl] = useState(settings.live_stream_url);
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

  async function saveLiveSettings(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase
      .from("clan_settings")
      .update({
        is_live_now: isLive,
        live_title: liveTitle.trim(),
        live_stream_url: liveUrl.trim(),
      })
      .eq("id", "trc");

    if (!error) {
      setToast("LIVE Broadcast banner & TikTok link updated!");
      router.refresh();
    }
  }

  async function updateMemberRoleOrSub(
    memberId: string,
    updates: { role?: ClanRole; is_subscriber?: boolean; is_verified?: boolean }
  ) {
    const supabase = createClient();
    const { error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", memberId);
    if (!error) {
      setToast("Member role / Subscriber verification updated!");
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
      setToast("Official Clan Broadcast published!");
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
      setToast("New Affiliate Host Page added to Affiliate Creator Hub!");
      router.refresh();
    }
  }

  async function approveVerification(reqId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("approve_verification_request", {
      p_request_id: reqId,
    });
    if (!error) {
      setToast("Verification approved & role/subscriber badge unlocked!");
      router.refresh();
    }
  }

  return (
    <div className="space-y-7">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-rose-300">
          <ShieldAlert className="h-3.5 w-3.5" /> Sovereign Control Panel
        </div>
        <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
          Mumcy Imisi &amp; Chief Moderator Command Center
        </h1>
        <p className="mt-1 text-xs text-zinc-400">
          Control TikTok LIVE status, assign Leadership / Gifter / Partner / Affiliate roles, verify Subscribers, publish Broadcasts, and review Advertiser inquiries.
        </p>
      </section>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {toast}
        </div>
      )}

      {pendingVerifications.length > 0 && (
        <section className="trc-card-glow rounded-2xl p-5 space-y-3 border border-amber-400/40">
          <h2 className="text-sm font-extrabold text-amber-300">
            Pending Subscriber &amp; Affiliate Verification Queue ({pendingVerifications.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingVerifications.map((req) => (
              <div
                key={req.id}
                className="rounded-xl bg-black/50 border border-white/10 p-3.5 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="uppercase text-[10px] font-extrabold text-amber-300">
                    {req.request_type} request
                  </span>
                  <div className="font-bold text-white mt-0.5">
                    @{req.user?.username} → TikTok: {req.tiktok_handle}
                  </div>
                  {req.community_member_count !== null && (
                    <div className="text-[11px] text-sky-300">
                      Community Members: {req.community_member_count.toLocaleString()}
                    </div>
                  )}
                  {req.note && (
                    <p className="text-[11px] text-zinc-400 mt-0.5">{req.note}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => approveVerification(req.id)}
                  className="trc-gold-btn rounded-xl px-3.5 py-2 text-xs shrink-0 cursor-pointer"
                >
                  Approve ✓
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. LIVE Stream Status Control */}
        <form onSubmit={saveLiveSettings} className="trc-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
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

          <input
            type="text"
            value={liveTitle}
            onChange={(e) => setLiveTitle(e.target.value)}
            placeholder="Headline LIVE Title"
            className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
          />
          <input
            type="url"
            value={liveUrl}
            onChange={(e) => setLiveUrl(e.target.value)}
            placeholder="TikTok LIVE Stream URL"
            className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
          />
          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            Update LIVE Banner
          </button>
        </form>

        {/* 2. Broadcast Publisher */}
        <form onSubmit={publishBroadcast} className="trc-card rounded-2xl p-5 space-y-3.5">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Send className="h-4 w-4 text-amber-300" /> Publish Clan Broadcast
          </h2>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              required
              value={bcTitle}
              onChange={(e) => setBcTitle(e.target.value)}
              placeholder="Broadcast Headline"
              className="col-span-2 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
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
              className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
            >
              <option value="live">LIVE Alert</option>
              <option value="battle">Box Battle</option>
              <option value="giveaway">Giveaway</option>
              <option value="general">General</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <textarea
            rows={2}
            required
            value={bcBody}
            onChange={(e) => setBcBody(e.target.value)}
            placeholder="Message to the entire Remnant Clan..."
            className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
          />
          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            Broadcast Now
          </button>
        </form>
      </div>

      {/* 3. Role & Subscriber Verification Directory */}
      <section className="trc-card rounded-2xl p-5">
        <h2 className="text-sm font-extrabold text-white flex items-center gap-2 mb-3">
          <Users className="h-4 w-4 text-amber-300" /> Manage Roles &amp; Verify Subscribers ({members.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-zinc-400">
              <tr>
                <th className="py-2 pr-3">Member</th>
                <th className="py-2 px-3">Seal Code</th>
                <th className="py-2 px-3">Assigned Role</th>
                <th className="py-2 px-3">TikTok Subscriber</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-bold text-white">{m.display_name}</div>
                    <div className="text-[11px] text-zinc-400">@{m.username}</div>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-amber-300">
                    {m.seal_serial_code}
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={m.role}
                      disabled={m.role === "mumcy_imisi" && currentUser.id !== m.id}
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
                    <button
                      type="button"
                      onClick={() =>
                        updateMemberRoleOrSub(m.id, {
                          is_subscriber: !m.is_subscriber,
                        })
                      }
                      className={`rounded-full border px-3 py-1 text-[10px] font-bold cursor-pointer ${
                        m.is_subscriber
                          ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
                          : "border-white/10 bg-white/5 text-zinc-400"
                      }`}
                    >
                      {m.is_subscriber ? "★ Subscriber" : "Mark Subscriber"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Onboard Affiliate Host + Advertiser Inquiries */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={createAffiliateHost} className="trc-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Globe2 className="h-4 w-4 text-sky-400" /> Add Affiliate TikTok Host
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={affName}
              onChange={(e) => setAffName(e.target.value)}
              placeholder="Community Name"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              required
              value={affHandle}
              onChange={(e) => setAffHandle(e.target.value)}
              placeholder="TikTok @handle"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={affHost}
              onChange={(e) => setAffHost(e.target.value)}
              placeholder="Host Display Name"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
            <input
              type="number"
              min="0"
              value={affCount}
              onChange={(e) => setAffCount(e.target.value)}
              placeholder="Member Count (Number)"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>
          <input
            type="text"
            value={affWhat}
            onChange={(e) => setAffWhat(e.target.value)}
            placeholder="What box games do they host?"
            className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            Add Affiliate Page
          </button>
        </form>

        <div className="trc-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-amber-300" /> Incoming Advertising Proposals ({inquiries.length})
          </h2>
          {inquiries.length === 0 ? (
            <p className="text-xs text-zinc-400">
              No new corporate/individual ad proposals yet. Companies can apply via /advertise.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-xl bg-black/45 border border-white/10 p-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">
                      {inq.company_or_name}
                    </span>
                    <span className="uppercase text-[10px] font-bold text-amber-300">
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
        </div>
      </div>
    </div>
  );
}
