"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Film, Radio, RefreshCw, ShieldAlert } from "lucide-react";
import { LiveArenaSpectatorShell } from "@/components/arena/LiveArenaSpectatorShell";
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
  events?: ArenaEventEnvelope[];
  highestSeq?: number;
  requiresFullResync?: boolean;
  payloadBytes?: number;
  error?: string;
}

interface ReplayApiResponse {
  ok?: boolean;
  matchId?: string;
  gameType?: string;
  spoilerProtected?: boolean;
  events?: ArenaEventEnvelope[];
  error?: string;
}

function buildStageFromSnapshot(snapshot: ProjectedMatchState): SpectatorStagePayload {
  if (snapshot.gameType === "penalty_clash") {
    return { gameType: "penalty_clash", projection: snapshot };
  }
  return { gameType: "quiz_arena", projection: snapshot };
}

export function ArenaMatchRoomClient({
  matchId,
  initialTab = "live",
  viewerUserId,
  isStaff,
}: ArenaMatchRoomClientProps) {
  const [tab, setTab] = useState<"live" | "replay">(initialTab);
  const [mode, setMode] = useState<SpectatorViewMode>("full_broadcast");
  const [role, setRole] = useState<ViewerRole>(isStaff ? "host" : "spectator");
  const [snapshot, setSnapshot] = useState<ProjectedMatchState | null>(null);
  const [events, setEvents] = useState<ArenaEventEnvelope[]>([]);
  const [lastAckSeq, setLastAckSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [replayLoading, setReplayLoading] = useState(false);
  const [replayData, setReplayData] = useState<ReplayApiResponse | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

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
        setEvents(Array.isArray(data.events) ? data.events : []);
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

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/arena"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Arena Lobby
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab("live")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                tab === "live" ? "bg-amber-400 text-zinc-950" : "text-zinc-300 hover:text-white"
              }`}
            >
              <Radio className="h-3.5 w-3.5" /> Live Stage
            </button>
            <button
              type="button"
              onClick={() => setTab("replay")}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                tab === "replay" ? "bg-amber-400 text-zinc-950" : "text-zinc-300 hover:text-white"
              }`}
            >
              <Film className="h-3.5 w-3.5" /> Fair Replay
            </button>
          </div>

          {viewerUserId && (
            <div className="inline-flex rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setRole("spectator")}
                className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  role === "spectator" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Spectator
              </button>
              <button
                type="button"
                onClick={() => setRole("contestant")}
                className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  role === "contestant" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-white"
                }`}
              >
                Contestant
              </button>
              {isStaff && (
                <button
                  type="button"
                  onClick={() => setRole("host")}
                  className={`rounded-lg px-2.5 py-1.5 font-semibold transition ${
                    role === "host" ? "bg-amber-400/20 text-amber-200" : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Host
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Live Stage Tab */}
      {tab === "live" && (
        <>
          {loading && !snapshot ? (
            <div className="trc-card rounded-3xl p-8 text-center space-y-2">
              <RefreshCw className="h-6 w-6 animate-spin text-amber-400 mx-auto" />
              <p className="text-sm text-zinc-300">Connecting to authoritative Arena match...</p>
            </div>
          ) : error && !snapshot ? (
            <div className="trc-card rounded-3xl p-6 border border-rose-400/30 bg-rose-500/10 space-y-3">
              <div className="flex items-center gap-2 text-rose-200 font-semibold text-sm">
                <ShieldAlert className="h-4 w-4" />
                {error}
              </div>
              <button
                type="button"
                onClick={() => void fetchSnapshot({ forceFull: true })}
                className="rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15 transition"
              >
                Retry Sync
              </button>
            </div>
          ) : snapshot ? (
            <div className="space-y-4">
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

              {/* Contestant / Host Quick Controls */}
              {viewerUserId && (role === "contestant" || role === "host") && (
                <section className="trc-card rounded-2xl p-4 sm:p-5 border border-amber-400/20 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                      {role === "host" ? "Host / Referee Controls" : "Contestant Action Deck"}
                    </h3>
                    {actionFeedback && (
                      <span className="text-xs text-zinc-300">{actionFeedback}</span>
                    )}
                  </div>

                  {snapshot.gameType === "dice_race" && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void handleDispatchAction({
                          gameType: "dice_race",
                          type: "roll",
                          playerId: viewerUserId,
                          seed: "server-assigned",
                        })
                      }
                      className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      {actionBusy ? "Rolling..." : "Roll Dice (Server RNG)"}
                    </button>
                  )}

                  {snapshot.gameType === "roll_and_drop" && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void handleDispatchAction({
                          gameType: "roll_and_drop",
                          type: "roll",
                          playerId: viewerUserId,
                          seed: "server-assigned",
                        })
                      }
                      className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      {actionBusy ? "Rolling..." : "Roll & Drop (Server RNG)"}
                    </button>
                  )}

                  {snapshot.gameType === "penalty_clash" && role === "host" && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() =>
                        void handleDispatchAction({
                          gameType: "penalty_clash",
                          type: "resolve_round",
                        })
                      }
                      className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      {actionBusy ? "Resolving..." : "Resolve Penalty Round"}
                    </button>
                  )}
                </section>
              )}
            </div>
          ) : null}
        </>
      )}

      {/* Fair Replay Tab */}
      {tab === "replay" && (
        <section className="trc-card rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-white">Fair Match Replay</h2>
            <button
              type="button"
              onClick={() => void fetchReplay()}
              disabled={replayLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${replayLoading ? "animate-spin" : ""}`} />
              Refresh Replay
            </button>
          </div>

          {replayLoading ? (
            <p className="text-sm text-zinc-400">Loading replay timeline...</p>
          ) : replayData?.error ? (
            <p className="text-sm text-rose-300">{replayData.error}</p>
          ) : replayData?.spoilerProtected ? (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-100">
              Full replay spoilers are protected by the server until the tournament completes.
            </div>
          ) : (
            <ol className="space-y-2 text-xs">
              {(replayData?.events ?? []).length === 0 ? (
                <li className="text-zinc-400">No released replay events yet.</li>
              ) : (
                (replayData?.events ?? []).map((evt) => (
                  <li
                    key={evt.eventId}
                    className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <span className="font-mono text-amber-300">#{evt.seq}</span>
                    <span className="flex-1 text-zinc-200">{evt.type.replace(/_/g, " ")}</span>
                    <span className="text-zinc-400">{evt.visibility}</span>
                  </li>
                ))
              )}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
