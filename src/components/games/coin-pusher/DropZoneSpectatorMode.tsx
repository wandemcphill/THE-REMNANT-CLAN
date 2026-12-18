'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BroadcastCameraShot,
  BroadcastCameraState,
  DropZoneSpectatorData,
  DropZoneVisualData,
  GameEvent,
} from '@/lib/games/coin-pusher/types';
import {
  DEFAULT_MACHINE_CONFIG,
  DEFAULT_PUSHER_CONFIG,
  DEFAULT_TRAJECTORY_CONFIG,
} from '@/lib/games/coin-pusher/engine';
import { DropZoneCameraDirector } from './DropZoneCameraDirector';
import { DropZoneBroadcastStudio } from './DropZoneBroadcastStudio';
import { DropZoneVisual } from './DropZoneVisual';

export interface DropZoneSpectatorModeProps {
  data: DropZoneSpectatorData;
  lowData?: boolean;
  muted?: boolean;
  dockExpanded?: boolean;
  /** Optional external camera shot override (e.g. from development fixture H) */
  forcedCameraShot?: BroadcastCameraShot | null;
  onCameraStateChange?: (state: BroadcastCameraState) => void;
  onSimulationComplete?: (simulationId: string) => void;
  onToggleMute?: () => void;
  onToggleLowData?: () => void;
  onSwitchMode?: () => void;
  embedded?: boolean;
  computerAimTarget?: number | null;
  computerTurnStatus?: string | null;
  computerBuzzerActive?: boolean;
  children?: React.ReactNode;
}

/**
 * Reusable LIVE TV-STYLE SPECTATOR component: <DropZoneSpectatorMode data={spectatorData} />.
 *
 * Strictly Read-Only:
 * - Renders the exact same 3D coin-pusher cabinet via <DropZoneVisual gameMode="spectator" />
 * - Hydrates mid-game boardState immediately so spectators never see an empty board
 * - Hides and blocks all player coin-drop, buzzer, targeting, pusher, and scoring controls
 * - Exposes data-spectator-readonly="true" and spectatorId for backend permission verification
 * - Drives an event-reactive Automatic Broadcast Camera Director with manual camera override
 */
