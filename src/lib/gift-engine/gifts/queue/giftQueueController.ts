import { defaultGiftCatalog, type GiftCatalogRegistry } from '../catalog/giftCatalog';
import {
  GIFT_TIER_DURATIONS_MS,
  isValidGiftEvent,
  type GiftEvent,
  type GiftQueueSnapshot,
} from '../events/types';
import { createContextKey } from '../../shared/utilities/sanitize';

export interface GiftQueueScheduler {
  schedule(fn: () => void, delayMs: number): ReturnType<typeof setTimeout>;
  cancel(handle: ReturnType<typeof setTimeout>): void;
}

const defaultScheduler: GiftQueueScheduler = {
  schedule: (fn, delayMs) => setTimeout(fn, delayMs),
  cancel: (handle) => clearTimeout(handle),
};

export interface GiftQueueOptions {
  contextKey: string;
  catalog?: GiftCatalogRegistry;
  scheduler?: GiftQueueScheduler;
  maxQueueSize?: number;
  dedupeWindowSize?: number;
  interGiftGapMs?: number;
}

type QueueListener = (snapshot: GiftQueueSnapshot) => void;

/**
 * Independent FIFO gift presentation queue controller for a single stage context.
 * Guarantees:
 * - One active presentation at a time per context
 * - Strict FIFO ordering with metadata preservation
 * - Safe duplicate event ID deduplication
 * - Controlled scheduling with deterministic disposal
 */
export class GiftQueueController {
  public readonly contextKey: string;
  private readonly catalog: GiftCatalogRegistry;
  private readonly scheduler: GiftQueueScheduler;
  private readonly maxQueueSize: number;
  private readonly dedupeWindowSize: number;
  private readonly interGiftGapMs: number;

  private activeEvent: GiftEvent | null = null;
  private pending: GiftEvent[] = [];
  private seenIds: string[] = [];
  private seenIdSet: Set<string> = new Set();
  private processedCount = 0;

  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private gapTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners: Set<QueueListener> = new Set();
  private snapshot: GiftQueueSnapshot;
  private disposed = false;

  constructor(options: GiftQueueOptions) {
    this.contextKey = options.contextKey;
    this.catalog = options.catalog ?? defaultGiftCatalog;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.maxQueueSize = options.maxQueueSize ?? 120;
    this.dedupeWindowSize = options.dedupeWindowSize ?? 400;
    this.interGiftGapMs = options.interGiftGapMs ?? 90;

    this.snapshot = this.buildSnapshot();
  }

  private buildSnapshot(): GiftQueueSnapshot {
    return {
      contextKey: this.contextKey,
      activeEvent: this.activeEvent,
      pendingEvents: [...this.pending],
      queueLength: this.pending.length,
      processedCount: this.processedCount,
      isPlaying: this.activeEvent !== null,
    };
  }

