import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { defaultGiftQueueManager, type GiftQueueManager } from '../queue/giftQueueController';
import type { GiftEvent, GiftQueueSnapshot } from '../events/types';
import type { TrcContextType } from '../../shared/types';

export interface UseGiftQueueResult {
  snapshot: GiftQueueSnapshot;
  enqueue: (event: GiftEvent) => boolean;
  enqueueBatch: (events: readonly GiftEvent[]) => number;
  clearQueue: (cancelActive?: boolean) => void;
  skipActive: () => void;
}

/**
 * Subscribe any TRC screen/stage to its own isolated GiftQueueController.
 */
export function useGiftQueue(
  contextType: TrcContextType,
  contextId: string,
  manager: GiftQueueManager = defaultGiftQueueManager
): UseGiftQueueResult {
  const controller = useMemo(
    () => manager.getQueue(contextType, contextId),
    [manager, contextType, contextId]
  );

  const subscribe = useCallback(
    (onStoreChange: () => void) => controller.subscribe(onStoreChange),
    [controller]
  );

  const getSnapshot = useCallback(() => controller.getSnapshot(), [controller]);

  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const enqueue = useCallback((event: GiftEvent) => controller.enqueue(event), [controller]);
  const enqueueBatch = useCallback(
    (events: readonly GiftEvent[]) => controller.enqueueBatch(events),
    [controller]
  );
  const clearQueue = useCallback(
    (cancelActive = false) => controller.clearQueue(cancelActive),
    [controller]
  );
  const skipActive = useCallback(() => controller.skipActive(), [controller]);

  return {
    snapshot,
    enqueue,
    enqueueBatch,
    clearQueue,
    skipActive,
  };
}
