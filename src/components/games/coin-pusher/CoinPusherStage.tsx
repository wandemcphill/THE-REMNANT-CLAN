"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DeterministicSimulationController } from "@/lib/games/coin-pusher/engine/DeterministicSimulationController";
import { DEFAULT_MACHINE_CONFIG, DEFAULT_TRAJECTORY_CONFIG } from "@/lib/games/coin-pusher/engine/config";
import {
  buildCoinPusherTurnState,
  buildDropZoneVisualData,
  type CoinPusherPlayback,
} from "@/lib/games/coin-pusher/view";
import type { CoinPusherMatchState } from "@/lib/games/coin-pusher/match";
import { pusherConfigFor } from "@/lib/games/coin-pusher/match";
import type { DropZoneSpectatorData } from "@/lib/games/coin-pusher/types";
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
  profilesById?: Record<string, CoinPusherProfile>;
  onDrop: (dropPosition: number, slotIndex?: number) => void;
  onAck: (simulationId: string) => void;
  onReleaseComputer: () => void;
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

function markSeen(simulationId: string): void {
  try {
    sessionStorage.setItem(seenKey(simulationId), "1");
  } catch {
    // Private browsing can block storage. The score is already on the server.
  }
}

export function CoinPusherStage({
  state,
  viewerUserId,
  readOnly = false,
  lowData = false,
  profilesById,
  onDrop,
  onAck,
  onReleaseComputer,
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
  const [playback, setPlayback] = useState<CoinPusherPlayback | null>(null);
  const [aim, setAim] = useState<number | null>(null);
  const [buzzer, setBuzzer] = useState(false);
  const [aimNote, setAimNote] = useState<string | null>(null);
  const releasedTurn = useRef<string | null>(null);
  const acked = useRef(new Set<string>());
  const onAckRef = useRef(onAck);
  const onReleaseRef = useRef(onReleaseComputer);
  onAckRef.current = onAck;
  onReleaseRef.current = onReleaseComputer;

  useEffect(() => {
    const replay = named.replay;
    if (!replay || lowData) {
      setPlayback(null);
      return;
    }
    if (hasSeen(replay.simulationId)) {
      setPlayback(null);
      return;
    }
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
    markSeen(replay.simulationId);
    if (localIds !== serverIds) {
      setPlayback(null);
      return;
    }
    setPlayback({
      simulationId: replay.simulationId,
      frames: result.frames,
      coinEvents: result.coinEvents,
    });
  }, [lowData, named.replay, named.rules]);

  useEffect(() => {
    const replay = named.replay;
    if (!canControl || named.phase !== "resolving" || !replay) return;
    if (playback?.simulationId === replay.simulationId) return;
    if (!hasSeen(replay.simulationId) || acked.current.has(replay.simulationId)) return;
    acked.current.add(replay.simulationId);
    onAckRef.current(replay.simulationId);
  }, [canControl, named.phase, named.replay, playback]);

  useEffect(() => {
    if (!canControl || named.phase !== "computer_aiming" || !named.computerIntent) return;
    if (releasedTurn.current === named.turnId) return;
    const intent = named.computerIntent;
    const seat = named.seats[named.activePlayerIndex];
    setAimNote(`${seat?.displayName ?? "Computer"} choosing a drop`);
    const showAim = window.setTimeout(() => {
      setAim(intent.dropPosition);
      setAimNote(intent.reasoning);
    }, 420);
    const press = window.setTimeout(() => setBuzzer(true), 1100);
    const release = window.setTimeout(() => {
      setBuzzer(false);
      releasedTurn.current = named.turnId;
      onReleaseRef.current();
    }, 1650);
    return () => {
      window.clearTimeout(showAim);
      window.clearTimeout(press);
      window.clearTimeout(release);
    };
  }, [canControl, named.activePlayerIndex, named.computerIntent, named.phase, named.seats, named.turnId]);

  const visual = useMemo(() => buildDropZoneVisualData(named, playback), [named, playback]);
  const turnState = useMemo(() => buildCoinPusherTurnState(named), [named]);
  const active = visual.players[named.activePlayerIndex] ?? visual.activePlayer;
  const leader = [...visual.players].sort((a, b) => b.score - a.score)[0];
  const highest = named.history.reduce((max, drop) => Math.max(max, ...drop.pointValues, 0), 0);
  const stats = [
    ["On shelf", String(named.board.coins.length)],
    ["Collected", String(named.board.collectedCoinIds.length)],
    ["Leader", leader ? `${leader.displayName} ${leader.score}` : "—"],
    ["Best coin", highest > 0 ? String(highest) : "—"],
    ["This turn", String(named.turnPoints)],
    ["Drops", String(named.dropsRemaining)],
    ["Turn", `${named.turnNumber}/${named.rules.rounds * Math.max(1, named.seats.length)}`],
  ] as const;

  const acknowledge = (simulationId: string) => {
    if (!canControl || acked.current.has(simulationId)) return;
    acked.current.add(simulationId);
    onAck(simulationId);
  };

  const spectatorData: DropZoneSpectatorData = {
    gameId: named.matchId,
    matchTitle: "TRC ARENA — DROP ZONE",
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
    coinToDrop: visual.coinToDrop,
    dropPosition: visual.dropPosition,
    dropControlMode: visual.dropControlMode,
    simulationId: visual.simulationId,
    simulationSeed: visual.simulationSeed,
    collectedCoinIds: visual.collectedCoinIds,
    collectedCoins: visual.collectedCoins,
    pointsEarned: visual.pointsEarned,
    resultRevealAuthorised: visual.resultRevealAuthorised,
    coinEvents: visual.coinEvents,
    simulationFrames: visual.simulationFrames,
    liveEvents: [],
    winner: named.winnerId ? visual.players.find((player) => player.playerId === named.winnerId) ?? null : null,
  };

  return (
    <div className="space-y-3" data-testid="coin-pusher-stage">
      {canControl ? (
        <DropZoneVisual
          embedded
          data={visual}
          gameMode={named.seats.some((seat) => seat.isComputer) ? "solo" : "multiplayer"}
          lowData={lowData}
          gameState={named.status === "waiting" ? "paused" : "playing"}
          turnState={turnState}
          computerAimTarget={aim}
          computerTurnStatus={aimNote}
          computerBuzzerActive={buzzer}
          onDropRequest={(request) => {
            if (!canControl || named.phase !== "awaiting_drop") return;
            onDrop(request.dropPosition, request.slotIndex);
          }}
          onSimulationComplete={acknowledge}
        />
      ) : (
        <DropZoneSpectatorMode
          embedded
          data={spectatorData}
          lowData={lowData}
          onSimulationComplete={() => {
            // Spectators never acknowledge or score. The seated client does.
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
      {named.status === "waiting" ? (
        <p className="text-sm text-white/70">Waiting for the second player. The coin bed is already set and will not reset when they join.</p>
      ) : null}
      {named.status === "completed" ? (
        <p className="text-sm font-semibold text-[#F5D061]">
          {named.winnerId
            ? `${visual.players.find((player) => player.playerId === named.winnerId)?.displayName ?? "Winner"} takes the match.`
            : named.turnPoints === 0 && visual.players.every((player) => player.score === 0)
              ? "No coins were collected. The match ends level."
              : "The match ends level. Nobody takes a unique lead."}
        </p>
      ) : null}
    </div>
  );
}
