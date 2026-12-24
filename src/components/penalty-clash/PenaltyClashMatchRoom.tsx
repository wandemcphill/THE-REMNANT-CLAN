"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Flag, RefreshCw, Trophy } from "lucide-react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { SHOT_TECHNIQUE_META, type PenaltyZone, type ShotTechnique } from "@/games/trc-penalty-clash/types";
import { useArenaRealtime } from "@/lib/arena/use-arena-realtime";
import type { ProjectedShootoutView } from "@/lib/penalty-clash/projection";
import { SHOT_TECHNIQUE_IDS } from "@/lib/penalty-clash/shootout";
import { buildVisualData, nextUnplayed, revealDurationMs, revealForAttempt } from "@/lib/penalty-clash/visual-adapter";
import { pcApi } from "./api";
import { PenaltyClashVisualLazy } from "./PenaltyClashVisualLazy";
import { usePcDisplayPrefs } from "./use-display-prefs";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

interface SnapshotResponse {
  snapshot?: {
    status: "scheduled" | "live" | "completed" | "cancelled";
    penaltyShootout?: ProjectedShootoutView;
  };
  error?: string;
}

interface MatchMeta {
  mode: string;
  links: { roomId?: string; tournamentId?: string; fixtureId?: string; careerSessionId?: string };
  drill: { role: string; targetAttempts: number | null } | null;
}

