"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Film, Radio, RefreshCw, Trophy } from "lucide-react";
import { LiveArenaSpectatorShell } from "@/components/arena/LiveArenaSpectatorShell";
import {
  EmptyState,
  LoadingSkeleton,
  StatusBanner,
} from "@/components/ui/StatePrimitives";
import type { ArenaEventEnvelope } from "@/lib/arena/events";
import type { ProjectedMatchState, SpectatorViewMode, ViewerRole } from "@/lib/arena/projection";
import type { SpectatorStagePayload } from "@/lib/arena/spectator-shell-model";
import { useArenaPresence } from "@/lib/arena/use-arena-realtime";

interface ArenaMatchRoomClientProps {
  matchId: string;
  initialTab?: "live" | "replay";
  viewerUserId?: string;
  isStaff: boolean;
}

interface SnapshotApiResponse {
  ok?: boolean;
  snapshot?: ProjectedMatchState;
  deltaEvents?: ArenaEventEnvelope[];
  highestSeq?: number;
  requiresFullSnapshot?: boolean;
  payloadBytes?: number;
  error?: string;
}

interface ReplayApiResponse {
  ok?: boolean;
  replayReady?: boolean;
  blockedReason?: string;
  events?: ArenaEventEnvelope[];
  error?: string;
}

function buildStageFromSnapshot(snapshot: ProjectedMatchState): SpectatorStagePayload {
  if (snapshot.gameType === "penalty_clash") {
    return { gameType: "penalty_clash", projection: snapshot };
  }
  if (snapshot.gameType === "quiz_arena") {
    return { gameType: "quiz_arena", projection: snapshot };
  }
  return { gameType: snapshot.gameType, projection: snapshot, board: "projection_only" };
}

