import { roomGiftToGiftEvent, type RoomGiftPayload } from './room-gift';
import type { GiftEvent } from '../gifts/events/types';

/** A persisted DM message, reduced to the fields the gift presentation needs. */
export interface DmGiftMessageLike {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  message_kind?: string | null;
  created_at: string;
  reference_id?: string | null;
  metadata?: Record<string, unknown> | null;
}

/** DM gifts older than this are history, not something to replay as a surprise animation. */
export const DM_GIFT_LIVE_WINDOW_MS = 20_000;

/**
 * Turns the server-written `gift_notice` message (created by `trc_send_simple_gift`) into an
 * engine event. The id is the persisted gift id, so a refresh, a second tab and the Realtime
 * insert all dedupe to one animation. Returns null for anything that is not a fresh simple gift.
 */
export function dmGiftMessageToEvent(
  message: DmGiftMessageLike,
  names: { senderName: string; recipientName: string },
  nowMs: number = Date.now(),
): GiftEvent | null {
  if (message.message_kind !== 'gift_notice') return null;
  const meta = message.metadata ?? {};
  const giftId = typeof meta.gift_id === 'string' && meta.gift_id ? meta.gift_id : message.reference_id;
  if (!giftId) return null;
  const createdMs = Date.parse(message.created_at);
  if (!Number.isFinite(createdMs) || nowMs - createdMs > DM_GIFT_LIVE_WINDOW_MS) return null;

  const payload: RoomGiftPayload = {
    id: giftId,
    senderUserId: message.sender_id,
    senderName: names.senderName,
    recipientName: names.recipientName,
    kind: 'simple_appreciation',
    title: typeof meta.item_title === 'string' ? meta.item_title : 'Gift',
    priceTrc: Number(meta.price_trc ?? 0),
    assetUrl: typeof meta.asset_url === 'string' ? meta.asset_url : null,
    giftSlug: typeof meta.item_slug === 'string' ? meta.item_slug : undefined,
    sentAtMs: createdMs,
  };
  return roomGiftToGiftEvent(payload, { contextType: 'dm', contextId: message.thread_id });
}