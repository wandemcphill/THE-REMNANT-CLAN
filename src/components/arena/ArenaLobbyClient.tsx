"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Dices,
  Film,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Wifi,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageChrome";
import {
  EmptyState,
  LoadingSkeleton,
  StatusBanner,
} from "@/components/ui/StatePrimitives";
import type { ArenaMatchLifecycleStatus, ArenaMatchSummary } from "@/lib/arena/server-service";
import type { CompetitionGameType } from "@/lib/arena/events";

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
    tagline: "Simultaneous shooter vs keeper zone locks with zero-spoiler reveal.",
    format: "1v1 · Hidden lock-in",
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
    tagline: "Precision column-drop strategy with live spectator projection.",
    format: "1v1 · Turn-based",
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
  const [queueStatus, setQueueStatus] = useState<"idle" | "queued" | "matching">("idle");
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [queueMode, setQueueMode] = useState<"duel_1v1" | "three_player" | null>(null);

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
      setStorageConfigured(true);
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

  // Restore in-progress queue ticket (or redirect into an already-matched room).
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/arena/queue", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          status?: string;
          matchId?: string;
          mode?: "duel_1v1" | "three_player";
        };
        if (cancelled) return;
        if (data.status === "matched" && data.matchId) {
          router.push(`/arena/${encodeURIComponent(data.matchId)}`);
          return;
        }
        if (data.status === "queued") {
          setQueueStatus("queued");
          setQueueMode(data.mode === "three_player" ? "three_player" : "duel_1v1");
          setQueueMessage(
            data.mode === "three_player"
              ? "Still queued for 3-player Quiz Arena — waiting for two more players."
              : "Still queued for 1v1 Quiz Arena — waiting for an opponent."
          );
        }
      } catch {
        // Next join/poll surfaces the error.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, router]);

  const joinQueue = useCallback(
    async (mode: "duel_1v1" | "three_player") => {
      setQueueStatus("matching");
      setQueueMode(mode);
      setQueueMessage(null);
      try {
        const res = await fetch("/api/arena/queue", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        });
        const data = (await res.json()) as {
          status?: string;
          matchId?: string;
          error?: string;
        };
        if (res.status === 401) {
          router.push("/auth?mode=login&next=/arena");
          return;
        }
        if (data.status === "matched" && data.matchId) {
          router.push(`/arena/${encodeURIComponent(data.matchId)}`);
          return;
        }
        if (!res.ok) {
          setQueueStatus("idle");
          setQueueMode(null);
          setQueueMessage(data.error || "Matchmaking is unavailable right now.");
          return;
        }
        setQueueStatus("queued");
        setQueueMessage(
          mode === "three_player"
            ? "Queued for 3-player Quiz Arena — waiting for two more players."
            : "Queued for 1v1 Quiz Arena — waiting for an opponent."
        );
      } catch {
        setQueueStatus("idle");
        setQueueMode(null);
        setQueueMessage("Network error while joining the Arena queue.");
      }
    },
    [router]
  );

  useEffect(() => {
    if (!isAuthenticated || queueStatus !== "queued") return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch("/api/arena/queue", { cache: "no-store" });
        const data = (await res.json()) as { status?: string; matchId?: string };
        if (data.status === "matched" && data.matchId) {
          router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        }
      } catch {
        // The next poll retries.
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, queueStatus, router]);

  const leaveQueue = useCallback(async () => {
    setQueueMessage(null);
    try {
      const res = await fetch("/api/arena/queue", { method: "DELETE" });
      const data = (await res.json()) as { status?: string; matchId?: string; error?: string };
      if (data.status === "matched" && data.matchId) {
        router.push(`/arena/${encodeURIComponent(data.matchId)}`);
        return;
      }
      setQueueStatus("idle");
      setQueueMode(null);
    } catch {
      setQueueMessage("Network error while leaving the queue.");
    }
  }, [router]);

  const queueBusy = queueStatus === "matching" || queueStatus === "queued";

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
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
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
              href="/quizzes"
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs"
            >
              <BookOpen className="h-3.5 w-3.5 text-amber-300" />
              LIVE quizzes
            </Link>
            <Link href="/battles" className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3.5 text-xs">
              <Swords className="h-3.5 w-3.5 text-amber-300" />
              Box Games
            </Link>
          </div>
        }
      />

      {/* Queue / compete strip — primary Operate task */}
      <section
        className="trc-card rounded-3xl border border-[var(--trc-border)] p-4 sm:p-5 space-y-4"
        aria-label="Arena matchmaking queue"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
              Matchmaking
            </p>
            <h2 className="font-display text-base font-bold text-white sm:text-lg">
              Naija Quiz Arena queue
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed max-w-xl">
              Join 1v1 or 3-player. When a match is found you enter the live room automatically.
              Other game modes below are catalog-only until their queues open.
            </p>
          </div>
          {isAuthenticated && username ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] text-emerald-200">
              @{username}
            </span>
          ) : null}
        </div>

        {!isAuthenticated ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-zinc-300">Sign in to join the competitive queue.</p>
            <Link
              href="/auth?mode=login&next=/arena"
              className="trc-gold-btn inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs"
            >
              Sign in to compete
            </Link>
          </div>
        ) : queueStatus === "queued" ? (
          <div className="space-y-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-400" />
              </span>
              <p className="text-sm font-semibold text-amber-100">
                In queue
                {queueMode === "three_player"
                  ? " · 3-player"
                  : queueMode === "duel_1v1"
                    ? " · 1v1"
                    : ""}
              </p>
            </div>
            {queueMessage ? <p className="text-xs text-amber-100/90">{queueMessage}</p> : null}
            <button
              type="button"
              onClick={() => void leaveQueue()}
              className="trc-btn-quiet inline-flex min-h-11 w-full items-center justify-center px-4 text-xs sm:w-auto"
            >
              Leave queue
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={queueBusy}
              onClick={() => void joinQueue("duel_1v1")}
              className="trc-gold-btn inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-xs disabled:opacity-50"
            >
              {queueStatus === "matching" && queueMode === "duel_1v1"
                ? "Finding opponent…"
                : "Queue 1v1"}
            </button>
            <button
              type="button"
              disabled={queueBusy}
              onClick={() => void joinQueue("three_player")}
              className="trc-btn-quiet inline-flex min-h-11 items-center justify-center px-4 text-xs disabled:opacity-50"
            >
              {queueStatus === "matching" && queueMode === "three_player"
                ? "Finding players…"
                : "Queue 3-player"}
            </button>
          </div>
        )}

        {queueMessage && queueStatus !== "queued" ? (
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
                    ? "bg-amber-400 text-zinc-950"
                    : "bg-white/5 text-zinc-300 hover:bg-white/10"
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

        {errorMessage ? (
          <StatusBanner tone="error" title="Could not load matches" message={errorMessage} />
        ) : null}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <LoadingSkeleton rows={4} />
            <LoadingSkeleton rows={4} className="hidden md:block" />
            <LoadingSkeleton rows={4} className="hidden lg:block" />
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
                className="trc-card flex flex-col justify-between gap-4 rounded-2xl border border-white/10 p-5 transition hover:border-amber-400/40"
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
                  <h3 className="text-base font-bold text-white">
                    {formatGameLabel(match.gameType)}
                  </h3>
                  <p className="truncate font-mono text-[11px] text-zinc-500" title={match.matchId}>
                    {match.matchId}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {match.status === "completed" ? (
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                        {match.winnerId
                          ? `Winner · ${match.winnerId.slice(0, 8)}…`
                          : "Result ready · open for scoreboard & replay"}
                      </span>
                    ) : null}
                    {match.broadcastDelayMs > 0 ? (
                      <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300">
                        {Math.round(match.broadcastDelayMs / 1000)}s fair delay
                      </span>
                    ) : null}
                    {match.prizeVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                        <ShieldCheck className="h-3 w-3" /> Prize verified
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-white/10 pt-3">
                  <Link
                    href={`/arena/${encodeURIComponent(match.matchId)}`}
                    className="trc-gold-btn flex min-h-11 flex-1 items-center justify-center rounded-xl px-3 text-xs"
                  >
                    {matchPrimaryCta(match.status)}
                  </Link>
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
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white sm:text-xl">
            <Dices className="h-5 w-5 text-amber-400" />
            Arena game modes
          </h2>
          <p className="text-xs leading-relaxed text-zinc-400">
            Member queue opens Naija Quiz Arena. Other modes stay catalog-only until their
            competitive queues open.
          </p>
        </div>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {GAME_MODES.map((game) => (
            <li key={game.gameType} className="trc-list-row rounded-2xl border border-white/10 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{game.title}</h3>
                {game.lowDataReady ? (
                  <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                    Low-Data
                  </span>
                ) : null}
              </div>
              <p className="text-xs leading-relaxed text-zinc-300">{game.tagline}</p>
              <p className="text-[11px] font-medium text-amber-300/90">{game.format}</p>
              <p className="text-[11px] font-semibold text-zinc-400">
                {game.queueOpen ? "In the member queue" : "Not in the member queue"}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="trc-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 p-5">
        <div className="max-w-2xl space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Trophy className="h-4 w-4 text-amber-400" />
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
    </div>
  );
}
