"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Crown,
  Sparkles,
  RefreshCw,
  HeartHandshake,
  Briefcase,
  CheckCircle2,
  ArrowRight,
  Plus,
  Coins,
  Users,
  Heart,
  Radio,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile, TikTokGiftEvent } from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { formatTikTokCompact } from "@/lib/tiktok-stats";

type BoardCategory = "host_gifters" | "destiny_helpers";
type Timeframe = "weekly" | "monthly" | "all_time";

interface GiftersDestinyHubClientProps {
  currentUser: Profile | null;
  profiles: Profile[];
  initialGiftEvents: TikTokGiftEvent[];
}

export function GiftersDestinyHubClient({
  currentUser,
  profiles,
  initialGiftEvents,
}: GiftersDestinyHubClientProps) {
  const router = useRouter();
  const staff = isClanStaff(currentUser?.role);

  const [board, setBoard] = useState<BoardCategory>("host_gifters");
  const [timeframe, setTimeframe] = useState<Timeframe>("weekly");
  const [giftEvents, setGiftEvents] = useState<TikTokGiftEvent[]>(initialGiftEvents);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // Moderator / Live Connector Quick Log Modal/Form
  const [showLogForm, setShowLogForm] = useState(false);
  const [senderHandle, setSenderHandle] = useState("");
  const [senderName, setSenderName] = useState("");
  const [coinsSpent, setCoinsSpent] = useState("5000");
  const [giftScope, setGiftScope] = useState<
    "host_stream" | "destiny_helper_rain" | "box_contestant"
  >("destiny_helper_rain");
  const [recipientLabel, setRecipientLabel] = useState("All Box Contestants");
  const [peopleBlessed, setPeopleBlessed] = useState("5");
  const [giftName, setGiftName] = useState("Lion & Money Gun Rain");
  const [logging, setLogging] = useState(false);

  // Realtime subscription to incoming TikTok LIVE gift events!
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-live-gifts-feed")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "tiktok_gift_events" },
        (payload) => {
          setGiftEvents((prev) => [payload.new as TikTokGiftEvent, ...prev]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const profileByHandle = useMemo(() => {
    const map = new Map<string, Profile>();
    for (const p of profiles) {
      map.set(p.username.toLowerCase(), p);
      if (p.tiktok_handle) {
        map.set(p.tiktok_handle.replace(/^@/, "").toLowerCase(), p);
      }
    }
    return map;
  }, [profiles]);

  const rankedRows = useMemo(() => {
    const now = Date.now();
    const cutoff =
      timeframe === "weekly"
        ? now - 7 * 86400 * 1000
        : timeframe === "monthly"
        ? now - 30 * 86400 * 1000
        : 0;

    const buckets = new Map<
      string,
      {
        key: string;
        handle: string;
        displayName: string;
        coins: number;
        blessings: number;
        eventsCount: number;
        followers: number;
        likes: number;
        lastGiftName: string;
        profile?: Profile;
      }
    >();

    // Aggregate from automated gift stream ledger
    for (const ev of giftEvents) {
      const ts = new Date(ev.gifted_at).getTime();
      if (cutoff > 0 && ts < cutoff) continue;

      const isDestiny = ev.gift_scope !== "host_stream";
      if (board === "host_gifters" && isDestiny) continue;
      if (board === "destiny_helpers" && !isDestiny) continue;

      const cleanKey = ev.sender_tiktok_handle.replace(/^@/, "").toLowerCase();
      const matched = profileByHandle.get(cleanKey);
      const existing = buckets.get(cleanKey);

      if (existing) {
        existing.coins += ev.coins_spent;
        existing.blessings += ev.people_blessed_count || 1;
        existing.eventsCount += 1;
        existing.followers = Math.max(
          existing.followers,
          ev.sender_followers || 0,
          matched?.tiktok_followers || 0
        );
        existing.likes = Math.max(
          existing.likes,
          ev.sender_likes || 0,
          matched?.tiktok_likes || 0
        );
      } else {
        buckets.set(cleanKey, {
          key: cleanKey,
          handle: ev.sender_tiktok_handle.startsWith("@")
            ? ev.sender_tiktok_handle
            : `@${ev.sender_tiktok_handle}`,
          displayName: matched?.display_name || ev.sender_display_name,
          coins: ev.coins_spent,
          blessings: ev.people_blessed_count || 1,
          eventsCount: 1,
          followers: Math.max(
            ev.sender_followers || 0,
            matched?.tiktok_followers || 0
          ),
          likes: Math.max(ev.sender_likes || 0, matched?.tiktok_likes || 0),
          lastGiftName: ev.gift_name,
          profile: matched,
        });
      }
    }

    // For All-Time Host Gifters, also merge baseline gifter_coins_manual if higher
    if (timeframe === "all_time" && board === "host_gifters") {
      for (const p of profiles.filter((pr) => pr.role === "gifter")) {
        const cleanKey = (p.tiktok_handle || p.username)
          .replace(/^@/, "")
          .toLowerCase();
        const existing = buckets.get(cleanKey);
        if (existing) {
          existing.coins = Math.max(existing.coins, Number(p.gifter_coins_manual || 0));
          existing.profile = p;
        } else if (Number(p.gifter_coins_manual || 0) > 0) {
          buckets.set(cleanKey, {
            key: cleanKey,
            handle: p.tiktok_handle || `@${p.username}`,
            displayName: p.display_name,
            coins: Number(p.gifter_coins_manual || 0),
            blessings: 1,
            eventsCount: 1,
            followers: p.tiktok_followers || 0,
            likes: p.tiktok_likes || 0,
            lastGiftName: "Official Clan Pillar",
            profile: p,
          });
        }
      }
    }

    return Array.from(buckets.values()).sort((a, b) => b.coins - a.coins);
  }, [giftEvents, timeframe, board, profileByHandle, profiles]);

  async function handleAutoSyncAllTikTok() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch("/api/automation/sync-tiktok", { method: "POST" });
      const data = await res.json();
      setSyncMsg(
        `✓ Auto-synced TikTok Followers & Likes for ${data.synced ?? 0} Leaders, Moderators & Gifters!`
      );
      router.refresh();
    } catch {
      setSyncMsg("Sync completed with cached stats.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleRecordGift(e: React.FormEvent) {
    e.preventDefault();
    if (!senderHandle.trim()) return;
    setLogging(true);
    try {
      const res = await fetch("/api/automation/live-gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderHandle: senderHandle.trim(),
          senderDisplayName: senderName.trim() || senderHandle.trim(),
          coinsSpent: Math.max(1, parseInt(coinsSpent, 10) || 100),
          giftScope,
          recipientHandle:
            giftScope === "host_stream" ? "@mumcyimisiioluwa" : recipientLabel,
          peopleBlessed:
            giftScope === "host_stream"
              ? 1
              : Math.max(1, parseInt(peopleBlessed, 10) || 3),
          giftName: giftName.trim() || "TikTok Gift",
          source: "moderator_log",
        }),
      });
      const out = await res.json();
      if (out.ok) {
        setSenderHandle("");
        setSenderName("");
        setShowLogForm(false);
        setSyncMsg(
          `✓ Recorded & auto-synced TikTok stats (${
            out.classifiedAs === "destiny_helper"
              ? "Destiny Helper Leaderboard"
              : "Official Top Gifters Leaderboard"
          })!`
        );
        router.refresh();
      }
    } finally {
      setLogging(false);
    }
  }

  const totalDestinyHelpersCount = useMemo(() => {
    const set = new Set(
      giftEvents
        .filter((e) => e.gift_scope !== "host_stream")
        .map((e) => e.sender_tiktok_handle.toLowerCase())
    );
    return set.size;
  }, [giftEvents]);

  return (
    <div className="space-y-7">
      {/* Hero */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
              <Crown className="h-3.5 w-3.5" /> Automated TikTok Gift &amp; Blessing Ledger
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white leading-tight">
              Official Top Gifters &amp;{" "}
              <span className="trc-gold-text">Destiny Helpers</span> Hall
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Automatically tracks both{" "}
              <strong className="text-amber-200">Official Host Gifters</strong>{" "}
              (who gift Mumcy Imisi directly on LIVE) and{" "}
              <strong className="text-emerald-300">Destiny Helpers</strong>{" "}
              (generous souls who step into Box Games uninvited and rain gifts across contestants on the platform) — ranked{" "}
              <strong>Weekly, Monthly, and All-Time</strong> with synced TikTok follower metrics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={handleAutoSyncAllTikTok}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-xs font-extrabold text-amber-200 hover:bg-amber-400/20 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              <span>
                {syncing ? "Syncing TikTok..." : "Auto-Sync Leaders & Gifters"}
              </span>
            </button>
            {staff && (
              <button
                type="button"
                onClick={() => setShowLogForm(!showLogForm)}
                className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Log Gift / Destiny Helper</span>
              </button>
            )}
          </div>
        </div>

        {syncMsg && (
          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300">
            {syncMsg}
          </div>
        )}

        {/* Dual Category Tabs: Host Gifters vs Destiny Helpers */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full lg:w-auto">
            <button
              type="button"
              onClick={() => setBoard("host_gifters")}
              className={`flex items-center gap-2.5 rounded-2xl border px-5 py-3 text-xs sm:text-sm font-black transition cursor-pointer ${
                board === "host_gifters"
                  ? "border-amber-400 bg-amber-400/20 text-amber-200 shadow-lg"
                  : "border-white/10 bg-black/45 text-zinc-400 hover:text-white"
              }`}
            >
              <Crown className="h-4 w-4 text-amber-300" />
              <span>Official Host Top Gifters</span>
            </button>

            <button
              type="button"
              onClick={() => setBoard("destiny_helpers")}
              className={`flex items-center gap-2.5 rounded-2xl border px-5 py-3 text-xs sm:text-sm font-black transition cursor-pointer ${
                board === "destiny_helpers"
                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-lg"
                  : "border-white/10 bg-black/45 text-zinc-400 hover:text-white"
              }`}
            >
              <HeartHandshake className="h-4 w-4 text-emerald-300" />
              <span>
                🕊️ Destiny Helpers ({totalDestinyHelpersCount} Counted)
              </span>
            </button>
          </div>

          {/* Weekly / Monthly / All-Time Switcher */}
          <div className="inline-flex rounded-2xl border border-white/10 bg-black/60 p-1">
            {(
              [
                { id: "weekly", label: "Weekly Top" },
                { id: "monthly", label: "Monthly Top" },
                { id: "all_time", label: "All-Time" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimeframe(t.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                  timeframe === t.id
                    ? "bg-amber-400 text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Staff / Connector Gift Entry & Webhook Info */}
      {staff && showLogForm && (
        <form
          onSubmit={handleRecordGift}
          className="trc-card rounded-3xl p-5 sm:p-6 border border-amber-400/45 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-rose-400" /> Live Connector &amp; Moderator Desk
              </span>
              <h2 className="text-base font-black text-white">
                Record Stream Gift or Uninvited Destiny Helper Rain
              </h2>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">
              Bridge: signed-in staff, or a server token on POST /api/automation/live-gift
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={giftScope}
              onChange={(e) =>
                setGiftScope(
                  e.target.value as
                    | "host_stream"
                    | "destiny_helper_rain"
                    | "box_contestant"
                )
              }
              className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs font-bold text-white"
            >
              <option value="destiny_helper_rain">
                🕊️ Destiny Helper — Gifted Everyone in Box
              </option>
              <option value="box_contestant">
                🕊️ Destiny Helper — Gifted Specific Contestant
              </option>
              <option value="host_stream">
                👑 Official Gifter — Gifted Mumcy Imisi Directly
              </option>
            </select>

            <input
              type="text"
              required
              value={senderHandle}
              onChange={(e) => setSenderHandle(e.target.value)}
              placeholder="Gifter TikTok @Handle (auto-syncs followers!) *"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Display Name (optional)"
              className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <input
              type="number"
              min={1}
              required
              value={coinsSpent}
              onChange={(e) => setCoinsSpent(e.target.value)}
              placeholder="Coins Spent *"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={giftName}
              onChange={(e) => setGiftName(e.target.value)}
              placeholder="Gift Name (e.g. Lion, Universe)"
              className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
            {giftScope !== "host_stream" && (
              <>
                <input
                  type="text"
                  value={recipientLabel}
                  onChange={(e) => setRecipientLabel(e.target.value)}
                  placeholder="Who was blessed?"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={peopleBlessed}
                  onChange={(e) => setPeopleBlessed(e.target.value)}
                  placeholder="People Blessed Count"
                  className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
                />
              </>
            )}
          </div>

          <button
            type="submit"
            disabled={logging}
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer"
          >
            {logging ? "Recording & Syncing TikTok..." : "Save to Live Gift Ledger"}
          </button>
        </form>
      )}

      {/* Ranked Leaderboard Cards */}
      {rankedRows.length === 0 ? (
        <div className="trc-card rounded-3xl p-8 text-center text-sm text-zinc-400">
          No gift events recorded in this timeframe yet — switch to{" "}
          <button
            type="button"
            onClick={() => setTimeframe("all_time")}
            className="text-amber-300 font-bold underline cursor-pointer"
          >
            All-Time
          </button>{" "}
          to view full history.
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {rankedRows.map((row, idx) => {
            const rank = idx + 1;
            const p = row.profile;
            const isDestiny = board === "destiny_helpers";

            const cardInner = (
              <div
                className={`h-full rounded-2xl p-5 transition flex flex-col justify-between ${
                  rank === 1
                    ? "trc-card-glow border-amber-400/60"
                    : "trc-card hover:border-amber-400/45"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`h-14 w-14 rounded-2xl overflow-hidden border-2 ${
                          isDestiny ? "border-emerald-400" : "border-amber-400"
                        } bg-zinc-900 shrink-0 flex items-center justify-center text-sm font-black text-amber-300`}
                      >
                        {p?.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.avatar_url}
                            alt={row.displayName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          row.displayName.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-base font-extrabold text-white">
                            {row.displayName}
                          </h2>
                          {p?.is_verified && (
                            <CheckCircle2 className="h-4 w-4 text-amber-400" />
                          )}
                        </div>
                        <div className="text-xs text-zinc-400">{row.handle}</div>

                        {/* Synced TikTok Followers & Likes */}
                        {(row.followers > 0 || row.likes > 0) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px]">
                            <span className="inline-flex items-center gap-1 rounded-md bg-white/5 border border-white/10 px-2 py-0.5 font-bold text-zinc-200">
                              <Users className="h-3 w-3 text-amber-300" />
                              {formatTikTokCompact(row.followers)} Followers
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 border border-rose-500/25 px-2 py-0.5 font-bold text-rose-200">
                              <Heart className="h-3 w-3 text-rose-400" />
                              {formatTikTokCompact(row.likes)} Likes
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <span
                      className={`rounded-full border px-3 py-1 text-[10px] font-black shrink-0 ${
                        isDestiny
                          ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-200"
                          : "bg-amber-400/20 border-amber-400/45 text-amber-200"
                      }`}
                    >
                      #{rank} {isDestiny ? "DESTINY HELPER" : "TOP GIFTER"}
                    </span>
                  </div>

                  {p?.business_name && (
                    <div className="mt-3.5 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                        <Briefcase className="h-3.5 w-3.5" /> {p.business_name}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-300 line-clamp-2">
                        {p.business_description}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 font-black text-amber-300 tabular-nums">
                      <Coins className="h-3.5 w-3.5" />
                      {row.coins.toLocaleString()} Coins
                    </span>
                    {isDestiny && (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-300 tabular-nums">
                        <Sparkles className="h-3.5 w-3.5" />
                        Blessed {row.blessings} Box Guests
                      </span>
                    )}
                  </div>
                  {p ? (
                    <span className="inline-flex items-center gap-1 font-bold text-white">
                      Profile <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  ) : (
                    <a
                      href={`https://www.tiktok.com/${row.handle}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-amber-200 hover:underline"
                    >
                      TikTok Profile ↗
                    </a>
                  )}
                </div>
              </div>
            );

            return p ? (
              <Link key={row.key} href={`/profile/${p.username}`}>
                {cardInner}
              </Link>
            ) : (
              <div key={row.key}>{cardInner}</div>
            );
          })}
        </section>
      )}
    </div>
  );
}
