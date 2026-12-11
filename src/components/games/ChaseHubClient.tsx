"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Flame,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageChrome";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import type { ArenaMatchSummary } from "@/lib/arena/server-service";

interface ChaseHubClientProps {
  isAuthenticated: boolean;
  initialMatches: ArenaMatchSummary[];
}

type ChaseQueueMode = "chase_2p" | "chase_3p" | "chase_4p";

const QUEUE_OPTIONS: ReadonlyArray<{
  mode: ChaseQueueMode;
  title: string;
  players: string;
  stages: string;
}> = [
  {
    mode: "chase_2p",
    title: "2-Player Head-to-Head",
    players: "2 Players · Direct Final",
    stages: "7 hot-seat questions each (14 turns)",
  },
  {
    mode: "chase_3p",
    title: "3-Player Knockout",
    players: "3 Players · 1 Elimination",
    stages: "7 Qs Stage 1 -> Final 2 (7 Qs each)",
  },
  {
    mode: "chase_4p",
    title: "4-Player Grand Chase",
    players: "4 Players · 2 Eliminations",
    stages: "7 Qs x 4 -> 3 -> Final 2",
  },
];

export function ChaseHubClient({
  isAuthenticated,
  initialMatches,
}: ChaseHubClientProps) {
  const router = useRouter();
  const [queueStatus, setQueueStatus] = useState<"idle" | "queued" | "matching">("idle");
  const [queueMode, setQueueMode] = useState<ChaseQueueMode | null>(null);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [practiceBusy, setPracticeBusy] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const pollRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  useEffect(() => {
    if (!isAuthenticated || queueStatus !== "queued") return;
    stopPolling();
    pollRef.current = window.setInterval(async () => {
      try {
        const res = await fetch("/api/arena/queue", { cache: "no-store" });
        const data = (await res.json()) as {
          status?: string;
          matchId?: string;
          error?: string;
        };
        if (data.status === "matched" && data.matchId) {
          stopPolling();
          router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        } else if (data.status === "idle") {
          stopPolling();
          setQueueStatus("idle");
          setQueueMode(null);
        }
      } catch {
        // Keep polling on transient drops
      }
    }, 2500);
    return stopPolling;
  }, [isAuthenticated, queueStatus, router, stopPolling]);

  const handleJoinQueue = async (mode: ChaseQueueMode) => {
    if (!isAuthenticated) {
      router.push("/auth?mode=login&next=/chase");
      return;
    }
    setQueueStatus("matching");
    setQueueMode(mode);
    setQueueMessage(null);
    try {
      const res = await fetch("/api/arena/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, collectionId: "chase_core" }),
      });
      const data = (await res.json()) as {
        status?: string;
        matchId?: string;
        error?: string;
      };
      if (res.status === 401) {
        router.push("/auth?mode=login&next=/chase");
        return;
      }
      if (data.status === "matched" && data.matchId) {
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
      if (!res.ok) {
        setQueueStatus("idle");
        setQueueMode(null);
        setQueueMessage(data.error || "Unable to join CHASE queue right now.");
        return;
      }
      setQueueStatus("queued");
      setQueueMessage(
        `Queued for ${mode.replace("_", " ").toUpperCase()} — matching real players now.`,
      );
    } catch {
      setQueueStatus("idle");
      setQueueMode(null);
      setQueueMessage("Network error while joining CHASE queue.");
    }
  };

  const handleLeaveQueue = async () => {
    stopPolling();
    try {
      await fetch("/api/arena/queue", { method: "DELETE" });
    } finally {
      setQueueStatus("idle");
      setQueueMode(null);
      setQueueMessage("Left matchmaking queue.");
    }
  };

  const handleSoloPractice = async () => {
    if (!isAuthenticated) {
      router.push("/auth?mode=login&next=/chase");
      return;
    }
    setPracticeBusy(true);
    setQueueMessage(null);
    try {
      const res = await fetch("/api/chase/practice", { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; matchId?: string; error?: string };
      if (!res.ok || !data.matchId) {
        setQueueMessage(data.error || "Unable to start solo practice.");
        return;
      }
      router.push(`/arena/${encodeURIComponent(data.matchId)}`);
    } catch {
      setQueueMessage("Network error while starting solo practice.");
    } finally {
      setPracticeBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Strategic Multiplayer"
        title="CHASE"
        description="Read opponents, not just the answer key. Answer in the hot seat first — then chasers hunt your wrong predictions for triple points."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  router.push("/auth?mode=login&next=/chase");
                  return;
                }
                setChallengeOpen(true);
              }}
              className="trc-gold-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
            >
              <Swords className="h-3.5 w-3.5" /> Challenge Friends
            </button>
            <Link
              href="/leaderboards?game=chase"
              className="trc-btn-quiet inline-flex min-h-10 items-center gap-1.5 px-3 text-xs"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-300" /> Chase Leaderboard
            </Link>
            <button
              type="button"
              disabled={practiceBusy}
              onClick={() => void handleSoloPractice()}
              className="trc-btn-quiet inline-flex min-h-10 items-center gap-1.5 px-3 text-xs disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              {practiceBusy ? "Starting…" : "Unranked Solo Practice"}
            </button>
          </div>
        }
      />

      {queueMessage ? (
        <StatusBanner
          tone={queueStatus === "queued" ? "warning" : "info"}
          message={queueMessage}
        />
      ) : null}

      {/* Ranked Multiplayer Queues */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-2">
            <Swords className="h-4 w-4 text-amber-300" /> Ranked Multiplayer Matchmaking
          </h2>
          {queueStatus === "queued" ? (
            <button
              type="button"
              onClick={() => void handleLeaveQueue()}
              className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 border-rose-400/40 px-3 text-xs text-rose-200"
            >
              <RefreshCw className="h-3 w-3 animate-spin" /> Cancel Queue ({queueMode})
            </button>
          ) : null}
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {QUEUE_OPTIONS.map((opt) => {
            const isQueuedHere = queueStatus === "queued" && queueMode === opt.mode;
            return (
              <div
                key={opt.mode}
                className={`trc-card rounded-3xl border p-4 space-y-3 ${
                  isQueuedHere ? "border-amber-400" : "border-white/10"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <Users className="h-3.5 w-3.5" /> {opt.players}
                  </span>
                  <ShieldCheck className="h-4 w-4 text-emerald-300" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    {opt.title}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">{opt.stages}</p>
                </div>
                <button
                  type="button"
                  disabled={queueStatus !== "idle"}
                  onClick={() => void handleJoinQueue(opt.mode)}
                  className="trc-gold-btn inline-flex min-h-11 w-full items-center justify-center rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {isQueuedHere ? "Searching for Players…" : "Join Ranked Match"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Rules A-E Summary */}
      <section className="trc-card rounded-3xl border border-white/10 p-4 sm:p-5 space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
          <Target className="h-4 w-4" /> Official CHASE Scoring Rules
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <p className="font-bold text-emerald-300">+2 · Accurate Answer</p>
            <p className="mt-1 text-zinc-300">
              Hot-seat or chasers picking the official correct answer score +2. Matching
              a correct hot-seat answer never triggers capture.
            </p>
          </div>
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3">
            <p className="font-bold text-amber-300">+6 / -2 · Capture</p>
            <p className="mt-1 text-zinc-300">
              Hot-seat answers wrong and a chaser matches that exact wrong choice: +6 to
              every catching chaser, -2 once to the hot seat.
            </p>
          </div>
          <div className="rounded-2xl border border-purple-400/30 bg-purple-500/10 p-3">
            <p className="font-bold text-purple-200">+1 · Misdirection Bonus</p>
            <p className="mt-1 text-zinc-300">
              Hot-seat answers wrong and 2+ chasers independently pick the same
              alternative wrong option: +1 misdirection bonus (even if also caught!).
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <p className="font-bold text-zinc-100">Fair Sudden Death</p>
            <p className="mt-1 text-zinc-300">
              Every participant gets 7 hot-seat questions per stage. Ties at elimination or
              the final open symmetric sudden-death rounds.
            </p>
          </div>
        </div>
      </section>

      {/* Live & Recent Matches */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-2">
          <Flame className="h-4 w-4 text-amber-300" /> Live & Recent Chase Matches
        </h2>
        {initialMatches.length === 0 ? (
          <div className="trc-card rounded-2xl border border-white/10 p-5 text-xs text-zinc-400">
            No public Chase matches active at this instant. Join any queue above or launch
            Unranked Solo Practice to warm up!
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {initialMatches.map((m) => (
              <Link
                key={m.matchId}
                href={`/arena/${encodeURIComponent(m.matchId)}`}
                className="trc-card flex items-center justify-between rounded-2xl border border-white/10 p-3.5 hover:border-amber-400/40 transition-colors"
              >
                <div>
                  <p className="text-xs font-bold text-white">
                    Chase · Stage {m.round}
                  </p>
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400">
                    {m.status}
                  </p>
                </div>
                <span className="rounded-lg bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
                  Open
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <CreateChallengeModal
        isOpen={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        defaultGameType="chase"
      />
    </div>
  );
}