  private emit(): void {
    this.snapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private trackEventId(id: string): boolean {
    if (this.seenIdSet.has(id)) return false;
    this.seenIdSet.add(id);
    this.seenIds.push(id);
    if (this.seenIds.length > this.dedupeWindowSize) {
      const oldest = this.seenIds.shift();
      if (oldest) this.seenIdSet.delete(oldest);
    }
    return true;
  }

  private resolveDurationMs(event: GiftEvent): number {
    const gift = this.catalog.getById(event.giftId);
    if (gift) return gift.durationMs;
    return GIFT_TIER_DURATIONS_MS[1];
  }

  public getSnapshot(): GiftQueueSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: QueueListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Enqueue a GiftEvent into this context's FIFO queue.
   * Returns true if accepted, false if duplicate, invalid, unknown/disabled gift, or disposed.
   */
  public enqueue(event: GiftEvent): boolean {
    if (this.disposed) return false;
    if (!isValidGiftEvent(event)) return false;
    const catalogGift = this.catalog.getById(event.giftId);
    if (!catalogGift) return false;
    if (!this.trackEventId(event.id)) return false;

    if (this.pending.length >= this.maxQueueSize) {
      // Preserve active animation; cap backlog gracefully
      return false;
    }

    // Clone shallowly to preserve original caller metadata immutably
    const frozenEvent: GiftEvent = {
      ...event,
      metadata: event.metadata ? { ...event.metadata } : undefined,
    };

    if (!this.activeEvent && this.gapTimer === null) {
      this.startEvent(frozenEvent);
    } else {
      this.pending.push(frozenEvent);
      this.emit();
    }

    return true;
  }

  public enqueueBatch(events: readonly GiftEvent[]): number {
    let accepted = 0;
    for (const event of events) {
      if (this.enqueue(event)) accepted += 1;
    }
    return accepted;
  }

  private startEvent(event: GiftEvent): void {
    this.clearTimers();
    this.activeEvent = event;
    this.emit();

    const duration = this.resolveDurationMs(event);
    this.activeTimer = this.scheduler.schedule(() => {
      this.finishActiveEvent();
    }, duration);
  }

  private finishActiveEvent(): void {
    if (this.disposed) return;
    this.activeTimer = null;
    if (this.activeEvent) {
      this.processedCount += 1;
      this.activeEvent = null;
    }
    this.emit();

    if (this.pending.length > 0) {
      if (this.interGiftGapMs <= 0) {
        const next = this.pending.shift();
        if (next) this.startEvent(next);
      } else {
        this.gapTimer = this.scheduler.schedule(() => {
          this.gapTimer = null;
          if (this.disposed) return;
          const next = this.pending.shift();
          if (next) this.startEvent(next);
        }, this.interGiftGapMs);
      }
    }
  }

  /**
   * Skips the active animation immediately and advances to the next queued event.
   */
  public skipActive(): void {
    if (this.disposed || !this.activeEvent) return;
    this.clearTimers();
    this.finishActiveEvent();
  }

  /**
   * Clears pending events. Optionally also cancels the currently playing animation.
   */
  public clearQueue(cancelActive = false): void {
    if (this.disposed) return;
    this.pending = [];
    if (cancelActive) {
      this.clearTimers();
      this.activeEvent = null;
    }
    this.emit();
  }

  private clearTimers(): void {
    if (this.activeTimer !== null) {
      this.scheduler.cancel(this.activeTimer);
      this.activeTimer = null;
    }
    if (this.gapTimer !== null) {
      this.scheduler.cancel(this.gapTimer);
      this.gapTimer = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearTimers();
    this.activeEvent = null;
    this.pending = [];
    this.listeners.clear();
  }
}

/**
 * Multi-context manager isolating gift queues per TRC stage/room/session.
 * Simultaneous gifts in Live Broadcast A and Game Room B never interfere.
 */
export class GiftQueueManager {
  private queues: Map<string, GiftQueueController> = new Map();
  private readonly catalog: GiftCatalogRegistry;
  private readonly scheduler: GiftQueueScheduler;
  private readonly interGiftGapMs: number;

  constructor(options?: {
    catalog?: GiftCatalogRegistry;
    scheduler?: GiftQueueScheduler;
    interGiftGapMs?: number;
  }) {
    this.catalog = options?.catalog ?? defaultGiftCatalog;
    this.scheduler = options?.scheduler ?? defaultScheduler;
    this.interGiftGapMs = options?.interGiftGapMs ?? 90;
  }

  public getQueue(contextType: string, contextId: string): GiftQueueController {
    const key = createContextKey(contextType, contextId);
    let controller = this.queues.get(key);
    if (!controller) {
      controller = new GiftQueueController({
        contextKey: key,
        catalog: this.catalog,
        scheduler: this.scheduler,
        interGiftGapMs: this.interGiftGapMs,
      });
      this.queues.set(key, controller);
    }
    return controller;
  }

  public dispatch(event: GiftEvent): boolean {
    const queue = this.getQueue(event.contextType, event.contextId);
    return queue.enqueue(event);
  }

  public clearContext(contextType: string, contextId: string, cancelActive = false): void {
    const key = createContextKey(contextType, contextId);
    this.queues.get(key)?.clearQueue(cancelActive);
  }

  public disposeContext(contextType: string, contextId: string): void {
    const key = createContextKey(contextType, contextId);
    const controller = this.queues.get(key);
    if (controller) {
      controller.dispose();
      this.queues.delete(key);
    }
  }

  public disposeAll(): void {
    for (const controller of this.queues.values()) {
      controller.dispose();
    }
    this.queues.clear();
  }
}

export const defaultGiftQueueManager = new GiftQueueManager();
