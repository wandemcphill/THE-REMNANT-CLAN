"use client";

import { useState } from "react";
import { EmptyState } from "@/components/ui/StatePrimitives";
import { useRouter } from "next/navigation";
import { Target, CheckCircle2, Flame, Ticket, ExternalLink, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Mission, Profile } from "@/types/database";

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
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleDailyCheckin() {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("claim_daily_checkin");
    if (!error && data) {
      setStatusMsg(
        data.already_claimed
          ? `Already claimed today · ${data.streak}-day Clan streak.`
          : `+20 Loyalty Points unlocked · ${data.streak}-day Clan streak.`
      );
      router.refresh();
    }
  }

  async function completeMission(m: Mission) {
    if (!currentUser) {
      router.push("/auth");
      return;
    }
    if (m.action_url) {
      if (m.action_url.startsWith("http")) {
        window.open(m.action_url, "_blank", "noopener,noreferrer");
      } else {
        router.push(m.action_url);
      }
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("complete_clan_mission", {
      p_mission_id: m.id,
    });
    if (!error && data) {
      setCompleted((prev) => [...prev, m.id]);
      setStatusMsg(
        `Mission completed! +${data.points_awarded} Points${
          data.raffle_awarded > 0
            ? ` & +${data.raffle_awarded} loyalty ticket!`
            : "!"
        }`
      );
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5" /> Daily Retention &amp; Sponsored Challenges
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-display font-bold text-white">
            Clan Mission Center &amp; Loyalty Economy
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            Complete daily check-ins, join TikTok LIVE sessions, vote in Box Games, and support official TRC Partners to earn Loyalty Points and loyalty tickets for giveaways (not the paid TRC Coin raffle).
          </p>
        </div>

        <div className="flex items-center gap-3">
          {currentUser && (
            <>
              <div className="trc-row px-4 py-2.5 text-center">
                <div className="text-base font-black text-amber-300 flex items-center gap-1 justify-center">
                  <Sparkles className="h-4 w-4" />
                  {currentUser.loyalty_points.toLocaleString()}
                </div>
                <div className="text-[10px] text-zinc-400 uppercase">Points</div>
              </div>
              <div className="trc-row px-4 py-2.5 text-center">
                <div className="text-base font-black text-emerald-300 flex items-center gap-1 justify-center">
                  <Ticket className="h-4 w-4" />
                  {currentUser.raffle_tickets}
                </div>
                <div className="text-[10px] text-zinc-400 uppercase">Tickets</div>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={handleDailyCheckin}
            className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-3 text-xs cursor-pointer"
          >
            <Flame className="h-4 w-4" />
            <span>Daily Streak Check-In</span>
          </button>
        </div>
      </section>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 font-semibold">
          {statusMsg}
        </div>
      )}

      <section className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6">
        <h2 className="mb-3 font-display text-lg font-bold text-white">Today&apos;s missions</h2>
        {missions.length === 0 ? (
          <EmptyState
            eyebrow="Missions"
            title="No missions are posted"
            description="Check back during the next LIVE session for new daily loyalty missions and sponsored challenges."
            actionLabel="Open LIVE Dashboard"
            actionHref="/live"
          />
        ) : null}
        {missions.map((m) => {
          const isDone = completed.includes(m.id);
          return (
            <div
              key={m.id}
              className="trc-row flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                    {m.mission_type} Mission
                  </span>
                  <span className="text-xs font-black text-amber-300">
                    +{m.points_reward} Pts{" "}
                    {m.raffle_reward > 0 && `· +${m.raffle_reward} Ticket`}
                  </span>
                </div>
                <h3 className="text-base font-display font-bold text-white">{m.title}</h3>
                <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                  {m.description}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10">
                {isDone ? (
                  <div className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-2.5 text-xs font-bold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Completed Today
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => completeMission(m)}
                    className="w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs cursor-pointer"
                  >
                    <span>{m.action_label}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
