"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Users, Calendar, Swords, ExternalLink, Edit3 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { AffiliateCommunity, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";

export function AffiliateDetailClient({
  affiliate,
  currentUser,
}: {
  affiliate: AffiliateCommunity;
  currentUser: Profile | null;
}) {
  const router = useRouter();
  const canEdit =
    currentUser &&
    (currentUser.id === affiliate.owner_id || isClanAdmin(currentUser.role));

  const [editing, setEditing] = useState(false);
  const [memberCount, setMemberCount] = useState(
    String(affiliate.community_member_count)
  );
  const [whatTheyDo, setWhatTheyDo] = useState(affiliate.what_they_do);
  const [newGameTitle, setNewGameTitle] = useState("");
  const [newGameDate, setNewGameDate] = useState("");
  const [newSlotDay, setNewSlotDay] = useState("Friday");
  const [newSlotTime, setNewSlotTime] = useState("8:00 PM WAT");
  const [newSlotShow, setNewSlotShow] = useState("");

  function handleTikTokJump() {
    const supabase = createClient();
    supabase.rpc("track_affiliate_click", { p_affiliate_id: affiliate.id });
  }

  async function handleSaveAffiliateUpdates(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();

    const updatedGames = newGameTitle.trim()
      ? [
          ...(affiliate.upcoming_games || []),
          { title: newGameTitle.trim(), date: newGameDate.trim() || "Upcoming" },
        ]
      : affiliate.upcoming_games;

    const updatedSchedule = newSlotShow.trim()
      ? [
          ...(affiliate.weekly_schedule || []),
          { day: newSlotDay, time: newSlotTime, show: newSlotShow.trim() },
        ]
      : affiliate.weekly_schedule;

    const { error } = await supabase
      .from("affiliate_communities")
      .update({
        community_member_count: Math.max(0, parseInt(memberCount, 10) || 0),
        what_they_do: whatTheyDo.trim(),
        upcoming_games: updatedGames,
        weekly_schedule: updatedSchedule,
      })
      .eq("id", affiliate.id);

    if (!error) {
      setNewGameTitle("");
      setNewGameDate("");
      setNewSlotShow("");
      setEditing(false);
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <section className="trc-card-glow rounded-3xl overflow-hidden">
        <div className="h-44 sm:h-56 relative bg-black">
          {affiliate.banner_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={affiliate.banner_url}
              alt={affiliate.community_name}
              className="h-full w-full object-cover opacity-70"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d14] via-transparent to-transparent" />
        </div>

        <div className="px-6 pb-6 -mt-12 relative z-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="h-24 w-24 rounded-3xl overflow-hidden border-4 border-amber-400 bg-zinc-900">
                {affiliate.avatar_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={affiliate.avatar_url}
                    alt={affiliate.host_name}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div>
                <span className="rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2.5 py-0.5 text-[10px] font-bold text-indigo-200">
                  OFFICIAL TRC AFFILIATE HOST
                </span>
                <h1 className="mt-1 text-2xl font-black text-white">
                  {affiliate.community_name}
                </h1>
                <div className="text-xs text-amber-300 font-semibold">
                  Hosted by {affiliate.host_name} ({affiliate.tiktok_handle})
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-2xl border border-amber-400/40 bg-black/60 px-4 py-2 text-center">
                <div className="text-lg font-black text-amber-300 flex items-center justify-center gap-1.5">
                  <Users className="h-4 w-4" />
                  {affiliate.community_member_count.toLocaleString()}
                </div>
                <div className="text-[10px] text-zinc-400 uppercase">
                  Community Members
                </div>
              </div>

              <a
                href={affiliate.tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleTikTokJump}
                className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs sm:text-sm"
              >
                <span>See {affiliate.tiktok_handle} on TikTok</span>
                <ExternalLink className="h-4 w-4" />
              </a>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => setEditing(!editing)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-xs font-bold text-white cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Manage Page
                </button>
              )}
            </div>
          </div>

          <p className="mt-4 text-sm text-zinc-200 leading-relaxed max-w-3xl">
            {affiliate.bio}
          </p>
          <div className="mt-2 text-xs text-amber-200 font-medium">
            <strong>What They Do:</strong> {affiliate.what_they_do}
          </div>
        </div>
      </section>

      {/* Affiliate Host Self-Management Console */}
      {editing && canEdit && (
        <form
          onSubmit={handleSaveAffiliateUpdates}
          className="trc-card rounded-2xl p-5 space-y-4 border border-amber-400/40"
        >
          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
            Update Affiliate Community Page (Numeric Member Count, Schedule &amp; Games)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Community Member Count (Number Only)
              </label>
              <input
                type="number"
                min="0"
                value={memberCount}
                onChange={(e) => setMemberCount(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                What You Do / Focus
              </label>
              <input
                type="text"
                value={whatTheyDo}
                onChange={(e) => setWhatTheyDo(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
            <input
              type="text"
              value={newGameTitle}
              onChange={(e) => setNewGameTitle(e.target.value)}
              placeholder="Add Upcoming Box Game Title"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={newGameDate}
              onChange={(e) => setNewGameDate(e.target.value)}
              placeholder="Date & Time (e.g. Saturday · 8:00 PM WAT)"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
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
              placeholder="Weekly Show Title"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            Save Affiliate Page
          </button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="trc-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Calendar className="h-4 w-4 text-amber-300" /> Official Weekly Schedule
          </h2>
          <div className="space-y-2.5">
            {(affiliate.weekly_schedule || []).map((slot, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl bg-black/40 border border-white/5 px-3.5 py-2.5 text-xs"
              >
                <span className="font-bold text-white">{slot.show}</span>
                <span className="text-amber-300 font-semibold">
                  {slot.day} · {slot.time}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Swords className="h-4 w-4 text-rose-400" /> Upcoming Affiliate Box Games
          </h2>
          <div className="space-y-2.5">
            {(affiliate.upcoming_games || []).map((g, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl bg-black/40 border border-white/5 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <div className="font-bold text-white">{g.title}</div>
                  <div className="text-[11px] text-zinc-400">{g.date}</div>
                </div>
                <a
                  href={affiliate.tiktok_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleTikTokJump}
                  className="rounded-lg bg-amber-400/15 border border-amber-400/35 px-3 py-1.5 text-[11px] font-bold text-amber-200"
                >
                  Join on TikTok →
                </a>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
