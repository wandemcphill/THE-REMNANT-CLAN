'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Bot, RotateCcw, Trophy } from 'lucide-react';
import type {
  BroadcastCameraShot,
  ComputerDifficulty,
  DropRequestPayload,
  DropZoneVisualData,
  GameEvent,
  Player,
  TurnState,
} from '@/lib/games/coin-pusher/types';
import { DropZoneComputerOpponent } from '@/lib/games/coin-pusher/computer';
import { DropZoneVisual, type GameShellState } from './DropZoneVisual';

export interface DropZoneSoloModeProps {
  data: DropZoneVisualData;
  difficulty: ComputerDifficulty;
  turnState: TurnState;
  lowData?: boolean;
  muted?: boolean;
  gameState: GameShellState;
  cameraPreset?: BroadcastCameraShot;
  showPodiums?: boolean;
  broadcastMode?: boolean;
  dockExpanded?: boolean;
  onGameStateChange: (next: GameShellState) => void;
  onDropRequest: (request: DropRequestPayload) => void;
  onSimulationComplete: (simulationId: string) => void;
  onSelectFixedSlot?: (slotIndex: number, normalizedPosition: number) => void;
  onToggleMute: () => void;
  onToggleLowData: () => void;
  onToggleBroadcast: () => void;
  onResetGame: () => void;
  onResetBoard: () => void;
  onChangeDifficulty: (difficulty: ComputerDifficulty) => void;
  onSwitchMode: () => void;
  onGameEvent?: (event: GameEvent) => void;
  children?: React.ReactNode;
}

/**
 * Complete Solo vs Computer experience wrapping the shared DropZoneVisual 3D machine.
 * Executes the full 11-step Computer Turn Presentation:
 * highlight podium -> display name/avatar/drops -> animate targeting rail to chosen position ->
 * lock drop lane -> animate buzzer activation -> drop real coin via onDropRequest ->
 * play back genuine 3D physics, pusher sweep, pit collection, and score update.
 */
