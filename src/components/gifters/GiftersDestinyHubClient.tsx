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
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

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
  const [timeframe, setTimeframe] = useState<Timeframe>("all_time");
  const [giftEvents, setGiftEvents] = useState<TikTokGiftEvent[]>(initialGiftEvents);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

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
          const incoming = payload.new as TikTokGiftEvent & { affiliate_id?: string | null };
          if (incoming.affiliate_id) return;
          setGiftEvents((prev) => [incoming, ...prev]);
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
    if (!staff) return;
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await fetch("/api/automation/sync-tiktok", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setSyncNotice({
          tone: "error",
          message:
            typeof data.error === "string"
              ? data.error
              : "Could not sync TikTok leader metrics right now.",
        });
        return;
      }
      setSyncNotice({
        tone: "success",
        message: `Auto-synced TikTok Followers & Likes for ${data.synced ?? 0} Leaders, Moderators & Gifters.`,
      });
      router.refresh();
    } catch {
      setSyncNotice({
        tone: "error",
        message: "Network error while syncing TikTok stats. Please retry.",
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleRecordGift(e: React.FormEvent) {
    e.preventDefault();
    if (!senderHandle.trim()) return;
    setLogging(true);
    setSyncNotice(null);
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
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) {
        setSyncNotice({
          tone: "error",
          message:
            typeof out.error === "string"
              ? out.error
              : "Could not record gift event. Please check your inputs.",
        });
        return;
      }
      setSenderHandle("");
      setSenderName("");
      setShowLogForm(false);
      setSyncNotice({
        tone: "success",
        message: `Recorded & auto-synced TikTok stats (${
          out.classifiedAs === "destiny_helper"
            ? "Destiny Helper Leaderboard"
            : "Official Top Gifters Leaderboard"
        }).`,
      });
      router.refresh();
    } catch {
      setSyncNotice({
        tone: "error",
        message: "Network error while saving gift event.",
      });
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
      <section className="trc-sheet trc-texture-adire trc-fade-in rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <div className="trc-eyebrow inline-flex items-center gap-1.5">
              <Crown className="h-3.5 w-3.5" /> Automated TikTok Gift &amp; Blessing Ledger
            </div>
            <h1 className="trc-editorial-title mt-1 text-2xl sm:text-3xl font-bold text-[var(--trc-ink)] leading-tight">
              Official Top Gifters &amp;{" "}
              <span className="text-[var(--trc-blue)]">Destiny Helpers</span> Hall
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-[var(--trc-ink-muted)] leading-relaxed">
              Automatically tracks both{" "}
              <strong className="text-[var(--trc-blue)]">Official Host Gifters</strong>{" "}
              (who gift Mumcy Imisi directly on LIVE) and{" "}
              <strong className="text-[var(--trc-mint)]">Destiny Helpers</strong>{" "}
              (generous souls who step into Box Games uninvited and rain gifts across contestants on the platform) — ranked{" "}
              <strong className="text-[var(--trc-ink)]">Weekly, Monthly, and All-Time</strong> with synced TikTok follower metrics.
            </p>
          </div>

          {staff && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncing}
                onClick={handleAutoSyncAllTikTok}
                className="trc-btn-quiet cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span>
                  {syncing ? "Syncing TikTok..." : "Auto-Sync Leaders & Gifters"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowLogForm(!showLogForm)}
                className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Log Gift / Destiny Helper</span>
              </button>
            </div>
          )}
        </div>

        {syncNotice && (
          <StatusBanner tone={syncNotice.tone} message={syncNotice.message} />
        )}

        {/* Dual Category Tabs: Host Gifters vs Destiny Helpers */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="trc-chip-row">
            <button
              type="button"
              onClick={() => setBoard("host_gifters")}
              className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-black transition cursor-pointer ${
                board === "host_gifters"
                  ? "border-[var(--trc-blue)] bg-[var(--trc-blue)] text-[var(--trc-blue-ink)] shadow-sm"
                  : "trc-btn-quiet"
              }`}
            >
              <Crown className="h-4 w-4" />
              <span>Official Host Top Gifters</span>
            </button>

            <button
              type="button"
              onClick={() => setBoard("destiny_helpers")}
              className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-black transition cursor-pointer ${
                board === "destiny_helpers"
                  ? "border-[var(--trc-mint)] bg-emerald-500/18 text-[var(--trc-mint)] shadow-sm"
                  : "trc-btn-quiet"
              }`}
            >
              <HeartHandshake className="h-4 w-4 shrink-0" />
              <span>
                Destiny Helpers ({totalDestinyHelpersCount} Counted)
              </span>
            </button>
          </div>

          {/* Weekly / Monthly / All-Time Switcher */}
          <div className="trc-chip-row rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-1">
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
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                  timeframe === t.id
                    ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                    : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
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
          className="trc-sheet rounded-2xl p-5 sm:p-6 border-[var(--trc-blue)]/40 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="trc-eyebrow flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-rose-400" /> Live Connector &amp; Moderator Desk
              </span>
              <h2 className="text-base font-display font-bold text-[var(--trc-ink)]">
                Record Stream Gift or Uninvited Destiny Helper Rain
              </h2>
            </div>
            <span className="text-[11px] font-mono text-[var(--trc-ink-muted)]">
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
              className="trc-field font-bold"
            >
              <option value="destiny_helper_rain">
                Destiny Helper — Gifted Everyone in Box
              </option>
              <option value="box_contestant">
                Destiny Helper — Gifted Specific Contestant
              </option>
              <option value="host_stream">
                Official Gifter — Gifted Mumcy Imisi Directly
              </option>
            </select>

            <input
              type="text"
              required
              value={senderHandle}
              onChange={(e) => setSenderHandle(e.target.value)}
              placeholder="Gifter TikTok @Handle (auto-syncs followers!) *"
              className="trc-field"
            />
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Display Name (optional)"
              className="trc-field"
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
              className="trc-field"
            />
            <input
              type="text"
              value={giftName}
              onChange={(e) => setGiftName(e.target.value)}
              placeholder="Gift Name (e.g. Lion, Universe)"
              className="trc-field"
            />
            {giftScope !== "host_stream" && (
              <>
                <input
                  type="text"
                  value={recipientLabel}
                  onChange={(e) => setRecipientLabel(e.target.value)}
                  placeholder="Who was blessed?"
                  className="trc-field"
                />
                <input
                  type="number"
                  min={1}
                  value={peopleBlessed}
                  onChange={(e) => setPeopleBlessed(e.target.value)}
                  placeholder="People Blessed Count"
                  className="trc-field"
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
        <EmptyState
          key={`${board}-${timeframe}`}
          className="trc-fade-in"
          eyebrow="Gifters"
          title="No gift events in this timeframe"
          description="Switch to All-Time to view the full gifting history for this board."
          actionLabel="View All-Time"
          onAction={() => setTimeframe("all_time")}
        />
      ) : (
        <section key={`${board}-${timeframe}`} className="trc-sheet trc-fade-in rounded-2xl p-5 sm:p-6 trc-hairline-list">
          {rankedRows.map((row, idx) => {
            const rank = idx + 1;
            const p = row.profile;
            const isDestiny = board === "destiny_helpers";

            const cardInner = (
              <div
                className={`flex flex-col justify-between py-4 transition hover:bg-[var(--trc-surface-2)]/40 ${
                  rank === 1 ? "border-l-2 border-l-[var(--trc-blue)] pl-3.5 pr-2" : "px-2"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`h-14 w-14 rounded-2xl overflow-hidden border-2 ${
                          isDestiny ? "border-[var(--trc-mint)]" : "border-[var(--trc-blue)]"
                        } bg-[var(--trc-surface-elevated)] shrink-0 flex items-center justify-center text-sm font-black text-[var(--trc-blue)]`}
                      >
                        {p?.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.avatar_url}
                            alt={row.displayName}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          row.displayName.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-base font-display font-bold text-[var(--trc-ink)]">
                            {row.displayName}
                          </h2>
                          {p?.is_verified && (
                            <CheckCircle2 className="h-4 w-4 text-[var(--trc-blue)]" />
                          )}
                        </div>
                        <div className="text-xs text-[var(--trc-ink-muted)]">{row.handle}</div>

                        {/* Synced TikTok Followers & Likes */}
                        {(row.followers > 0 || row.likes > 0) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px]">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2 py-0.5 font-bold text-[var(--trc-ink)]">
                              <Users className="h-3 w-3 text-[var(--trc-blue)]" />
                              {formatTikTokCompact(row.followers)} Followers
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 border border-rose-500/25 px-2 py-0.5 font-bold text-rose-400">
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
                          ? "bg-emerald-500/15 border-[var(--trc-mint)]/45 text-[var(--trc-mint)]"
                          : "bg-[var(--trc-blue)]/12 border-[var(--trc-blue)]/35 text-[var(--trc-blue)]"
                      }`}
                    >
                      #{rank} {isDestiny ? "DESTINY HELPER" : "TOP GIFTER"}
                    </span>
                  </div>

                  {p?.business_name && (
                    <div className="mt-3 border-l-2 border-[var(--trc-blue)]/35 pl-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--trc-blue)]">
                        <Briefcase className="h-3.5 w-3.5 shrink-0" /> {p.business_name}
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)] line-clamp-2">
                        {p.business_description}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-black text-[var(--trc-blue)] tabular-nums">
                      <Coins className="h-4 w-4 shrink-0 text-[var(--trc-blue)]" />
                      {row.coins.toLocaleString()} Coins
                    </span>
                    {isDestiny && (
                      <span className="inline-flex items-center gap-1 font-bold text-[var(--trc-mint)] tabular-nums">
                        <Sparkles className="h-3.5 w-3.5" />
                        Blessed {row.blessings} Box Guests
                      </span>
                    )}
                  </div>
                  {p ? (
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--trc-ink)]">
                      Profile <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  ) : (
                    <a
                      href={`https://www.tiktok.com/${row.handle}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-[var(--trc-blue)] hover:underline"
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
