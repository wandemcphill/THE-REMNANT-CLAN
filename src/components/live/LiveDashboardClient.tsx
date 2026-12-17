"use client";

import { useEffect, useRef, useState } from "react";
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
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  ChatStickerBubble,
  ChatStickerComposer,
  type JoinedSticker,
} from "@/components/stickers/ChatSticker";
import type { CatalogSticker } from "@/components/stickers/TrcEmojiStickerPicker";
import { GiftPickerModal } from "@/components/gifts/GiftPickerModal";
import { GiftStageOverlayHost } from "@/components/gifts/GiftStageOverlayHost";

interface ChatMsg {
  id: string;
  user_id: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  sticker_id?: string | null;
  sticker?: JoinedSticker | null;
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
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [gifterFeedback, setGifterFeedback] = useState<{
    tone: "error" | "success";
    message: string;
  } | null>(null);
  const [contestants, setContestants] = useState<BoxApplication[]>(initialContestants);
  const [votedAppId, setVotedAppId] = useState<string | null>(initialVote);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [checkinFeedback, setCheckinFeedback] = useState<{
    tone: "error" | "success" | "info";
    message: string;
  } | null>(null);
  const [gifters, setGifters] = useState<Profile[]>(initialGifters);

  // Admin Manual Top Gifter Update State
  const [selectedGifterId, setSelectedGifterId] = useState(initialGifters[0]?.id || "");
  const [manualCoinsDelta, setManualCoinsDelta] = useState("25000");
  const [updatingGifter, setUpdatingGifter] = useState(false);

  const giftRecipients = (() => {
    const seen = new Set<string>();
    const out: { userId: string; name: string }[] = [];
    for (const c of contestants) {
      if (!c.user_id || c.user_id === currentUser?.id || seen.has(c.user_id)) continue;
      seen.add(c.user_id);
      out.push({ userId: c.user_id, name: c.representing_group || c.tiktok_handle });
    }
    return out;
  })();

  const authorCacheRef = useRef<
    Map<string, Pick<Profile, "username" | "display_name" | "role">>
  >(new Map());