export const DropZoneSpectatorMode: React.FC<DropZoneSpectatorModeProps> = ({
  data,
  lowData = false,
  muted = false,
  dockExpanded = false,
  forcedCameraShot = null,
  onCameraStateChange,
  onSimulationComplete,
  onToggleMute,
  onToggleLowData,
  onSwitchMode,
  embedded = false,
  computerAimTarget = null,
  computerTurnStatus = null,
  computerBuzzerActive = false,
  children,
}) => {
  const directorRef = useRef<DropZoneCameraDirector>(new DropZoneCameraDirector('studio', 550));
  const [cameraState, setCameraState] = useState<BroadcastCameraState>(() =>
    directorRef.current.getState(),
  );
  const [latestEvent, setLatestEvent] = useState<GameEvent | null>(
    data.liveEvents[data.liveEvents.length - 1] ?? null,
  );
  const processedEventIdsRef = useRef<Set<string>>(new Set());

  const syncDirectorState = useCallback(
    (next: BroadcastCameraState) => {
      setCameraState(next);
      onCameraStateChange?.(next);
    },
    [onCameraStateChange],
  );

  // Allow fixtures or host controllers to demonstrate manual camera override cleanly
  useEffect(() => {
    if (forcedCameraShot) {
      const next = directorRef.current.selectManualShot(forcedCameraShot);
      syncDirectorState(next);
    }
  }, [forcedCameraShot, syncDirectorState]);

  // Process incoming authoritative GameEvents from host / realtime stream with strict eventId deduplication
  useEffect(() => {
    for (const ev of data.liveEvents) {
      if (processedEventIdsRef.current.has(ev.eventId)) continue;
      processedEventIdsRef.current.add(ev.eventId);
      setLatestEvent(ev);
      const next = directorRef.current.handleGameEvent(
        ev,
        data.activePlayer.orderIndex,
        ev.timestamp,
      );
      syncDirectorState(next);
    }
  }, [data.liveEvents, data.activePlayer.orderIndex, syncDirectorState]);

  const handleSceneGameEvent = useCallback(
    (ev: GameEvent) => {
      if (processedEventIdsRef.current.has(ev.eventId)) return;
      processedEventIdsRef.current.add(ev.eventId);
      setLatestEvent(ev);
      const next = directorRef.current.handleGameEvent(
        ev,
        data.activePlayer.orderIndex,
        ev.timestamp,
      );
      syncDirectorState(next);
    },
    [data.activePlayer.orderIndex, syncDirectorState],
  );

  const handleSelectManualShot = useCallback(
    (shot: BroadcastCameraShot) => {
      const next = directorRef.current.selectManualShot(shot);
      syncDirectorState(next);
    },
    [syncDirectorState],
  );

  const handleRestoreAutoDirector = useCallback(() => {
    const next = directorRef.current.restoreAutoDirector('front');
    syncDirectorState(next);
  }, [syncDirectorState]);

  // Strict read-only guard — spectators can NEVER submit drops or modify state
  const blockedDropRequest = useCallback(() => {
    // Intentionally blocked: Spectator mode is strictly read-only.
  }, []);

  // Adapt DropZoneSpectatorData into the unified DropZoneVisualData contract
  const visualData: DropZoneVisualData = useMemo(
    () => ({
      gameId: data.gameId,
      turnId: data.turnState.turnId,
      activePlayer: data.activePlayer,
      players: data.players,
      currentScore: data.turnState.currentScore,
      previousScore: data.turnState.previousScore,
      dropsRemaining: data.turnState.dropsRemaining,
      dropsPerTurn: data.turnState.dropsPerTurn,
      dropId: data.simulationId,
      dropPosition: data.dropPosition,
      dropControlMode: data.dropControlMode,
      fixedSlotCount: data.fixedSlotCount,
      coinToDrop: data.coinToDrop,
      dropPhase: data.turnState.dropPhase,
      boardState: data.boardState,
      initialBoardState: data.initialBoardState,
      pusherState: data.pusherState,
      pusherAtMs: data.pusherAtMs,
      pusherConfig: data.pusherConfig ?? DEFAULT_PUSHER_CONFIG,
      machineConfig: data.machineConfig ?? DEFAULT_MACHINE_CONFIG,
      collectedCoinIds: data.collectedCoinIds,
      collectedCoins: data.collectedCoins,
      pointsEarned: data.pointsEarned,
      turnTotal: data.turnState.turnTotal,
      finalBoardState: data.finalBoardState,
      resultRevealAuthorised: data.resultRevealAuthorised,
      simulationId: data.simulationId,
      simulationSeed: data.simulationSeed,
      trajectoryConfig: data.trajectoryConfig ?? DEFAULT_TRAJECTORY_CONFIG,
      coinEvents: data.coinEvents,
      animationPhase: data.simulationId ? 'upper_descent' : 'idle',
      simulationFrames: data.simulationFrames,
    }),
    [data],
  );

  return (
    <div
      data-testid="dropzone-spectator-mode"
      data-spectator-id={data.spectator.spectatorId}
      data-spectator-readonly={String(data.spectator.isReadOnly)}
      className={embedded ? "relative h-[clamp(360px,calc(100dvh-22rem),640px)] w-full overflow-hidden" : "relative h-screen w-screen overflow-hidden"}
    >
      <DropZoneVisual
        data={visualData}
        gameMode="spectator"
        spectator={data.spectator}
        hideDefaultHud={true}
        lowData={lowData}
        muted={muted}
        gameState="playing"
        cameraPreset={cameraState.activeShot}
        focusPlayerIndex={data.activePlayer.orderIndex}
        showPodiums={true}
        broadcastMode={true}
        dockExpanded={dockExpanded}
        embedded={embedded}
        computerAimTarget={computerAimTarget}
        computerTurnStatus={computerTurnStatus}
        computerBuzzerActive={computerBuzzerActive}
        onDropRequest={blockedDropRequest}
        onSimulationComplete={onSimulationComplete}
        onToggleMute={onToggleMute}
        onGameEvent={handleSceneGameEvent}
      >
        <DropZoneBroadcastStudio
          spectatorData={data}
          cameraState={cameraState}
          muted={muted}
          lowData={lowData}
          latestEvent={latestEvent}
          onSelectManualShot={handleSelectManualShot}
          onRestoreAutoDirector={handleRestoreAutoDirector}
          onToggleMute={() => onToggleMute?.()}
          onToggleLowData={() => onToggleLowData?.()}
          onSwitchMode={onSwitchMode}
          dockExpanded={dockExpanded}
          embedded={embedded}
        />
        {children}
      </DropZoneVisual>
    </div>
  );
};
