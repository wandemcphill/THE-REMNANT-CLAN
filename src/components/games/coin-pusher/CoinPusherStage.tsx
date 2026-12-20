"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DeterministicSimulationController } from "@/lib/games/coin-pusher/engine/DeterministicSimulationController";
import { DEFAULT_MACHINE_CONFIG, DEFAULT_TRAJECTORY_CONFIG } from "@/lib/games/coin-pusher/engine/config";
import { computeDailyBoardSeed, getUtcDateKey } from "@/lib/games/coin-pusher/engine/dailyTournament";
import {
  buildCoinPusherTurnState,
  buildDropZoneVisualData,
  type CoinPusherPlayback,
} from "@/lib/games/coin-pusher/view";
import type { CoinPusherMatchState } from "@/lib/games/coin-pusher/match";
import { pusherConfigFor } from "@/lib/games/coin-pusher/match";
import type { DailyTournamentState, DropZoneSpectatorData, GameEvent } from "@/lib/games/coin-pusher/types";
import { DropZoneSpectatorMode } from "./DropZoneSpectatorMode";
import { DropZoneVisual } from "./DropZoneVisual";

export interface CoinPusherProfile {
  id: string;
  username?: string;
  display_name?: string;
  avatar_url?: string | null;
}

export interface CoinPusherStageProps {
  state: CoinPusherMatchState;
  viewerUserId?: string;
  readOnly?: boolean;
  lowData?: boolean;
  muted?: boolean;
  profilesById?: Record<string, CoinPusherProfile>;
  onToggleMute?: () => void;
  onToggleLowData?: () => void;
  onDrop: (dropPosition: number, slotIndex?: number) => void | Promise<void>;
  onAck: (simulationId: string) => void;
  onReleaseComputer: () => void;
  onOutcomeHold?: (
    hold: { playerId: string; points: number; simulationId: string; dropId: string } | null,
  ) => void;
}

function seenKey(simulationId: string): string {
  return `trc-dz-seen:${simulationId}`;
}

function hasSeen(simulationId: string): boolean {
  try {
    return sessionStorage.getItem(seenKey(simulationId)) === "1";
  } catch {
    return false;
  }
}

function viewerOwnsAck(state: CoinPusherMatchState, viewerUserId: string | undefined, canControl: boolean): boolean {
  if (!canControl || !viewerUserId || !state.replay) return false;
  if (state.replay.playerId === viewerUserId) return true;
  const dropper = state.seats.find((seat) => seat.playerId === state.replay?.playerId);
  return Boolean(dropper?.isComputer);
}

function outcomeHeld(
  state: CoinPusherMatchState,
  playback: CoinPusherPlayback | null,
  lowData: boolean,
): boolean {
  const replay = state.replay;
  if (lowData || state.phase !== "resolving" || !replay) return false;
  if (hasSeen(replay.simulationId)) return false;
  if (playback?.simulationId === replay.simulationId) return true;
  return playbackMemory.get(replay.simulationId) !== "skip";
}

function markSeen(simulationId: string): void {
  try {
    sessionStorage.setItem(seenKey(simulationId), "1");
  } catch {
    // Private browsing can block storage. The score is already on the server.
  }
}

/** Survives a React strict-mode remount so the first playback is not thrown away. */
const playbackMemory = new Map<string, CoinPusherPlayback | "skip" | "pending">();

function broadcastBeat(state: CoinPusherMatchState): GameEvent | null {
  const active = state.seats[state.activePlayerIndex];
  const shared = {
    timestamp: state.phaseStartedAtMs || Date.now(),
    gameId: state.matchId,
    turnId: state.turnId,
    playerId: active?.playerId,
    simulationId: state.replay?.simulationId ?? null,
  };
  if (state.status === "completed") {
    return { ...shared, eventId: `dz-broadcast:${state.matchId}:completed`, type: "gameCompleted" };
  }
  if (state.phase === "resolving" && state.replay) {
    return {
      ...shared,
      eventId: `dz-broadcast:${state.replay.simulationId}:drop`,
      type: "dropRequested",
      dropPosition: state.replay.dropPosition,
      simulationId: state.replay.simulationId,
    };
  }
  if (state.phase === "awaiting_drop" || state.phase === "computer_aiming") {
    return { ...shared, eventId: `dz-broadcast:${state.turnId}:turn`, type: "playerTurnStarted" };
  }
  return null;
}