export function ArenaMatchRoomClient({
  matchId,
  initialTab = "live",
  viewerUserId,
  isStaff,
}: ArenaMatchRoomClientProps) {
  const [tab, setTab] = useState<"live" | "replay">(initialTab);
  const [mode, setMode] = useState<SpectatorViewMode>("full_broadcast");
  const [role, setRole] = useState<ViewerRole>(
    isStaff ? "host" : viewerUserId ? "contestant" : "spectator"
  );
  const [snapshot, setSnapshot] = useState<ProjectedMatchState | null>(null);
  const [events, setEvents] = useState<ArenaEventEnvelope[]>([]);
  const [lastAckSeq, setLastAckSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [replayLoading, setReplayLoading] = useState(false);
  const [replayData, setReplayData] = useState<ReplayApiResponse | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);

  const lastAckRef = useRef(0);
  const audienceCount = useArenaPresence(matchId, viewerUserId);

  const fetchSnapshot = useCallback(
    async (opts?: { forceFull?: boolean }) => {
      try {
        const seqParam = opts?.forceFull ? 0 : lastAckRef.current;
        const url = `/api/arena/matches/${encodeURIComponent(matchId)}/snapshot?mode=${encodeURIComponent(mode)}&role=${encodeURIComponent(role)}&lastAckSeq=${seqParam}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = (await res.json()) as SnapshotApiResponse;
        if (!res.ok || !data.snapshot) {
          setError(data.error || "Unable to load Arena match snapshot.");
          return;
        }
        setError(null);
        setSnapshot(data.snapshot);
        const incoming = Array.isArray(data.deltaEvents) ? data.deltaEvents : [];
        setEvents((prev) => {
          if (data.requiresFullSnapshot || seqParam === 0) return incoming;
          const byId = new Map(prev.map((event) => [event.eventId, event]));
          for (const event of incoming) byId.set(event.eventId, event);
          return [...byId.values()].sort((a, b) => a.seq - b.seq);
        });
        const nextSeq = typeof data.highestSeq === "number" ? data.highestSeq : data.snapshot.seq;
        lastAckRef.current = nextSeq;
        setLastAckSeq(nextSeq);
      } catch {
        setError("Network error while syncing Arena match state.");
      } finally {
        setLoading(false);
      }
    },
    [matchId, mode, role]
  );

  const fetchReplay = useCallback(async () => {
    setReplayLoading(true);
    try {
      const url = `/api/arena/matches/${encodeURIComponent(matchId)}/replay?mode=${encodeURIComponent(mode)}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = (await res.json()) as ReplayApiResponse;
      setReplayData(data);
    } catch {
      setReplayData({ ok: false, error: "Network error while loading fair replay." });
    } finally {
      setReplayLoading(false);
    }
  }, [matchId, mode]);

  useEffect(() => {
    setLoading(true);
    lastAckRef.current = 0;
    void fetchSnapshot({ forceFull: true });
  }, [fetchSnapshot]);

  useEffect(() => {
    if (tab === "replay") {
      void fetchReplay();
    }
  }, [tab, fetchReplay]);

  const handleDispatchAction = useCallback(
    async (action: Record<string, unknown>) => {
      setActionBusy(true);
      setActionFeedback(null);
      try {
        const clientActionId = `act-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/actions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clientActionId,
            lowDataMode: mode === "low_data",
            action,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string; highestSeq?: number };
        if (!res.ok) {
          setActionFeedback(data.error || "Action rejected by Arena server.");
          return;
        }
        setActionFeedback(`Action accepted (Seq #${data.highestSeq ?? "?"}).`);
        await fetchSnapshot({ forceFull: true });
      } catch {
        setActionFeedback("Network error while dispatching action.");
      } finally {
        setActionBusy(false);
      }
    },
    [matchId, mode, fetchSnapshot]
  );

  const matchCompleted = snapshot?.status === "completed";
  const matchCancelled = snapshot?.status === "cancelled";
  const matchTerminal = matchCompleted || matchCancelled;
  const matchOpen =
    snapshot?.status === "live" || snapshot?.status === "scheduled";
  const isParticipant = Boolean(
    viewerUserId && snapshot && Object.prototype.hasOwnProperty.call(snapshot.scores, viewerUserId)
  );
  const canCancelMatch = Boolean(viewerUserId && matchOpen && (isStaff || isParticipant));
  const winnerLabel = snapshot?.winnerId
    ? snapshot.winnerId.slice(0, 10)
    : null;

  const handleCancelMatch = useCallback(async () => {
    if (!canCancelMatch || cancelBusy) return;
    const confirmed = window.confirm(
      isStaff && !isParticipant
        ? "Cancel this Arena match for all players? Queue holds will release."
        : "Abandon this Arena match? You and opponents leave; queue holds release so you can requeue."
    );
    if (!confirmed) return;
    setCancelBusy(true);
    setCancelFeedback(null);
    try {
      const clientActionId = `cancel-ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await fetch(`/api/arena/matches/${encodeURIComponent(matchId)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientActionId,
          reason: isStaff && !isParticipant ? "staff_cancelled" : "participant_abandoned",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: string;
        cancelledNow?: boolean;
      };
      if (!res.ok) {
        setCancelFeedback(data.error || "Could not cancel this match.");
        return;
      }
      setCancelFeedback(
        data.cancelledNow === false
          ? `Match already ${data.status ?? "terminal"}.`
          : "Match cancelled. Queue holds released — you can requeue from the lobby."
      );
      await fetchSnapshot({ forceFull: true });
    } catch {
      setCancelFeedback("Network error while cancelling the match.");
    } finally {
      setCancelBusy(false);
    }
  }, [canCancelMatch, cancelBusy, fetchSnapshot, isParticipant, isStaff, matchId]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/arena"
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-zinc-300 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Arena lobby
        </Link>

        <div className="flex max-w-full flex-wrap items-center gap-2">
          {isStaff ? (
            <Link
              href="/admin/arena-preview"
              className="trc-btn-quiet inline-flex min-h-11 items-center px-3 text-xs"
            >
              Rehearsal studio
            </Link>
          ) : null}
          <div
            role="group"
            aria-label="Match view"
            className="inline-flex rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setTab("live")}
              className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 py-2 font-semibold transition ${
                tab === "live" ? "bg-amber-400 text-zinc-950" : "text-zinc-300 hover:text-white"
              }`}
            >
              <Radio className="h-3.5 w-3.5" /> Live
            </button>
            <button
              type="button"
              onClick={() => setTab("replay")}
              className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3 py-2 font-semibold transition ${
                tab === "replay" ? "bg-amber-400 text-zinc-950" : "text-zinc-300 hover:text-white"
              }`}
            >
              <Film className="h-3.5 w-3.5" /> Replay
            </button>
          </div>

          {viewerUserId ? (
            <div
              role="group"
              aria-label="Viewer role"
              className="inline-flex max-w-full overflow-x-auto rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setRole("spectator")}
                className={`min-h-10 rounded-lg px-2.5 py-2 font-semibold transition ${
                  role === "spectator" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Spectator
              </button>
              <button
                type="button"
                onClick={() => setRole("contestant")}
                className={`min-h-10 rounded-lg px-2.5 py-2 font-semibold transition ${
                  role === "contestant" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Contestant
              </button>
              {isStaff ? (
                <button
                  type="button"
                  onClick={() => setRole("host")}
                  className={`min-h-10 rounded-lg px-2.5 py-2 font-semibold transition ${
                    role === "host" ? "bg-amber-400/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Host
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {tab === "live" ? (
        <>
          {loading && !snapshot ? (
            <LoadingSkeleton rows={5} className="rounded-3xl" />
          ) : error && !snapshot ? (
            <div className="space-y-3">
              <StatusBanner tone="error" title="Match sync failed" message={error} />
              <button
                type="button"
                onClick={() => void fetchSnapshot({ forceFull: true })}
                className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs"
              >
                Retry sync
              </button>
            </div>
          ) : snapshot ? (
            <div className="space-y-4">
              {matchTerminal ? (
                <section
                  className={`trc-card rounded-2xl p-4 sm:p-5 ${
                    matchCancelled
                      ? "border border-zinc-500/40 bg-zinc-900/40"
                      : "border border-emerald-400/35 bg-emerald-950/25"
                  }`}
                  aria-label="Match result"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p
                        className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${
                          matchCancelled ? "text-zinc-300" : "text-emerald-200"
                        }`}
                      >
                        <Trophy className="h-3.5 w-3.5" />{" "}
                        {matchCancelled ? "Match cancelled" : "Match completed"}
                      </p>
                      <p className="font-display text-base font-bold text-white sm:text-lg">
                        {matchCancelled
                          ? "Queue holds released — requeue when ready"
                          : winnerLabel
                            ? `Winner recorded · ${winnerLabel}`
                            : "Final scoreboard locked"}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {matchCancelled
                          ? "This match will not finish. Open Fair Replay only if the server released any timeline events."
                          : "Open Fair Replay for the released timeline. Unreleased spoilers stay hidden until the server clears them."}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href="/arena"
                        className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs"
                      >
                        Queue again
                      </Link>
                      {!matchCancelled ? (
                        <button
                          type="button"
                          onClick={() => setTab("replay")}
                          className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs"
                        >
                          Open replay
                        </button>
                      ) : null}
                    </div>
                  </div>
                </section>
              ) : null}

              {cancelFeedback ? (
                <StatusBanner
                  tone={cancelFeedback.startsWith("Match cancelled") || cancelFeedback.includes("already")
                    ? "success"
                    : "error"}
                  title="Match cancel"
                  message={cancelFeedback}
                />
              ) : null}

              {canCancelMatch ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-rose-950/20 p-3 sm:p-4">
                  <p className="text-xs text-zinc-300 leading-relaxed max-w-xl">
                    Stuck or leaving early?{" "}
                    {isStaff && !isParticipant
                      ? "Staff can cancel the match for everyone."
                      : "Abandon releases your queue hold so you can join a new Quiz Arena match."}
                  </p>
                  <button
                    type="button"
                    disabled={cancelBusy}
                    onClick={() => void handleCancelMatch()}
                    className="trc-btn-quiet inline-flex min-h-11 items-center border-rose-400/40 px-4 text-xs text-rose-100 disabled:opacity-50"
                  >
                    {cancelBusy
                      ? "Cancelling…"
                      : isStaff && !isParticipant
                        ? "Cancel match"
                        : "Abandon match"}
                  </button>
                </div>
              ) : null}

              {error ? (
                <StatusBanner tone="warning" title="Sync warning" message={error} />
              ) : null}

              <LiveArenaSpectatorShell
                title={`TRC Arena · ${snapshot.gameType.replace(/_/g, " ")}`}
                matchId={matchId}
                stage={buildStageFromSnapshot(snapshot)}
                events={events}
                lastAckSeq={lastAckSeq}
                initialMode={mode}
                viewerUserId={viewerUserId}
                audienceCount={audienceCount}
                onModeChange={setMode}
                onRequestResync={() => void fetchSnapshot()}
              />

              {viewerUserId && role === "contestant" && !matchTerminal ? (
                <section className="trc-card space-y-3 rounded-2xl border border-amber-400/20 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      Contestant actions
                    </h3>
                  </div>
                  {actionFeedback ? (
                    <StatusBanner
                      tone={actionFeedback.startsWith("Action accepted") ? "success" : "error"}
                      message={actionFeedback}
                    />
                  ) : null}
                  {(snapshot.gameType === "quiz_arena" || snapshot.gameType === "quiz_game_show") &&
                  snapshot.activeQuestion &&
                  !snapshot.activeQuestion.answerRevealed ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {snapshot.gameType === "quiz_game_show" ? (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction({
                              gameType: "quiz_game_show",
                              type: "press_buzzer",
                              userId: viewerUserId,
                            })
                          }
                          className="trc-btn-quiet col-span-full inline-flex min-h-11 items-center justify-center px-3 text-xs font-bold disabled:opacity-50"
                        >
                          Press buzzer
                        </button>
                      ) : null}
                      {snapshot.activeQuestion.options.map((option, index) => (
                        <button
                          key={`${index}-${option}`}
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction(
                              snapshot.gameType === "quiz_game_show"
                                ? {
                                    gameType: "quiz_game_show",
                                    type: "submit_turn_answer",
                                    userId: viewerUserId,
                                    selectedIndex: index,
                                  }
                                : {
                                    gameType: "quiz_arena",
                                    type: "submit_answer",
                                    userId: viewerUserId,
                                    selectedIndex: index,
                                  }
                            )
                          }
                          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {snapshot.gameType === "penalty_clash" ? (
                    <div className="grid grid-cols-3 gap-2">
                      {([0, 1, 2, 3, 4, 5, 6, 7, 8] as const).map((zone) => (
                        <button
                          key={zone}
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction({
                              gameType: "penalty_clash",
                              type: "lock_choice",
                              userId: viewerUserId,
                              zone,
                            })
                          }
                          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Zone {zone + 1}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {snapshot.gameType === "dice_race" || snapshot.gameType === "roll_and_drop" ? (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void handleDispatchAction({
                          gameType: snapshot.gameType === "dice_race" ? "dice_race" : "roll_and_drop",
                          type: "roll",
                          playerId: viewerUserId,
                          seed: "server-assigned",
                        })
                      }
                      className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                    >
                      {actionBusy ? "Rolling…" : "Roll (server RNG)"}
                    </button>
                  ) : null}
                  {snapshot.gameType === "drop_zone" || snapshot.gameType === "roll_and_drop" ? (
                    <div className="flex flex-wrap gap-2">
                      {[0, 1, 2, 3, 4].map((lane) => (
                        <button
                          key={lane}
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void handleDispatchAction(
                              snapshot.gameType === "drop_zone"
                                ? {
                                    gameType: "drop_zone",
                                    type: "drop",
                                    playerId: viewerUserId,
                                    laneIndex: lane,
                                  }
                                : {
                                    gameType: "roll_and_drop",
                                    type: "drop",
                                    playerId: viewerUserId,
                                    laneIndex: lane,
                                  }
                            )
                          }
                          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-white/10 px-3 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Lane {lane + 1}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </section>
              ) : null}
              {viewerUserId &&
              role === "host" &&
              isStaff &&
              snapshot.gameType === "penalty_clash" &&
              !matchTerminal ? (
                <section className="trc-card space-y-3 rounded-2xl border border-amber-400/20 p-4 sm:p-5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                    Host / referee
                  </h3>
                  {actionFeedback ? (
                    <StatusBanner
                      tone={actionFeedback.startsWith("Action accepted") ? "success" : "error"}
                      message={actionFeedback}
                    />
                  ) : null}
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void handleDispatchAction({
                        gameType: "penalty_clash",
                        type: "resolve_round",
                      })
                    }
                    className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50"
                  >
                    {actionBusy ? "Resolving…" : "Resolve penalty round"}
                  </button>
                </section>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}

      {tab === "replay" ? (
        <section className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-white">Fair match replay</h2>
            <button
              type="button"
              onClick={() => void fetchReplay()}
              disabled={replayLoading}
              className="trc-btn-quiet inline-flex min-h-11 items-center gap-1.5 px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${replayLoading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {replayLoading ? (
            <LoadingSkeleton rows={4} />
          ) : replayData?.error ? (
            <StatusBanner tone="error" title="Replay unavailable" message={replayData.error} />
          ) : replayData?.replayReady === false ? (
            <StatusBanner
              tone="warning"
              title="Replay not released"
              message={
                replayData.blockedReason === "match_not_completed"
                  ? "Replay opens after the match is completed. Unfinished results stay hidden."
                  : "Replay spoilers stay hidden until the server releases them."
              }
            />
          ) : (replayData?.events ?? []).length === 0 ? (
            <EmptyState
              eyebrow="Replay"
              title="No released replay events yet"
              description="When the server releases the fair timeline, events appear here in sequence order."
            />
          ) : (
            <ol className="space-y-2 text-xs">
              {(replayData?.events ?? []).map((evt) => (
                <li
                  key={evt.eventId}
                  className="trc-list-row flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                >
                  <span className="font-mono text-amber-300 tabular-nums">#{evt.seq}</span>
                  <span className="flex-1 text-zinc-200">{evt.type.replace(/_/g, " ")}</span>
                  <span className="text-zinc-500">{evt.visibility}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </div>
  );
}
