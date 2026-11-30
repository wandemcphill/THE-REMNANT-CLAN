"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Radio,
  ExternalLink,
  Vote,
  Gift,
  Crown,
  Send,
  Pin,
  Trash2,
  Flame,
  Target,
  Swords,
  PlusCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  BoxApplication,
  BoxEvent,
  Broadcast,
  ClanSettings,
  Giveaway,
  Mission,
  Profile,
} from "@/types/database";
import { isClanAdmin, isClanStaff, ROLE_META } from "@/lib/clan-config";

interface ChatMsg {
  id: string;
  user_id: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  user?: Pick<Profile, "username" | "display_name" | "role">;
}

interface LiveDashboardClientProps {
  currentUser: Profile | null;
  settings: ClanSettings;
  featuredBattle: BoxEvent | null;
  battleContestants: BoxApplication[];
  userVotedAppId: string | null;
  activeGiveaways: Giveaway[];
  topGifters: Profile[];
  liveBroadcasts: Broadcast[];
  missions: Mission[];
  initialChat: ChatMsg[];
}

export function LiveDashboardClient({
  currentUser,
  settings,
  featuredBattle,
  battleContestants: initialContestants,
  userVotedAppId: initialVote,
  activeGiveaways,
  topGifters: initialGifters,
  liveBroadcasts,
  missions,
  initialChat,
}: LiveDashboardClientProps) {
  const router = useRouter();
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>(initialChat);
  const [chatInput, setChatInput] = useState("");
  const [contestants, setContestants] = useState<BoxApplication[]>(initialContestants);
  const [votedAppId, setVotedAppId] = useState<string | null>(initialVote);
  const [checkinMsg, setCheckinMsg] = useState<string | null>(null);
  const [gifters, setGifters] = useState<Profile[]>(initialGifters);

  // Admin Manual Top Gifter Update State
  const [selectedGifterId, setSelectedGifterId] = useState(initialGifters[0]?.id || "");
  const [manualCoinsDelta, setManualCoinsDelta] = useState("25000");
  const [updatingGifter, setUpdatingGifter] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-live-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_chat_messages" },
        async (payload) => {
          const row = payload.new as ChatMsg;
          const { data: author } = await supabase
            .from("profiles")
            .select("username, display_name, role")
            .eq("id", row.user_id)
            .maybeSingle();

          setChatMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            return [{ ...row, user: author ?? undefined }, ...prev].slice(0, 50);
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (!chatInput.trim()) return;

    const supabase = createClient();
    const text = chatInput.trim();
    setChatInput("");
    const { data, error } = await supabase
      .from("live_chat_messages")
      .insert({ user_id: currentUser.id, body: text })
      .select("*")
      .single();

    if (!error && data) {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === data.id)) return prev;
        return [
          {
            ...(data as ChatMsg),
            user: {
              username: currentUser.username,
              display_name: currentUser.display_name,
              role: currentUser.role,
            },
          },
          ...prev,
        ];
      });
    }
  }

  async function deleteChatMessage(id: string) {
    const supabase = createClient();
    const { error } = await supabase.from("live_chat_messages").delete().eq("id", id);
    if (!error) {
      setChatMessages((prev) => prev.filter((m) => m.id !== id));
    }
  }

  async function handleVote(appId: string) {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (!featuredBattle || votedAppId) return;

    const supabase = createClient();
    const { error } = await supabase.from("box_votes").insert({
      event_id: featuredBattle.id,
      application_id: appId,
      voter_id: currentUser.id,
    });

    if (!error) {
      setVotedAppId(appId);
      setContestants((prev) =>
        prev.map((c) => (c.id === appId ? { ...c, votes_count: c.votes_count + 1 } : c))
      );
      router.refresh();
    }
  }

  async function handleDailyCheckin() {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("claim_daily_checkin");
    if (!error && data) {
      setCheckinMsg(
        data.already_claimed
          ? `Already checked in today! 🔥 ${data.streak}-day streak active.`
          : `+20 Loyalty Points claimed! 🔥 ${data.streak}-day streak!`
      );
      router.refresh();
    }
  }

  async function handleManualGifterBoost(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGifterId) return;
    setUpdatingGifter(true);
    const supabase = createClient();
    const target = gifters.find((g) => g.id === selectedGifterId);
    const delta = parseInt(manualCoinsDelta, 10) || 0;

    if (target && delta > 0) {
      const nextScore = Number(target.gifter_coins_manual || 0) + delta;
      const { error } = await supabase
        .from("profiles")
        .update({ gifter_coins_manual: nextScore })
        .eq("id", target.id);

      if (!error) {
        setGifters((prev) =>
          [...prev]
            .map((g) =>
              g.id === target.id ? { ...g, gifter_coins_manual: nextScore } : g
            )
            .sort((a, b) => Number(b.gifter_coins_manual) - Number(a.gifter_coins_manual))
        );
      }
    }
    setUpdatingGifter(false);
  }

  const totalVotes = Math.max(
    1,
    contestants.reduce((acc, c) => acc + c.votes_count, 0)
  );

  return (
    <div className="space-y-6">
      {/* LIVE Header Banner */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-600/20 border border-rose-500/50 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-rose-200">
            <span className="relative h-2 w-2 rounded-full bg-rose-500 live-dot-ring" />
            LIVE COMPANION DASHBOARD
          </div>
          <h1 className="mt-2.5 text-2xl sm:text-3xl font-black text-white">
            {settings.live_title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-300">
            Watch the live video on TikTok while using this dashboard to vote in Box Battles, enter Giveaways, track Missions, and chat in the moderated Arena lounge.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <a
            href={settings.live_stream_url}
            target="_blank"
            rel="noopener noreferrer"
            className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs sm:text-sm"
          >
            <Radio className="h-4 w-4" />
            <span>Join TikTok LIVE</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Link
            href="/battles"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-white hover:border-amber-400/40"
          >
            <Swords className="h-4 w-4 text-amber-300" />
            <span>Register for Box Game</span>
          </Link>
        </div>
      </section>

      {/* LIVE Announcements Strip */}
      {liveBroadcasts.length > 0 && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-black uppercase">
              LIVE ANNOUNCEMENT
            </span>
            <span className="font-bold text-amber-100">
              {liveBroadcasts[0].title}:
            </span>
            <span className="text-zinc-200">{liveBroadcasts[0].body}</span>
          </div>
        </div>
      )}

      {/* Main 3-Column Command Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Column 1: Live Voting + Quick Giveaways */}
        <div className="lg:col-span-4 space-y-5">
          {/* Live Voting */}
          <div className="trc-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Vote className="h-4 w-4 text-amber-300" />
                <h2 className="text-sm font-extrabold text-white">
                  Live Arena Voting
                </h2>
              </div>
              <span className="text-[10px] font-bold text-emerald-300">
                +15 Pts / Vote
              </span>
            </div>

            {featuredBattle ? (
              <>
                <p className="text-xs font-semibold text-amber-200 mb-3">
                  {featuredBattle.title}
                </p>
                <div className="space-y-3">
                  {contestants.map((c) => {
                    const pct = Math.round((c.votes_count / totalVotes) * 100);
                    const isMyVote = votedAppId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-white/10 bg-black/40 p-3"
                      >
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <div>
                            <span className="font-bold text-white">
                              {c.representing_group || c.tiktok_handle}
                            </span>
                            <span className="text-zinc-400 ml-1.5 text-[11px]">
                              ({c.tiktok_handle})
                            </span>
                          </div>
                          <span className="font-extrabold text-amber-300">
                            {pct}% ({c.votes_count})
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden mb-2">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-rose-500"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(votedAppId)}
                          onClick={() => handleVote(c.id)}
                          className={`w-full rounded-lg py-1.5 text-[11px] font-bold transition cursor-pointer ${
                            isMyVote
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                              : votedAppId
                              ? "bg-zinc-900 text-zinc-500"
                              : "bg-amber-400/15 text-amber-200 border border-amber-400/35 hover:bg-amber-400/25"
                          }`}
                        >
                          {isMyVote
                            ? "✓ Vote Locked In"
                            : votedAppId
                            ? "Vote Recorded"
                            : `Vote ${c.representing_group || c.tiktok_handle}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="text-xs text-zinc-400">
                Next live voting bracket opens shortly in the Box Arena.
              </p>
            )}
          </div>

          {/* Active Giveaways Quick-Join */}
          <div className="trc-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-rose-400" />
                <h2 className="text-sm font-extrabold text-white">
                  Active LIVE Giveaways
                </h2>
              </div>
              <Link
                href="/giveaways"
                className="text-[11px] font-bold text-amber-300 hover:underline"
              >
                Full Vault →
              </Link>
            </div>
            <div className="space-y-2.5">
              {activeGiveaways.map((g) => (
                <Link
                  key={g.id}
                  href="/giveaways"
                  className="block rounded-xl border border-white/10 bg-black/40 p-3 hover:border-amber-400/40 transition"
                >
                  <div className="text-xs font-bold text-white">{g.title}</div>
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-amber-300 font-semibold">
                      {g.prize_summary}
                    </span>
                    <span className="text-emerald-300 font-bold">Join →</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Column 2: Realtime Moderated LIVE Community Chat */}
        <div className="lg:col-span-5 trc-card rounded-2xl flex flex-col h-[580px]">
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-extrabold text-white">
                LIVE Community Chat Lounge
              </h2>
              <p className="text-[11px] text-zinc-400">
                Public event room · Moderated by TRC Staff (no private DMs)
              </p>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 flex flex-col-reverse">
            {chatMessages.map((msg) => {
              const canRemove =
                currentUser &&
                (currentUser.id === msg.user_id || isClanStaff(currentUser.role));
              return (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs ${
                    msg.is_pinned
                      ? "border border-amber-400/40 bg-amber-400/10"
                      : "bg-white/[0.04] border border-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {msg.is_pinned && <Pin className="h-3 w-3 text-amber-300" />}
                      <span className="font-bold text-amber-200">
                        @{msg.user?.username || "member"}
                      </span>
                      {msg.user?.role && msg.user.role !== "member" && (
                        <span
                          className={`rounded-full border px-1.5 py-0.2 text-[8px] font-bold ${
                            ROLE_META[msg.user.role].badgeClass
                          }`}
                        >
                          {ROLE_META[msg.user.role].shortBadge}
                        </span>
                      )}
                    </div>
                    {canRemove && (
                      <button
                        type="button"
                        onClick={() => deleteChatMessage(msg.id)}
                        className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-zinc-200 leading-relaxed">{msg.body}</p>
                </div>
              );
            })}
          </div>

          {/* 1-Tap Quick Hype Chips */}
          <div className="px-3 pt-2 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              "🔥 Let's Go Mumcy!",
              "👑 TRC To The World!",
              "🙌 Destiny Helper Blessing!",
              "⚔️ Vote Locked In!",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setChatInput(chip)}
                className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-zinc-300 hover:border-amber-400/45 hover:text-amber-200 transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={sendChat}
            className="p-3 flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={280}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={
                currentUser
                  ? "Cheer your state, church, or favorite contestant..."
                  : "Sign in to chat in the LIVE Lounge..."
              }
              className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3.5 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              className="trc-gold-btn rounded-xl p-2.5 cursor-pointer"
              aria-label="Send chat message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>

        {/* Column 3: Manual Top Gifter Updates + Loyalty Points & Missions */}
        <div className="lg:col-span-3 space-y-5">
          {/* Manual Top Gifter Leaderboard */}
          <div className="trc-card rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5">
                <Crown className="h-4 w-4 text-amber-300" />
                <h2 className="text-sm font-extrabold text-white">
                  Top Gifters Board
                </h2>
              </div>
              <Link href="/gifters" className="text-[10px] text-amber-300 font-bold">
                Hall →
              </Link>
            </div>

            <div className="space-y-2.5">
              {gifters.map((g, i) => (
                <Link
                  key={g.id}
                  href={`/profile/${g.username}`}
                  className="flex items-center justify-between rounded-xl bg-black/40 border border-white/5 px-3 py-2 hover:border-amber-400/35"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-black text-amber-300 w-4">
                      #{i + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {g.display_name}
                      </div>
                      <div className="text-[10px] text-zinc-400 truncate">
                        @{g.username}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-extrabold text-amber-300 tabular-nums">
                    {Number(g.gifter_coins_manual || 0).toLocaleString()}
                  </span>
                </Link>
              ))}
            </div>

            {isClanAdmin(currentUser?.role) && gifters.length > 0 && (
              <form
                onSubmit={handleManualGifterBoost}
                className="mt-3 pt-3 border-t border-white/10 space-y-2"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                  <PlusCircle className="h-3 w-3" /> Manual Top Gifter Update
                </div>
                <select
                  value={selectedGifterId}
                  onChange={(e) => setSelectedGifterId(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                >
                  {gifters.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.display_name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    value={manualCoinsDelta}
                    onChange={(e) => setManualCoinsDelta(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white"
                    placeholder="+ Coins"
                  />
                  <button
                    type="submit"
                    disabled={updatingGifter}
                    className="trc-gold-btn rounded-lg px-3 py-1.5 text-[11px] shrink-0 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Loyalty Points & Mission Tracking */}
          <div className="trc-card rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                <Flame className="h-4 w-4 text-orange-400" /> Loyalty &amp; Streaks
              </span>
              {currentUser && (
                <span className="text-xs font-black text-amber-300">
                  {currentUser.loyalty_points.toLocaleString()} pts
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleDailyCheckin}
              className="w-full trc-gold-btn rounded-xl py-2 text-xs cursor-pointer"
            >
              Claim Daily Check-In (+20 Pts)
            </button>
            {checkinMsg && (
              <p className="mt-2 text-[11px] text-emerald-300 font-medium">
                {checkinMsg}
              </p>
            )}

            <div className="mt-4 pt-3 border-t border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-zinc-300">
                <span className="flex items-center gap-1">
                  <Target className="h-3.5 w-3.5 text-amber-300" /> Active Missions
                </span>
                <Link href="/missions" className="text-amber-300 hover:underline">
                  All →
                </Link>
              </div>
              {missions.slice(0, 3).map((m) => (
                <Link
                  key={m.id}
                  href="/missions"
                  className="block rounded-lg bg-black/40 border border-white/5 px-2.5 py-2 text-[11px] hover:border-amber-400/30"
                >
                  <div className="font-semibold text-zinc-200">{m.title}</div>
                  <div className="text-amber-300 font-bold text-[10px]">
                    +{m.points_reward} pts{" "}
                    {m.raffle_reward > 0 && `· +${m.raffle_reward} Ticket`}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
