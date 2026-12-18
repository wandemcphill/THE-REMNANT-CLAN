"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Clock,
  Dices,
  Film,
  Gauge,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wifi,
  Zap,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageChrome";
import { CreateChallengeModal } from "@/components/challenges/CreateChallengeModal";
import {
  EmptyState,
  LoadingSkeleton,
  StatusBanner,
} from "@/components/ui/StatePrimitives";
import type { ArenaMatchLifecycleStatus, ArenaMatchSummary } from "@/lib/arena/server-service";
import type { CompetitionGameType } from "@/lib/arena/events";
import type { MatchmakingQueueMode } from "@/lib/arena/matchmaking-leaderboards";
import type { QueueTelemetryPayload } from "@/lib/arena/queue-http";
import { useMatchmakingPulse } from "@/lib/arena/use-matchmaking-pulse";
import { isDropZoneComputer } from "@/lib/games/coin-pusher/rules";

interface ArenaLobbyClientProps {
  isAuthenticated: boolean;
  isStaff: boolean;
  username?: string | null;
}

const GAME_MODES: Array<{
  gameType: CompetitionGameType;
  title: string;
  tagline: string;
  format: string;
  lowDataReady: boolean;
  queueOpen: boolean;
}> = [
  {
    gameType: "chase",
    title: "CHASE",
    tagline: "Hot-seat & chaser strategy: predict opponent mistakes for +6 captures.",
    format: "2P / 3P / 4P · Staged Elimination",
    lowDataReady: true,
    queueOpen: true,
  },
  {
    gameType: "quiz_arena",
    title: "Naija Quiz Arena",
    tagline: "Fast-paced 1v1 and 3-player trivia across 13 Nigerian & TRC categories.",
    format: "1v1 / 3P · Server-timed",
    lowDataReady: true,
    queueOpen: true,
  },
  {
    gameType: "penalty_clash",
    title: "Penalty Clash",
    tagline: "3D penalty shootouts with hidden zone locks, sudden death, private rooms, career and tournaments.",
    format: "1v1 shootout · Hidden lock-in",
    lowDataReady: true,
    queueOpen: false,
  },
  {
    gameType: "dice_race",
    title: "Dice Race",
    tagline: "Server-seeded deterministic dice board race with safe zones and captures.",
    format: "2P–4P · Cryptographic RNG",
    lowDataReady: true,
    queueOpen: false,
  },
  {
    gameType: "drop_zone",
    title: "Drop Zone",
    tagline: "3D coin pusher: drop onto a shared bed, challenge friends, play the computer, or enter the Daily Open.",
    format: "1v1 / Solo / Daily Open",
    lowDataReady: true,
    queueOpen: false,
  },
  {
    gameType: "roll_and_drop",
    title: "Roll & Drop",
    tagline: "Hybrid dice-roll and tactical column placement showdown.",
    format: "1v1 · Server RNG",
    lowDataReady: true,
    queueOpen: false,
  },
  {
    gameType: "quiz_game_show",
    title: "Quiz Game Show",
    tagline: "Broadcast-ready multi-round stage show with host cues and sponsor breaks.",
    format: "Multi-player · Live Stage",
    lowDataReady: true,
    queueOpen: false,
  },
];

function formatGameLabel(gameType: CompetitionGameType): string {
  return GAME_MODES.find((g) => g.gameType === gameType)?.title ?? gameType.replace(/_/g, " ");
}

function statusChipClass(status: ArenaMatchLifecycleStatus): string {
  if (status === "live") {
    return "bg-rose-500/20 text-rose-200 border border-rose-400/40";
  }
  if (status === "completed") {
    return "bg-emerald-500/15 text-emerald-200 border border-emerald-400/30";
  }
  if (status === "cancelled") {
    return "bg-zinc-500/20 text-zinc-300 border border-zinc-500/30";
  }
  return "bg-white/10 text-zinc-300 border border-white/10";
}

function matchPrimaryCta(status: ArenaMatchLifecycleStatus): string {
  if (status === "live") return "Enter live room";
  if (status === "completed") return "View result";
  if (status === "cancelled") return "Open match";
  return "Open match";
}

function formatElapsedSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

type LobbyQueueSelection =
  | MatchmakingQueueMode
  | "quick_match"
  | "quick_chase"
  | "quick_quiz";

const MODE_LABELS: Record<MatchmakingQueueMode, string> = {
  duel_1v1: "Quiz Arena · 1v1 Duel",
  three_player: "Quiz Arena · 3-Player",
  chase_2p: "CHASE · 2P Duel",
  chase_3p: "CHASE · 3P Knockout",
  chase_4p: "CHASE · 4P Grand",
};