export const DropZoneSoloMode: React.FC<DropZoneSoloModeProps> = ({
  data,
  difficulty,
  turnState,
  lowData = false,
  muted = false,
  gameState,
  cameraPreset = 'auto',
  showPodiums = true,
  broadcastMode = false,
  dockExpanded = false,
  onGameStateChange,
  onDropRequest,
  onSimulationComplete,
  onSelectFixedSlot,
  onToggleMute,
  onToggleLowData,
  onToggleBroadcast,
  onResetGame,
  onResetBoard,
  onChangeDifficulty,
  onSwitchMode,
  onGameEvent,
  children,
}) => {
  const aiRef = useRef<DropZoneComputerOpponent>(new DropZoneComputerOpponent(difficulty));
  const [computerAimTarget, setComputerAimTarget] = useState<number | null>(null);
  const [computerTurnStatus, setComputerTurnStatus] = useState<string | null>(null);
  const [computerBuzzerActive, setComputerBuzzerActive] = useState(false);

  const dropCounterRef = useRef(0);
  const onDropRequestRef = useRef(onDropRequest);
  onDropRequestRef.current = onDropRequest;
  const onGameEventRef = useRef(onGameEvent);
  onGameEventRef.current = onGameEvent;

  useEffect(() => {
    aiRef.current = new DropZoneComputerOpponent(difficulty);
  }, [difficulty]);

  // Track recent pusher positions so AI can analyze pusher movement cadence
  useEffect(() => {
    aiRef.current.recordPusherPosition(data.pusherState.zPosition);
  }, [data.pusherState.zPosition]);

  // Orchestrate Computer Opponent's visible turn presentation whenever it is the AI's turn to drop
  useEffect(() => {
    if (
      gameState !== 'playing' ||
      turnState.isMatchComplete ||
      !data.activePlayer.isComputer ||
      data.dropPhase !== 'ready' ||
      data.dropsRemaining <= 0
    ) {
      if (!data.activePlayer.isComputer) {
        setComputerAimTarget(null);
        setComputerTurnStatus(null);
        setComputerBuzzerActive(false);
      }
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const decisionSeed =
      ((turnState.turnNumber * 73856093) ^
        (++dropCounterRef.current * 19349663) ^
        Math.round((data.pusherState.phase + 1) * 10000)) >>>
      0;

    setComputerTurnStatus(`${data.activePlayer.displayName} analyzing coin bed...`);

    const decision = aiRef.current.decideDrop({
      boardState: data.boardState,
      pusherState: data.pusherState,
      pusherConfig: data.pusherConfig,
      machineConfig: data.machineConfig,
      trajectoryConfig: data.trajectoryConfig,
      coinToDrop: data.coinToDrop,
      dropControlMode: data.dropControlMode,
      fixedSlotCount: data.fixedSlotCount,
      players: data.players,
      decisionSeed,
    });

    // Step 4–5: Animate targeting carriage smoothly to chosen drop lane
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setComputerAimTarget(decision.selectedDropPosition);
        setComputerTurnStatus(
          `${data.activePlayer.displayName}: ${decision.reasoning}`,
        );
      }, 360),
    );

    // Step 6: Lock target & animate podium + console buzzer activation
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setComputerBuzzerActive(true);
        setComputerTurnStatus(
          `${data.activePlayer.displayName} pressing buzzer (pos ${decision.selectedDropPosition.toFixed(2)})`,
        );
        onGameEventRef.current?.({
          eventId: `cpu-req-${data.turnId}-${dropCounterRef.current}`,
          simulationId: null,
          type: 'dropRequested',
          timestamp: Date.now(),
          gameId: data.gameId,
          turnId: data.turnId,
          playerId: data.activePlayer.playerId,
          dropPosition: decision.selectedDropPosition,
          message: `${data.activePlayer.displayName} locked drop lane`,
        });
      }, 1050),
    );

    // Step 7: Submit drop request through the exact same authoritative drop path as human players
    timers.push(
      window.setTimeout(() => {
        if (cancelled) return;
        setComputerBuzzerActive(false);
        onDropRequestRef.current({
          gameId: data.gameId,
          turnId: data.turnId,
          playerId: data.activePlayer.playerId,
          dropPosition: decision.selectedDropPosition,
          slotIndex: decision.slotIndex,
          dropControlMode: data.dropControlMode,
          requestedAt: Date.now(),
        });
      }, 1340),
    );

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [
    gameState,
    turnState.isMatchComplete,
    turnState.turnNumber,
    data.activePlayer.playerId,
    data.activePlayer.isComputer,
    data.activePlayer.displayName,
    data.dropPhase,
    data.dropsRemaining,
    data.boardState,
    data.pusherState,
    data.pusherConfig,
    data.machineConfig,
    data.trajectoryConfig,
    data.coinToDrop,
    data.dropControlMode,
    data.fixedSlotCount,
    data.players,
    data.gameId,
    data.turnId,
  ]);

  const sortedPlayers: Player[] = [...data.players].sort((a, b) => b.score - a.score);
  const winner = sortedPlayers[0];
  const isTie = sortedPlayers.length >= 2 && sortedPlayers[0].score === sortedPlayers[1].score;

  return (
    <DropZoneVisual
      data={data}
      gameMode="solo"
      lowData={lowData}
      muted={muted}
      gameState={gameState}
      cameraPreset={cameraPreset}
      focusPlayerIndex={data.activePlayer.orderIndex}
      showPodiums={showPodiums}
      broadcastMode={broadcastMode}
      dockExpanded={dockExpanded}
      computerAimTarget={computerAimTarget}
      computerTurnStatus={computerTurnStatus}
      computerBuzzerActive={computerBuzzerActive}
      turnState={turnState}
      onGameStateChange={onGameStateChange}
      onDropRequest={onDropRequest}
      onSimulationComplete={onSimulationComplete}
      onSelectFixedSlot={onSelectFixedSlot}
      onToggleMute={onToggleMute}
      onToggleLowData={onToggleLowData}
      onToggleBroadcast={onToggleBroadcast}
      onResetGame={onResetGame}
      onResetBoard={onResetBoard}
      onSwitchMode={onSwitchMode}
      onGameEvent={onGameEvent}
    >
      {/* SOLO DIFFICULTY & MATCH COMPLETION WINNER PRESENTATION */}
      {turnState.isMatchComplete && gameState === 'playing' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Solo Match Complete"
          data-testid="solo-winner-modal"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/84 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/50 bg-[#0A0F1A] p-6 text-center shadow-[0_24px_65px_rgba(0,0,0,0.9)]">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#D4AF37]/60 bg-[#1B170A]">
              <Trophy className="h-6 w-6 text-[#F5D061]" />
            </div>
            <div className="font-display text-xs font-bold tracking-[0.2em] text-[#38BDF8]">
              SOLO MATCH COMPLETE · {difficulty.toUpperCase()} AI
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-[#F5D061]">
              {isTie ? 'DRAW MATCH!' : `${winner.displayName} WINS!`}
            </h2>

            <div className="my-5 space-y-2 text-left">
              {sortedPlayers.map((p, idx) => (
                <div
                  key={p.playerId}
                  className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 ${
                    idx === 0
                      ? 'border-[#D4AF37]/65 bg-[#171F33]'
                      : 'border-[#1E293B] bg-[#0F1523]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num text-xs font-bold text-[#94A3B8]">
                      #{idx + 1}
                    </span>
                    <span className="font-semibold text-white">{p.displayName}</span>
                    {p.isComputer && <Bot className="h-3.5 w-3.5 text-[#38BDF8]" />}
                  </div>
                  <div className="font-mono-num text-lg font-bold text-[#F5D061]">
                    {Math.round(p.score)} pts
                  </div>
                </div>
              ))}
            </div>

            <div className="mb-4 flex items-center justify-center gap-1.5">
              {(['easy', 'normal', 'hard'] as const).map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => onChangeDifficulty(diff)}
                  className={`rounded border px-3 py-1 text-xs font-semibold capitalize ${
                    difficulty === diff
                      ? 'border-[#38BDF8] bg-[#2563EB] text-white'
                      : 'border-[#334155] bg-[#111827] text-[#CBD5E1]'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>

            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onResetGame}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#D4AF37] py-2.5 font-display text-sm font-bold text-[#07090E] hover:bg-[#E7C65B]"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Rematch</span>
              </button>
              <button
                type="button"
                onClick={onSwitchMode}
                className="flex-1 rounded-lg border border-[#334155] bg-[#111827] py-2.5 font-display text-sm font-semibold text-[#E2E8F0] hover:border-[#38BDF8]"
              >
                Switch Mode
              </button>
            </div>
          </div>
        </div>
      )}
      {children}
    </DropZoneVisual>
  );
};
