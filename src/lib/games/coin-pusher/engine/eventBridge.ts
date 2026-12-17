import type {
  CoinSimulationEvent,
  GameEvent,
  GameEventType,
} from '../types';

/**
 * Reusable deduplicating event bus for TRC Arena — Drop Zone.
 * Guarantees each unique eventId & simulationId animation fires at most once so
 * realtime websocket reconnects or mid-game spectator joins never replay duplicates.
 */
export class DropZoneEventBus {
  private readonly processedEventIds = new Set<string>();
  private readonly listeners = new Set<(event: GameEvent) => void>();
  private readonly history: GameEvent[] = [];
  private readonly maxHistory: number;

  constructor(maxHistory = 80) {
    this.maxHistory = maxHistory;
  }

  public subscribe(listener: (event: GameEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Emits a GameEvent if its eventId has not already been processed.
   * Returns true if emitted, false if deduplicated.
   */
  public emit(event: GameEvent): boolean {
    if (this.processedEventIds.has(event.eventId)) {
      return false;
    }
    this.processedEventIds.add(event.eventId);
    this.history.push(event);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
    this.listeners.forEach((fn) => fn(event));
    return true;
  }

  public hasProcessed(eventId: string): boolean {
    return this.processedEventIds.has(eventId);
  }

  public getHistory(): GameEvent[] {
    return [...this.history];
  }

  public clear(): void {
    this.processedEventIds.clear();
    this.history.length = 0;
  }
}

/**
 * Maps a low-level 3D CoinSimulationEvent into the canonical broadcast GameEvent schema.
 */
export function mapCoinSimulationEventToGameEvent(
  ev: CoinSimulationEvent,
  context: {
    gameId: string;
    turnId: string;
    simulationId: string | null;
    playerId: string;
  },
): GameEvent | null {
  let mappedType: GameEventType | null = null;
  switch (ev.type) {
    case 'coin_released':
      mappedType = 'coinReleased';
      break;
    case 'peg_hit':
    case 'deflector_hit':
      mappedType = 'coinPegCollision';
      break;
    case 'shelf_land':
      mappedType = 'coinLanded';
      break;
    case 'pusher_push':
      mappedType = 'pusherMovingForward';
      break;
    case 'lip_tip':
      mappedType = 'coinApproachingEdge';
      break;
    case 'pit_collect':
      mappedType = 'coinCollected';
      break;
    default:
      return null;
  }

  return {
    eventId: `${context.simulationId ?? 'live'}:${ev.id}:${mappedType}`,
    simulationId: context.simulationId,
    type: mappedType,
    timestamp: Date.now(),
    gameId: context.gameId,
    turnId: context.turnId,
    playerId: context.playerId,
    coinId: ev.coinId,
    pointValue: ev.pointValue,
    position: ev.position,
    intensity: ev.intensity,
    simultaneousCount: ev.simultaneousCount,
  };
}
