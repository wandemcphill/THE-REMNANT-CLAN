import { defaultGiftCatalog, type GiftCatalogRegistry } from '../gifts/catalog/giftCatalog';
import { roomGiftToGiftEvent, type RoomGiftPayload } from '../events/room-gift';
import type { TrcContextType } from '../shared/types';

/**
 * Cosmetic gift cue handed to a game client (Godot) through the host bridge as `GIFT_CUE`.
 *
 * Additive contract: the original keys (`senderName`, `giftName`) are unchanged so older game
 * builds keep working. The cue never carries user ids, tokens or wallet data, and it never
 * changes game state; it only describes what the web stage is playing.
 */
export interface GodotGiftCue {
  senderName: string;
  giftName: string;
  recipientName: string;
  /** Engine gift id (always set; unknown gifts resolve to the Tier 1 fallback). */
  giftId: string;
  tier: 1 | 2 | 3 | 4;
  /** Server-built combo position for the same sender + gift + context. */
  comboIndex: number;
  comboCount: number;
  quantity: number;
  contextType: TrcContextType;
  contextId: string;
  /** Display string supplied by the server (e.g. "500 TRC"); absent when unpriced. */
  priceDisplay?: string;
}

export function buildGodotGiftCue(
  payload: RoomGiftPayload,
  context: { contextType: TrcContextType; contextId: string },
  catalog: GiftCatalogRegistry = defaultGiftCatalog,
): GodotGiftCue {
  const event = roomGiftToGiftEvent(payload, context, catalog);
  const item = catalog.getById(event.giftId);
  return {
    senderName: event.senderName.slice(0, 40),
    giftName: (payload.title || item?.name || 'a gift').slice(0, 40),
    recipientName: event.recipientName.slice(0, 40),
    giftId: event.giftId,
    tier: (item?.tier ?? 1) as 1 | 2 | 3 | 4,
    comboIndex: event.comboIndex ?? 1,
    comboCount: event.comboCount ?? 1,
    quantity: event.quantity,
    contextType: event.contextType,
    contextId: event.contextId,
    ...(event.priceDisplay ? { priceDisplay: event.priceDisplay } : {}),
  };
}
