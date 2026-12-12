"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Crown,
  Flame,
  Mic2,
  Plus,
  RotateCcw,
  Scale,
  Sparkles,
  Tv,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { LiveInteractiveSession, Profile } from "@/types/database";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

type InteractiveFormatId =
  | "pop_the_balloon"
  | "hot_seat_debate"
  | "talent_showcase"
  | "king_of_the_box";

const FORMAT_DEFAULTS: Record<
  InteractiveFormatId,
  {
    label: string;
    defaultTitle: string;
    defaultPrompt: string;
    optA: string;
    optB: string;
  }
> = {
  pop_the_balloon: {
    label: "Pop the Balloon Matchbox",
    defaultTitle: "Pop the Balloon — Live Hot-Seat Round",
    defaultPrompt: "Guest #1 in the Hot Seat — Keep or Pop?",
    optA: "Keep Balloon",
    optB: "Pop It",
  },
  hot_seat_debate: {
    label: "Hot Seat Debate & Jury",
    defaultTitle: "Live Courtroom & Culture Debate",
    defaultPrompt: "Motion: Does long-distance Nigeria ↔ UK/Canada relationship work?",
    optA: "Agree (Side A)",
    optB: "Disagree (Side B)",
  },
  talent_showcase: {
    label: "Talent & Akewi Open Mic",
    defaultTitle: "Live Box Audition & Open Mic",
    defaultPrompt: "Performer on Mic — Rate This Performance!",
    optA: "10/10 Golden Buzz",
    optB: "Next Challenger",
  },
  king_of_the_box: {
    label: "King / Queen of the Box",
    defaultTitle: "Defend the Box Throne",
    defaultPrompt: "Reigning Champion vs Challenger — Who Takes the Round?",
    optA: "Champion Keeps Crown",
    optB: "New King/Queen Wins",
  },
};

