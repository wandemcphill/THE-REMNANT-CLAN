import { INITIAL_GIFT_CATALOG } from '../catalog/giftCatalog';
import type { GiftCatalogItem, GiftEvent } from '../events/types';

/**
 * Replaceable Gift Catalog Adapter interface.
 * Implement this in Cursor to fetch live TRC gift manifests from your backend CMS.
 */
export interface GiftCatalogAdapter {
  loadCatalog(): Promise<readonly GiftCatalogItem[]>;
}

/**
 * Replaceable Gift Event Transport Adapter interface.
 * Implement this in Cursor to bridge WebSocket / Pusher / Ably / Firebase streams into GiftQueueManager.
 */
export interface GiftEventTransportAdapter {
  subscribeToContext(
    contextType: string,
    contextId: string,
    onEvent: (event: GiftEvent) => void
  ): () => void;
}

/**
 * Default local manifest adapter shipped with the prototype.
 */
export class LocalGiftCatalogAdapter implements GiftCatalogAdapter {
  async loadCatalog(): Promise<readonly GiftCatalogItem[]> {
    return INITIAL_GIFT_CATALOG;
  }
}

export const defaultGiftCatalogAdapter = new LocalGiftCatalogAdapter();
