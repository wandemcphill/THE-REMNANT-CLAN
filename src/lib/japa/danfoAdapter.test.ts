import { describe, expect, it } from 'vitest';
import { listJapaCityAssets, loadJapaAsset } from './danfoAdapter';
import { listApprovedAssets } from './resolve';
import { tryResolveAsset } from './contract';

describe('Danfo JAPA asset adapter', () => {
  it('lists Lagos collection via adapter', () => {
    const assets = listJapaCityAssets('lagos');
    expect(assets.length).toBeGreaterThan(0);
  });

  it('returns controlled error for missing asset without throwing', async () => {
    const result = await loadJapaAsset('japa.missing.adapter_test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('not_found');
    }
  });

  it('resolves an approved pilot ID to a runtime URL', () => {
    const sample = listApprovedAssets().find((a) => a.category === 'automobile');
    expect(sample).toBeTruthy();
    const soft = tryResolveAsset(sample!.id);
    expect(soft.ok).toBe(true);
    if (soft.ok) {
      expect(soft.asset.runtimeUrl).toContain('/japa/runtime/');
    }
  });
});