function describeDynamicSpread(elapsedSec: number, serverSpread?: number | "any"): string {
  if (serverSpread === "any" || elapsedSec >= 30) {
    return "Open Skill Match (Any Rating)";
  }
  const steps = Math.floor(Math.max(0, elapsedSec) / 5);
  const spread = Math.min(800, 150 + steps * 50);
  return `±${spread} Skill Rating`;
}

export function ArenaLobbyClient({
  isAuthenticated,
  isStaff,
  username,
}: ArenaLobbyClientProps) {
  const router = useRouter();
  const [matches, setMatches] = useState<ArenaMatchSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | ArenaMatchLifecycleStatus>("all");
  const [loading, setLoading] = useState(true);
  const [storageConfigured, setStorageConfigured] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [queueStatus, setQueueStatus] = useState<"idle" | "queued" | "matching" | "leaving">("idle");
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [queueMode, setQueueMode] = useState<MatchmakingQueueMode | null>(null);
  const [matchingSelection, setMatchingSelection] = useState<LobbyQueueSelection | null>(null);
  const [queueEnqueuedAt, setQueueEnqueuedAt] = useState<string | null>(null);
  const [queueElapsedSeconds, setQueueElapsedSeconds] = useState(0);
  const [telemetry, setTelemetry] = useState<QueueTelemetryPayload | null>(null);
  const [modeCounts, setModeCounts] = useState<Partial<Record<MatchmakingQueueMode, number>>>({});
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [staffSweepBusy, setStaffSweepBusy] = useState(false);
  const [staffStartBusyId, setStaffStartBusyId] = useState<string | null>(null);
  const [staffMessage, setStaffMessage] = useState<string | null>(null);
  const [playerNamesById, setPlayerNamesById] = useState<Record<string, string>>({});
  const [launchOpen, setLaunchOpen] = useState(false);
  const [launchGame, setLaunchGame] = useState<
    "penalty_clash" | "quiz_game_show" | "dice_race" | "drop_zone" | "roll_and_drop"
  >("penalty_clash");
  const [launchUsernames, setLaunchUsernames] = useState("");
  const [launchDelaySec, setLaunchDelaySec] = useState(0);
  const [launchBusy, setLaunchBusy] = useState(false);
  const pollInFlightRef = useRef(false);

  const loadMatches = useCallback(async (filter: "all" | ArenaMatchLifecycleStatus) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const qs = filter === "all" ? "?limit=30" : `?status=${encodeURIComponent(filter)}&limit=30`;
      const res = await fetch(`/api/arena/matches${qs}`, { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        storageConfigured?: boolean;
        matches?: ArenaMatchSummary[];
        error?: string;
      };
      if (res.status === 503 && data.storageConfigured === false) {
        setStorageConfigured(false);
        setMatches([]);
        return;
      }
      if (!res.ok) {
        setErrorMessage(data.error || "Unable to load Arena matches right now.");
        setMatches([]);
        return;
      }
      setStorageConfigured(data.storageConfigured !== false);
      setMatches(Array.isArray(data.matches) ? data.matches : []);
    } catch {
      setErrorMessage("Network error while contacting TRC Arena.");
      setMatches([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMatches(statusFilter);
  }, [statusFilter, loadMatches]);

  // Restore in-progress queue ticket or show a non-trapping resume banner for an active match.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/arena/queue", { cache: "no-store" });
        if (cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          matchId?: string;
          mode?: MatchmakingQueueMode;
          enqueuedAt?: string | null;
          storageConfigured?: boolean;
          telemetry?: QueueTelemetryPayload;
          modeCounts?: Partial<Record<MatchmakingQueueMode, number>>;
        };
        if (cancelled) return;
        if (res.status === 503 && data.storageConfigured === false) {
          setStorageConfigured(false);
          return;
        }
        if (!res.ok) return;
        if (data.modeCounts) {
          setModeCounts(data.modeCounts);
        }
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setModeCounts(data.telemetry.modeCounts);
        }
        if (data.status === "matched" && data.matchId) {
          setActiveMatchId(data.matchId);
          setQueueStatus("idle");
          setQueueMode(null);
          setQueueEnqueuedAt(null);
          return;
        }
        if (data.status === "queued") {
          const resolvedMode: MatchmakingQueueMode = data.mode ?? "duel_1v1";
          setActiveMatchId(null);
          setQueueStatus("queued");
          setQueueMode(resolvedMode);
          setQueueEnqueuedAt(data.enqueuedAt ?? new Date().toISOString());
          setQueueMessage(
            `Queued for ${MODE_LABELS[resolvedMode]} — matching real players by skill band.`
          );
        }
      } catch {
        // Next join/poll surfaces the error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const pollQueueOnce = useCallback(async () => {
    if (!isAuthenticated || queueStatus !== "queued" || pollInFlightRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    pollInFlightRef.current = true;
    try {
      const res = await fetch("/api/arena/queue", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/auth?mode=login&next=/arena");
        return;
      }
      const data = (await res.json()) as {
        status?: string;
        matchId?: string;
        mode?: MatchmakingQueueMode;
        enqueuedAt?: string | null;
        storageConfigured?: boolean;
        telemetry?: QueueTelemetryPayload;
        error?: string;
      };
      if (res.status === 503 && data.storageConfigured === false) {
        setStorageConfigured(false);
        setQueueStatus("idle");
        setQueueMode(null);
        setQueueEnqueuedAt(null);
        setQueueMessage(data.error || "Arena matchmaking storage is currently paused.");
        return;
      }
      if (!res.ok) {
        setQueueMessage(data.error || "Temporary issue checking queue status — retrying…");
        return;
      }
      if (data.status === "matched" && data.matchId) {
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
      if (data.status === "idle") {
        setQueueStatus("idle");
        setQueueMode(null);
        setQueueEnqueuedAt(null);
        setTelemetry(null);
        setQueueMessage("Your queue ticket expired or was cleared. Re-queue anytime.");
        return;
      }
      if (data.status === "queued") {
        if (data.enqueuedAt) setQueueEnqueuedAt(data.enqueuedAt);
        if (data.mode) setQueueMode(data.mode);
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setModeCounts(data.telemetry.modeCounts);
        }
      }
    } catch {
      // The next poll retries.
    } finally {
      pollInFlightRef.current = false;
    }
  }, [isAuthenticated, queueStatus, router]);

  const { broadcastJoinPulse } = useMatchmakingPulse({
    enabled: isAuthenticated && queueStatus === "queued",
    onPulse: () => {
      void pollQueueOnce();
    },
  });

  const joinQueue = useCallback(
    async (selection: LobbyQueueSelection) => {
      setQueueStatus("matching");
      setMatchingSelection(selection);
      setQueueMessage(null);
      setActiveMatchId(null);
      try {
        const res = await fetch("/api/arena/queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: selection }),
        });
        const data = (await res.json()) as {
          status?: string;
          matchId?: string;
          mode?: MatchmakingQueueMode;
          enqueuedAt?: string | null;
          storageConfigured?: boolean;
          telemetry?: QueueTelemetryPayload;
          error?: string;
        };
        if (res.status === 401) {
          router.push("/auth?mode=login&next=/arena");
          return;
        }
        if (res.status === 503 && data.storageConfigured === false) {
          setStorageConfigured(false);
        }
        if (data.status === "matched" && data.matchId) {
          broadcastJoinPulse(selection);
          router.push(`/arena/${encodeURIComponent(data.matchId)}`);
          return;
        }
        if (!res.ok) {
          setQueueStatus("idle");
          setQueueMode(null);
          setMatchingSelection(null);
          setQueueEnqueuedAt(null);
          setQueueMessage(data.error || "Matchmaking is unavailable right now.");
          return;
        }
        const resolvedMode: MatchmakingQueueMode =
          data.mode ??
          (selection === "quick_chase"
            ? "chase_2p"
            : selection === "quick_match" || selection === "quick_quiz"
              ? "duel_1v1"
              : selection);
        setQueueMode(resolvedMode);
        setMatchingSelection(null);
        setQueueStatus("queued");
        setQueueEnqueuedAt(data.enqueuedAt ?? new Date().toISOString());
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setModeCounts(data.telemetry.modeCounts);
        }
        broadcastJoinPulse(resolvedMode);
        setQueueMessage(
          `Queued for ${MODE_LABELS[resolvedMode]} — finding skill-matched players.`
        );
      } catch {
        setQueueStatus("idle");
        setQueueMode(null);
        setMatchingSelection(null);
        setQueueEnqueuedAt(null);
        setQueueMessage("Network error while joining the Arena queue.");
      }
    },
    [router, broadcastJoinPulse]
  );

  // Live elapsed wait clock while queued.
  useEffect(() => {
    if (queueStatus !== "queued" || !queueEnqueuedAt) {
      setQueueElapsedSeconds(0);
      return;
    }
    const startMs = Date.parse(queueEnqueuedAt);
    if (!Number.isFinite(startMs)) {
      setQueueElapsedSeconds(0);
      return;
    }
    const tick = () => {
      setQueueElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [queueStatus, queueEnqueuedAt]);

  // Poll queue while waiting (overlap-safe, visibility-aware, handles idle/401/errors).
  useEffect(() => {
    if (!isAuthenticated || queueStatus !== "queued") return;
    const timer = window.setInterval(() => {
      void pollQueueOnce();
    }, 2200);
    return () => {
      window.clearInterval(timer);
    };
  }, [isAuthenticated, queueStatus, pollQueueOnce]);

  const leaveQueue = useCallback(async () => {
    setQueueStatus("leaving");
    setQueueMessage(null);
    try {
      const res = await fetch("/api/arena/queue", { method: "DELETE" });
      const data = (await res.json()) as { status?: string; matchId?: string; error?: string };
      if (res.status === 401) {
        router.push("/auth?mode=login&next=/arena");
        return;
      }
      if (data.status === "matched" && data.matchId) {
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
      if (!res.ok) {
        setQueueStatus("queued");
        setQueueMessage(data.error || "Could not leave the queue right now.");
        return;
      }
      setQueueStatus("idle");
      setQueueMode(null);
      setQueueEnqueuedAt(null);
    } catch {
      setQueueStatus("queued");
      setQueueMessage("Network error while leaving the queue.");
    }
  }, [router]);

  const queueBusy =
    queueStatus === "matching" || queueStatus === "queued" || queueStatus === "leaving";

  const handleStaffSweep = useCallback(async () => {
    if (!isStaff || staffSweepBusy) return;
    setStaffSweepBusy(true);
    setStaffMessage(null);
    try {
      const res = await fetch("/api/arena/sweep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        prunedTickets?: number;
        matches?: {
          scanned: number;
          completedByTimeout: number;
          cancelled: number;
        };
        error?: string;
      };
      if (!res.ok) {
        setStaffMessage(data.error || "Arena sweep failed.");
        return;
      }
      const m = data.matches;
      setStaffMessage(
        `Sweep complete: pruned ${data.prunedTickets ?? 0} stale queue ticket(s), scanned ${m?.scanned ?? 0} stale match(es) (${m?.completedByTimeout ?? 0} completed, ${m?.cancelled ?? 0} cancelled).`
      );
      await loadMatches(statusFilter);
    } catch {
      setStaffMessage("Network error while running Arena sweep.");
    } finally {
      setStaffSweepBusy(false);
    }
  }, [isStaff, staffSweepBusy, loadMatches, statusFilter]);

  const handleStaffStartMatch = useCallback(
    async (matchId: string) => {
      if (!isStaff || staffStartBusyId) return;
      setStaffStartBusyId(matchId);
      setStaffMessage(null);
      try {
        const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/start`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) {
          setStaffMessage(data.error || "Could not start match.");
          return;
        }
        setStaffMessage(`Started match ${matchId.slice(0, 8)}….`);
        await loadMatches(statusFilter);
      } catch {
        setStaffMessage("Network error while starting match.");
      } finally {
        setStaffStartBusyId(null);
      }
    },
    [isStaff, staffStartBusyId, loadMatches, statusFilter]
  );

  // Batch-resolve participant & winner display names so lobby cards never display raw UUIDs
  useEffect(() => {
    const ids = Array.from(
      new Set(
        matches.flatMap((m) => [
          ...(m.participantIds ?? []),
          ...(m.winnerId ? [m.winnerId] : []),
        ]),
      ),
    ).filter((id) => Boolean(id) && !isDropZoneComputer(id) && !playerNamesById[id]);
    if (ids.length === 0) return;
    let cancelled = false;
    fetch(`/api/profiles/batch?ids=${encodeURIComponent(ids.slice(0, 40).join(","))}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : { profiles: [] }))
      .then((json: { profiles?: Array<{ id: string; username: string; display_name: string }> }) => {
        if (cancelled || !Array.isArray(json.profiles)) return;
        setPlayerNamesById((prev) => {
          const next = { ...prev };
          for (const p of json.profiles ?? []) {
            next[p.id] = p.display_name || `@${p.username}`;
          }
          return next;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [matches, playerNamesById]);

  // Lightweight 20s periodic lobby refresh so spectators discover newly started rooms
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadMatches(statusFilter);
      }
    }, 20_000);
    return () => window.clearInterval(id);
  }, [loadMatches, statusFilter]);

  const handleStaffLaunchMatch = useCallback(async () => {
    if (!isStaff || launchBusy) return;
    const usernames = launchUsernames
      .split(/[,\s]+/)
      .map((s) => s.replace(/^@+/, "").trim())
      .filter(Boolean);
    if (usernames.length < 2) {
      setStaffMessage("Enter at least 2 registered member usernames separated by commas.");
      return;
    }
    setLaunchBusy(true);
    setStaffMessage(null);
    try {
      const res = await fetch("/api/arena/matches/launch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameType: launchGame,
          usernames,
          broadcastDelaySec: launchDelaySec,
          status: "live",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        matchId?: string;
        error?: string;
      };
      if (!res.ok || !data.matchId) {
        setStaffMessage(data.error || "Could not launch Arena stage match.");
        return;
      }
      setStaffMessage(`Started ${launchGame.replace(/_/g, " ")} room!`);
      setLaunchOpen(false);
      setLaunchUsernames("");
      router.push(`/arena/${encodeURIComponent(data.matchId)}`);
    } catch {
      setStaffMessage("Network error while launching Arena stage.");
    } finally {
      setLaunchBusy(false);
    }
  }, [isStaff, launchBusy, launchGame, launchUsernames, launchDelaySec, router]);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="TRC Live Arena"
        title="Compete live. Watch fairly."
        description="Server-authoritative multiplayer with fair spectator delay and Low-Data mode. Box Games & voting live on /battles — this lobby is for Arena matchmaking only."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadMatches(statusFilter)}
              disabled={loading}
              className="trc-btn-quiet !border-white/20 !bg-white/5 !text-[#F4F6F8] hover:!bg-white/12 inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs disabled:opacity-70"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            {isStaff && storageConfigured ? (
              <button
                type="button"
                onClick={() => setLaunchOpen((o) => !o)}
                className="trc-btn-primary inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs"
              >
                <Dices className="h-3.5 w-3.5" />
                {launchOpen ? "Close launcher" : "Launch stage match"}
              </button>
            ) : null}
            {isStaff && storageConfigured ? (
              <button
                type="button"
                disabled={staffSweepBusy}
                onClick={() => void handleStaffSweep()}
                className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs disabled:opacity-50"
              >
                {staffSweepBusy ? "Sweeping…" : "Sweep stale"}
              </button>
            ) : null}
            {isStaff ? (
              <Link
                href="/admin/arena-preview"
                className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Rehearsal studio
              </Link>
            ) : null}
            <Link
              href="/chase"
              className="trc-gold-btn inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Play CHASE
            </Link>
            <Link
              href="/quizzes"
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs"
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
              LIVE quizzes
            </Link>
            <Link href="/battles" className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs">
              <Swords className="h-3.5 w-3.5 text-[var(--trc-flame)]" />
              Box Games
            </Link>
            <Link href="/games/scrabble" className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs">
              <Trophy className="h-3.5 w-3.5 text-[var(--trc-gold)]" />
              Scrabble
            </Link>
            <Link href="/games/checkers" className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs">
              <Trophy className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
              Checkers
            </Link>
          </div>
        }
      />

      {/* Queue / compete strip — primary Operate task */}
      <section
        className="trc-sheet trc-texture-studio rounded-2xl p-4 sm:p-5 space-y-4"
        aria-label="Arena matchmaking queue"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--trc-mint)]">
              Matchmaking
            </p>
            <h2 className="font-display text-base font-bold text-[var(--trc-ink)] sm:text-lg">
              Naija Quiz Arena queue
            </h2>
            <p className="text-xs text-[var(--trc-ink-muted)] leading-relaxed max-w-xl">
              Join 1v1 or 3-player. When a match is found you enter the live room automatically.
              Other game modes below are catalog-only until their queues open.
            </p>
          </div>
          {isAuthenticated && username ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--trc-mint)]/35 bg-emerald-500/12 px-3 py-1 text-[11px] font-semibold text-[var(--trc-mint)]">
              @{username}
            </span>
          ) : null}
        </div>

        {!isAuthenticated ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[var(--trc-ink-muted)]">Sign in to join the competitive queue.</p>
            <Link
              href="/auth?mode=login&next=/arena"
              className="trc-btn-primary inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs"
            >
              Sign in to compete
            </Link>
          </div>
        ) : activeMatchId ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--trc-mint)]">
                You have an active Arena match
              </p>
              <p className="text-xs text-[var(--trc-ink-muted)]">
                Finish or abandon your current match before entering a new queue.
              </p>
            </div>
            <Link
              href={`/arena/${encodeURIComponent(activeMatchId)}`}
              className="trc-btn-primary inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl px-4 text-xs"
            >
              Resume active match
            </Link>
          </div>
        ) : queueStatus === "queued" || queueStatus === "leaving" ? (
          <div className="space-y-3 rounded-2xl border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-400" />
                </span>
                <p className="text-sm font-semibold text-amber-100">
                  In queue
                  {queueMode ? ` · ${MODE_LABELS[queueMode]}` : ""}
                </p>
              </div>
              {queueEnqueuedAt ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-amber-100">
                  <Clock className="h-3 w-3" /> Waiting {formatElapsedSeconds(queueElapsedSeconds)}
                </span>
              ) : null}
            </div>
            {telemetry ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-amber-100/90">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Users className="h-3.5 w-3.5 text-amber-300" />
                    Players ready: {Math.min(telemetry.requiredPlayers, telemetry.playersInBucket)} / {telemetry.requiredPlayers}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Gauge className="h-3 w-3" />
                    {describeDynamicSpread(queueElapsedSeconds, telemetry.ratingSpread)} · ~{telemetry.estimatedWaitSeconds}s
                  </span>
                </div>
              </div>
            ) : null}
            {queueMessage ? <p className="text-xs text-amber-100/90">{queueMessage}</p> : null}
            <button
              type="button"
              disabled={queueStatus === "leaving"}
              onClick={() => void leaveQueue()}
              className="trc-btn-quiet inline-flex min-h-11 w-full items-center justify-center px-4 text-xs disabled:opacity-50 sm:w-auto"
            >
              {queueStatus === "leaving" ? "Leaving queue…" : "Leave queue"}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <button
                type="button"
                disabled={!storageConfigured || queueBusy}
                onClick={() => void joinQueue("quick_match")}
                className="trc-gold-btn inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold disabled:opacity-55"
              >
                <Zap className="h-3.5 w-3.5" />
                {queueStatus === "matching" && matchingSelection === "quick_match"
                  ? "Matching…"
                  : "Smart Quick Match"}
              </button>
              <button
                type="button"
                disabled={!storageConfigured || queueBusy}
                onClick={() => void joinQueue("duel_1v1")}
                className="trc-btn-quiet !border-white/20 !bg-white/5 !text-[#F4F6F8] hover:!bg-white/12 inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs disabled:opacity-55 disabled:cursor-not-allowed"
              >
                {queueStatus === "matching" && matchingSelection === "duel_1v1"
                  ? "Finding opponent…"
                  : "Queue 1v1"}
              </button>
              <button
                type="button"
                disabled={!storageConfigured || queueBusy}
                onClick={() => void joinQueue("three_player")}
                className="trc-btn-quiet !border-white/20 !bg-white/5 !text-[#F4F6F8] hover:!bg-white/12 inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs disabled:opacity-55 disabled:cursor-not-allowed"
              >
                {queueStatus === "matching" && matchingSelection === "three_player"
                  ? "Finding players…"
                  : "Queue 3-player"}
              </button>
              <button
                type="button"
                onClick={() => setChallengeOpen(true)}
                className="trc-btn-quiet !border-amber-400/35 !bg-amber-400/10 !text-amber-100 hover:!bg-amber-400/20 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
              >
                <Swords className="h-3.5 w-3.5" />
                Challenge Friends
              </button>
            </div>
            {!storageConfigured ? (
              <p className="text-xs text-zinc-400">
                Matchmaking queues are paused until tournament storage is enabled.
              </p>
            ) : null}
          </div>
        )}

        {queueMessage && queueStatus !== "queued" && queueStatus !== "leaving" ? (
          <StatusBanner tone="error" title="Queue issue" message={queueMessage} />
        ) : null}

        <div className="flex flex-wrap gap-2 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Server-authoritative
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1">
            <Wifi className="h-3.5 w-3.5 text-sky-400" />
            Full broadcast &amp; Low-Data
          </span>
        </div>
      </section>

      {isStaff && storageConfigured && launchOpen ? (
        <section className="trc-sheet rounded-2xl border border-amber-400/35 p-4 sm:p-5 space-y-3">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Staff Live Arena Launcher
            </p>
            <h2 className="font-display text-base font-bold text-white">
              Start any Arena stage match with real members
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs text-zinc-300 space-y-1">
              <span>Game Stage</span>
              <select
                value={launchGame}
                onChange={(e) => setLaunchGame(e.target.value as typeof launchGame)}
                className="trc-field"
              >
                <option value="penalty_clash">Penalty Clash (2P · 9-Zone)</option>
                <option value="quiz_game_show">Quiz Game Show (2–5P)</option>
                <option value="dice_race">Dice Race (2–4P)</option>
                <option value="drop_zone">Drop Zone (2P)</option>
                <option value="roll_and_drop">Roll &amp; Drop (2P Hybrid)</option>
              </select>
            </label>
            <label className="text-xs text-zinc-300 space-y-1">
              <span>Member Usernames (comma-separated)</span>
              <input
                type="text"
                value={launchUsernames}
                onChange={(e) => setLaunchUsernames(e.target.value)}
                placeholder="@adewale, @tunde"
                className="trc-field"
              />
            </label>
            <label className="text-xs text-zinc-300 space-y-1">
              <span>Fair Spectator Delay</span>
              <select
                value={launchDelaySec}
                onChange={(e) => setLaunchDelaySec(Number(e.target.value))}
                className="trc-field"
              >
                <option value={0}>0s (Instant)</option>
                <option value={15}>15s fair delay</option>
                <option value={30}>30s fair delay</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={launchBusy}
              onClick={() => void handleStaffLaunchMatch()}
              className="trc-gold-btn min-h-11 rounded-xl px-5 text-xs font-bold disabled:opacity-50"
            >
              {launchBusy ? "Creating room…" : "Launch Live Room"}
            </button>
          </div>
        </section>
      ) : null}

      {/* Live & Scheduled Matches */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white sm:text-xl">
            <Radio className="h-5 w-5 text-rose-400" />
            Active &amp; recent matches
          </h2>
          <div
            role="group"
            aria-label="Filter matches by status"
            className="flex max-w-full flex-wrap items-center gap-1.5 overflow-x-auto"
          >
            {(["all", "live", "scheduled", "completed", "cancelled"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`min-h-10 rounded-lg px-3 py-2 text-xs font-semibold capitalize transition ${
                  statusFilter === tab
                    ? "bg-[var(--trc-flame)] text-white shadow-sm"
                    : "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-strong)] hover:text-[var(--trc-ink)]"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {!storageConfigured ? (
          <StatusBanner
            tone="warning"
            title="Match storage not active yet"
            message="The Arena interface and spectator protections are online, but persistent match storage is gated until reviewed migrations are activated. Explore game modes below or check back when the next tournament opens."
          />
        ) : null}

        {staffMessage ? (
          <StatusBanner
            tone={staffMessage.startsWith("Sweep complete") || staffMessage.startsWith("Started") ? "success" : "error"}
            title="Arena operations"
            message={staffMessage}
          />
        ) : null}

        {errorMessage ? (
          <StatusBanner tone="error" title="Could not load matches" message={errorMessage} />
        ) : null}

        {loading ? (
          <div className="trc-sheet trc-texture-studio rounded-2xl p-6">
            <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--trc-ink-muted)]">
              <span className="h-2 w-2 rounded-full bg-[var(--trc-mint)] animate-pulse" />
              Syncing live stage rooms
            </div>
            <LoadingSkeleton rows={4} />
          </div>
        ) : matches.length === 0 && storageConfigured ? (
          <EmptyState
            eyebrow="Matches"
            title={
              statusFilter === "all"
                ? "No matches right now"
                : `No ${statusFilter} matches`
            }
            description={
              isAuthenticated
                ? "Use the matchmaking strip above to queue for Quiz Arena, or wait for a host to schedule a competition."
                : "Sign in to queue for Quiz Arena, or check back when a host schedules a match."
            }
            actionLabel={isAuthenticated ? undefined : "Sign in"}
            actionHref={isAuthenticated ? undefined : "/auth?mode=login&next=/arena"}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {matches.map((match) => (
              <li
                key={match.matchId}
                className="trc-sheet flex flex-col justify-between gap-4 rounded-2xl p-5 transition hover:border-[var(--trc-flame)]/50"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${statusChipClass(match.status)}`}
                    >
                      {match.status === "live" ? (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> Live
                        </>
                      ) : (
                        match.status
                      )}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                      Round {match.round} · Seq #{match.currentSeq}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[var(--trc-ink)]">
                    {formatGameLabel(match.gameType)}
                  </h3>
                  {match.participantIds && match.participantIds.length > 0 ? (
                    <p className="truncate text-xs font-medium text-zinc-200">
                      {match.participantIds
                        .map((pid) => (isDropZoneComputer(pid) ? "Computer" : playerNamesById[pid] || pid.slice(0, 8)))
                        .join(" vs ")}
                    </p>
                  ) : (
                    <p className="truncate font-mono text-[11px] text-[var(--trc-ink-muted)]" title={match.matchId}>
                      {match.matchId}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {match.status === "completed" ? (
                      <span className="rounded-full border border-[var(--trc-mint)]/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--trc-mint)]">
                        {match.winnerId
                          ? `Winner · ${isDropZoneComputer(match.winnerId) ? "Computer" : playerNamesById[match.winnerId] || `${match.winnerId.slice(0, 8)}…`}`
                          : "Result ready · open for scoreboard & replay"}
                      </span>
                    ) : null}
                    {match.broadcastDelayMs > 0 ? (
                      <span className="rounded-full bg-[var(--trc-surface-elevated)] px-2 py-0.5 text-[11px] text-[var(--trc-ink-muted)]">
                        {Math.round(match.broadcastDelayMs / 1000)}s fair delay
                      </span>
                    ) : null}
                    {match.prizeVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--trc-mint)]">
                        <ShieldCheck className="h-3 w-3" /> Prize verified
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-[var(--trc-border)] pt-3">
                  <Link
                    href={`/arena/${encodeURIComponent(match.matchId)}`}
                    className="trc-btn-primary flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-xs"
                  >
                    {matchPrimaryCta(match.status)}
                  </Link>
                  {isStaff && match.status === "scheduled" ? (
                    <button
                      type="button"
                      disabled={staffStartBusyId === match.matchId}
                      onClick={() => void handleStaffStartMatch(match.matchId)}
                      className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs disabled:opacity-50"
                    >
                      {staffStartBusyId === match.matchId ? "Starting…" : "Start"}
                    </button>
                  ) : null}
                  {match.status === "completed" ? (
                    <Link
                      href={`/arena/${encodeURIComponent(match.matchId)}?tab=replay`}
                      className="trc-btn-quiet inline-flex min-h-11 items-center gap-1 px-3 text-xs"
                    >
                      <Film className="h-3.5 w-3.5" /> Replay
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[var(--trc-ink)] sm:text-xl">
            <Dices className="h-5 w-5 text-[var(--trc-flame)]" />
            Arena game modes
          </h2>
          <p className="text-xs leading-relaxed text-[var(--trc-ink-muted)]">
            CHASE and Naija Quiz Arena run instant matchmaking queues; Penalty Clash supports
            direct friend challenges; and all live broadcast stages run in real time inside Arena rooms.
          </p>
        </div>
        <ul className="trc-sheet rounded-2xl p-2 sm:p-3 trc-hairline-list">
          {GAME_MODES.map((game) => (
            <li key={game.gameType} className="px-3 py-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[var(--trc-ink)]">{game.title}</h3>
                {game.lowDataReady ? (
                  <span className="rounded-full border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--trc-blue)]">
                    Low-Data
                  </span>
                ) : null}
              </div>
              <p className="text-xs leading-relaxed text-[var(--trc-ink-muted)]">{game.tagline}</p>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <span className="font-semibold text-[var(--trc-flame)]">{game.format}</span>
                <span className="font-semibold text-[var(--trc-ink-muted)]">
                  ·{" "}
                  {game.queueOpen
                    ? "Member queue & challenges live"
                    : game.gameType === "penalty_clash"
                      ? "Rooms, career & tournaments"
                      : game.gameType === "drop_zone"
                        ? "Rooms, computer & daily open"
                        : "Host-launched live broadcast stage ready"}
                </span>
                {game.gameType === "penalty_clash" ? (
                  <Link href="/penalty-clash" className="font-semibold text-[var(--trc-flame)] underline">
                    Open Penalty Clash
                  </Link>
                ) : game.gameType === "drop_zone" ? (
                  <Link href="/arena/drop-zone" className="font-semibold text-[var(--trc-flame)] underline">
                    Open Drop Zone
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="trc-sheet flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="max-w-2xl space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--trc-ink)]">
            <Trophy className="h-4 w-4 text-[var(--trc-flame)]" />
            Sponsor-backed prize pools
          </h3>
          <p className="text-xs leading-relaxed text-zinc-400">
            &ldquo;Prize verified&rdquo; appears only when sponsor or platform prize funding is
            reconciled in the TRC ledger. Member wallets never fund platform prizes.
          </p>
        </div>
        <Link
          href="/advertise"
          className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs"
        >
          Sponsor an Arena round
        </Link>
      </section>

      <CreateChallengeModal
        isOpen={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        defaultGameType="quiz_arena"
      />
    </div>
  );
}
