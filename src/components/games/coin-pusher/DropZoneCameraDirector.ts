'use client';

import type {
  BroadcastCameraShot,
  BroadcastCameraState,
  GameEvent,
  GameEventType,
} from '@/lib/games/coin-pusher/types';
import { BROADCAST_SHOTS } from './DropZoneCamera';

const SHOT_LABELS = new Map<BroadcastCameraShot, string>(
  BROADCAST_SHOTS.map((s) => [s.id, s.label]),
);

export function getBroadcastShotLabel(shot: BroadcastCameraShot): string {
  return SHOT_LABELS.get(shot) ?? 'Front Machine View';
}

export function createInitialBroadcastCameraState(
  initialShot: BroadcastCameraShot = 'studio',
): BroadcastCameraState {
  return {
    directorMode: 'auto',
    activeShot: initialShot,
    shotLabel: getBroadcastShotLabel(initialShot),
    lastTriggerEvent: 'initial',
    lastCutAt: 0,
    focusPlayerIndex: 0,
  };
}

/**
 * Pure event-driven Automatic Broadcast Camera Director.
 * Maps actual Drop Zone gameplay events into restrained, television-quality camera cuts
 * with minimum dwell timing to avoid arbitrary or jittery camera changes.
 */
export function selectBroadcastShotForEvent(
  eventType: GameEventType,
  simultaneousCount = 1,
): BroadcastCameraShot | null {
  switch (eventType) {
    case 'playerTurnStarted':
    case 'nextPlayerTurn':
      return 'active_podium';
    case 'dropRequested':
      return 'buzzer_closeup';
    case 'coinReleased':
      return 'upper_drop';
    case 'coinPegCollision':
      return 'pegboard';
    case 'coinLanded':
      return 'playfield';
    case 'pusherMovingForward':
      return 'accumulation';
    case 'pusherRetracting':
      return 'pusher';
    case 'coinApproachingEdge':
      return 'edge_approach';
    case 'coinCollected':
      return simultaneousCount >= 2 ? 'collection' : 'pit';
    case 'scoreUpdated':
    case 'playerTurnCompleted':
      return 'score';
    case 'gameCompleted':
      return 'winner_reveal';
    default:
      return null;
  }
}

/**
 * High-priority events that can cut immediately even within the normal dwell window.
 */
const PRIORITY_EVENTS = new Set<GameEventType>([
  'coinReleased',
  'coinCollected',
  'gameCompleted',
  'dropRequested',
]);

/**
 * Stateful Camera Director controller supporting Automatic event-driven directing
 * and Spectator/Host Manual Override with instant restore to Auto Director.
 */
export class DropZoneCameraDirector {
  private state: BroadcastCameraState;
  private readonly minDwellMs: number;

  constructor(initialShot: BroadcastCameraShot = 'front', minDwellMs = 650) {
    this.state = createInitialBroadcastCameraState(initialShot);
    this.minDwellMs = minDwellMs;
  }

  public getState(): BroadcastCameraState {
    return { ...this.state };
  }

  public setFocusPlayerIndex(index: number): BroadcastCameraState {
    this.state = { ...this.state, focusPlayerIndex: Math.max(0, index) };
    return this.getState();
  }

  /**
   * Switches to manual camera control on the requested shot.
   */
  public selectManualShot(shot: BroadcastCameraShot, now = Date.now()): BroadcastCameraState {
    this.state = {
      ...this.state,
      directorMode: 'manual',
      activeShot: shot,
      shotLabel: getBroadcastShotLabel(shot),
      lastTriggerEvent: 'manual_override',
      lastCutAt: now,
    };
    return this.getState();
  }

  /**
   * Restores Automatic Broadcast Camera Director mode.
   */
  public restoreAutoDirector(fallbackShot: BroadcastCameraShot = 'front', now = Date.now()): BroadcastCameraState {
    this.state = {
      ...this.state,
      directorMode: 'auto',
      activeShot: fallbackShot,
      shotLabel: getBroadcastShotLabel(fallbackShot),
      lastTriggerEvent: 'initial',
      lastCutAt: now,
    };
    return this.getState();
  }

  /**
   * Reacts to an authoritative GameEvent when directorMode === 'auto'.
   * Returns updated state (unchanged if manual mode is active or dwell prevents jitter).
   */
  public handleGameEvent(
    event: GameEvent,
    focusPlayerIndex?: number,
    now = event.timestamp || Date.now(),
  ): BroadcastCameraState {
    if (focusPlayerIndex !== undefined) {
      this.state.focusPlayerIndex = Math.max(0, focusPlayerIndex);
    }

    if (this.state.directorMode !== 'auto') {
      return this.getState();
    }

    const candidate = selectBroadcastShotForEvent(event.type, event.simultaneousCount ?? 1);
    if (!candidate) {
      return this.getState();
    }

    const elapsed = now - this.state.lastCutAt;
    const isPriority = PRIORITY_EVENTS.has(event.type);
    if (!isPriority && elapsed < this.minDwellMs && this.state.lastCutAt > 0) {
      return this.getState();
    }

    if (candidate === this.state.activeShot && event.type === this.state.lastTriggerEvent) {
      return this.getState();
    }

    this.state = {
      ...this.state,
      activeShot: candidate,
      shotLabel: getBroadcastShotLabel(candidate),
      lastTriggerEvent: event.type,
      lastCutAt: now,
    };
    return this.getState();
  }
}
