"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { FollowTrainEntry, Profile } from "@/types/database";

const GOAL_OPTIONS = [
  "Road to 1K LIVE Unlock",
  "Road to 5K Creators",
  "Road to 10K Monetization",
  "Mutual Clan Support",
  "Box Game Regulars",
];

const NICHE_OPTIONS = [
  "Creator & Community",
  "Gospel & Faith",
  "Comedy & Banter",
  "Fashion & Beauty",
  "Music & Talent",
  "Diaspora Lifestyle",
  "Business & Tech",
];

export function FollowTrainClient({
  currentUser,
  initialEntries,
  myPledgedEntryIds,
  affiliateScope,
  canModerate = false,
}: {
  currentUser: Profile | null;
  initialEntries: FollowTrainEntry[];
  myPledgedEntryIds: string[];
  affiliateScope?: {
    affiliateId: string;
    communityName: string;
  };
  canModerate?: boolean;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState<FollowTrainEntry[]>(initialEntries);
  const [pledged, setPledged] = useState<Set<string>>(
    () => new Set(myPledgedEntryIds)
  );
  const [goalFilter, setGoalFilter] = useState<string>("all");
  const [joining, setJoining] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [handle, setHandle] = useState(
    currentUser?.tiktok_handle || (currentUser ? `@${currentUser.username}` : "")
  );
  const [followers, setFollowers] = useState(
    String(currentUser?.tiktok_followers || 350)
  );
  const [goalLabel, setGoalLabel] = useState(GOAL_OPTIONS[0]);
  const [nicheTag, setNicheTag] = useState(NICHE_OPTIONS[0]);
  const [error, setError] = useState<string | null>(null);

  const targetAffiliateId = affiliateScope?.affiliateId ?? null;

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`f4f-train-${targetAffiliateId || "hq"}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "follow_train_entries",
        },
        (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const row = payload.new as FollowTrainEntry;
            if ((row.affiliate_id ?? null) !== targetAffiliateId) return;
            setEntries((prev) =>
              prev.some((e) => e.id === row.id)
                ? prev.map((e) => (e.id === row.id ? row : e))
                : [row, ...prev]
            );
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setEntries((prev) => prev.filter((e) => e.id !== oldRow.id));
            }
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [targetAffiliateId]);

  const myEntry = useMemo(
    () =>
      currentUser
        ? entries.find((e) => e.user_id === currentUser.id) ?? null
        : null,
    [entries, currentUser]
  );

  const filteredEntries = useMemo(() => {
    if (goalFilter === "all") return entries;
    if (goalFilter === "under_1k") {
      return entries.filter(
        (e) =>
          e.current_followers < 1000 || e.goal_label.includes("1K")
      );
    }
    return entries.filter((e) => e.goal_label === goalFilter);
  }, [entries, goalFilter]);

  async function handleJoinTrain(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    setJoining(true);
    setError(null);

    const cleanHandle = handle.trim().startsWith("@")
      ? handle.trim()
      : `@${handle.trim() || currentUser.username}`;

    const supabase = createClient();
    const payload = {
      affiliate_id: targetAffiliateId,
      user_id: currentUser.id,
      tiktok_handle: cleanHandle,
      display_name: currentUser.display_name,
      current_followers: Math.max(0, parseInt(followers, 10) || 0),
      goal_label: goalLabel,
      niche_tag: nicheTag,
    };

    const { data, error: dbErr } = myEntry
      ? await supabase
          .from("follow_train_entries")
          .update(payload)
          .eq("id", myEntry.id)
          .select("*")
          .single()
      : await supabase
          .from("follow_train_entries")
          .insert(payload)
          .select("*")
          .single();

    setJoining(false);
    if (dbErr) {
      setError(dbErr.message);
      return;
    }
    if (data) {
      const saved = data as FollowTrainEntry;
      setEntries((prev) =>
        prev.some((x) => x.id === saved.id)
          ? prev.map((x) => (x.id === saved.id ? saved : x))
          : [saved, ...prev]
      );
      setShowForm(false);
    }
  }

  async function handleFollowAndPledge(entry: FollowTrainEntry) {
    const clean = entry.tiktok_handle.startsWith("@")
      ? entry.tiktok_handle
      : `@${entry.tiktok_handle}`;
    window.open(
      `https://www.tiktok.com/${clean}`,
      "_blank",
      "noopener,noreferrer"
    );

    if (!currentUser || currentUser.id === entry.user_id) return;
    if (pledged.has(entry.id)) return;

    const supabase = createClient();
    const { error: pledgeErr } = await supabase
      .from("follow_train_pledges")
      .insert({
        entry_id: entry.id,
        follower_user_id: currentUser.id,
      });

    if (!pledgeErr) {
      setPledged((prev) => new Set([...prev, entry.id]));
      setEntries((prev) =>
        prev.map((x) =>
          x.id === entry.id
            ? { ...x, follows_count: x.follows_count + 1 }
            : x
        )
      );
    }
  }

  async function handleRemoveEntry(entryId: string) {
    const supabase = createClient();
    const { error: delErr } = await supabase
      .from("follow_train_entries")
      .delete()
      .eq("id", entryId);
    if (!delErr) {
      setEntries((prev) => prev.filter((x) => x.id !== entryId));
    }
  }

  return (
    <section className="space-y-4">
      <div className="trc-card-glow rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <UserPlus className="h-3.5 w-3.5" /> Mutual Growth Engine
          </div>
          <h3 className="mt-0.5 text-lg sm:text-xl font-black text-white">
            {affiliateScope
              ? `${affiliateScope.communityName} — Follow-for-Follow (F4F) Train`
              : "TRC Official Follow-for-Follow (F4F) & Road-to-1K Train"}
          </h3>
          <p className="mt-1 text-xs text-zinc-300 leading-relaxed">
            Drop your TikTok handle so fellow community members can follow you in
            one tap, help creators unlock 1,000 Followers for TikTok LIVE, and
            grow together organically.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {currentUser ? (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{myEntry ? "Update My F4F Card" : "Join Follow Train"}</span>
            </button>
          ) : (
            <Link
              href="/auth"
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
            >
              <UserPlus className="h-4 w-4" />
              <span>Sign In to Join Train</span>
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      {showForm && currentUser && (
        <form
          onSubmit={handleJoinTrain}
          className="trc-card rounded-2xl p-5 space-y-3 border border-emerald-400/35"
        >
          <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Add / Update Your Follow-for-Follow Card
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                TikTok @Handle *
              </label>
              <input
                type="text"
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="@yourhandle"
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Current Followers
              </label>
              <input
                type="number"
                min="0"
                value={followers}
                onChange={(e) => setFollowers(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Growth Goal
              </label>
              <select
                value={goalLabel}
                onChange={(e) => setGoalLabel(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              >
                {GOAL_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Content Vibe
              </label>
              <select
                value={nicheTag}
                onChange={(e) => setNicheTag(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              >
                {NICHE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-white/15 px-3.5 py-2 text-xs text-zinc-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={joining}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer disabled:opacity-50"
            >
              {joining && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{myEntry ? "Save Changes" : "Post to Follow Train"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Pills */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setGoalFilter("all")}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
            goalFilter === "all"
              ? "bg-emerald-400 text-black border-emerald-400"
              : "border-white/15 bg-white/5 text-zinc-300"
          }`}
        >
          All Creators ({entries.length})
        </button>
        <button
          type="button"
          onClick={() => setGoalFilter("under_1k")}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
            goalFilter === "under_1k"
              ? "bg-emerald-400 text-black border-emerald-400"
              : "border-white/15 bg-white/5 text-zinc-300"
          }`}
        >
          🚀 Road to 1K LIVE Access
        </button>
        {GOAL_OPTIONS.slice(1, 4).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGoalFilter(g)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
              goalFilter === g
                ? "bg-emerald-400 text-black border-emerald-400"
                : "border-white/15 bg-white/5 text-zinc-300"
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {filteredEntries.length === 0 ? (
        <div className="trc-card rounded-2xl p-8 text-center text-xs text-zinc-400">
          No creators in this Follow-for-Follow filter yet — be the first to drop
          your @handle!
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredEntries.map((entry) => {
            const isMine = currentUser?.id === entry.user_id;
            const didFollow = pledged.has(entry.id);
            const pctTo1k =
              entry.current_followers < 1000
                ? Math.min(100, Math.round((entry.current_followers / 1000) * 100))
                : null;

            return (
              <div
                key={entry.id}
                className="trc-card rounded-2xl p-4 flex flex-col justify-between gap-3 border border-white/10 hover:border-emerald-400/40 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-white truncate">
                        {entry.display_name}
                      </div>
                      <div className="text-xs font-bold text-emerald-300 truncate">
                        {entry.tiktok_handle}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                      {entry.niche_tag}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-300">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-amber-300" />
                      <strong>{entry.current_followers.toLocaleString()}</strong>{" "}
                      followers
                    </span>
                    <span className="text-amber-200 font-semibold">
                      {entry.follows_count} Clan follows
                    </span>
                  </div>

                  {pctTo1k !== null && (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between text-[10px] text-zinc-400">
                        <span>{entry.goal_label}</span>
                        <span className="font-bold text-emerald-300">
                          {pctTo1k}% to 1K
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-400 to-amber-300"
                          style={{ width: `${pctTo1k}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleFollowAndPledge(entry)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition cursor-pointer ${
                      didFollow
                        ? "border border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
                        : "trc-gold-btn"
                    }`}
                  >
                    {didFollow ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Followed · Open TikTok</span>
                      </>
                    ) : (
                      <>
                        <span>Follow Back on TikTok</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>

                  {(isMine || canModerate) && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveEntry(entry.id)}
                      title="Remove from Follow Train"
                      className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