export function CoinPusherStage({
  state,
  viewerUserId,
  readOnly = false,
  lowData = false,
  muted,
  profilesById,
  onToggleMute,
  onToggleLowData,
  onDrop,
  onAck,
  onReleaseComputer,
  onOutcomeHold,
}: CoinPusherStageProps) {
  const named = useMemo<CoinPusherMatchState>(() => {
    if (!profilesById) return state;
    return {
      ...state,
      seats: state.seats.map((seat) => {
        const profile = profilesById[seat.playerId];
        if (!profile) return seat;
        const displayName = profile.display_name?.trim() || profile.username?.trim() || seat.displayName;
        const parts = displayName.split(/\s+/).filter(Boolean);
        const initials = (
          parts.length > 1 ? `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` : displayName.slice(0, 2)
        ).toUpperCase();
        return {
          ...seat,
          displayName,
          initials: initials || seat.initials,
          ...(profile.avatar_url ? { avatarUrl: profile.avatar_url } : {}),
        };
      }),
    };
  }, [profilesById, state]);

  const viewerSeat = named.seats.find((seat) => seat.playerId === viewerUserId);
  const canControl = !readOnly && Boolean(viewerSeat && !viewerSeat.isComputer);
  const activeSeatId = named.seats[named.activePlayerIndex]?.playerId;
  const myTurn = Boolean(canControl && viewerSeat?.playerId === activeSeatId);
  const [playback, setPlayback] = useState<CoinPusherPlayback | null>(null);
  const [resolvedReplayId, setResolvedReplayId] = useState<string | null>(null);
  const [seenTick, setSeenTick] = useState(0);
  const [aim, setAim] = useState<number | null>(null);
  const [buzzer, setBuzzer] = useState(false);
  const [aimNote, setAimNote] = useState<string | null>(null);
  const releasedTurn = useRef<string | null>(null);
  const dropPending = useRef(false);
  const [dropLocked, setDropLocked] = useState(false);
  const [localMuted, setLocalMuted] = useState(false);
  const effectiveMuted = muted ?? localMuted;
  const handleToggleMute = onToggleMute ?? (() => setLocalMuted((value) => !value));
  const [dailyTournamentRemote, setDailyTournamentRemote] = useState<DailyTournamentState | null>(null);
  const acked = useRef(new Set<string>());
  const [liveEvents, setLiveEvents] = useState<GameEvent[]>([]);
  const onAckRef = useRef(onAck);
  const onReleaseRef = useRef(onReleaseComputer);
  onAckRef.current = onAck;
  onReleaseRef.current = onReleaseComputer;

  const broadcastEvent = broadcastBeat(named);
  const broadcastEventId = broadcastEvent?.eventId ?? null;
  useEffect(() => {
    if (!broadcastEvent) return;
    setLiveEvents((current) => {
      if (current.some((event) => event.eventId === broadcastEvent.eventId)) return current;
      return [...current, broadcastEvent].slice(-12);
    });
  }, [broadcastEvent, broadcastEventId]);

  const replayId = named.replay?.simulationId ?? null;
  useEffect(() => {
    const replay = named.replay;
    if (!replay || lowData) {
      if (!replay) setPlayback(null);
      return;
    }
    const remembered = playbackMemory.get(replay.simulationId);
    if (remembered && remembered !== "skip" && remembered !== "pending") {
      setPlayback(remembered);
      return;
    }
    if (remembered === "skip" || (remembered !== "pending" && hasSeen(replay.simulationId))) {
      playbackMemory.set(replay.simulationId, "skip");
      setPlayback(null);
      // The fall was already shown. Let the dropper acknowledge without waiting for the stall.
      setResolvedReplayId(replay.simulationId);
      return;
    }
    if (remembered === "pending") return;
    playbackMemory.set(replay.simulationId, "pending");
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const result = DeterministicSimulationController.simulateDrop({
        simulationId: replay.simulationId,
        dropId: replay.dropId,
        simulationSeed: replay.simulationSeed,
        dropPosition: replay.dropPosition,
        playerId: replay.playerId,
        coinToDrop: replay.coinToDrop,
        boardState: replay.initialBoard,
        pusherState: replay.initialPusher,
        pusherConfig: pusherConfigFor(named.rules),
        machineConfig: DEFAULT_MACHINE_CONFIG,
        trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
      });
      const localIds = [...result.collectedCoinIds].sort().join("|");
      const serverIds = [...replay.collectedCoinIds].sort().join("|");
      if (cancelled) return;
      setResolvedReplayId(replay.simulationId);
      if (localIds !== serverIds) {
        markSeen(replay.simulationId);
        playbackMemory.set(replay.simulationId, "skip");
        setPlayback(null);
        return;
      }
      const nextPlayback: CoinPusherPlayback = {
        simulationId: replay.simulationId,
        frames: result.frames,
        coinEvents: result.coinEvents,
      };
      playbackMemory.set(replay.simulationId, nextPlayback);
      setPlayback(nextPlayback);
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (playbackMemory.get(replay.simulationId) === "pending") {
        playbackMemory.delete(replay.simulationId);
      }
    };
  }, [lowData, named.replay, named.rules, replayId]);

  useEffect(() => {
    const replay = named.replay;
    if (!viewerOwnsAck(named, viewerUserId, canControl) || named.phase !== "resolving" || !replay) return;
    if (playback?.simulationId === replay.simulationId) return;
    if (resolvedReplayId !== replay.simulationId) return;
    if (!hasSeen(replay.simulationId) || acked.current.has(replay.simulationId)) return;
    acked.current.add(replay.simulationId);
    onAckRef.current(replay.simulationId);
  }, [canControl, named, named.phase, named.replay, playback, resolvedReplayId, viewerUserId]);

  useEffect(() => {
    if (named.phase !== "computer_aiming" || !named.computerIntent) {
      setAim(null);
      setAimNote(null);
      return;
    }
    const intent = named.computerIntent;
    const releaseKey = `${named.turnId}:${intent.decisionSeed}`;
    const seat = named.seats[named.activePlayerIndex];
    setAimNote(`${seat?.displayName ?? "Computer"} choosing a drop`);
    const showAim = window.setTimeout(() => {
      setAim(intent.dropPosition);
      setAimNote(intent.reasoning);
    }, 420);
    const press = window.setTimeout(() => setBuzzer(true), 1100);
    const release = window.setTimeout(() => {
      setBuzzer(false);
      if (!canControl || releasedTurn.current === releaseKey) return;
      releasedTurn.current = releaseKey;
      onReleaseRef.current();
    }, 1650);
    return () => {
      window.clearTimeout(showAim);
      window.clearTimeout(press);
      window.clearTimeout(release);
    };
    // A new snapshot object for the same decision must not restart the buzzer.
  }, [
    canControl,
    named.activePlayerIndex,
    named.computerIntent?.decisionSeed,
    named.computerIntent?.dropPosition,
    named.computerIntent?.reasoning,
    named.phase,
    named.seats[named.activePlayerIndex]?.displayName,
    named.turnId,
  ]);

  const holdOutcome = useMemo(
    () => outcomeHeld(named, playback, lowData),
    [lowData, named, playback, seenTick],
  );
  const visual = useMemo(
    () => buildDropZoneVisualData(named, playback, { holdOutcome }),
    [holdOutcome, named, playback],
  );
  const turnState = useMemo(
    () => buildCoinPusherTurnState(named, { holdOutcome }),
    [holdOutcome, named],
  );
  const onOutcomeHoldRef = useRef(onOutcomeHold);
  onOutcomeHoldRef.current = onOutcomeHold;
  useEffect(() => {
    const report = onOutcomeHoldRef.current;
    if (!report) return;
    const replay = named.replay;
    if (holdOutcome && replay) {
      report({
        playerId: replay.playerId,
        points: replay.pointsEarned,
        simulationId: replay.simulationId,
        dropId: replay.dropId,
      });
      return () => report(null);
    }
    report(null);
    return undefined;
  }, [holdOutcome, named.replay]);
  const active = visual.players[named.activePlayerIndex] ?? visual.activePlayer;
  const leader = [...visual.players].sort((a, b) =>
    named.quizEnabled
      ? b.totalCoinsCollected - a.totalCoinsCollected || b.score - a.score
      : b.score - a.score,
  )[0];
  const visibleHistory =
    holdOutcome && named.replay
      ? named.history.filter((drop) => drop.simulationId !== named.replay?.simulationId)
      : named.history;
  const highest = visibleHistory.reduce((max, drop) => Math.max(max, ...drop.pointValues, 0), 0);
  const hiddenCollected = holdOutcome ? named.replay?.collectedCoinIds.length ?? 0 : 0;
  const questionsPerMatch = named.rules.rounds * Math.max(1, named.seats.length);
  const stats = named.quizEnabled
    ? [
        ["On shelf", String(visual.boardState.coins.length)],
        ["Collected", String(Math.max(0, named.board.collectedCoinIds.length - hiddenCollected))],
        ["Leader", leader
          ? `${leader.displayName} · ${leader.totalCoinsCollected} coins`
          : "—"],
        ["Best coin", highest > 0 ? String(highest) : "—"],
        [
          "Question",
          `${Math.min(questionsPerMatch, (named.quizQuestionIndex ?? 0) + 1)}/${questionsPerMatch}`,
        ],
        ["Coin pushes", String(named.history.length)],
      ] as const
    : [
        ["On shelf", String(visual.boardState.coins.length)],
        ["Collected", String(Math.max(0, named.board.collectedCoinIds.length - hiddenCollected))],
        ["Leader", leader ? `${leader.displayName} ${leader.score}` : "—"],
        ["Best coin", highest > 0 ? String(highest) : "—"],
        ["This turn", String(turnState.turnTotal)],
        ["Drops", String(visual.dropsRemaining)],
        ["Turn", `${named.turnNumber}/${questionsPerMatch}`],
      ] as const;

  const acknowledge = (simulationId: string) => {
    if (!canControl || acked.current.has(simulationId)) return;
    acked.current.add(simulationId);
    markSeen(simulationId);
    setSeenTick((tick) => tick + 1);
    if (!viewerOwnsAck(named, viewerUserId, canControl) || named.replay?.simulationId !== simulationId) return;
    onAck(simulationId);
  };

  useEffect(() => {
    if (named.mode !== "daily_tournament") return;
    let cancelled = false;
    void fetch("/api/arena/drop-zone", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { dailyTournament?: DailyTournamentState } | null) => {
        if (!cancelled && json?.dailyTournament) {
          setDailyTournamentRemote(json.dailyTournament);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [named.mode, named.status]);

  const spectatorData: DropZoneSpectatorData = {
    gameId: named.matchId,
    matchTitle: named.dailyTournamentCode ? `DAILY OPEN · ${named.dailyTournamentCode}` : "TRC ARENA — DROP ZONE",
    matchStatus: named.status === "completed" ? "completed" : named.phase === "resolving" ? "between_turns" : "live",
    spectator: {
      spectatorId: viewerUserId || "spectator",
      displayName: "Spectator",
      joinedAt: 0,
      joinedMidGame: true,
      isReadOnly: true,
      canDropCoins: false,
      canControlPusher: false,
      canSubmitScore: false,
    },
    players: visual.players,
    activePlayer: active,
    turnState,
    boardState: visual.boardState,
    initialBoardState: visual.initialBoardState,
    finalBoardState: visual.finalBoardState,
    pusherState: visual.pusherState,
    pusherAtMs: visual.pusherAtMs,
    coinToDrop: visual.coinToDrop,
    dropPosition: visual.dropPosition,
    dropControlMode: visual.dropControlMode,
    fixedSlotCount: visual.fixedSlotCount,
    pusherConfig: visual.pusherConfig,
    machineConfig: visual.machineConfig,
    trajectoryConfig: visual.trajectoryConfig,
    simulationId: visual.simulationId,
    simulationSeed: visual.simulationSeed,
    collectedCoinIds: visual.collectedCoinIds,
    collectedCoins: visual.collectedCoins,
    pointsEarned: visual.pointsEarned,
    resultRevealAuthorised: visual.resultRevealAuthorised,
    coinEvents: visual.coinEvents,
    simulationFrames: visual.simulationFrames,
    liveEvents,
    winner: named.winnerId ? visual.players.find((player) => player.playerId === named.winnerId) ?? null : null,
  };

  const tournamentState: DailyTournamentState | null =
    named.mode === "daily_tournament"
      ? (() => {
          const dateKey = named.dailyDateKey ?? getUtcDateKey();
          const boardSeed = named.dailyBoardSeed ?? computeDailyBoardSeed(dateKey);
          const remote = dailyTournamentRemote;
          const hiddenDropCount = holdOutcome && named.replay ? 1 : 0;
          return {
            dateKey,
            tournamentCode: named.dailyTournamentCode ?? `TRC-${dateKey.replace(/-/g, "")}`,
            title: `Daily Seeded Open · ${dateKey}`,
            boardSeed,
            dropsTotal: named.rules.dropsPerTurn * named.rules.rounds,
            dropsUsed: named.quizEnabled
              ? named.status === "completed"
                ? named.rules.dropsPerTurn * named.rules.rounds
                : Math.min(
                    named.rules.dropsPerTurn * named.rules.rounds,
                    named.quizQuestionIndex ?? 0,
                  )
              : Math.max(0, named.history.length - hiddenDropCount),
            currentScore: visual.currentScore,
            coinsCollected: visual.activePlayer.totalCoinsCollected,
            bestScore: Math.max(remote?.bestScore ?? 0, named.status === "completed" ? visual.currentScore : 0),
            isComplete: named.status === "completed",
            leaderboard: remote?.leaderboard ?? [],
          };
        })()
      : null;

  return (
    <div className="space-y-3" data-testid="coin-pusher-stage">
      {canControl ? (
        <DropZoneVisual
          embedded
          data={visual}
          gameMode={
            named.mode === "daily_tournament"
              ? "daily_tournament"
              : named.seats.some((seat) => seat.isComputer)
                ? "solo"
                : "multiplayer"
          }
          tournament={tournamentState}
          lowData={lowData}
          muted={effectiveMuted}
          gameState="playing"
          turnState={turnState}
          computerAimTarget={aim}
          computerTurnStatus={aimNote}
          computerBuzzerActive={buzzer}
          onToggleMute={handleToggleMute}
          onToggleLowData={onToggleLowData}
          interactionLocked={!myTurn || dropLocked || named.status === "waiting" || named.phase !== "awaiting_drop"}
          onDropRequest={(request) => {
            if (dropPending.current || !myTurn || named.phase !== "awaiting_drop") return;
            dropPending.current = true;
            setDropLocked(true);
            void Promise.resolve(onDrop(request.dropPosition, request.slotIndex)).finally(() => {
              dropPending.current = false;
              setDropLocked(false);
            });
          }}
          onSimulationComplete={acknowledge}
        />
      ) : (
        <DropZoneSpectatorMode
          embedded
          data={spectatorData}
          lowData={lowData}
          muted={effectiveMuted}
          computerAimTarget={aim}
          computerTurnStatus={aimNote}
          computerBuzzerActive={buzzer}
          onToggleMute={handleToggleMute}
          onToggleLowData={onToggleLowData}
          onSimulationComplete={(simulationId) => {
            // A watcher records the fall locally so the shelf stays on the committed board.
            // Only the dropping player's browser sends the acknowledgement.
            if (acked.current.has(simulationId)) return;
            acked.current.add(simulationId);
            markSeen(simulationId);
            setSeenTick((tick) => tick + 1);
          }}
        />
      )}
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-7">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">
            <dt className="text-[10px] uppercase tracking-wider text-white/50">{label}</dt>
            <dd className="mt-1 font-semibold text-white">{value}</dd>
          </div>
        ))}
      </dl>
      {visibleHistory.length > 0 ? (
        <ol className="space-y-1 text-xs" data-testid="drop-log">
          {visibleHistory.slice(-6).reverse().map((drop) => {
            const name = visual.players.find((player) => player.playerId === drop.playerId)?.displayName ?? "Player";
            const detail =
              drop.pointsAwarded > 0 ? `${drop.pointValues.join(" + ")} = ${drop.pointsAwarded}` : "No coins fell";
            return (
              <li
                key={drop.dropId}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5"
              >
                <span className="text-white/80">{name}</span>
                <span className="font-semibold text-[#F5D061]">{detail}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {named.status === "waiting" ? (
        <p className="text-sm text-white/70">Waiting for the second player. The coin bed is already set and will not reset when they join.</p>
      ) : null}
      {named.status === "completed" ? (
        <p className="text-sm font-semibold text-[#F5D061]">
          {named.mode === "daily_tournament"
            ? `Daily Seeded Open run complete · ${Math.round(visual.activePlayer.score)} pts (${visual.activePlayer.totalCoinsCollected} coins) on Seed #${named.dailyBoardSeed ?? computeDailyBoardSeed(named.dailyDateKey ?? getUtcDateKey())}. Open the Trophy drawer to compare today's rankings.`
            : named.winnerId
              ? `${visual.players.find((player) => player.playerId === named.winnerId)?.displayName ?? "Winner"} takes the match.`
              : named.turnPoints === 0 && visual.players.every((player) => player.score === 0)
                ? "No coins were collected. The match ends level."
                : "The match ends level. Nobody takes a unique lead."}
        </p>
      ) : null}
    </div>
  );
}
