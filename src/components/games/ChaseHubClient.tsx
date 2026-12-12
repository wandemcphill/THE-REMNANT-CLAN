"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  Flame,
  Gauge,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageChrome";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import type { ArenaMatchSummary } from "@/lib/arena/server-service";
import type { MatchmakingQueueMode } from "@/lib/arena/matchmaking-leaderboards";
import type { QueueTelemetryPayload } from "@/lib/arena/queue-http";
import { useMatchmakingPulse } from "@/lib/arena/use-matchmaking-pulse";
import {
  QUIZ_PACK_CATALOG,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import type { QuizPackDifficulty, QuizPackId } from "@/lib/quiz-packs/types";

interface ChaseHubClientProps {
  isAuthenticated: boolean;
  initialMatches: ArenaMatchSummary[];
}

type ChaseQueueMode = "chase_2p" | "chase_3p" | "chase_4p";

const QUEUE_OPTIONS: ReadonlyArray<{
  mode: ChaseQueueMode;
  requiredPlayers: number;
  title: string;
  players: string;
  stages: string;
}> = [
  {
    mode: "chase_2p",
    requiredPlayers: 2,
    title: "2-Player Head-to-Head",
    players: "2 Players · Direct Final",
    stages: "7 hot-seat questions each (14 turns)",
  },
  {
    mode: "chase_3p",
    requiredPlayers: 3,
    title: "3-Player Knockout",
    players: "3 Players · 1 Elimination",
    stages: "7 Qs Stage 1 -> Final 2 (7 Qs each)",
  },
  {
    mode: "chase_4p",
    requiredPlayers: 4,
    title: "4-Player Grand Chase",
    players: "4 Players · 2 Eliminations",
    stages: "7 Qs x 4 -> 3 -> Final 2",
  },
];

function formatElapsed(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function describeSkillBand(elapsedSec: number, spread?: number | "any"): string {
  if (spread === "any" || elapsedSec >= 30) return "Open Skill Match";
  const steps = Math.floor(Math.max(0, elapsedSec) / 5);
  return `±${Math.min(800, 150 + steps * 50)} Rating`;
}

export function ChaseHubClient({
  isAuthenticated,
  initialMatches,
}: ChaseHubClientProps) {
  const router = useRouter();
  const [queueStatus, setQueueStatus] = useState<"idle" | "queued" | "matching" | "leaving">(
    "idle",
  );
  const [queueMode, setQueueMode] = useState<ChaseQueueMode | null>(null);
  const [enqueuedAt, setEnqueuedAt] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [telemetry, setTelemetry] = useState<QueueTelemetryPayload | null>(null);
  const [modeCounts, setModeCounts] = useState<Partial<Record<MatchmakingQueueMode, number>>>({});
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [activeMatchLabel, setActiveMatchLabel] = useState<string>("Active CHASE Match Ready");
  const [otherQueueNotice, setOtherQueueNotice] = useState<string | null>(null);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [practicePackId, setPracticePackId] = useState<QuizPackId | "all_mixed">("all_mixed");
  const [practiceDifficulty, setPracticeDifficulty] = useState<QuizPackDifficulty | "mixed">("mixed");
  const [practiceBusy, setPracticeBusy] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const pollBusyRef = useRef(false);

  // Restore existing queue ticket or active match on arrival
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/arena/queue", { cache: "no-store" });
        if (cancelled || !res.ok) return;
        const data = (await res.json()) as {
          status?: string;
          matchId?: string;
          mode?: MatchmakingQueueMode;
          enqueuedAt?: string | null;
          telemetry?: QueueTelemetryPayload;
          modeCounts?: Partial<Record<MatchmakingQueueMode, number>>;
        };
        if (cancelled) return;
        if (data.modeCounts) setModeCounts(data.modeCounts);
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setModeCounts(data.telemetry.modeCounts);
        }
        if (data.status === "matched" && data.matchId) {
          setActiveMatchId(data.matchId);
          const isChaseMode =
            data.mode === "chase_2p" || data.mode === "chase_3p" || data.mode === "chase_4p";
          setActiveMatchLabel(
            isChaseMode || !data.mode
              ? "Active CHASE Match Ready"
              : "Active Arena Match Ready",
          );
          return;
        }
        if (
          data.status === "queued" &&
          (data.mode === "chase_2p" || data.mode === "chase_3p" || data.mode === "chase_4p")
        ) {
          setOtherQueueNotice(null);
          setQueueStatus("queued");
          setQueueMode(data.mode);
          setEnqueuedAt(data.enqueuedAt ?? new Date().toISOString());
          setQueueMessage(
            `Active in ${data.mode.replace("_", " ").toUpperCase()} queue — matching live players.`,
          );
        } else if (data.status === "queued" && data.mode) {
          setOtherQueueNotice(
            `You are currently queued for ${data.mode.replace("_", " ").toUpperCase()} on /arena. Joining a CHASE queue below will switch your active ticket.`,
          );
        }
      } catch {
        // Ignore transient initial status error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const pollQueueOnce = useCallback(async () => {
    if (!isAuthenticated || queueStatus !== "queued" || pollBusyRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    pollBusyRef.current = true;
    try {
      const res = await fetch("/api/arena/queue", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/auth?mode=login&next=/chase");
        return;
      }
      const data = (await res.json()) as {
        status?: string;
        matchId?: string;
        mode?: MatchmakingQueueMode;
        enqueuedAt?: string | null;
        telemetry?: QueueTelemetryPayload;
      };
      if (data.status === "matched" && data.matchId) {
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
      if (data.status === "idle") {
        setQueueStatus("idle");
        setQueueMode(null);
        setEnqueuedAt(null);
        setTelemetry(null);
        return;
      }
      if (data.status === "queued") {
        if (data.enqueuedAt) setEnqueuedAt(data.enqueuedAt);
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setModeCounts(data.telemetry.modeCounts);
        }
      }
    } catch {
      // Keep polling on transient drops
    } finally {
      pollBusyRef.current = false;
    }
  }, [isAuthenticated, queueStatus, router]);

  const { broadcastJoinPulse } = useMatchmakingPulse({
    enabled: isAuthenticated && queueStatus === "queued",
    onPulse: () => {
      void pollQueueOnce();
    },
  });

  useEffect(() => {
    if (queueStatus !== "queued" || !enqueuedAt) {
      setElapsedSeconds(0);
      return;
    }
    const startMs = Date.parse(enqueuedAt);
    if (!Number.isFinite(startMs)) return;
    const tick = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const t = window.setInterval(tick, 1000);
    return () => window.clearInterval(t);
  }, [queueStatus, enqueuedAt]);

  useEffect(() => {
    if (!isAuthenticated || queueStatus !== "queued") return;
    const timer = window.setInterval(() => {
      void pollQueueOnce();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, queueStatus, pollQueueOnce]);

  const handleJoinQueue = async (selection: ChaseQueueMode | "quick_chase") => {
    if (!isAuthenticated) {
      router.push("/auth?mode=login&next=/chase");
      return;
    }
    setQueueStatus("matching");
    if (selection !== "quick_chase") setQueueMode(selection);
    setQueueMessage(null);
    setActiveMatchId(null);
    try {
      const res = await fetch("/api/arena/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: selection, collectionId: "chase_core" }),
      });
      const data = (await res.json()) as {
        status?: string;
        matchId?: string;
        mode?: MatchmakingQueueMode;
        enqueuedAt?: string | null;
        telemetry?: QueueTelemetryPayload;
        error?: string;
      };
      if (res.status === 401) {
        router.push("/auth?mode=login&next=/chase");
        return;
      }
      if (data.status === "matched" && data.matchId) {
        broadcastJoinPulse(selection);
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
      if (!res.ok) {
        setQueueStatus("idle");
        setQueueMode(null);
        setQueueMessage(data.error || "Unable to join CHASE queue right now.");
        return;
      }
      const resolvedMode: ChaseQueueMode =
        data.mode === "chase_3p" || data.mode === "chase_4p" ? data.mode : "chase_2p";
      setQueueMode(resolvedMode);
      setEnqueuedAt(data.enqueuedAt ?? new Date().toISOString());
      if (data.telemetry) {
        setTelemetry(data.telemetry);
        setModeCounts(data.telemetry.modeCounts);
      }
      setQueueStatus("queued");
      broadcastJoinPulse(resolvedMode);
      setQueueMessage(
        `Queued for ${resolvedMode.replace("_", " ").toUpperCase()} — matching real players by Glicko-2 skill band.`,
      );
    } catch {
      setQueueStatus("idle");
      setQueueMode(null);
      setQueueMessage("Network error while joining CHASE queue.");
    }
  };

  const handleLeaveQueue = async () => {
    setQueueStatus("leaving");
    try {
      const res = await fetch("/api/arena/queue", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as {
        status?: string;
        matchId?: string;
      };
      if (data.status === "matched" && data.matchId) {
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
    } finally {
      setQueueStatus("idle");
      setQueueMode(null);
      setEnqueuedAt(null);
      setTelemetry(null);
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
      const res = await fetch("/api/chase/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          packId: practicePackId,
          difficulty: practiceDifficulty,
        }),
      });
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

  const requiredForActive =
    telemetry?.requiredPlayers ??
    (queueMode === "chase_4p" ? 4 : queueMode === "chase_3p" ? 3 : 2);
  const filledForActive = Math.min(
    requiredForActive,
    Math.max(1, telemetry?.playersInBucket ?? 1),
  );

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
              disabled={queueStatus !== "idle"}
              onClick={() => void handleJoinQueue("quick_chase")}
              className="trc-gold-btn inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" /> Quick Match CHASE
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isAuthenticated) {
                  router.push("/auth?mode=login&next=/chase");
                  return;
                }
                setChallengeOpen(true);
              }}
              className="trc-btn-primary inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
            >
              <Swords className="h-3.5 w-3.5" /> Challenge Friends
            </button>
            <Link
              href="/leaderboards?game=chase"
              className="trc-btn-quiet inline-flex min-h-10 items-center gap-1.5 px-3 text-xs"
            >
              <Trophy className="h-3.5 w-3.5 text-[var(--trc-flame)]" /> Chase Leaderboard
            </Link>
            <button
              type="button"
              disabled={practiceBusy}
              onClick={() => void handleSoloPractice()}
              className="trc-btn-quiet inline-flex min-h-10 items-center gap-1.5 px-3 text-xs disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
              {practiceBusy ? "Starting…" : "Unranked Solo Practice"}
            </button>
          </div>
        }
      />

      {activeMatchId ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold text-emerald-200">{activeMatchLabel}</p>
            <p className="text-xs text-zinc-300">
              Jump right back into your live room without losing a turn.
            </p>
          </div>
          <Link
            href={`/arena/${encodeURIComponent(activeMatchId)}`}
            className="trc-gold-btn inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-xs font-bold"
          >
            Resume Live Match
          </Link>
        </div>
      ) : null}

      {otherQueueNotice ? (
        <StatusBanner tone="warning" title="Active Arena Queue" message={otherQueueNotice} />
      ) : null}

      {queueStatus === "queued" || queueStatus === "leaving" ? (
        <div className="rounded-2xl border border-amber-400/45 bg-amber-500/10 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-65" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-400" />
              </span>
              <span className="text-sm font-extrabold text-amber-100">
                Matchmaking Radar · {queueMode?.replace("_", " ").toUpperCase()}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-0.5 font-semibold text-emerald-200">
                <Gauge className="h-3 w-3" />
                {describeSkillBand(elapsedSeconds, telemetry?.ratingSpread)}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-black/35 px-2.5 py-0.5 font-mono text-amber-100 tabular-nums">
                <Clock className="h-3 w-3" /> {formatElapsed(elapsedSeconds)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-amber-100/90">
              <span className="font-semibold">
                Chasers Ready: {filledForActive} / {requiredForActive}
              </span>
              <span className="text-[11px] text-amber-200/80">
                {telemetry?.estimatedWaitSeconds
                  ? `Est. ~${telemetry.estimatedWaitSeconds}s`
                  : "Auto-launching on full lobby"}
              </span>
            </div>
            <div
              className={`grid gap-1.5 ${
                requiredForActive === 2
                  ? "grid-cols-2"
                  : requiredForActive === 3
                    ? "grid-cols-3"
                    : "grid-cols-4"
              }`}
            >
              {Array.from({ length: requiredForActive }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-2 rounded-full ${
                    idx < filledForActive
                      ? "bg-amber-400"
                      : "bg-white/15 animate-pulse"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-amber-100/85">
              {queueMessage || "Matching live players…"}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setChallengeOpen(true)}
                className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 px-3 text-xs text-amber-200"
              >
                <Swords className="h-3.5 w-3.5" /> Invite Friend Link
              </button>
              <button
                type="button"
                disabled={queueStatus === "leaving"}
                onClick={() => void handleLeaveQueue()}
                className="trc-btn-quiet inline-flex min-h-9 items-center gap-1.5 border-rose-400/40 px-3 text-xs text-rose-300"
              >
                <RefreshCw className="h-3 w-3 animate-spin" /> Cancel Queue
              </button>
            </div>
          </div>
        </div>
      ) : queueMessage ? (
        <StatusBanner tone="info" message={queueMessage} />
      ) : null}

      {/* Ranked Multiplayer Queues */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--trc-ink)] flex items-center gap-2">
            <Swords className="h-4 w-4 text-[var(--trc-flame)]" /> Ranked Multiplayer Matchmaking
          </h2>
          <span className="text-[11px] text-[var(--trc-ink-muted)]">
            Glicko-2 Skill Pairing · Zero Bots
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {QUEUE_OPTIONS.map((opt) => {
            const isQueuedHere = queueStatus === "queued" && queueMode === opt.mode;
            const waiting = modeCounts[opt.mode] ?? 0;
            const oneAway = waiting > 0 && opt.requiredPlayers - waiting === 1;
            return (
              <div
                key={opt.mode}
                className={`trc-sheet trc-texture-studio rounded-2xl p-4 space-y-3 ${
                  isQueuedHere
                    ? "border-[var(--trc-flame)] ring-1 ring-[var(--trc-flame)]/35"
                    : oneAway
                      ? "border-emerald-400/50"
                      : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--trc-flame)]">
                    <Users className="h-3.5 w-3.5" /> {opt.players}
                  </span>
                  {waiting > 0 ? (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        oneAway
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                          : "bg-amber-400/15 text-amber-200 border border-amber-400/30"
                      }`}
                    >
                      {oneAway ? "1 slot left · Instant Pop!" : `${waiting} waiting`}
                    </span>
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-[var(--trc-mint)]" />
                  )}
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[var(--trc-ink)]">
                    {opt.title}
                  </h3>
                  <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">{opt.stages}</p>
                </div>
                <button
                  type="button"
                  disabled={queueStatus !== "idle"}
                  onClick={() => void handleJoinQueue(opt.mode)}
                  className="trc-btn-primary inline-flex min-h-11 w-full items-center justify-center rounded-xl text-xs font-bold disabled:opacity-50"
                >
                  {isQueuedHere
                    ? "Searching for Players…"
                    : oneAway
                      ? "Join & Launch Now"
                      : "Join Ranked Match"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Multi-Field Solo Practice Deck (559,500+ Question Packs) */}
      <section className="trc-sheet rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--trc-mint)] flex items-center gap-2">
              <Sparkles className="h-4 w-4" /> Solo Practice Question Pack Studio
            </h2>
            <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)]">
              Draw from {TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString("en-US")}+ verified questions across{" "}
              {QUIZ_PACK_CATALOG.length} fields against 3 smart CHASE bots (unranked).
            </p>
          </div>
          <Link
            href="/quizzes"
            className="trc-btn-quiet inline-flex min-h-9 items-center px-3 text-xs"
          >
            Open 18-Field Quiz Library
          </Link>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <select
              value={practicePackId}
              onChange={(e) => setPracticePackId(e.target.value as QuizPackId | "all_mixed")}
              aria-label="Practice question pack field"
              className="trc-field text-xs font-bold"
            >
              <option value="all_mixed">
                All 18 Fields — Mixed Mega Pack ({TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString("en-US")}+ Qs)
              </option>
              {QUIZ_PACK_CATALOG.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.title} ({pack.questionCount.toLocaleString("en-US")} Qs)
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              value={practiceDifficulty}
              onChange={(e) =>
                setPracticeDifficulty(e.target.value as QuizPackDifficulty | "mixed")
              }
              aria-label="Practice difficulty"
              className="trc-field text-xs font-bold"
            >
              <option value="mixed">Difficulty: Mixed</option>
              <option value="easy">Difficulty: Easy</option>
              <option value="medium">Difficulty: Medium</option>
              <option value="hard">Difficulty: Hard</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <button
              type="button"
              disabled={practiceBusy}
              onClick={() => void handleSoloPractice()}
              className="trc-btn-primary inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {practiceBusy ? "Launching..." : "Start Practice"}
            </button>
          </div>
        </div>
      </section>

      {/* Rules A-E Summary */}
      <section className="trc-sheet rounded-2xl p-4 sm:p-5 space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--trc-flame)] flex items-center gap-2">
          <Target className="h-4 w-4" /> Official CHASE Scoring Rules
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3">
            <p className="font-bold text-[var(--trc-mint)]">+2 · Accurate Answer</p>
            <p className="mt-1 text-[var(--trc-ink-muted)]">
              Hot-seat or chasers picking the official correct answer score +2. Matching
              a correct hot-seat answer never triggers capture.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/10 p-3">
            <p className="font-bold text-[var(--trc-flame)]">+6 / -2 · Capture</p>
            <p className="mt-1 text-[var(--trc-ink-muted)]">
              Hot-seat answers wrong and a chaser matches that exact wrong choice: +6 to
              every catching chaser, -2 once to the hot seat.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 p-3">
            <p className="font-bold text-[var(--trc-blue)]">+1 · Misdirection Bonus</p>
            <p className="mt-1 text-[var(--trc-ink-muted)]">
              Hot-seat answers wrong and 2+ chasers independently pick the same
              alternative wrong option: +1 misdirection bonus (even if also caught!).
            </p>
          </div>
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3">
            <p className="font-bold text-[var(--trc-ink)]">Fair Sudden Death</p>
            <p className="mt-1 text-[var(--trc-ink-muted)]">
              Every participant gets 7 hot-seat questions per stage. Ties at elimination or
              the final open symmetric sudden-death rounds.
            </p>
          </div>
        </div>
      </section>

      {/* Live & Recent Matches */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--trc-ink)] flex items-center gap-2">
          <Flame className="h-4 w-4 text-[var(--trc-flame)]" /> Live &amp; Recent Chase Matches
        </h2>
        {initialMatches.length === 0 ? (
          <div className="trc-sheet rounded-2xl p-5 text-xs text-[var(--trc-ink-muted)]">
            No public Chase matches active at this instant. Join any queue above or launch
            Unranked Solo Practice to warm up!
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {initialMatches.map((m) => (
              <Link
                key={m.matchId}
                href={`/arena/${encodeURIComponent(m.matchId)}`}
                className="trc-sheet flex items-center justify-between rounded-2xl p-3.5 hover:border-[var(--trc-flame)]/45 transition-colors"
              >
                <div>
                  <p className="text-xs font-bold text-[var(--trc-ink)]">
                    Chase · Stage {m.round}
                  </p>
                  <p className="text-[11px] uppercase tracking-wider text-[var(--trc-ink-muted)]">
                    {m.status}
                  </p>
                </div>
                <span className="rounded-lg bg-[var(--trc-flame)]/12 px-2.5 py-1 text-xs font-semibold text-[var(--trc-flame)]">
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
