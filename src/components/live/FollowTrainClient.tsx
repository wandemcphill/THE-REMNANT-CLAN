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
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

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
      <div className="trc-sheet rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <UserPlus className="h-3.5 w-3.5" /> Mutual Growth Engine
          </div>
          <h3 className="mt-0.5 text-lg sm:text-xl font-display font-bold text-[var(--trc-ink)]">
            {affiliateScope
              ? `${affiliateScope.communityName} — Follow-for-Follow (F4F) Train`
              : "TRC Official Follow-for-Follow (F4F) & Road-to-1K Train"}
          </h3>
          <p className="mt-1 text-xs text-[var(--trc-ink-muted)] leading-relaxed">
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
              className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{myEntry ? "Update My F4F Card" : "Join Follow Train"}</span>
            </button>
          ) : (
            <Link
              href="/auth"
              className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
            >
              <UserPlus className="h-4 w-4" />
              <span>Sign In to Join Train</span>
            </Link>
          )}
        </div>
      </div>

      {error ? (
        <StatusBanner tone="error" title="Follow train error" message={error} />
      ) : null}

      {showForm && currentUser && (
        <form
          onSubmit={handleJoinTrain}
          className="trc-sheet rounded-2xl p-5 space-y-3 border-[var(--trc-mint)]/35"
        >
          <div className="trc-eyebrow flex items-center gap-1.5">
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
                className="trc-field"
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
                className="trc-field"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Growth Goal
              </label>
              <select
                value={goalLabel}
                onChange={(e) => setGoalLabel(e.target.value)}
                className="trc-field"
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
                className="trc-field"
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
              className="trc-btn-quiet cursor-pointer"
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
      <div className="trc-chip-row">
        <button
          type="button"
          onClick={() => setGoalFilter("all")}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
            goalFilter === "all"
              ? "bg-emerald-400 text-black border-emerald-400"
              : "trc-btn-quiet text-zinc-300"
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
              : "trc-btn-quiet text-zinc-300"
          }`}
        >
          Road to 1K LIVE Access
        </button>
        {GOAL_OPTIONS.slice(1, 4).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGoalFilter(g)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition cursor-pointer ${
              goalFilter === g
                ? "bg-emerald-400 text-black border-emerald-400"
                : "trc-btn-quiet text-zinc-300"
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {filteredEntries.length === 0 ? (
        <EmptyState
          title="No creators in this filter yet"
          description="Be the first to drop your @handle in this Follow-for-Follow filter!"
        />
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
                className="trc-sheet rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-[var(--trc-mint)]/45 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-[var(--trc-ink)] truncate">
                        {entry.display_name}
                      </div>
                      <div className="text-xs font-bold text-[var(--trc-mint)] truncate">
                        {entry.tiktok_handle}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-mint)]">
                      {entry.niche_tag}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-[var(--trc-ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-[var(--trc-flame)]" />
                      <strong className="text-[var(--trc-ink)]">{entry.current_followers.toLocaleString()}</strong>{" "}
                      followers
                    </span>
                    <span className="text-[var(--trc-flame)] font-semibold">
                      {entry.follows_count} Clan follows
                    </span>
                  </div>

                  {pctTo1k !== null && (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between text-[10px] text-[var(--trc-ink-muted)]">
                        <span>{entry.goal_label}</span>
                        <span className="font-bold text-[var(--trc-mint)]">
                          {pctTo1k}% to 1K
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--trc-surface-elevated)] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)]"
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
                        ? "border border-[var(--trc-mint)]/45 bg-emerald-500/15 text-[var(--trc-mint)]"
                        : "trc-btn-primary"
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