export function PenaltyClashMatchRoom({ matchId, viewerUserId }: { matchId: string; viewerUserId?: string }) {
  const [view, setView] = useState<ProjectedShootoutView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [playedCount, setPlayedCount] = useState<number | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [replayTick, setReplayTick] = useState(0);
  const [technique, setTechnique] = useState<ShotTechnique | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [meta, setMeta] = useState<MatchMeta | null>(null);
  const [finalisationError, setFinalisationError] = useState<string | null>(null);
  const [finalisationRetry, setFinalisationRetry] = useState(0);
  const prefs = usePcDisplayPrefs();
  const finalisedRef = useRef<string | null>(null);
  const snapshotRequestRef = useRef(0);

  const fetchSnapshot = useCallback(async () => {
    const requestId = ++snapshotRequestRef.current;
    const isLatestRequest = () => requestId === snapshotRequestRef.current;
    try {
      const role = viewerUserId ? "contestant" : "spectator";
      const res = await fetch(
        `/api/arena/matches/${encodeURIComponent(matchId)}/snapshot?mode=full_broadcast&role=${role}&lastAckSeq=0`,
        { cache: "no-store" },
      );
      const data = (await res.json().catch(() => ({}))) as SnapshotResponse;
      // Realtime notifications, polling and action replies can overlap. Never let an
      // older response roll the match backwards after a newer snapshot was received.
      if (!isLatestRequest()) return;
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      if (!res.ok || !data.snapshot) {
        setError(data.error ?? "Unable to load the match.");
        return;
      }
      if (!data.snapshot.penaltyShootout) {
        setError("This match is not a Penalty Clash shootout.");
        return;
      }
      setForbidden(false);
      setError(null);
      setView(data.snapshot.penaltyShootout);
    } catch {
      if (isLatestRequest()) setError("Network error while syncing the match.");
    } finally {
      if (isLatestRequest()) setLoading(false);
    }
  }, [matchId, viewerUserId]);

  useEffect(() => () => {
    snapshotRequestRef.current += 1;
  }, []);

  useEffect(() => {
    void fetchSnapshot();
  }, [fetchSnapshot]);

  const live = view?.status === "live";
  useLiveGamePresence("penalty-clash", Boolean(viewerUserId) && live && !forbidden);
  useArenaRealtime(matchId, fetchSnapshot, Boolean(live));

  // Short poll while live: covers opponents' locks and timeouts even if the realtime channel is unavailable.
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => void fetchSnapshot(), 2000);
    return () => window.clearInterval(t);
  }, [live, fetchSnapshot]);

  // Countdown clock
  useEffect(() => {
    if (!live) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [live]);

  // First snapshot: start from the attempts that already happened so a reload never replays history.
  useEffect(() => {
    if (view && playedCount === null) setPlayedCount(view.attempts.length);
  }, [view, playedCount]);

  const pending = view && playedCount !== null ? nextUnplayed(view, playedCount) : null;
  const lastAttempt = view && playedCount !== null && playedCount > 0 ? view.attempts[playedCount - 1] : null;
  const playing = replaying && lastAttempt ? lastAttempt : pending;

  // Manual skip is available during a live kick cinematic. The normal path advances automatically.
  const advanceKick = useCallback(() => {
    if (!view || !playing || replaying) return;
    setPlayedCount((count) => Math.min(view.attempts.length, (count ?? 0) + 1));
  }, [view, playing, replaying]);

  // Match the renderer's own deterministic timeline, then allow a short result-card hold.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(
      () => {
        if (replaying) setReplaying(false);
        else setPlayedCount((count) => Math.min(view?.attempts.length ?? 0, (count ?? 0) + 1));
      },
      revealDurationMs(revealForAttempt(playing)),
    );
    return () => window.clearTimeout(timer);
  }, [playing, replaying, view?.attempts.length]);

  // Reset local technique pick for every new kick.
  const attemptNo = view?.current?.attemptNo ?? 0;
  useEffect(() => {
    setTechnique(null);
  }, [attemptNo]);

  const allPlayed = view !== null && playedCount !== null && playedCount >= view.attempts.length;
  const completed = view?.status === "completed" && allPlayed && !playing;

  // Idempotent finalisation + metadata (links to room/tournament/career).
  useEffect(() => {
    if (!viewerUserId || !view) return;
    if (meta) return;
    void (async () => {
      const r = await pcApi<MatchMeta>(`/matches/${encodeURIComponent(matchId)}`);
      if (r.ok) setMeta(r.data);
    })();
  }, [viewerUserId, view, meta, matchId]);

  useEffect(() => {
    if (!completed || finalisedRef.current === matchId || !viewerUserId) return;
    let active = true;
    finalisedRef.current = matchId;

    void (async () => {
      let lastError = "The server has not confirmed that the match record was saved.";
      // The completion hook is best-effort; retry the participant finalisation endpoint
      // so a transient network or database error does not silently lose records/trophies.
      for (let attempt = 0; attempt < 3 && active; attempt += 1) {
        const result = await pcApi<MatchMeta & { finalised?: boolean }>(
          `/matches/${encodeURIComponent(matchId)}`,
        );
        if (result.ok && result.data.finalised) {
          if (active) setFinalisationError(null);
          return;
        }
        lastError = result.ok
          ? "The match has finished, but the server has not confirmed its records yet."
          : result.error;
        if (attempt < 2 && active) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
      if (active) {
        finalisedRef.current = null;
        setFinalisationError(lastError);
      }
    })();

    return () => {
      active = false;
    };
  }, [completed, viewerUserId, matchId, finalisationRetry]);

  const dispatch = useCallback(
    async (kind: string, action: Record<string, unknown>, id: string) => {
      setBusy(true);
      setFeedback(null);
      try {
        const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/actions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientActionId: id, action: { gameType: "penalty_clash", type: kind, ...action } }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) setFeedback(data.error ?? "That action was rejected by the server.");
        await fetchSnapshot();
      } catch {
        setFeedback("Network error. Your choice was not sent; try again.");
      } finally {
        setBusy(false);
      }
    },
    [matchId, fetchSnapshot],
  );

  const canAct = Boolean(view?.status === "live" && view.mySeat && view.current && !playing && !busy && view.current.myZone === null);

  const onTargetSelect = useCallback(
    (zone: PenaltyZone) => {
      if (!viewerUserId || !view?.current || !canAct) return;
      const body: Record<string, unknown> = { userId: viewerUserId, zone };
      if (view.myRole === "shooter" && technique) body.technique = technique;
      void dispatch("lock_choice", body, `pc-lock-${matchId}-${view.current.attemptNo}-${viewerUserId}`);
    },
    [viewerUserId, view, canAct, technique, dispatch, matchId],
  );

  const onForfeit = useCallback(() => {
    if (!viewerUserId || !view || view.status !== "live") return;
    if (!window.confirm("Forfeit this shootout? Your opponent will be awarded the win.")) return;
    void dispatch("forfeit", { userId: viewerUserId }, `pc-forfeit-${matchId}-${viewerUserId}`);
  }, [viewerUserId, view, dispatch, matchId]);

  const visualData = useMemo(
    () =>
      view && playedCount !== null
        ? buildVisualData({ view, playedCount, playing, nowMs, techniqueOverride: technique, replayTriggerId: replayTick })
        : null,
    [view, playedCount, playing, nowMs, technique, replayTick],
  );

  if (forbidden) {
    return (
      <StatusBanner
        tone="error"
        title="Private match"
        message="This match is private. Only the two players, or staff, can open it."
        action={<Link href="/penalty-clash" className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Back to Penalty Clash</Link>}
      />
    );
  }
  if (loading && !view) return <LoadingSkeleton rows={5} className="rounded-2xl" />;
  if (error && !view) {
    return (
      <div className="space-y-3">
        <StatusBanner tone="error" title="Match sync failed" message={error} />
        <button type="button" onClick={() => void fetchSnapshot()} className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-4 text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }
  if (!view || !visualData) return <LoadingSkeleton rows={5} className="rounded-2xl" />;

  const mySeat = view.mySeat;
  const sub = view.allowSubstitutions && mySeat && view.myRole === "shooter" && view.current?.myZone === null && !playing;
  const roster = mySeat ? view.seats[mySeat].roster : null;
  const youWon = mySeat !== null && view.winnerSeat === mySeat;
  const roleBanner = visualData.participantRole === "shooter"
    ? { title: "YOU ARE SHOOTING", detail: "Choose one of the nine goal zones for your shot." }
    : visualData.participantRole === "goalkeeper"
      ? { title: "YOU ARE THE GOALKEEPER", detail: "Choose where to dive to try to save the shot." }
      : { title: "LIVE PENALTY SHOOTOUT", detail: "Watch the shooter and goalkeeper make their choices." };
  const hubHref = meta?.links.tournamentId
    ? `/penalty-clash/tournaments/${meta.links.tournamentId}`
    : meta?.links.roomId
      ? `/penalty-clash/rooms/${meta.links.roomId}`
      : "/penalty-clash";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={hubHref} className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
          <span className="rounded-full border border-white/10 px-2 py-1 uppercase tracking-wider">{view.mode.replace(/_/g, " ")}</span>
          {!view.ranked ? <span className="rounded-full border border-white/10 px-2 py-1">Unrated</span> : null}
          {mySeat && view.status === "live" ? (
            <button type="button" onClick={onForfeit} disabled={busy} className="trc-btn-quiet inline-flex min-h-9 items-center gap-1 border-rose-400/40 px-3 text-xs text-rose-100 disabled:opacity-50">
              <Flag className="h-3 w-3" /> Forfeit
            </button>
          ) : null}
        </div>
      </div>

      {feedback ? <StatusBanner tone="error" message={feedback} /> : null}
      {error ? <StatusBanner tone="warning" title="Sync warning" message={error} /> : null}

      <section
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/25 bg-[#111827] px-3 py-2.5"
        role="status"
        aria-live="polite"
        data-testid="pc-player-role"
      >
        <div>
          <p className="text-xs font-extrabold tracking-wider text-amber-200">{roleBanner.title}</p>
          <p className="mt-0.5 text-[11px] text-zinc-300">{roleBanner.detail}</p>
        </div>
        <span className="rounded-full border border-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-200">
          {playing ? `KICK ${playing.attemptNo}` : view.current ? `KICK ${view.current.attemptNo}` : "FULL TIME"}
        </span>
      </section>

      <div className="relative h-[min(78vh,720px)] min-h-[480px] overflow-hidden rounded-2xl border border-white/10 bg-black" data-testid="pc-stage">
        <PenaltyClashVisualLazy
          data={visualData}
          lowData={prefs.lowData}
          muted={prefs.muted}
          onTargetSelect={canAct ? onTargetSelect : undefined}
          onToggleMute={prefs.toggleMuted}
          onToggleLowData={prefs.toggleLowData}
          onReset={playing && !replaying ? advanceKick : undefined}
          onReplay={
            lastAttempt && !playing
              ? () => {
                  setReplayTick((n) => n + 1);
                  setReplaying(true);
                }
              : undefined
          }
          hudExtraBottom={
            canAct && view.myRole === "shooter" ? (
              <div className="pcg-interactive flex max-w-full flex-wrap items-center justify-center gap-1.5 px-2" data-testid="pc-technique-picker">
                {SHOT_TECHNIQUE_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={technique === id}
                    onClick={() => setTechnique(technique === id ? null : id)}
                    title={SHOT_TECHNIQUE_META[id].description}
                    className={`min-h-9 rounded-full border px-3 text-[11px] font-semibold ${
                      technique === id ? "border-amber-300 bg-amber-300/20 text-amber-100" : "border-white/20 bg-black/50 text-zinc-200"
                    }`}
                  >
                    {SHOT_TECHNIQUE_META[id].label}
                  </button>
                ))}
              </div>
            ) : null
          }
        />
      </div>

      {sub && roster && roster.shooters.length > 1 ? (
        <section className="trc-sheet rounded-2xl p-3" aria-label="Substitutions">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-400">Swap your shooter for this kick</p>
          <div className="flex flex-wrap gap-2">
            {roster.shooters
              .filter((s) => s.id !== view.current?.shooterId)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    viewerUserId &&
                    void dispatch("substitute", { userId: viewerUserId, shooterId: s.id }, `pc-sub-${matchId}-${view.current?.attemptNo}-${s.id}`)
                  }
                  className="trc-btn-quiet inline-flex min-h-10 items-center px-3 text-xs disabled:opacity-50"
                >
                  #{s.squadNumber} {s.displayName}
                </button>
              ))}
          </div>
        </section>
      ) : null}

      {view.status === "live" && view.current && view.current.myZone !== null && !playing ? (
        <p className="text-center text-xs text-zinc-400" role="status">
          Your pick is locked and hidden from your opponent. Waiting for the other side
          {view.current.deadlineMs ? ` (auto-pick at the deadline)` : ""}.
        </p>
      ) : null}

      {completed ? (
        <section className="trc-sheet space-y-3 rounded-2xl border-emerald-400/30 bg-emerald-500/10 p-4" aria-label="Match result">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-200">
            <Trophy className="h-3.5 w-3.5" /> Full time
          </p>
          <p className="font-display text-lg font-bold text-white">
            {view.seats.home.displayName} {view.score.home} - {view.score.away} {view.seats.away.displayName}
          </p>
          <p className="text-sm text-zinc-300">
            {view.drill
              ? "Drill complete. Practice and career sessions are not rated."
              : view.winnerSeat
                ? mySeat
                  ? youWon
                    ? "You won the shootout."
                    : "You lost the shootout."
                  : `${view.seats[view.winnerSeat].displayName} won the shootout.`
                : "The shootout has finished."}
            {view.completedReason === "forfeit" ? " (by forfeit)" : ""}
          </p>
          {finalisationError ? (
            <div className="space-y-2 rounded-xl border border-amber-300/30 bg-amber-500/10 p-3" role="alert">
              <p className="text-xs text-amber-100">
                Your match result is visible, but records have not synced yet: {finalisationError}
              </p>
              <button
                type="button"
                onClick={() => {
                  setFinalisationError(null);
                  setFinalisationRetry((n) => n + 1);
                }}
                className="trc-btn-quiet inline-flex min-h-10 items-center gap-1.5 px-3 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry record sync
              </button>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Link href={hubHref} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs">
              {meta?.links.tournamentId ? "Back to the tournament" : meta?.links.roomId ? "Back to the room" : "Back to Penalty Clash"}
            </Link>
            <Link href="/penalty-clash?tab=records" className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">
              My records
            </Link>
          </div>
        </section>
      ) : null}
    </div>
  );
}
