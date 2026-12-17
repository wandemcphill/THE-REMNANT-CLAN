import { describe, expect, it } from 'vitest';
import { FORBIDDEN_PAYLOAD_KEYS } from '@/lib/property-tycoon/client/bridge-host';
import { buildGodotGiftCue } from './gift-cue';

const base = {
  id: 'g1',
  senderUserId: '00000000-0000-4000-8000-000000000001',
  senderName: 'Ada',
  recipientUserId: '00000000-0000-4000-8000-000000000002',
  recipientName: 'Tobi',
  kind: 'simple_appreciation' as const,
  title: 'Crown',
  priceTrc: 500,
  assetUrl: '/gift-engine/gifts/crown.webp',
};

describe('buildGodotGiftCue', () => {
  it('keeps the legacy keys and adds engine metadata', () => {
    const cue = buildGodotGiftCue(
      { ...base, giftSlug: 'crown', comboIndex: 2, comboCount: 3, quantity: 1 },
      { contextType: 'game', contextId: 'm1' },
    );
    expect(cue.senderName).toBe('Ada');
    expect(cue.giftName).toBe('Crown');
    expect(cue.giftId).toBe('crown');
    expect([1, 2, 3, 4]).toContain(cue.tier);
    expect(cue.comboIndex).toBe(2);
    expect(cue.comboCount).toBe(3);
    expect(cue.priceDisplay).toBe('500 TRC');
  });

  it('never carries identity keys', () => {
    const cue = buildGodotGiftCue(base, { contextType: 'game', contextId: 'm1' });
    const serialised = JSON.stringify(cue);
    for (const key of FORBIDDEN_PAYLOAD_KEYS) expect(serialised).not.toContain(`"${key}"`);
    expect(serialised).not.toContain(base.senderUserId);
  });

  it('falls back to the tier 1 gratitude pop for unknown gifts', () => {
    const cue = buildGodotGiftCue(
      { ...base, title: 'Mystery', giftSlug: 'nope', assetUrl: null },
      { contextType: 'game', contextId: 'm1' },
    );
    expect(cue.giftId).toBe('appreciation');
    expect(cue.tier).toBe(1);
  });

  it('omits the price when the server sent none', () => {
    const cue = buildGodotGiftCue({ ...base, priceTrc: 0 }, { contextType: 'game', contextId: 'm1' });
    expect('priceDisplay' in cue).toBe(false);
  });
});
