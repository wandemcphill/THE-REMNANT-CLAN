import { describe, expect, it } from 'vitest';
import { DM_GIFT_LIVE_WINDOW_MS, dmGiftMessageToEvent } from './dm-gift';

const NOW = Date.parse('2026-12-16T12:00:30.000Z');
const msg = {
  id: 'm1',
  thread_id: 't1',
  sender_id: 'u1',
  body: 'Ada sent Royal Crown',
  message_kind: 'gift_notice',
  created_at: '2026-12-16T12:00:25.000Z',
  reference_id: 'g1',
  metadata: { gift_id: 'g1', item_slug: 'crown', item_title: 'Crown', asset_url: '/gift-engine/gifts/crown.webp', price_trc: 500 },
};
const names = { senderName: 'Ada', recipientName: 'Tobi' };

describe('dmGiftMessageToEvent', () => {
  it('maps a fresh gift_notice to a dm-context engine event keyed by the persisted gift id', () => {
    const e = dmGiftMessageToEvent(msg, names, NOW)!;
    expect(e.id).toBe('room-gift-g1');
    expect(e.giftId).toBe('crown');
    expect(e.contextType).toBe('dm');
    expect(e.contextId).toBe('t1');
    expect(e.priceDisplay).toBe('500 TRC');
  });

  it('ignores history, other message kinds and notices without a gift id', () => {
    expect(dmGiftMessageToEvent({ ...msg, created_at: new Date(NOW - DM_GIFT_LIVE_WINDOW_MS - 1000).toISOString() }, names, NOW)).toBeNull();
    expect(dmGiftMessageToEvent({ ...msg, message_kind: 'text' }, names, NOW)).toBeNull();
    expect(dmGiftMessageToEvent({ ...msg, metadata: {}, reference_id: null }, names, NOW)).toBeNull();
  });

  it('never trusts a client price: it only displays the persisted notice price', () => {
    const e = dmGiftMessageToEvent({ ...msg, metadata: { ...msg.metadata, price_trc: 0 } }, names, NOW)!;
    expect(e.priceDisplay).toBeUndefined();
  });
});