  useEffect(() => {
    const cache = authorCacheRef.current;
    if (currentUser) {
      cache.set(currentUser.id, {
        username: currentUser.username,
        display_name: currentUser.display_name,
        role: currentUser.role,
      });
    }
    for (const g of initialGifters) {
      cache.set(g.id, {
        username: g.username,
        display_name: g.display_name,
        role: g.role,
      });
    }
    for (const m of initialChat) {
      if (m.user) cache.set(m.user_id, m.user);
    }
  }, [currentUser, initialGifters, initialChat]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("trc-live-chat")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "live_chat_messages" },
        async (payload) => {
          const row = payload.new as ChatMsg;
          if (row.sticker_id && !row.sticker) {
            const { data: stk } = await supabase
              .from("trc_stickers")
              .select("id, phrase, asset_url, animated_asset_url")
              .eq("id", row.sticker_id)
              .maybeSingle();
            if (stk) row.sticker = stk as JoinedSticker;
          }
          let author = authorCacheRef.current.get(row.user_id);
          if (!author) {
            const { data: fetched } = await supabase
              .from("profiles")
              .select("username, display_name, role")
              .eq("id", row.user_id)
              .maybeSingle();
            if (fetched) {
              author = fetched as Pick<Profile, "username" | "display_name" | "role">;
              authorCacheRef.current.set(row.user_id, author);
            }
          }

          setChatMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            return [{ ...row, user: author ?? undefined }, ...prev].slice(0, 50);
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "live_chat_messages" },
        (payload) => {
          const row = payload.new as ChatMsg;
          if (!row?.id) return;
          setChatMessages((prev) =>
            prev.map((m) => (m.id === row.id ? { ...m, ...row, user: m.user, sticker: m.sticker } : m))
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "live_chat_messages" },
        (payload) => {
          const oldRow = payload.old as { id?: string };
          if (!oldRow?.id) return;
          setChatMessages((prev) => prev.filter((m) => m.id !== oldRow.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    await postChat({ text: chatInput.trim() });
  }

  async function sendSticker(stk: CatalogSticker) {
    await postChat({ sticker: stk });
  }

  async function postChat({ text, sticker }: { text?: string; sticker?: CatalogSticker }) {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if ((!text && !sticker) || chatBusy) return;

    setChatError(null);
    setChatBusy(true);
    const supabase = createClient();
    try {
      const { data, error } = await supabase
        .from("live_chat_messages")
        .insert(
          sticker
            ? { user_id: currentUser.id, body: sticker.phrase.slice(0, 280), sticker_id: sticker.id }
            : { user_id: currentUser.id, body: text },
        )
        .select("*")
        .single();

      if (error) {
        setChatError(
          error.message.toLowerCase().includes("row-level security")
            ? "You are currently muted in LIVE chat or do not have permission to post."
            : error.message.includes("Sticker is not available")
              ? "That sticker pack is not unlocked for your account yet."
              : error.message,
        );
        return;
      }

      if (data) {
        if (!sticker) setChatInput("");
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === data.id)) return prev;
          return [
            {
              ...(data as ChatMsg),
              sticker: sticker
                ? {
                    id: sticker.id,
                    phrase: sticker.phrase,
                    asset_url: sticker.asset_url,
                    animated_asset_url: sticker.animated_asset_url ?? null,
                  }
                : null,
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
    } catch {
      setChatError("Network error while posting to LIVE chat.");
    } finally {
      setChatBusy(false);
    }
  }

  async function deleteChatMessage(id: string) {
    setChatError(null);
    const supabase = createClient();
    const { error } = await supabase.from("live_chat_messages").delete().eq("id", id);
    if (error) {
      setChatError(error.message);
      return;
    }
    setChatMessages((prev) => prev.filter((m) => m.id !== id));
  }

  async function handleVote(appId: string) {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (!featuredBattle || votedAppId) return;

    const supabase = createClient();
    setVoteError(null);
    const { error } = await supabase.rpc("trc_box_cast_vote", {
      p_event_id: featuredBattle.id,
      p_application_id: appId,
    });

    if (error) {
      setVoteError(error.message);
      return;
    }
    setVotedAppId(appId);
    setContestants((prev) =>
      prev.map((c) => (c.id === appId ? { ...c, votes_count: c.votes_count + 1 } : c))
    );
    router.refresh();
  }

  async function handleDailyCheckin() {
    if (!currentUser) {
      router.push("/auth?mode=login&next=/live");
      return;
    }
    const supabase = createClient();
    setCheckinFeedback(null);
    const { data, error } = await supabase.rpc("claim_daily_checkin");
    if (error) {
      setCheckinFeedback({ tone: "error", message: error.message });
      return;
    }
    if (data) {
      setCheckinFeedback({
        tone: data.already_claimed ? "info" : "success",
        message: data.already_claimed
          ? `Already checked in today. ${data.streak}-day streak active.`
          : `+20 Loyalty Points claimed. ${data.streak}-day streak!`,
      });
      router.refresh();
    }
  }

  async function handleManualGifterBoost(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGifterId) return;
    setUpdatingGifter(true);
    setGifterFeedback(null);
    const supabase = createClient();
    const target = gifters.find((g) => g.id === selectedGifterId);
    const delta = parseInt(manualCoinsDelta, 10) || 0;

    try {
      if (target && delta > 0) {
        const nextScore = Number(target.gifter_coins_manual || 0) + delta;
        const { error } = await supabase
          .from("profiles")
          .update({ gifter_coins_manual: nextScore })
          .eq("id", target.id);

        if (error) {
          setGifterFeedback({ tone: "error", message: error.message });
        } else {
          setGifters((prev) =>
            [...prev]
              .map((g) =>
                g.id === target.id ? { ...g, gifter_coins_manual: nextScore } : g
              )
              .sort((a, b) => Number(b.gifter_coins_manual) - Number(a.gifter_coins_manual))
          );
          setGifterFeedback({
            tone: "success",
            message: `Updated ${target.display_name} (+${delta.toLocaleString()}).`,
          });
        }
      }
    } catch {
      setGifterFeedback({ tone: "error", message: "Network error updating gifter tally." });
    } finally {
      setUpdatingGifter(false);
    }
  }

  const totalVotes = Math.max(
    1,
    contestants.reduce((acc, c) => acc + c.votes_count, 0)
  );

  return (
    <div className="space-y-6">
      {/* LIVE Header Banner */}
      <section className="trc-sheet trc-texture-studio flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-8">
        <div className="max-w-2xl min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--trc-flame)]/45 bg-[var(--trc-flame)]/12 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--trc-flame)]">
            <span className="relative h-2 w-2 rounded-full bg-[var(--trc-flame)] live-dot-ring" />
            LIVE COMPANION DASHBOARD
          </div>
          <h1 className="mt-2.5 font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-3xl">
            {settings.live_title}
          </h1>
          <p className="mt-1 text-xs text-[var(--trc-ink-muted)] sm:text-sm">
            Watch on TikTok while you vote in Box Games, enter giveaways (not the paid raffle),
            track missions, and chat in the moderated lounge.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <a
            href={settings.live_stream_url}
            target="_blank"
            rel="noopener noreferrer"
            className="trc-btn-primary inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs sm:w-auto sm:text-sm"
          >
            <Radio className="h-4 w-4" />
            <span>Join TikTok LIVE</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Link
            href="/battles"
            className="trc-btn-quiet inline-flex w-full min-h-11 items-center justify-center gap-2 sm:w-auto"
          >
            <Swords className="h-4 w-4 text-[var(--trc-flame)]" />
            <span>Register for Box Game</span>
          </Link>
          <Link
            href="/arena"
            className="trc-btn-quiet inline-flex w-full min-h-11 items-center justify-center gap-2 sm:w-auto"
          >
            <span>Live Arena</span>
          </Link>
        </div>
      </section>

      {/* LIVE Announcements Strip */}
      {liveBroadcasts.length > 0 && (
        <div className="rounded-2xl border border-white/12 border-l-4 border-l-[#FF4D2E] bg-[#1B1F24] px-4 py-3 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 min-w-0">
            <span className="self-start shrink-0 rounded bg-[var(--trc-flame)] px-2 py-0.5 text-[10px] font-black text-white uppercase">
              LIVE ANNOUNCEMENT
            </span>
            <span className="font-bold text-[var(--trc-ink)]">
              {liveBroadcasts[0].title.replace(/:+$/, "")}
            </span>
            <span className="text-[var(--trc-ink-soft)]">
              {liveBroadcasts[0].body}
            </span>
          </div>
        </div>
      )}

      {/* Chat is the stage. Voting, giveaways, and the clan rail sit quieter beside it. */}
      <div className="grid grid-cols-1 items-start gap-6 trc-fade-in lg:grid-cols-12">
        <div className="trc-sheet order-1 flex h-[min(56dvh,480px)] min-h-[340px] flex-col rounded-2xl lg:order-2 lg:col-span-8 lg:h-[620px] lg:min-h-0">
          <div className="flex items-center justify-between border-b border-[var(--trc-border)] p-4">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">
                LIVE Community Chat Lounge
              </h2>
              <p className="text-[11px] text-[var(--trc-ink-muted)]">
                Public event room · Moderated by TRC Staff (no private DMs)
              </p>
            </div>
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--trc-mint)]" aria-hidden />
          </div>

          <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-4">
            {chatMessages.length === 0 ? (
              <EmptyState
                variant="inline"
                title="Lounge is quiet"
                description="Be the first to cheer Mumcy, lock a vote, or welcome guests. Messages appear here for everyone in the session."
              />
            ) : null}
            {chatMessages.map((msg) => {
              const canRemove =
                currentUser &&
                (currentUser.id === msg.user_id || isClanStaff(currentUser.role));
              return (
                <div
                  key={msg.id}
                  className={`text-xs transition ${
                    msg.is_pinned
                      ? "rounded-xl border-l-2 border-l-[#FF4D2E] bg-[#FF4D2E]/10 px-3 py-2"
                      : "border-b border-white/10 last:border-b-0 px-2 py-2 hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {msg.is_pinned && <Pin className="h-3 w-3 text-[var(--trc-flame)]" />}
                      <span className="font-bold text-[var(--trc-mint)]">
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
                        aria-label="Delete chat message"
                        onClick={() => void deleteChatMessage(msg.id)}
                        className="cursor-pointer text-[var(--trc-ink-muted)] hover:text-[var(--trc-flame)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  {msg.sticker ? (
                    <ChatStickerBubble sticker={msg.sticker} />
                  ) : (
                    <p className="mt-1 leading-relaxed text-[var(--trc-ink-soft)]">{msg.body}</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="trc-chip-row border-t border-white/10 px-3 pt-2">
            {[
              "Let's Go Mumcy!",
              "TRC To The World!",
              "Destiny Helper Blessing!",
              "Vote Locked In!",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setChatInput(chip)}
                className="trc-btn-quiet !min-h-0 !rounded-full !px-2.5 !py-1 shrink-0 cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          {chatError ? (
            <div className="px-3 pt-2">
              <StatusBanner tone="error" message={chatError} />
            </div>
          ) : null}

          <form onSubmit={sendChat} className="flex items-center gap-2 p-3">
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
              className="trc-field flex-1"
            />
            {currentUser ? (
              <ChatStickerComposer
                disabled={chatBusy}
                onPickSticker={(stk) => void sendSticker(stk)}
                onPickEmoji={(em) => setChatInput((prev) => (prev + em).slice(0, 280))}
              />
            ) : null}
            <button
              type="submit"
              className="trc-gold-btn cursor-pointer rounded-xl p-2.5"
              aria-label="Send chat message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>

        <div className="order-2 space-y-4 lg:order-1 lg:col-span-4">
          <div className="trc-sheet relative overflow-hidden rounded-2xl p-4">
            {featuredBattle ? (
              <GiftStageOverlayHost
                matchId={featuredBattle.id}
                giftContextType="box_games"
                contextType="live"
                mode="compact"
              />
            ) : null}
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Vote className="h-4 w-4 text-[var(--trc-flame)]" />
                <h2 className="font-display text-sm font-bold text-[var(--trc-ink)]">
                  Live Box Game voting
                </h2>
              </div>
            </div>

            {voteError ? (
              <StatusBanner
                className="mb-3"
                tone="error"
                title="Vote failed"
                message={voteError}
              />
            ) : null}
            {featuredBattle && contestants.length > 0 ? (
              <>
                <p className="mb-3 text-xs font-semibold text-[var(--trc-flame)]">
                  {featuredBattle.title}
                </p>
                <div className="trc-hairline-list">
                  {contestants.map((c) => {
                    const pct = Math.round((c.votes_count / totalVotes) * 100);
                    const isMyVote = votedAppId === c.id;
                    return (
                      <div key={c.id} className="py-3 first:pt-1 last:pb-1 space-y-2 px-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 truncate">
                            <span className="font-bold text-[var(--trc-ink)]">
                              {c.representing_group || c.tiktok_handle}
                            </span>
                            <span className="ml-1.5 text-[11px] text-[var(--trc-ink-muted)]">
                              ({c.tiktok_handle})
                            </span>
                          </div>
                          <span className="shrink-0 font-bold text-[var(--trc-flame)] tabular-nums">
                            {pct}% ({c.votes_count})
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--trc-surface-elevated)]">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full rounded-full bg-gradient-to-r from-[var(--trc-flame)] to-[var(--trc-mint)]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={Boolean(votedAppId)}
                          onClick={() => handleVote(c.id)}
                          className={`w-full min-h-10 cursor-pointer rounded-lg px-3 py-2 text-[11px] font-bold truncate transition ${
                            isMyVote
                              ? "border border-[var(--trc-border-strong)] bg-[var(--trc-mint-soft)] text-[var(--trc-mint)]"
                              : votedAppId
                                ? "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                                : "border border-[var(--trc-border-strong)] bg-[var(--trc-flame-soft)] text-[var(--trc-flame)] hover:bg-[var(--trc-flame)] hover:text-white"
                          }`}
                        >
                          {isMyVote
                            ? "✓ Vote locked in"
                            : votedAppId
                              ? "Vote recorded"
                              : `Vote ${c.representing_group || c.tiktok_handle}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {currentUser && giftRecipients.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setGiftOpen(true)}
                    className="trc-btn-quiet mt-3 inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 text-xs font-bold"
                  >
                    <Gift className="h-3.5 w-3.5 text-[var(--trc-flame)]" /> Send a gift to a contestant
                  </button>
                ) : null}
                {giftOpen && featuredBattle && giftRecipients.length > 0 ? (
                  <GiftPickerModal
                    open
                    onClose={() => setGiftOpen(false)}
                    recipientUserId={giftRecipients[0].userId}
                    recipientName={giftRecipients[0].name}
                    recipients={giftRecipients}
                    contextType="box_games"
                    contextId={featuredBattle.id}
                  />
                ) : null}
              </>
            ) : (
              <EmptyState
                variant="inline"
                eyebrow="Box Games"
                title="No live Box Game voting yet"
                description="When a Box Game opens for votes, contestants appear here. Apply or browse schedules on /battles."
                actionLabel="Open Box Games"
                actionHref="/battles"
              />
            )}
          </div>

          <div className="trc-sheet rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-[var(--trc-flame)]" />
                <h2 className="font-display text-sm font-bold text-[var(--trc-ink)]">
                  Active giveaways
                </h2>
              </div>
              <Link
                href="/giveaways"
                className="text-[11px] font-bold text-[var(--trc-mint)] hover:underline"
              >
                All giveaways →
              </Link>
            </div>
            {activeGiveaways.length === 0 ? (
              <EmptyState
                variant="inline"
                eyebrow="Giveaways"
                title="No live giveaways open"
                description="Recharge drops and lucky draws appear here. Paid TRC Coin raffles settle on /raffle."
                actionLabel="Open giveaways"
                actionHref="/giveaways"
              />
            ) : (
              <div className="trc-hairline-list">
                {activeGiveaways.map((g) => (
                  <Link
                    key={g.id}
                    href="/giveaways"
                    className="trc-hairline-item block px-1 transition hover:text-[var(--trc-flame)]"
                  >
                    <div className="text-xs font-bold text-[var(--trc-ink)]">{g.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[var(--trc-flame)]">
                        {g.prize_summary}
                      </span>
                      <span className="font-bold text-[var(--trc-mint)]">Join →</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="trc-sheet rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-[var(--trc-ink)]">
                <Crown className="h-4 w-4 text-[var(--trc-mint)]" />
                Gifters and missions
              </h2>
              <Link href="/gifters" className="text-[10px] font-bold text-[var(--trc-mint)] hover:underline">
                Hall →
              </Link>
            </div>

            <p className="trc-eyebrow mb-2">Top gifters</p>
            {gifters.length === 0 ? (
              <EmptyState
                variant="inline"
                title="No gifters on the board yet"
                description="Top gifters appear here as LIVE support lands. Visit the hall for the full ranking."
                actionLabel="Open gifters hall"
                actionHref="/gifters"
              />
            ) : (
              <div className="trc-hairline-list">
                {gifters.map((g, i) => (
                  <Link
                    key={g.id}
                    href={`/profile/${g.username}`}
                    className="trc-hairline-item flex items-center justify-between px-1 hover:bg-[var(--trc-surface-elevated)] rounded-lg transition"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-4 text-xs font-bold text-[var(--trc-flame)] tabular-nums">
                        #{i + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[var(--trc-ink)]">
                          {g.display_name}
                        </div>
                        <div className="truncate text-[10px] text-[var(--trc-ink-muted)]">
                          @{g.username}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] font-bold tabular-nums text-[var(--trc-flame)]">
                      {Number(g.gifter_coins_manual || 0).toLocaleString()}
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {isClanAdmin(currentUser?.role) && gifters.length > 0 && (
              <form
                onSubmit={handleManualGifterBoost}
                className="mt-3 space-y-2 border-t border-[var(--trc-border)] pt-3"
              >
                <div className="trc-eyebrow flex items-center gap-1">
                  <PlusCircle className="h-3 w-3" /> Manual Top Gifter Update
                </div>
                <select
                  value={selectedGifterId}
                  onChange={(e) => setSelectedGifterId(e.target.value)}
                  className="trc-field"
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
                    className="trc-field"
                    placeholder="+ Coins"
                  />
                  <button
                    type="submit"
                    disabled={updatingGifter}
                    className="trc-btn-primary shrink-0 cursor-pointer rounded-lg px-3 py-1.5 text-[11px]"
                  >
                    Add
                  </button>
                </div>
                {gifterFeedback ? (
                  <StatusBanner tone={gifterFeedback.tone} message={gifterFeedback.message} />
                ) : null}
              </form>
            )}

            <div className="mt-4 border-t border-[var(--trc-border)] pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-display text-sm font-bold text-[var(--trc-ink)]">
                  <Flame className="h-4 w-4 text-[var(--trc-flame)]" /> Loyalty and streaks
                </span>
                {currentUser && (
                  <span className="text-xs font-bold text-[var(--trc-mint)] tabular-nums">
                    {currentUser.loyalty_points.toLocaleString()} pts
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleDailyCheckin}
                className="trc-btn-primary w-full cursor-pointer rounded-xl py-2.5 text-xs"
              >
                Claim Daily Check-In (+20 Pts)
              </button>
              {checkinFeedback ? (
                <StatusBanner
                  className="mt-2"
                  tone={checkinFeedback.tone}
                  message={checkinFeedback.message}
                />
              ) : null}

              <div className="mt-4 border-t border-[var(--trc-border)] pt-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-[var(--trc-ink-muted)]">
                  <span className="flex items-center gap-1">
                    <Target className="h-3.5 w-3.5 text-[var(--trc-flame)]" /> Active Missions
                  </span>
                  <Link href="/missions" className="text-[var(--trc-mint)] hover:underline">
                    All →
                  </Link>
                </div>
                {missions.length === 0 ? (
                  <EmptyState
                    variant="inline"
                    title="No active missions right now"
                    description="Daily loyalty missions post here and in Mission Center during LIVE."
                    actionLabel="Open Mission Center"
                    actionHref="/missions"
                  />
                ) : (
                  <div className="trc-hairline-list">
                    {missions.slice(0, 3).map((m) => (
                      <Link
                        key={m.id}
                        href="/missions"
                        className="trc-hairline-item block px-1 text-xs hover:text-[var(--trc-flame)] transition"
                      >
                        <div className="font-semibold text-[var(--trc-ink)]">{m.title}</div>
                        <div className="text-[10px] font-bold text-[var(--trc-mint)]">
                          +{m.points_reward} pts{" "}
                          {m.raffle_reward > 0 && `· +${m.raffle_reward} Ticket`}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

