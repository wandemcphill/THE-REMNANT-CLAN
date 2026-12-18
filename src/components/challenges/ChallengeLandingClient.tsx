"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Flag,
  Lock,
  LogIn,
  Play,
  ShieldAlert,
  Swords,
  UserPlus,
  Users,
} from "lucide-react";
import {
  buildChallengeAuthUrl,
  CHALLENGE_GAME_CONFIG,
} from "@/lib/challenges/challenge-service";
import { DEFAULT_GIFTER_TIER_RULES } from "@/lib/progression/gifter-tier";

export interface ChallengePreviewData {
  found: boolean;
  id?: string;
  token: string;
  game_type?: string;
  mode?: string;
  challenge_type?: "direct" | "open";
  daring_message?: string;
  max_players?: number;
  joined_count?: number;
  entry_fee_trc?: number;
  status: string;
  arena_match_id?: string | null;
  expires_at?: string;
  created_at?: string;
  challenger?: {
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    player_level: number;
    gifter_tier: number;
    is_verified: boolean;
  };
  participants?: Array<{
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    player_level: number;
  }>;
  viewer_joined?: boolean;
  viewer_blocked?: boolean;
  is_target_eligible?: boolean;
}

export function ChallengeLandingClient({
  challenge,
  isAuthenticated,
  currentUsername,
}: {
  challenge: ChallengePreviewData | null;
  isAuthenticated: boolean;
  currentUsername: string | null;
}) {
  const router = useRouter();
  const [confirmFee, setConfirmFee] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reported, setReported] = useState(false);
  const [localStatus, setLocalStatus] = useState(challenge?.status ?? "");

  if (!challenge || !challenge.found) {
    return (
      <div className="trc-sheet trc-texture-studio mx-auto max-w-xl rounded-2xl p-6 text-center text-[var(--trc-ink)]">
        <AlertTriangle className="mx-auto h-10 w-10 text-[var(--trc-flame)]" />
        <h1 className="mt-3 text-xl font-bold">Challenge Link Not Found</h1>
        <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">
          This challenge link may have been mistyped or removed.
        </p>
        <Link
          href="/chase"
          className="trc-btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold"
        >
          Explore CHASE Lobby
        </Link>
      </div>
    );
  }

  if (challenge.status === "deleted_challenger") {
    return (
      <div className="trc-sheet trc-texture-studio mx-auto max-w-xl rounded-2xl p-6 text-center text-[var(--trc-ink)]">
        <ShieldAlert className="mx-auto h-10 w-10 text-[var(--trc-ink-muted)]" />
        <h1 className="mt-3 text-xl font-bold">Challenger Unavailable</h1>
        <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">
          The player who created this challenge is no longer active on TRC.
        </p>
        <Link
          href="/chase"
          className="trc-btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold"
        >
          Go to CHASE Arena
        </Link>
      </div>
    );
  }

  const gameCfg = CHALLENGE_GAME_CONFIG[challenge.game_type ?? "chase"];
  const modeCfg = gameCfg?.modes.find((m) => m.id === challenge.mode);
  const gameLabel = gameCfg?.label ?? challenge.game_type ?? "TRC Arena";
  const modeLabel = modeCfg?.label ?? challenge.mode ?? "Match";
  const challenger = challenge.challenger;
  const gifterRule =
    DEFAULT_GIFTER_TIER_RULES[challenger?.gifter_tier ?? 0] ??
    DEFAULT_GIFTER_TIER_RULES[0];
  const entryFee = Number(challenge.entry_fee_trc ?? 0);
  const effectiveStatus = localStatus || challenge.status;
  const isCreator =
    Boolean(currentUsername) &&
    currentUsername?.toLowerCase() === challenger?.username?.toLowerCase();
  const maxPlayers = challenge.max_players ?? 2;
  const joinedCount = challenge.joined_count ?? 0;
  const isFull = joinedCount >= maxPlayers;
  const isTerminal =
    effectiveStatus === "expired" ||
    effectiveStatus === "cancelled" ||
    effectiveStatus === "completed";

  async function handleAccept() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/challenges/${encodeURIComponent(challenge!.token)}/accept`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmedEntryFee: entryFee <= 0 || confirmFee }),
        },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error ?? "Unable to accept challenge");
        return;
      }
      if (json.redirectTo) {
        router.push(json.redirectTo);
      } else if (json.matchId) {
        router.push(`/arena/${json.matchId}`);
      } else {
        router.refresh();
      }
    } catch {
      setError("Network error while joining challenge");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/challenges/${encodeURIComponent(challenge!.token)}/cancel`,
        { method: "POST" },
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error ?? "Could not cancel challenge");
        return;
      }
      setLocalStatus("cancelled");
      router.refresh();
    } catch {
      setError("Network error while cancelling challenge");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (reportReason.trim().length < 3) return;
    setError(null);
    try {
      const res = await fetch(
        `/api/challenges/${encodeURIComponent(challenge!.token)}/report`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: reportReason.trim() }),
        },
      );
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(json?.error ?? "Could not submit challenge report.");
        return;
      }
      setReported(true);
      setShowReport(false);
    } catch {
      setError("Network error while submitting challenge report.");
    }
  }

  // Auto-poll waiting challenge lobby so creator redirects as soon as opponent accepts
  useEffect(() => {
    if (!challenge || !challenge.viewer_joined || challenge.arena_match_id) return;
    if (effectiveStatus !== "open") return;

    let cancelled = false;
    const poll = async () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const res = await fetch(`/api/challenges/${encodeURIComponent(challenge.token)}`, {
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json().catch(() => null)) as {
          challenge?: { status?: string; arena_match_id?: string | null };
        } | null;
        const nextMatchId = json?.challenge?.arena_match_id;
        if (nextMatchId) {
          router.push(`/arena/${encodeURIComponent(nextMatchId)}`);
          return;
        }
        if (json?.challenge?.status && json.challenge.status !== effectiveStatus) {
          setLocalStatus(json.challenge.status);
          router.refresh();
        }
      } catch {
        // Keep polling on transient drops
      }
    };

    const timer = window.setInterval(() => void poll(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [challenge, effectiveStatus, router]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="trc-sheet trc-texture-studio overflow-hidden rounded-2xl border-[var(--trc-flame)]/35 p-6 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--trc-border)] pb-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--trc-flame)]/35 bg-[var(--trc-flame)]/12 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--trc-flame)]">
            <Swords className="h-3.5 w-3.5" />
            {gameLabel} · {modeLabel}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-surface-elevated)] px-2.5 py-1 font-semibold text-[var(--trc-ink)]">
              <Users className="h-3.5 w-3.5 text-[var(--trc-flame)]" />
              {joinedCount} / {maxPlayers} Ready
            </span>
            <span
              className={`rounded-full px-2.5 py-1 font-semibold uppercase ${
                effectiveStatus === "open"
                  ? "bg-emerald-500/15 text-[var(--trc-mint)]"
                  : effectiveStatus === "started"
                    ? "bg-[var(--trc-flame)]/15 text-[var(--trc-flame)]"
                    : "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
              }`}
            >
              {effectiveStatus}
            </span>
          </div>
        </div>

        {/* Challenger identity */}
        {challenger && (
          <div className="mt-5 flex items-center gap-4">
            <Link
              href={`/profile/${encodeURIComponent(challenger.username)}`}
              className="h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-[var(--trc-flame)]/60 bg-[var(--trc-surface-elevated)]"
            >
              {challenger.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={challenger.avatar_url}
                  alt={challenger.display_name || challenger.username}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xl font-bold text-[var(--trc-flame)]">
                  {challenger.username.slice(0, 2).toUpperCase()}
                </div>
              )}
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/profile/${encodeURIComponent(challenger.username)}`}
                  className="truncate text-lg font-bold text-[var(--trc-ink)] hover:text-[var(--trc-flame)]"
                >
                  {challenger.display_name || `@${challenger.username}`}
                </Link>
                {challenger.is_verified && (
                  <CheckCircle2 className="h-4 w-4 text-[var(--trc-mint)]" aria-label="Verified player" />
                )}
              </div>
              <p className="text-xs text-[var(--trc-ink-muted)]">@{challenger.username}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-md bg-[var(--trc-surface-elevated)] px-2 py-0.5 font-semibold text-[var(--trc-flame)]">
                  Level {challenger.player_level ?? 0}
                </span>
                {(challenger.gifter_tier ?? 0) > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--trc-flame)]/12 px-2 py-0.5 font-semibold text-[var(--trc-flame)]">
                    <Award className="h-3 w-3" /> {gifterRule.badgeName}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Daring invitation message */}
        <blockquote className="mt-5 rounded-xl border-l-2 border-[var(--trc-flame)] bg-[var(--trc-surface-elevated)] p-4 text-base font-medium italic text-[var(--trc-ink)]">
          &ldquo;{challenge.daring_message}&rdquo;
        </blockquote>

        {/* Entry terms */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-4 py-3 text-xs text-[var(--trc-ink-muted)]">
          <span>
            Mode:{" "}
            <strong className="text-[var(--trc-ink)]">
              {challenge.challenge_type === "direct"
                ? "Direct 1-on-1 Invitation"
                : "Open Community Challenge"}
            </strong>
          </span>
          <span>
            Entry:{" "}
            <strong className="text-[var(--trc-mint)]">
              {entryFee > 0 ? `${entryFee} TRC` : "Free Competitive Match"}
            </strong>
          </span>
        </div>

        {/* Participants roster */}
        {challenge.participants && challenge.participants.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--trc-ink-muted)]">
              Joined Seat Lineup
            </p>
            <div className="flex flex-wrap gap-2">
              {challenge.participants.map((p) => (
                <Link
                  key={p.username}
                  href={`/profile/${encodeURIComponent(p.username)}`}
                  className="inline-flex items-center gap-2 rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-1 text-xs text-[var(--trc-ink)] hover:border-[var(--trc-flame)]/50"
                >
                  <span className="font-semibold">@{p.username}</span>
                  <span className="text-[10px] text-[var(--trc-flame)]">L{p.player_level ?? 0}</span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Safety / terminal / eligibility warnings */}
        {challenge.viewer_blocked ? (
          <div className="mt-5 rounded-xl border border-red-500/30 bg-red-950/30 p-4 text-xs text-red-200">
            <Lock className="mb-1 h-4 w-4 text-red-400" />
            Participation unavailable because a safety block applies to this match.
          </div>
        ) : challenge.viewer_joined && challenge.arena_match_id ? (
          <div className="mt-5">
            <Link
              href={`/arena/${challenge.arena_match_id}`}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--trc-mint)] px-5 py-3 text-sm font-bold text-zinc-950 hover:opacity-90"
            >
              <Play className="h-4 w-4" /> Enter Live Match Room
            </Link>
          </div>
        ) : challenge.viewer_joined ? (
          <div className="mt-5 space-y-3 rounded-xl border border-[var(--trc-mint)]/30 bg-emerald-500/10 p-4">
            <p className="text-sm font-semibold text-[var(--trc-mint)]">
              You have locked your seat ({joinedCount}/{maxPlayers}). Waiting for{" "}
              {Math.max(1, maxPlayers - joinedCount)} more opponent(s) to join!
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied Link" : "Copy Invite Link"}
              </button>
              {isCreator && effectiveStatus === "open" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCancel}
                  className="trc-btn-quiet px-4 py-2 text-xs font-semibold"
                >
                  Cancel Challenge
                </button>
              )}
            </div>
          </div>
        ) : isTerminal ? (
          <div className="mt-5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 text-center text-sm text-[var(--trc-ink-muted)]">
            This invitation is <strong className="text-[var(--trc-ink)]">{effectiveStatus}</strong> and no longer accepting new players.
            <div className="mt-3">
              <Link
                href={
                  challenge.game_type === "drop_zone"
                    ? "/arena/drop-zone"
                    : challenge.game_type === "penalty_clash"
                      ? "/penalty-clash"
                      : challenge.game_type === "quiz_arena"
                        ? "/arena"
                        : "/chase"
                }
                className="trc-btn-primary inline-flex rounded-xl px-4 py-2 text-xs font-bold"
              >
                {challenge.game_type === "drop_zone"
                  ? "Open Drop Zone"
                  : challenge.game_type === "penalty_clash"
                    ? "Open Penalty Clash"
                    : challenge.game_type === "quiz_arena"
                      ? "Open Quiz Arena"
                      : "Play CHASE Now"}
              </Link>
            </div>
          </div>
        ) : !isAuthenticated ? (
          <div className="mt-6 space-y-3 rounded-2xl border border-[var(--trc-flame)]/30 bg-[var(--trc-flame)]/8 p-4">
            <p className="text-xs font-medium text-[var(--trc-ink)]">
              Sign in or register with just your TRC username &amp; password — we&apos;ll bring you straight back to this exact match.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Link
                href={buildChallengeAuthUrl(challenge.token, "register")}
                className="trc-btn-primary flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"
              >
                <UserPlus className="h-4 w-4" /> Register &amp; Accept
              </Link>
              <Link
                href={buildChallengeAuthUrl(challenge.token, "login")}
                className="trc-btn-quiet flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"
              >
                <LogIn className="h-4 w-4" /> Log In &amp; Accept
              </Link>
            </div>
          </div>
        ) : challenge.challenge_type === "direct" && challenge.is_target_eligible === false ? (
          <div className="mt-5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 text-xs text-[var(--trc-ink-muted)]">
            This direct challenge was sent specifically to another TRC player.
          </div>
        ) : isFull || effectiveStatus !== "open" ? (
          <div className="mt-5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 text-xs text-[var(--trc-ink-muted)]">
            All {maxPlayers} seats for this match have already been claimed.
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {entryFee > 0 && (
              <label className="flex items-center gap-2 text-xs text-[var(--trc-flame)]">
                <input
                  type="checkbox"
                  checked={confirmFee}
                  onChange={(e) => setConfirmFee(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]"
                />
                I confirm joining with the displayed entry fee ({entryFee} TRC).
              </label>
            )}
            <button
              type="button"
              disabled={busy || (entryFee > 0 && !confirmFee)}
              onClick={handleAccept}
              className="trc-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold shadow-lg disabled:opacity-50"
            >
              <Swords className="h-4 w-4" />
              {busy ? "Joining Match..." : "Accept Challenge & Join Seat"}
            </button>
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-300">
            {error}
          </p>
        )}

        <div className="mt-5 flex items-center justify-between border-t border-[var(--trc-border)] pt-3 text-xs text-[var(--trc-ink-muted)]">
          <span>
            {reported ? "Challenge report received" : "Safe TRC server-authoritative lobby"}
          </span>
          {isAuthenticated && !isCreator && !reported && (
            <button
              type="button"
              onClick={() => setShowReport((v) => !v)}
              className="inline-flex items-center gap-1 text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)] cursor-pointer"
            >
              <Flag className="h-3 w-3" /> Report
            </button>
          )}
        </div>

        {showReport && (
          <form onSubmit={submitReport} className="mt-3 flex gap-2">
            <input
              type="text"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Briefly describe the issue..."
              className="trc-field flex-1 text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/30"
            >
              Submit Report
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
