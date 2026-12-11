"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Dices,
  Film,
  Gamepad2,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Wifi,
} from "lucide-react";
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

  const joinQueue = useCallback(async (mode: "duel_1v1" | "three_player") => {
    setQueueStatus("matching");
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
        setQueueMessage(data.error || "Matchmaking is unavailable right now.");
        return;
      }
      setQueueStatus("queued");
      setQueueMessage(
        mode === "three_player"
          ? "Waiting for two more players."
          : "Waiting for an opponent."
      );
    } catch {
      setQueueStatus("idle");
      setQueueMessage("Network error while joining the Arena queue.");
    }
  }, [router]);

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
    } catch {
      setQueueMessage("Network error while leaving the queue.");
    }
  }, [router]);

  return (
    <div className="space-y-8">
      {/* Hero Header */}
      <section className="trc-card rounded-3xl p-6 sm:p-8 border border-amber-400/20 bg-gradient-to-br from-zinc-950 via-zinc-900 to-amber-950/20">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-200">
              <Swords className="h-3.5 w-3.5" /> TRC Live Arena
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
              Compete Live. Watch Fairly. Win Verified Prizes.
            </h1>
            <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
              Server-authoritative multiplayer games with cryptographic RNG, fair spectator
              broadcast delay, and Low-Data mode built for every TRC member.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadMatches(statusFilter)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-100 hover:bg-white/10 transition disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh Lobby
            </button>
            {isStaff && (
              <Link
                href="/admin/arena-preview"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-400/25 transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Staff Rehearsal Studio
              </Link>
            )}
            {!isAuthenticated && (
              <Link
                href="/auth?mode=login&next=/arena"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition"
              >
                Sign In to Compete
              </Link>
            )}
            {isAuthenticated && queueStatus !== "queued" && (
              <>
                <button
                  type="button"
                  disabled={queueStatus === "matching"}
                  onClick={() => void joinQueue("duel_1v1")}
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  Quiz Arena 1v1
                </button>
                <button
                  type="button"
                  disabled={queueStatus === "matching"}
                  onClick={() => void joinQueue("three_player")}
                  className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/20 disabled:opacity-50"
                >
                  Quiz Arena 3-player
                </button>
              </>
            )}
            {isAuthenticated && queueStatus === "queued" && (
              <button
                type="button"
                onClick={() => void leaveQueue()}
                className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-zinc-100"
              >
                Leave queue
              </button>
            )}
          </div>
        </div>
        {queueMessage && (
          <p className="mt-3 text-xs text-amber-100">{queueMessage}</p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Server-Authoritative State
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1">
            <Wifi className="h-3.5 w-3.5 text-sky-400" />
            Full Broadcast &amp; &lt;5 KB Low-Data Mode
          </span>
          {isAuthenticated && username && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 px-3 py-1 text-emerald-200">
              Signed in as @{username}
            </span>
          )}
        </div>
      </section>

      {/* Live & Scheduled Matches */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Radio className="h-5 w-5 text-rose-400" />
            Active &amp; Recent Matches
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["all", "live", "scheduled", "completed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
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

        {!storageConfigured && (
          <div className="trc-card rounded-2xl p-5 border border-amber-400/30 bg-amber-500/10 text-amber-100 space-y-2">
            <p className="text-sm font-semibold">
              Live Arena match persistence is staged for database activation.
            </p>
            <p className="text-xs text-amber-200/80 leading-relaxed">
              The member Arena interface, Realtime sync, and spectator protections are online, while
              persistent match storage remains safely gated until the reviewed Arena migrations are
              activated on the TRC database. Explore the game modes below or check back when the
              next live tournament opens.
            </p>
          </div>
        )}

        {errorMessage && (
          <div className="trc-card rounded-2xl p-4 border border-rose-400/30 bg-rose-500/10 text-sm text-rose-200">
            {errorMessage}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="trc-card rounded-2xl p-5 h-36 animate-pulse bg-white/5"
              />
            ))}
          </div>
        ) : matches.length === 0 && storageConfigured ? (
          <div className="trc-card rounded-2xl p-8 text-center space-y-2">
            <Gamepad2 className="h-8 w-8 text-zinc-500 mx-auto" />
            <p className="text-sm font-semibold text-zinc-200">
              No {statusFilter === "all" ? "" : `${statusFilter} `}matches right now
            </p>
            <p className="text-xs text-zinc-400">
              When hosts schedule or start a live Arena competition, it will appear here
              automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {matches.map((match) => (
              <div
                key={match.matchId}
                className="trc-card rounded-2xl p-5 flex flex-col justify-between gap-4 border border-white/10 hover:border-amber-400/40 transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                        match.status === "live"
                          ? "bg-rose-500/20 text-rose-200 border border-rose-400/40"
                          : match.status === "completed"
                            ? "bg-emerald-500/15 text-emerald-200 border border-emerald-400/30"
                            : "bg-white/10 text-zinc-300"
                      }`}
                    >
                      {match.status}
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      Round {match.round} · Seq #{match.currentSeq}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white">
                    {formatGameLabel(match.gameType)}
                  </h3>
                  <p className="font-mono text-[11px] text-zinc-400 truncate">
                    Match ID: {match.matchId}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {match.broadcastDelayMs > 0 && (
                      <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300">
                        {Math.round(match.broadcastDelayMs / 1000)}s fair delay
                      </span>
                    )}
                    {match.prizeVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                        <ShieldCheck className="h-3 w-3" /> Prize Verified
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                  <Link
                    href={`/arena/${encodeURIComponent(match.matchId)}`}
                    className="flex-1 text-center rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition"
                  >
                    {match.status === "live" ? "Enter Live Room" : "Open Match"}
                  </Link>
                  {match.status === "completed" && (
                    <Link
                      href={`/arena/${encodeURIComponent(match.matchId)}?tab=replay`}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 transition"
                    >
                      <Film className="h-3.5 w-3.5" /> Replay
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* TRC Arena Game Modes Catalog */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Dices className="h-5 w-5 text-amber-400" />
            TRC Arena Game Modes
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed">
            The member queue starts Naija Quiz Arena. The other modes are not open as
            competitive queues.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {GAME_MODES.map((game) => (
            <div
              key={game.gameType}
              className="trc-card rounded-2xl p-5 space-y-2.5 border border-white/10"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{game.title}</h3>
                {game.lowDataReady && (
                  <span className="rounded-full bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                    Low-Data Ready
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{game.tagline}</p>
              <p className="text-[11px] font-medium text-amber-300/90">{game.format}</p>
              <p className="text-[11px] font-semibold text-zinc-400">
                {game.queueOpen ? "In the member queue" : "Not in the member queue"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Verified Sponsor & Prize Funding Notice */}
      <section className="trc-card rounded-2xl p-5 border border-white/10 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            Sponsor-Backed &amp; Reconciled Prize Pools
          </h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            TRC Arena only displays a &ldquo;Prize Verified&rdquo; badge when sponsor or platform
            prize funding has been reconciled in the TRC ledger. Member wallet balances are never
            used to fund platform prizes.
          </p>
        </div>
        <Link
          href="/advertise"
          className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/20 transition"
        >
          Sponsor an Arena Round
        </Link>
      </section>
    </div>
  );
}
