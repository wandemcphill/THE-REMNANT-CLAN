import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { GiftCatalogRegistry, INITIAL_GIFT_CATALOG } from './giftCatalog';
import { GIFT_TIER_DURATIONS_MS } from '../events/types';

test('gift catalog contains all 17 distinct gifts with exact tier durations and zero SVG gifts', () => {
  assert.equal(INITIAL_GIFT_CATALOG.length, 17);

  const ids = new Set<string>();
  for (const gift of INITIAL_GIFT_CATALOG) {
    assert.ok(!ids.has(gift.id), `Duplicate gift ID: ${gift.id}`);
    ids.add(gift.id);

    // Enforce exact tier duration contract
    assert.equal(gift.durationMs, GIFT_TIER_DURATIONS_MS[gift.tier]);

    // Enforce zero SVG gifts
    assert.ok(
      !gift.assetPath.toLowerCase().endsWith('.svg'),
      `Gift ${gift.id} must not use SVG artwork`
    );

    // Verify raster 3D studio assets physically exist on disk
    if (gift.assetPath.startsWith('/') && !gift.assetPath.startsWith('canvas:')) {
      const diskPath = path.resolve(process.cwd(), 'public', gift.assetPath.slice(1));
      assert.ok(fs.existsSync(diskPath), `Missing 3D gift asset on disk: ${diskPath}`);
      assert.ok(fs.statSync(diskPath).size > 5000, `Asset unexpectedly tiny: ${diskPath}`);
    }
  }

  assert.equal(INITIAL_GIFT_CATALOG.filter((g) => g.tier === 1).length, 4);
  assert.equal(INITIAL_GIFT_CATALOG.filter((g) => g.tier === 2).length, 4);
  assert.equal(INITIAL_GIFT_CATALOG.filter((g) => g.tier === 3).length, 4);
  assert.equal(INITIAL_GIFT_CATALOG.filter((g) => g.tier === 4).length, 5);
});

test('GiftCatalogRegistry supports dynamic extension and enable/disable toggling', () => {
  const registry = new GiftCatalogRegistry();
  assert.equal(registry.getAll().length, 17);

  registry.registerGift({
    id: 'golden-agbada',
    name: 'Golden Agbada',
    subtitle: 'Royal Attire',
    description: 'Custom seasonal TRC gift added at runtime.',
    tier: 3,
    durationMs: 3800,
    animationKey: 'celebration',
    soundKey: 'celebration',
    assetPath: 'canvas://golden-agbada',
    category: 'royalty',
    enabled: true,
    presentation: {
      accentHex: '#D4AF37',
      secondaryHex: '#10B981',
      stageAura: 'spotlight',
      cssAnimationClass: 'trc-gift-celebration',
      supportsFullTakeover: true,
    },
  });

  assert.equal(registry.getAll().length, 18);
  assert.equal(registry.getById('golden-agbada')?.name, 'Golden Agbada');

  registry.setEnabled('golden-agbada', false);
  assert.equal(registry.getById('golden-agbada'), undefined);
  assert.equal(registry.getById('golden-agbada', true)?.enabled, false);
});


