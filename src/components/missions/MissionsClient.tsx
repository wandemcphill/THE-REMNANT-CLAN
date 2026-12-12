"use client";

import { useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import { Target, CheckCircle2, Flame, Ticket, ExternalLink, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Mission, Profile } from "@/types/database";

type Feedback = { tone: "error" | "success" | "info"; message: string };

export function MissionsClient({
  currentUser,
  missions,
  completedMissionIds: initialCompleted,
}: {
  currentUser: Profile | null;
  missions: Mission[];
  completedMissionIds: string[];
}) {
  const router = useRouter();
  const [completed, setCompleted] = useState<string[]>(initialCompleted);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleDailyCheckin() {
    if (!currentUser) {
      router.push("/auth?mode=login&next=/missions");
      return;
    }
    setBusy(true);
    setFeedback(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("claim_daily_checkin");
    setBusy(false);
    if (error) {
      setFeedback({ tone: "error", message: error.message });
      return;
    }
    if (data) {
      setFeedback({
        tone: data.already_claimed ? "info" : "success",
        message: data.already_claimed
          ? `Already claimed today · ${data.streak}-day Clan streak.`
          : `+20 Loyalty Points unlocked · ${data.streak}-day Clan streak.`,
      });
      router.refresh();
    }
  }

  async function completeMission(m: Mission) {
    if (!currentUser) {
      router.push("/auth?mode=login&next=/missions");
      return;
    }
    if (m.action_url && m.action_url.startsWith("http")) {
      window.open(m.action_url, "_blank", "noopener,noreferrer");
    }
    setBusy(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("complete_clan_mission", {
        p_mission_id: m.id,
      });
      if (error) {
        setFeedback({ tone: "error", message: error.message });
        return;
      }
      if (data) {
        setCompleted((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
        if (data.already_completed) {
          setFeedback({
            tone: "info",
            message: "You already completed this mission today.",
          });
        } else {
          const pts = Number(data.points_awarded ?? m.points_reward ?? 0);
          const tix = Number(data.raffle_awarded ?? 0);
          setFeedback({
            tone: "success",
            message: `Mission completed! +${pts} Points${
              tix > 0 ? ` & +${tix} loyalty ticket!` : "!"
            }`,
          });
        }
        router.refresh();
        if (m.action_url && !m.action_url.startsWith("http")) {
          router.push(m.action_url);
        }
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        message:
          err instanceof Error ? err.message : "Could not complete mission.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="trc-card-glow trc-fade-in flex flex-col gap-4 rounded-3xl p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-8">
        <div className="max-w-2xl min-w-0">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5" /> Daily Retention &amp; Sponsored Challenges
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Clan Mission Center &amp; Loyalty Economy
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-300 sm:text-sm">
            Complete daily check-ins, join TikTok LIVE sessions, vote in Box Games, and support official TRC Partners to earn Loyalty Points and loyalty tickets for giveaways (not the paid TRC Coin raffle).
          </p>
        </div>

        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          {currentUser && (
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-3">
              <div className="trc-row px-4 py-2.5 text-center">
                <div className="flex items-center justify-center gap-1 text-base font-black tabular-nums text-amber-300">
                  <Sparkles className="h-4 w-4" />
                  {currentUser.loyalty_points.toLocaleString()}
                </div>
                <div className="text-[10px] uppercase text-zinc-400">Points</div>
              </div>
              <div className="trc-row px-4 py-2.5 text-center">
                <div className="flex items-center justify-center gap-1 text-base font-black tabular-nums text-emerald-300">
                  <Ticket className="h-4 w-4" />
                  {currentUser.raffle_tickets}
                </div>
                <div className="text-[10px] uppercase text-zinc-400">Tickets</div>
              </div>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleDailyCheckin}
            className="trc-gold-btn inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-xs disabled:opacity-50 sm:w-auto"
          >
            <Flame className="h-4 w-4" />
            <span>{currentUser ? "Daily Streak Check-In" : "Sign in to check in"}</span>
          </button>
        </div>
      </section>

      {feedback ? (
        <StatusBanner tone={feedback.tone} message={feedback.message} />
      ) : null}

      {!currentUser ? (
        <StatusBanner
          tone="info"
          title="Browse missions"
          message="Sign in to claim daily streaks and mark missions complete. Completing a mission may open an external action first."
        />
      ) : null}

      <section className="trc-card trc-fade-in rounded-3xl p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Today&apos;s missions
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              One completion per mission per day. Rewards credit after the action lands.
            </p>
          </div>
        </div>
        {missions.length === 0 ? (
          <EmptyState
            eyebrow="Missions"
            title="No missions are posted"
            description="Check back during the next LIVE session for new daily loyalty missions and sponsored challenges."
            actionLabel="Open LIVE Dashboard"
            actionHref="/live"
          />
        ) : (
          <div className="space-y-3">
            {missions.map((m) => {
              const isDone = completed.includes(m.id);
              return (
                <div key={m.id} className="trc-row flex flex-col justify-between">
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-full border border-amber-400/35 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                        {m.mission_type} Mission
                      </span>
                      <span className="text-xs font-black tabular-nums text-amber-300">
                        +{m.points_reward} Pts{" "}
                        {m.raffle_reward > 0 && `· +${m.raffle_reward} Ticket`}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white">
                      {m.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                      {m.description}
                    </p>
                  </div>

                  <div className="mt-4 border-t border-white/10 pt-3">
                    {isDone ? (
                      <div className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-2.5 text-xs font-bold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" /> Completed Today
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => completeMission(m)}
                        className="trc-gold-btn inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs disabled:opacity-50"
                      >
                        <span>{m.action_label}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
