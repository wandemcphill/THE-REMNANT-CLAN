'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AnimationPhase,
  BroadcastCameraShot,
  CoinSimulationEvent,
  DailyTournamentState,
  DropRequestPayload,
  DropZoneVisualData,
  GameEvent,
  GameMode,
  Spectator,
  TurnState,
} from '@/lib/games/coin-pusher/types';
import { DropZoneSceneEngine } from './DropZoneScene';
import { DropZoneAudioEngine } from './DropZoneAudio';
import type { PusherStrokeStopType } from './audioReverb';
import { mapCoinSimulationEventToGameEvent } from '@/lib/games/coin-pusher/engine/eventBridge';
import { CoinScoringDisplay, type FloatingScorePopup } from './CoinScoringDisplay';

export type GameShellState = 'title' | 'playing' | 'paused' | 'gameover';

export interface DropZoneVisualProps {
  data: DropZoneVisualData;
  /** Active game experience rendered on the shared 3D machine */
  gameMode?: GameMode;
  /** Read-only spectator descriptor when gameMode === 'spectator' */
  spectator?: Spectator | null;
  lowData?: boolean;
  muted?: boolean;
  onDropRequest: (request: DropRequestPayload) => void;
  // Optional host integration hooks
  onSimulationComplete?: (simulationId: string) => void;
  onSelectFixedSlot?: (slotIndex: number, normalizedPosition: number) => void;
  onToggleMute?: () => void;
  onToggleLowData?: () => void;
  onResetGame?: () => void;
  onResetBoard?: () => void;
  gameState?: GameShellState;
  onGameStateChange?: (next: GameShellState) => void;
  cameraPreset?: BroadcastCameraShot;
  focusPlayerIndex?: number;
  showPodiums?: boolean;
  broadcastMode?: boolean;
  onToggleBroadcast?: () => void;
  /** Hides standard player HUD when wrapped by DropZoneBroadcastStudio in Spectator Mode */
  hideDefaultHud?: boolean;
  /** Computer opponent animated drop target coordinate (-1..+1) */
  computerAimTarget?: number | null;
  /** Computer opponent turn status text */
  computerTurnStatus?: string | null;
  /** True briefly while computer opponent presses its podium buzzer */
  computerBuzzerActive?: boolean;
  /** Optional TurnState for turn progress / match completion */
  turnState?: TurnState;
  /** Optional Daily Tournament state for community leaderboard & badge */
  tournament?: DailyTournamentState | null;
  /** Opens mode selector modal */
  onSwitchMode?: () => void;
  /** Quick launch a specific mode directly from the Title Screen */
  onQuickLaunchMode?: (mode: GameMode) => void;
  /** Emits canonical GameEvents for Broadcast Camera Director / TRC realtime hooks */
  onGameEvent?: (event: GameEvent) => void;
  /** Optional bottom safe-area offset when host renders a collapsible Director Dock */
  dockExpanded?: boolean;
  /** Fit inside the TRC arena page instead of taking over the browser viewport. */
  embedded?: boolean;
  /** Seated player whose turn it is not. The buzzer stays visible but cannot release a coin. */
  interactionLocked?: boolean;
  children?: React.ReactNode;
}

/**
 * Reusable TRC Arena — Drop Zone 3D Visual Component.
 * Accepts authoritative DropZoneVisualData from the parent application, renders the
 * real-time 3D coin-pusher studio, and emits validated player drop requests via
 * onDropRequest without ever independently awarding points.
 */