export function InteractiveBoxToolsClient({
  currentUser,
  subscribedFormats,
  initialSessions,
  myVotesBySession,
  affiliateScope,
  canManage,
}: {
  currentUser: Profile | null;
  subscribedFormats: string[];
  initialSessions: LiveInteractiveSession[];
  myVotesBySession: Record<string, "a" | "b">;
  affiliateScope?: {
    affiliateId: string;
    communityName: string;
  };
  canManage: boolean;
}) {
  const router = useRouter();
  const targetAffiliateId = affiliateScope?.affiliateId ?? null;

  const enabledInteractiveFormats = useMemo(
    () =>
      (
        [
          "pop_the_balloon",
          "hot_seat_debate",
          "talent_showcase",
          "king_of_the_box",
        ] as InteractiveFormatId[]
      ).filter((id) => subscribedFormats.includes(id)),
    [subscribedFormats]
  );

  const hasSpinWheel = subscribedFormats.includes("spin_and_giveaway");

  const [sessions, setSessions] =
    useState<LiveInteractiveSession[]>(initialSessions);
  const [votes, setVotes] =
    useState<Record<string, "a" | "b">>(myVotesBySession);
  const [showBuilder, setShowBuilder] = useState(false);
  const [formatId, setFormatId] = useState<InteractiveFormatId>(
    enabledInteractiveFormats[0] || "pop_the_balloon"
  );
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`interactive-box-${targetAffiliateId || "hq"}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "live_interactive_sessions",
        },
        (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const row = payload.new as LiveInteractiveSession;
            if ((row.affiliate_id ?? null) !== targetAffiliateId) return;
            setSessions((prev) =>
              prev.some((s) => s.id === row.id)
                ? prev.map((s) => (s.id === row.id ? row : s))
                : [row, ...prev]
            );
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [targetAffiliateId]);

  async function handleLaunchSession(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !canManage) return;
    const def = FORMAT_DEFAULTS[formatId];
    const supabase = createClient();

    const { data, error } = await supabase
      .from("live_interactive_sessions")
      .insert({
        affiliate_id: targetAffiliateId,
        created_by: currentUser.id,
        format_id: formatId,
        title: title.trim() || def.defaultTitle,
        prompt_or_contestant: prompt.trim() || def.defaultPrompt,
        option_a_label: optA.trim() || def.optA,
        option_b_label: optB.trim() || def.optB,
        balloons_intact: 8,
        streak_count: formatId === "king_of_the_box" ? 1 : 0,
        status: "live",
      })
      .select("*")
      .single();

    if (error) {
      setFeedback(error.message);
      return;
    }
    if (data) {
      setSessions((prev) => [data as LiveInteractiveSession, ...prev]);
      setTitle("");
      setPrompt("");
      setOptA("");
      setOptB("");
      setShowBuilder(false);
    }
  }

  async function castInteractiveVote(
    session: LiveInteractiveSession,
    choice: "a" | "b"
  ) {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (votes[session.id] === choice) return;

    const hadPrev = votes[session.id];
    const supabase = createClient();
    const { error } = hadPrev
      ? await supabase
          .from("live_interactive_votes")
          .update({ choice })
          .eq("session_id", session.id)
          .eq("user_id", currentUser.id)
      : await supabase.from("live_interactive_votes").insert({
          session_id: session.id,
          user_id: currentUser.id,
          choice,
        });

    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback(null);
    setVotes((prev) => ({ ...prev, [session.id]: choice }));
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== session.id) return s;
        const deltaA = choice === "a" ? 1 : hadPrev === "a" ? -1 : 0;
        const deltaB = choice === "b" ? 1 : hadPrev === "b" ? -1 : 0;
        return {
          ...s,
          votes_a: Math.max(0, (s.votes_a || 0) + deltaA),
          votes_b: Math.max(0, (s.votes_b || 0) + deltaB),
        };
      }),
    );
  }

  async function updateSessionMeta(
    sessionId: string,
    patch: Partial<LiveInteractiveSession>
  ) {
    setFeedback(null);
    const supabase = createClient();
    const { error } = await supabase
      .from("live_interactive_sessions")
      .update(patch)
      .eq("id", sessionId);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, ...patch } : s))
    );
  }

  const liveSessions = sessions.filter((s) => s.status === "live");

  if (enabledInteractiveFormats.length === 0 && !hasSpinWheel) {
    return null;
  }

  return (
    <section className="space-y-4">
      <div className="trc-sheet trc-texture-studio rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Flame className="h-3.5 w-3.5" /> Subscribed LIVE Box Game Deck
          </div>
          <h3 className="mt-0.5 text-lg font-display font-bold text-[var(--trc-ink)]">
            Interactive Audience Stage (Pop the Balloon, Debates, Talent &amp; Throne)
          </h3>
          <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)]">
            Real-time audience participation boards powered by the formats this
            host subscribed to.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasSpinWheel && (
            <Link
              href="/live/stage"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3.5 py-2.5 text-xs font-bold text-[var(--trc-flame)] hover:bg-[var(--trc-flame)]/20"
            >
              <Tv className="h-4 w-4" />
              <span>Open Spin-the-Wheel Stage</span>
            </Link>
          )}
          {canManage && enabledInteractiveFormats.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBuilder((v) => !v)}
              className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Launch Live Interactive Round</span>
            </button>
          )}
        </div>
      </div>

      {feedback ? (
        <StatusBanner tone="error" title="Interactive stage" message={feedback} />
      ) : null}

      {showBuilder && canManage && (
        <form
          onSubmit={handleLaunchSession}
          className="trc-sheet rounded-2xl p-5 space-y-3 border-[var(--trc-flame)]/40"
        >
          <div className="trc-eyebrow flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Start New Live Audience Round
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Subscribed Game Format
              </label>
              <select
                value={formatId}
                onChange={(e) =>
                  setFormatId(e.target.value as InteractiveFormatId)
                }
                className="trc-field"
              >
                {enabledInteractiveFormats.map((fid) => (
                  <option key={fid} value={fid}>
                    {FORMAT_DEFAULTS[fid].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Show / Episode Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={FORMAT_DEFAULTS[formatId].defaultTitle}
                className="trc-field"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Current Hot-Seat Guest / Debate Motion / Performer
            </label>
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={FORMAT_DEFAULTS[formatId].defaultPrompt}
              className="trc-field"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              value={optA}
              onChange={(e) => setOptA(e.target.value)}
              placeholder={FORMAT_DEFAULTS[formatId].optA}
              className="trc-field"
            />
            <input
              type="text"
              value={optB}
              onChange={(e) => setOptB(e.target.value)}
              placeholder={FORMAT_DEFAULTS[formatId].optB}
              className="trc-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBuilder(false)}
              className="trc-btn-quiet cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="trc-gold-btn rounded-xl px-5 py-2 text-xs cursor-pointer"
            >
              Go Live Now
            </button>
          </div>
        </form>
      )}

      {liveSessions.length === 0 ? (
        <EmptyState
          title="No live interactive round is open right now."
          description={
            canManage
              ? "Click “Launch Live Interactive Round” above when your TikTok boxes open!"
              : "Check back during the next TikTok LIVE session to vote in real time!"
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {liveSessions.map((s) => {
            const total = s.votes_a + s.votes_b;
            const pctA = total > 0 ? Math.round((s.votes_a / total) * 100) : 50;
            const pctB = total > 0 ? 100 - pctA : 50;
            const myChoice = votes[s.id];

            return (
              <div
                key={s.id}
                className="trc-sheet rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-300">
                      {s.format_id === "hot_seat_debate" ? (
                        <Scale className="h-3 w-3" />
                      ) : s.format_id === "talent_showcase" ? (
                        <Mic2 className="h-3 w-3" />
                      ) : s.format_id === "king_of_the_box" ? (
                        <Crown className="h-3 w-3" />
                      ) : null}
                      {FORMAT_DEFAULTS[s.format_id].label}
                    </span>
                    <h4 className="mt-1.5 text-base font-extrabold text-[var(--trc-ink)]">
                      {s.title}
                    </h4>
                    <p className="mt-0.5 text-xs text-[var(--trc-flame)] font-semibold">
                      {s.prompt_or_contestant}
                    </p>
                  </div>

                  {s.format_id === "king_of_the_box" && (
                    <div className="rounded-xl border border-[var(--trc-flame)]/40 bg-[var(--trc-flame)]/12 px-3 py-1.5 text-center shrink-0">
                      <div className="text-sm font-black text-[var(--trc-flame)] tabular-nums">
                        {s.streak_count}
                      </div>
                      <div className="text-[9px] uppercase text-[var(--trc-ink-muted)] font-bold">
                        Win Streak
                      </div>
                    </div>
                  )}
                </div>

                {/* 8-Box Red Balloon Visual Panel for Pop the Balloon */}
                {s.format_id === "pop_the_balloon" && (
                  <div className="rounded-xl bg-[var(--trc-surface-elevated)] border border-[var(--trc-border)] p-3">
                    <div className="flex items-center justify-between text-[11px] text-[var(--trc-ink-muted)] mb-2">
                      <span>8-Box Panel Balloons Standing:</span>
                      <span className="font-extrabold text-rose-400">
                        {s.balloons_intact} / 8 Intact
                      </span>
                    </div>
                    <div className="grid grid-cols-8 gap-1.5 text-center">
                      {Array.from({ length: 8 }).map((_, i) => {
                        const intact = i < s.balloons_intact;
                        return (
                          <button
                            key={i}
                            type="button"
                            disabled={!canManage}
                            onClick={() =>
                              canManage &&
                              void updateSessionMeta(s.id, {
                                balloons_intact: intact
                                  ? Math.max(0, s.balloons_intact - 1)
                                  : Math.min(8, s.balloons_intact + 1),
                              })
                            }
                            className={`rounded-lg py-1.5 text-sm border transition ${
                              intact
                                ? "border-rose-400/40 bg-rose-500/20"
                                : "border-[var(--trc-border)] bg-[var(--trc-surface)] opacity-45"
                            } ${canManage ? "cursor-pointer" : ""}`}
                          >
                            {intact ? "🎈" : "💥"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live Tug-of-War Meter */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-extrabold">
                    <span className="text-[var(--trc-mint)]">
                      {s.option_a_label} ({pctA}% · {s.votes_a})
                    </span>
                    <span className="text-rose-400">
                      ({s.votes_b} · {pctB}%) {s.option_b_label}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-[var(--trc-surface-elevated)] overflow-hidden flex border border-[var(--trc-border)]">
                    <div
                      className="bg-gradient-to-r from-[var(--trc-mint)] to-emerald-400 transition-all duration-300"
                      style={{ width: `${pctA}%` }}
                    />
                    <div
                      className="bg-gradient-to-r from-[var(--trc-flame)] to-rose-500 transition-all duration-300"
                      style={{ width: `${pctB}%` }}
                    />
                  </div>
                </div>

                {/* Audience Vote Buttons */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void castInteractiveVote(s, "a")}
                    className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition cursor-pointer ${
                      myChoice === "a"
                        ? "border-emerald-400 bg-emerald-500/25 text-emerald-100"
                        : "trc-btn-quiet text-zinc-200 hover:border-emerald-400/50"
                    }`}
                  >
                    {s.option_a_label}
                  </button>
                  <button
                    type="button"
                    onClick={() => void castInteractiveVote(s, "b")}
                    className={`rounded-xl py-2.5 px-3 text-xs font-extrabold border transition cursor-pointer ${
                      myChoice === "b"
                        ? "border-rose-400 bg-rose-500/25 text-rose-100"
                        : "trc-btn-quiet text-zinc-200 hover:border-rose-400/50"
                    }`}
                  >
                    {s.option_b_label}
                  </button>
                </div>

                {canManage && (
                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      {s.format_id === "pop_the_balloon" && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateSessionMeta(s.id, { balloons_intact: 8 })
                          }
                          className="trc-btn-quiet min-h-0 gap-1 rounded-lg px-2.5 py-1 text-zinc-300 hover:text-white cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" /> Reset 8 Balloons
                        </button>
                      )}
                      {s.format_id === "king_of_the_box" && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateSessionMeta(s.id, {
                              streak_count: s.streak_count + 1,
                            })
                          }
                          className="rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1 font-bold text-amber-200 cursor-pointer"
                        >
                          +1 Throne Defence
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void updateSessionMeta(s.id, { status: "closed" })
                      }
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                    >
                      Close Round
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