export const DropZoneVisual: React.FC<DropZoneVisualProps> = ({
  data,
  gameMode = 'multiplayer',
  spectator = null,
  lowData = false,
  muted = false,
  onDropRequest,
  onSimulationComplete,
  onSelectFixedSlot,
  onToggleMute,
  onToggleLowData,
  onResetGame,
  onResetBoard,
  gameState: controlledGameState,
  onGameStateChange,
  cameraPreset = 'auto',
  focusPlayerIndex = 0,
  showPodiums = true,
  broadcastMode = false,
  onToggleBroadcast,
  hideDefaultHud = false,
  computerAimTarget = null,
  computerTurnStatus = null,
  computerBuzzerActive = false,
  tournament = null,
  onSwitchMode,
  onQuickLaunchMode,
  onGameEvent,
  dockExpanded = false,
  embedded = false,
  interactionLocked = false,
  children,
}) => {
  const isReadOnlySpectator = gameMode === 'spectator' || Boolean(spectator?.isReadOnly);
  const isComputerActive = Boolean(data.activePlayer.isComputer);
  const [internalGameState, setInternalGameState] = useState<GameShellState>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'playing';
    }
    return 'title';
  });

  const gameState = controlledGameState ?? internalGameState;
  const setGameState = useCallback(
    (next: GameShellState) => {
      if (onGameStateChange) {
        onGameStateChange(next);
      } else {
        setInternalGameState(next);
      }
    },
    [onGameStateChange],
  );

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DropZoneSceneEngine | null>(null);
  const audioRef = useRef<DropZoneAudioEngine | null>(null);
  const indicatorBarRef = useRef<HTMLDivElement | null>(null);

  // Store latest props/callbacks in refs so React HUD re-renders never tear down WebGL
  const dataRef = useRef(data);
  dataRef.current = data;
  const onDropRequestRef = useRef(onDropRequest);
  onDropRequestRef.current = onDropRequest;
  const onSimulationCompleteRef = useRef(onSimulationComplete);
  onSimulationCompleteRef.current = onSimulationComplete;
  const onGameEventRef = useRef(onGameEvent);
  onGameEventRef.current = onGameEvent;
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [webglError, setWebglError] = useState<string>('');
  const [sceneEpoch, setSceneEpoch] = useState(0);
  const recoveringRef = useRef(false);
  const recoveriesRef = useRef(0);
  const [buzzerPressed, setBuzzerPressed] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const selectedSlotRef = useRef(0);
  selectedSlotRef.current = selectedSlot;
  const [animationPhase, setAnimationPhase] = useState<AnimationPhase>('idle');
  const [popups, setPopups] = useState<FloatingScorePopup[]>([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [cabinetMuted, setCabinetMuted] = useState(false);
  const audioMuted = onToggleMute ? muted : muted || cabinetMuted;
  const handleToggleMute = useCallback(() => {
    if (onToggleMute) {
      onToggleMute();
    } else {
      setCabinetMuted((value) => !value);
    }
  }, [onToggleMute]);
  const [turnBanner, setTurnBanner] = useState<{
    points: number;
    coinsCount: number;
    playerName: string;
    visible: boolean;
  } | null>(null);

  const bannerTimerRef = useRef<number>(0);

  // Mirror state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = gameState;
    return () => {
      delete document.body.dataset.state;
    };
  }, [gameState]);

  // Initialize Web Audio once
  useEffect(() => {
    const audio = new DropZoneAudioEngine();
    audio.setMuted(muted || cabinetMuted);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(audioMuted);
  }, [audioMuted]);

  const handleCoinEvent = useCallback((ev: CoinSimulationEvent) => {
    audioRef.current?.handleCoinEvent(ev);

    const mapped = mapCoinSimulationEventToGameEvent(ev, {
      gameId: dataRef.current.gameId,
      turnId: dataRef.current.turnId,
      simulationId: dataRef.current.simulationId,
      playerId: dataRef.current.activePlayer.playerId,
    });
    if (mapped) {
      onGameEventRef.current?.(mapped);
    }

    if (ev.type === 'pit_collect' && dataRef.current.resultRevealAuthorised) {
      const val = ev.pointValue ?? 1;
      const tier = ev.visualTier ?? 'bronze';
      const baseX = Math.max(22, Math.min(78, 50 + (ev.position.x / 2.2) * 26));
      const id = `${ev.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setPopups((prev) => {
        const recent = prev.slice(-7);
        const lane = recent.length % 4;
        const offsetYPx = lane * 34;
        const nudge = lane % 2 === 0 ? -3.5 : 3.5;
        const offsetXPercent = Math.max(18, Math.min(82, baseX + nudge));
        return [...recent, { id, pointValue: val, visualTier: tier, offsetXPercent, offsetYPx }];
      });
      window.setTimeout(() => {
        setPopups((prev) => prev.filter((p) => p.id !== id));
      }, 1500);
    }
  }, []);

  const handlePlaybackComplete = useCallback((simulationId: string) => {
    const latest = dataRef.current;
    if (latest.resultRevealAuthorised) {
      audioRef.current?.playScoreReveal(latest.pointsEarned);
      setTurnBanner({
        points: latest.pointsEarned,
        coinsCount: latest.collectedCoins.length,
        playerName: latest.activePlayer.displayName,
        visible: true,
      });
      window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => {
        setTurnBanner((prev) => (prev ? { ...prev, visible: false } : null));
      }, 2600);
    }
    onSimulationCompleteRef.current?.(simulationId);
  }, []);

  const handleIndicatorMove = useCallback((normX: number) => {
    if (indicatorBarRef.current) {
      const pct = ((normX + 1) * 0.5) * 100;
      indicatorBarRef.current.style.transform = `translate3d(${pct}%, 0, 0)`;
    }
  }, []);

  const handlePusherStroke = useCallback((stopType: PusherStrokeStopType, intensity: number) => {
    audioRef.current?.playPusherClank(stopType, intensity);
  }, []);

  // Mount WebGL Three.js scene once (and cleanly rebuild only if lowData toggles)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let engine: DropZoneSceneEngine | null = null;
    try {
      engine = new DropZoneSceneEngine({
        container: mount,
        initialData: dataRef.current,
        lowData,
        showPodiums,
        isTitleScreen: gameStateRef.current === 'title',
        callbacks: {
          onCoinEvent: handleCoinEvent,
          onPusherStroke: handlePusherStroke,
          onPlaybackComplete: handlePlaybackComplete,
          onAnimationPhaseChange: setAnimationPhase,
          onIndicatorMove: handleIndicatorMove,
          onWebGLContextError: (message) => {
            if (!message) {
              setWebglError('');
              return;
            }
            if (recoveringRef.current || recoveriesRef.current >= 3) {
              setWebglError(message);
              return;
            }
            recoveriesRef.current += 1;
            recoveringRef.current = true;
            setWebglError(message);
            setSceneEpoch((epoch) => epoch + 1);
          },
        },
      });
      sceneRef.current = engine;
      recoveringRef.current = false;
      setWebglError('');
    } catch (err) {
      recoveringRef.current = false;
      setWebglError(
        err instanceof Error
          ? `3D WebGL viewport unavailable: ${err.message}`
          : '3D WebGL viewport unavailable in this browser.',
      );
    }

    return () => {
      window.clearTimeout(bannerTimerRef.current);
      engine?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowData, sceneEpoch]);

  // Keep engine synced with authoritative data & UI switches without tearing down WebGL
  useEffect(() => {
    sceneRef.current?.applyVisualData(data);
    if (data.dropControlMode === 'fixed_slots' && indicatorBarRef.current) {
      const pct = ((data.dropPosition + 1) * 0.5) * 100;
      indicatorBarRef.current.style.transform = `translate3d(${pct}%, 0, 0)`;
    }
  }, [data]);

  useEffect(() => {
    sceneRef.current?.setTitleMode(gameState === 'title');
    sceneRef.current?.setPaused(gameState === 'paused');
  }, [gameState, sceneEpoch]);

  useEffect(() => {
    sceneRef.current?.setCameraPreset(cameraPreset, focusPlayerIndex);
  }, [cameraPreset, focusPlayerIndex, sceneEpoch]);

  useEffect(() => {
    sceneRef.current?.setShowPodiums(showPodiums);
  }, [showPodiums, sceneEpoch]);

  useEffect(() => {
    if (computerAimTarget !== null) {
      sceneRef.current?.setExternalTargetPosition(computerAimTarget);
      return;
    }
    if (
      data.dropControlMode === "fixed_slots" &&
      !isReadOnlySpectator &&
      !interactionLocked &&
      data.dropPhase === "ready" &&
      !isComputerActive
    ) {
      const count = data.fixedSlotCount ?? data.machineConfig.fixedDropSlots;
      const index = Math.max(0, Math.min(count - 1, selectedSlot));
      const norm = count <= 1 ? 0 : -1 + (2 * index) / (count - 1);
      sceneRef.current?.setExternalTargetPosition(norm);
      return;
    }
    sceneRef.current?.setExternalTargetPosition(null);
  }, [
    computerAimTarget,
    data.dropControlMode,
    data.dropPhase,
    data.fixedSlotCount,
    data.machineConfig.fixedDropSlots,
    interactionLocked,
    isComputerActive,
    isReadOnlySpectator,
    sceneEpoch,
    selectedSlot,
  ]);

  useEffect(() => {
    if (computerBuzzerActive) {
      audioRef.current?.playBuzzerPress();
      sceneRef.current?.triggerPodiumBuzzer(data.activePlayer.playerId);
    }
  }, [computerBuzzerActive, data.activePlayer.playerId]);

  const isBusy =
    data.dropPhase === 'requesting' ||
    data.dropPhase === 'upper_board' ||
    data.dropPhase === 'shelf_settling' ||
    data.dropPhase === 'collecting' ||
    (animationPhase !== 'idle' && animationPhase !== 'complete');

  const canDrop =
    !isReadOnlySpectator &&
    !interactionLocked &&
    !isComputerActive &&
    gameState === 'playing' &&
    !isBusy &&
    data.dropPhase === 'ready' &&
    data.dropsRemaining > 0;

  useEffect(() => {
    const armed =
      data.dropPhase === "ready" &&
      data.dropsRemaining > 0 &&
      (canDrop || isComputerActive || isReadOnlySpectator);
    sceneRef.current?.setCarriageArmed(armed);
  }, [canDrop, data.dropPhase, data.dropsRemaining, isComputerActive, isReadOnlySpectator, sceneEpoch]);

  const triggerStartFromTitle = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.playBuzzerPress();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGameState('playing');
  }, [setGameState]);

  const triggerBuzzerDrop = useCallback(() => {
    if (!canDrop || isReadOnlySpectator || isComputerActive) return;
    audioRef.current?.unlock();
    audioRef.current?.playBuzzerPress();
    sceneRef.current?.triggerPodiumBuzzer(data.activePlayer.playerId);

    setBuzzerPressed(true);
    window.setTimeout(() => setBuzzerPressed(false), 180);

    const slotCount = data.fixedSlotCount ?? data.machineConfig.fixedDropSlots;
    const slotIndex =
      data.dropControlMode === "fixed_slots"
        ? Math.max(0, Math.min(slotCount - 1, selectedSlot))
        : undefined;
    const rawDropPosition =
      slotIndex !== undefined
        ? slotCount <= 1
          ? 0
          : -1 + (2 * slotIndex) / (slotCount - 1)
        : (sceneRef.current?.getCurrentDropPosition() ?? 0);
    const dropPosition = Number.isFinite(rawDropPosition) ? rawDropPosition : 0;

    onDropRequestRef.current({
      gameId: data.gameId,
      turnId: data.turnId,
      playerId: data.activePlayer.playerId,
      dropPosition: Number(dropPosition.toFixed(4)),
      slotIndex,
      dropControlMode: data.dropControlMode,
      requestedAt: Date.now(),
    });
  }, [canDrop, data, selectedSlot]);

  const isReadOnlySpectatorRef = useRef(isReadOnlySpectator);
  isReadOnlySpectatorRef.current = isReadOnlySpectator;
  const isComputerActiveRef = useRef(isComputerActive);
  isComputerActiveRef.current = isComputerActive;
  const embeddedRef = useRef(embedded);
  embeddedRef.current = embedded;

  // Unified edge-triggered keyboard handler (Enter/Space on title, Space to drop, Esc/P to pause, M mute)
  useEffect(() => {
    const heldKeys = new Set<string>();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.repeat || heldKeys.has(e.code)) return;
      heldKeys.add(e.code);

      if (gameStateRef.current === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          triggerStartFromTitle();
        }
        return;
      }

      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }

      // Strictly block all player controls & pause overrides for read-only spectators
      if (isReadOnlySpectatorRef.current) {
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (embeddedRef.current) return;
        e.preventDefault();
        if (gameStateRef.current === 'playing') {
          setGameState('paused');
        } else if (gameStateRef.current === 'paused') {
          setGameState('playing');
        }
        return;
      }

      if (gameStateRef.current === 'playing' && !isComputerActiveRef.current) {
        if (e.code === 'Space') {
          e.preventDefault();
          triggerBuzzerDrop();
        } else if (
          dataRef.current.dropControlMode === 'fixed_slots' &&
          (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'KeyA' || e.code === 'KeyD')
        ) {
          e.preventDefault();
          const count = dataRef.current.fixedSlotCount ?? dataRef.current.machineConfig.fixedDropSlots;
          const delta = e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 1;
          const nextIdx = Math.max(0, Math.min(count - 1, selectedSlotRef.current + delta));
          const nextPos = count <= 1 ? 0 : -1 + (2 * nextIdx) / (count - 1);
          setSelectedSlot(nextIdx);
          onSelectFixedSlot?.(nextIdx, nextPos);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      heldKeys.delete(e.code);
    };

    const onBlur = () => {
      heldKeys.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [triggerStartFromTitle, triggerBuzzerDrop, setGameState, handleToggleMute, onSelectFixedSlot]);

  const slotCount = data.fixedSlotCount ?? data.machineConfig.fixedDropSlots;
  const followCommittedSlot = isComputerActive || data.dropPhase !== "ready";
  const activeSlotIdx = followCommittedSlot
    ? Math.round(((data.dropPosition + 1) / 2) * Math.max(1, slotCount - 1))
    : Math.max(0, Math.min(slotCount - 1, selectedSlot));
  const sortedFinalPlayers = [...data.players].sort((a, b) => b.score - a.score);

  return (
    <div
      className={
        embedded
          ? "relative h-[clamp(360px,calc(100dvh-22rem),640px)] w-full overflow-hidden bg-[#07090E]"
          : "relative h-screen w-screen overflow-hidden bg-[#07090E]"
      }
      data-testid="dropzone-root"
      data-game-mode={gameMode}
      data-spectator-readonly={String(isReadOnlySpectator)}
    >
      {/* ISOLATED FULL-BLEED 3D WEBGL CANVAS CONTAINER */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* WEBGL GRACEFUL FALLBACK BANNER */}
      {webglError && (
        <div
          role="alert"
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#07090E]/95 p-6"
        >
          <div className="max-w-md rounded-xl border border-[#D4AF37]/40 bg-[#0D1320] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-bold text-[#F5D061] mb-2">
              TRC Arena — 3D Viewport Notice
            </h2>
            <p className="text-sm text-[#CBD5E1] mb-4">{webglError}</p>
            <p className="text-xs text-[#94A3B8]">
              Authoritative game logic remains active. Try enabling hardware acceleration or Low-Data Mode.
            </p>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* BROADCAST TITLE SCREEN OVERLAY (Live 3D Studio Camera Visible Behind) */}
      {/* ===================================================================== */}
      {gameState === 'title' && (
        <div
          data-testid="title-screen"
          className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10"
        >
          {/* Subtle left-side scrim so title lockup has guaranteed WCAG contrast over studio lights */}
          <div
            className="pointer-events-none absolute inset-y-0 left-0 w-full sm:w-[52%] bg-gradient-to-r from-[#07090E]/92 via-[#07090E]/68 to-transparent"
            aria-hidden="true"
          />

          <div className="relative z-10 flex-1 flex flex-col justify-center max-w-xl">
            {/* Bespoke Inline SVG Broadcast Title Lockup */}
            <svg
              viewBox="0 0 460 176"
              className="w-full max-w-[430px] h-auto mb-5"
              role="img"
              aria-label="TRC Arena — Drop Zone"
            >
              <defs>
                <linearGradient id="trcGoldTitle" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#FEF08A" />
                  <stop offset="48%" stopColor="#D4AF37" />
                  <stop offset="100%" stopColor="#8C6710" />
                </linearGradient>
                <linearGradient id="trcBlueBar" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="100%" stopColor="#2563EB" stopOpacity="0.15" />
                </linearGradient>
              </defs>
              {/* Emblem diamond + top rail */}
              <polygon points="16,24 28,12 40,24 28,36" fill="none" stroke="#D4AF37" strokeWidth="2.5" />
              <polygon points="22,24 28,18 34,24 28,30" fill="#38BDF8" />
              <text
                x="52"
                y="30"
                fill="#38BDF8"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="700"
                fontSize="16"
                letterSpacing="4.5"
              >
                THE REMNANT CLAN ARENA
              </text>
              <rect x="14" y="46" width="380" height="2" fill="url(#trcBlueBar)" />
              {/* Primary title */}
              <text
                x="12"
                y="112"
                fill="url(#trcGoldTitle)"
                fontFamily="'Chakra Petch', sans-serif"
                fontWeight="700"
                fontSize="66"
                letterSpacing="2"
              >
                DROP ZONE
              </text>
              <rect x="14" y="130" width="160" height="3" fill="#D4AF37" />
              <text
                x="186"
                y="136"
                fill="#CBD5E1"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="600"
                fontSize="13"
                letterSpacing="2"
              >
                3D COIN PUSHER
              </text>
            </svg>

            <p className="text-sm sm:text-base text-[#CBD5E1] max-w-md leading-relaxed mb-7 hud-text-shadow">
              Time your drop through the steel pegboard onto a shared, shifting bed of
              multi-value coins. Every coin that stays on the shelf becomes the next player&apos;s
              opportunity.
            </p>

            {/* Primary Start CTA + Studio Mode Launchers */}
            <div className="pointer-events-auto flex flex-col gap-3 max-w-md">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={triggerStartFromTitle}
                  className="group relative inline-flex items-center justify-center gap-3 rounded-lg border border-[#F5D061]/80 bg-[#D4AF37] px-7 py-3.5 font-display text-base font-bold tracking-wider text-[#07090E] shadow-[0_12px_32px_rgba(212,175,55,0.35)] transition-transform duration-150 hover:bg-[#E5C158] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] whitespace-nowrap"
                >
                  <span>ENTER STUDIO</span>
                  <svg viewBox="0 0 20 20" className="w-4 h-4 fill-current" aria-hidden="true">
                    <path d="M7 4l8 6-8 6V4z" />
                  </svg>
                </button>

                {onQuickLaunchMode && (
                  <button
                    type="button"
                    data-testid="title-solo-btn"
                    onClick={() => {
                      audioRef.current?.unlock();
                      audioRef.current?.playBuzzerPress();
                      onQuickLaunchMode('solo');
                    }}
                    className="rounded-lg border border-[#38BDF8]/55 bg-[#0F1B33]/92 px-5 py-3.5 font-display text-sm font-bold tracking-wider text-[#7DD3FC] hover:bg-[#17284A] transition-colors whitespace-nowrap"
                  >
                    SOLO VS AI
                  </button>
                )}
              </div>

              {onQuickLaunchMode && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="title-spectator-btn"
                    onClick={() => {
                      audioRef.current?.unlock();
                      onQuickLaunchMode('spectator');
                    }}
                    className="rounded-md border border-[#EF4444]/50 bg-[#1B0F14]/92 px-4 py-2 font-display text-xs font-bold tracking-wider text-[#FCA5A5] hover:border-[#EF4444] hover:text-white transition-colors whitespace-nowrap"
                  >
                    WATCH LIVE (TV SPECTATOR)
                  </button>
                  <button
                    type="button"
                    data-testid="title-tournament-btn"
                    onClick={() => {
                      audioRef.current?.unlock();
                      audioRef.current?.playBuzzerPress();
                      onQuickLaunchMode('daily_tournament');
                    }}
                    className="rounded-md border border-[#10B981]/50 bg-[#0A1D18]/92 px-4 py-2 font-display text-xs font-bold tracking-wider text-[#6EE7B7] hover:border-[#10B981] hover:text-white transition-colors whitespace-nowrap"
                  >
                    DAILY TOURNAMENT
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Flat Single-Line Control Hint in Bottom Safe Margin */}
          <div className="relative z-10 text-xs text-[#94A3B8] tracking-wide">
            Space or Click Buzzer to Drop · 1–0 Camera Angles · H Controls · M Mute · Esc Pause
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ACTIVE GAMEPLAY BROADCAST HUD & PHYSICAL PLAYER BUZZER                */}
      {/* ===================================================================== */}
      {gameState !== 'title' && (
        <>
          {!hideDefaultHud ? (
            <CoinScoringDisplay
              embedded={embedded}
              data={data}
              popups={popups}
              lastTurnSummary={turnBanner}
              broadcastMode={broadcastMode}
              showLeaderboard={showLeaderboard}
              muted={audioMuted}
              lowData={lowData}
              gameMode={gameMode}
              tournament={tournament}
              onToggleBroadcast={() => onToggleBroadcast?.()}
              onToggleLeaderboard={() => setShowLeaderboard((v) => !v)}
              onToggleMute={handleToggleMute}
              onToggleLowData={() => onToggleLowData?.()}
              onPause={() => setGameState('paused')}
              onSwitchMode={onSwitchMode}
            />
          ) : (
            /* Keep floating +1/+5/+10/+25 pit score popups visible in Broadcast Spectator Mode */
            <div className={`pointer-events-none inset-x-0 z-30 h-44 ${embedded ? "absolute bottom-[28%]" : "fixed bottom-[28%] sm:bottom-[32%]"}`}>
              {popups.map((p) => (
                <div
                  key={p.id}
                  style={{
                    left: `${p.offsetXPercent}%`,
                    bottom: `${p.offsetYPx ?? 0}px`,
                  }}
                  className="animate-score-float absolute -translate-x-1/2 font-mono-num text-2xl sm:text-4xl font-bold tracking-tight text-[#F5D061] hud-text-shadow"
                >
                  +{Math.round(p.pointValue)}
                </div>
              ))}
            </div>
          )}

          {/* PHYSICAL PLAYER BUZZER & DROP POSITIONING CONSOLE (STRICTLY HIDDEN IN SPECTATOR MODE) */}
          {gameState === 'playing' && !isReadOnlySpectator && (
            <div
              className={`pointer-events-none z-30 flex justify-center px-3 transition-transform duration-200 ${
                embedded
                  ? "absolute inset-x-0 bottom-4"
                  : `fixed inset-x-0 ${dockExpanded ? "bottom-[175px] sm:bottom-[152px]" : "bottom-14 sm:bottom-16"}`
              }`}
            >
              <div className="pointer-events-auto flex flex-col sm:flex-row items-center gap-3 rounded-xl border border-[#D4AF37]/35 bg-[#090D16]/94 px-4 py-2.5 shadow-[0_14px_38px_rgba(0,0,0,0.78)] max-w-[94vw]">
                {/* Targeting Rail / Slot Selector */}
                <div className="flex flex-col gap-1.5 min-w-[200px] sm:min-w-[235px]">
                  <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#94A3B8]">
                    <span className="truncate max-w-[165px]">
                      {isComputerActive
                        ? computerTurnStatus ?? `${data.activePlayer.displayName} AIMING...`
                        : canDrop
                          ? data.dropControlMode === 'moving_indicator'
                            ? 'TIMING RAIL'
                            : `SELECT DROP SLOT (${slotCount})`
                          : interactionLocked
                            ? 'WAITING'
                            : isBusy
                              ? 'RESOLVING'
                              : data.dropPhase === 'resolved'
                                ? 'MATCH OVER'
                                : 'TURN COMPLETE'}
                    </span>
                    <span className="font-mono-num text-[#F5D061]">
                      NEXT: {data.coinToDrop.pointValue} PT
                    </span>
                  </div>

                  {data.dropControlMode === 'moving_indicator' || isComputerActive ? (
                    <div className="relative h-3.5 w-full overflow-hidden rounded-sm border border-[#38BDF8]/35 bg-[#0E1525]">
                      {/* Center alignment tick */}
                      <div
                        className="absolute inset-y-0 left-1/2 w-px bg-[#D4AF37]/50"
                        aria-hidden="true"
                      />
                      {/* Hardware-accelerated moving cursor synced to 3D dropper */}
                      <div
                        ref={indicatorBarRef}
                        className="absolute top-0 bottom-0 left-0 w-full pointer-events-none"
                        style={{ transform: 'translate3d(50%, 0, 0)' }}
                      >
                        <div
                          className={`h-full w-3 -ml-1.5 ${
                            isComputerActive
                              ? 'bg-[#F59E0B] shadow-[0_0_10px_#F59E0B]'
                              : 'bg-[#38BDF8] shadow-[0_0_10px_#38BDF8]'
                          }`}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      {Array.from({ length: slotCount }).map((_, idx) => {
                        const norm = slotCount <= 1 ? 0 : -1 + (2 * idx) / (slotCount - 1);
                        const active = idx === activeSlotIdx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            tabIndex={-1}
                            disabled={!canDrop}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              setSelectedSlot(idx);
                              onSelectFixedSlot?.(idx, norm);
                            }}
                            aria-label={`Select Drop Position ${idx + 1}`}
                            className={`h-7 flex-1 rounded border font-mono-num text-xs font-bold transition-colors ${
                              active
                                ? 'border-[#38BDF8] bg-[#2563EB] text-white'
                                : 'border-[#334155] bg-[#111827] text-[#94A3B8] hover:border-[#D4AF37]/60 hover:text-white'
                            }`}
                          >
                            {idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* PHYSICAL ILLUMINATED GAME-SHOW BUZZER BUTTON */}
                <button
                  type="button"
                  data-testid="drop-buzzer-button"
                  disabled={!canDrop}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    triggerBuzzerDrop();
                  }}
                  aria-label="Drop Coin Buzzer"
                  className={`relative flex items-center justify-center gap-2.5 rounded-lg border-2 px-6 py-2.5 font-display text-sm font-bold tracking-wider transition-transform duration-100 whitespace-nowrap shrink-0 min-h-[44px] ${
                    isComputerActive && computerBuzzerActive
                      ? 'translate-y-0.5 scale-[0.97] border-[#FDE68A] bg-[#F59E0B] text-[#07090E] shadow-[inset_0_3px_8px_rgba(0,0,0,0.5)]'
                      : canDrop
                        ? buzzerPressed
                          ? 'translate-y-0.5 scale-[0.97] border-[#FEF08A] bg-[#B8860B] text-[#07090E] shadow-[inset_0_3px_8px_rgba(0,0,0,0.5)]'
                          : 'border-[#F5D061] bg-[#D4AF37] text-[#07090E] shadow-[0_4px_0_#78590C,0_10px_24px_rgba(212,175,55,0.35)] hover:bg-[#E7C65B]'
                        : 'cursor-not-allowed border-[#334155] bg-[#141B29] text-[#64748B]'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.4" />
                    <circle cx="12" cy="12" r="4" fill="currentColor" />
                  </svg>
                  <span>
                    {isComputerActive
                      ? computerBuzzerActive
                        ? 'CPU BUZZER!'
                        : isBusy
                          ? 'CPU DROPPING...'
                          : 'CPU AIMING...'
                      : interactionLocked && data.dropPhase !== 'resolved'
                        ? 'WAITING'
                        : isBusy
                          ? 'RESOLVING...'
                          : data.dropPhase === 'resolved'
                            ? 'MATCH OVER'
                            : data.dropPhase === 'ready' && data.dropsRemaining > 0
                              ? 'DROP COIN'
                              : 'TURN COMPLETE'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* PAUSE MODAL                                                           */}
      {/* ===================================================================== */}
      {gameState === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
          className={`${embedded ? "absolute" : "fixed"} inset-0 z-40 flex items-center justify-center bg-[#07090E]/82 p-4`}
        >
          <div className="w-full max-w-sm rounded-xl border border-[#D4AF37]/40 bg-[#0B101B] p-6 shadow-2xl">
            <h2 className="font-display text-2xl font-bold tracking-wide text-[#F5D061] mb-1">
              STUDIO PAUSED
            </h2>
            <p className="text-xs text-[#94A3B8] mb-5">
              Pusher motion and turn timer are held. Shared coin bed remains intact.
            </p>

            <div className="grid grid-cols-2 gap-3 mb-6 rounded-lg border border-[#94A3B8]/15 bg-[#101726] p-3">
              <div>
                <div className="text-[10px] tracking-wider text-[#94A3B8]">ACTIVE PLAYER</div>
                <div className="font-display text-sm font-bold text-white truncate">
                  {data.activePlayer.displayName}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] tracking-wider text-[#94A3B8]">SHELF COINS</div>
                <div className="font-mono-num text-sm font-bold text-[#38BDF8]">
                  {data.boardState.coins.length}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => setGameState('playing')}
                className="w-full rounded-lg bg-[#D4AF37] py-2.5 font-display text-sm font-bold tracking-wider text-[#07090E] hover:bg-[#E7C65B] transition-colors"
              >
                RESUME STUDIO
              </button>
              {onResetBoard && (
                <button
                  type="button"
                  onClick={() => {
                    onResetBoard();
                    setGameState('playing');
                  }}
                  className="w-full rounded-lg border border-[#334155] bg-[#131B2B] py-2.5 text-sm font-semibold text-[#E2E8F0] hover:border-[#D4AF37]/50 transition-colors"
                >
                  Reset Board
                </button>
              )}
              <button
                type="button"
                onClick={() => setGameState('title')}
                className="w-full rounded-lg border border-[#1E293B] bg-transparent py-2.5 text-sm font-medium text-[#94A3B8] hover:text-white transition-colors"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MATCH COMPLETE / FINAL BROADCAST STANDINGS MODAL                      */}
      {/* ===================================================================== */}
      {gameState === 'gameover' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Match Standings"
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#07090E]/85 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-[#D4AF37]/50 bg-[#0B101B] p-6 shadow-2xl">
            <div className="text-[11px] font-semibold tracking-widest text-[#38BDF8] mb-1">
              TRC ARENA — FINAL STANDINGS
            </div>
            <h2 className="font-display text-2xl font-bold text-[#F5D061] mb-4">
              {sortedFinalPlayers[0]?.displayName ?? 'Match Complete'} Leads
            </h2>

            <ol className="space-y-2 mb-6">
              {sortedFinalPlayers.map((pl, idx) => (
                <li
                  key={pl.playerId}
                  className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 ${
                    idx === 0
                      ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-white'
                      : 'border-[#1E293B] bg-[#111827] text-[#CBD5E1]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-xs font-bold text-[#94A3B8]">
                      #{idx + 1}
                    </span>
                    <span className="font-semibold text-sm">{pl.displayName}</span>
                  </div>
                  <div className="font-mono-num text-base font-bold text-[#F5D061]">
                    {Math.round(pl.score)} pts
                  </div>
                </li>
              ))}
            </ol>

            <div className="flex gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => {
                  onResetGame?.();
                  setGameState('playing');
                }}
                className="flex-1 rounded-lg bg-[#D4AF37] py-2.5 font-display text-sm font-bold tracking-wider text-[#07090E] hover:bg-[#E7C65B]"
              >
                PLAY AGAIN
              </button>
              <button
                type="button"
                onClick={() => setGameState('title')}
                className="rounded-lg border border-[#334155] bg-[#131B2B] px-4 py-2.5 text-sm font-medium text-[#CBD5E1] hover:text-white"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional host-injected collapsible Director Dock */}
      {children}
    </div>
  );
};
