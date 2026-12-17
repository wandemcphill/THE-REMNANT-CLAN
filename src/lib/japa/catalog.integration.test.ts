import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getCity,
  listApprovedAssets,
  listQuarantinedAssets,
  resolveAsset,
  resolveCityCollection,
} from './resolve';
import {
  AssetNotFoundError,
  AssetQuarantinedError,
  tryResolveAsset,
  getContractSummary,
} from './contract';
import { JAPA_VEHICLE_GAMEPLAY_DEFS } from './gameplay/vehicleDefs';
import { JAPA_BUILDING_GAMEPLAY_DEFS } from './gameplay/buildingDefs';

const repoRoot = path.resolve(__dirname, '../../..');

describe('JAPA pilot catalogue (live)', () => {
  it('has an approved pilot set with on-disk runtime GLBs', () => {
    const approved = listApprovedAssets();
    expect(approved.length).toBeGreaterThanOrEqual(15);

    const byCategory = new Map<string, number>();
    for (const a of approved) {
      byCategory.set(a.category, (byCategory.get(a.category) ?? 0) + 1);
      expect(a.approvalStatus).toBe('approved');
      expect(a.publicRuntimeUrl).toMatch(/^\/(japa\/runtime|assets)\//);
      expect(a.licence.commercialUse).toBe('yes');
      expect(a.licence.evidencePath).toBeTruthy();
      expect(fs.existsSync(path.join(repoRoot, a.licence.evidencePath))).toBe(true);

      const runtimeAbs = a.localRuntimePath
        ? path.join(repoRoot, a.localRuntimePath)
        : path.join(repoRoot, 'public', a.publicRuntimeUrl!.replace(/^\//, ''));
      // Surulere authoring packs are gitignored and stay on the machine that has them.
      const localOnlyPack = /[/\\]assets[/\\]world[/\\]surulere[/\\]/.test(runtimeAbs);
      if (localOnlyPack && !fs.existsSync(runtimeAbs)) continue;
      expect(fs.existsSync(runtimeAbs)).toBe(true);
      expect(fs.statSync(runtimeAbs).size).toBeGreaterThan(1000);
    }

    expect(byCategory.get('automobile') ?? 0).toBeGreaterThanOrEqual(3);
    expect(byCategory.get('architecture') ?? 0).toBeGreaterThanOrEqual(2);
    expect(byCategory.get('furniture_appliance') ?? 0).toBeGreaterThanOrEqual(5);
    expect(
      (byCategory.get('street_object') ?? 0) + (byCategory.get('road_infrastructure') ?? 0),
    ).toBeGreaterThanOrEqual(3);
    expect(byCategory.get('environment') ?? 0).toBeGreaterThanOrEqual(1);
  });

  it('resolves IDs and handles missing/quarantined errors', () => {
    const first = listApprovedAssets()[0];
    const resolved = resolveAsset(first.id);
    expect(resolved.runtimeUrl).toBe(first.publicRuntimeUrl);

    expect(() => resolveAsset('japa.missing.does_not_exist')).toThrow(AssetNotFoundError);
    expect(tryResolveAsset('japa.missing.does_not_exist').ok).toBe(false);

    const quarantined = listQuarantinedAssets().find(
      (a) => a.approvalStatus === 'inherited_awaiting_review',
    );
    expect(quarantined).toBeTruthy();
    expect(() => resolveAsset(quarantined!.id)).toThrow(AssetQuarantinedError);
  });

  it('loads Lagos city collection independently', () => {
    const city = getCity('lagos');
    expect(city.displayName).toBe('Lagos');
    const collection = resolveCityCollection('lagos');
    expect(collection.length).toBeGreaterThan(0);
    expect(collection.some((a) => a.record.cityTags.includes('lagos'))).toBe(true);
  });

  it('exposes gameplay defs that point at approved model IDs', () => {
    for (const v of JAPA_VEHICLE_GAMEPLAY_DEFS) {
      expect(resolveAsset(v.modelAssetId).record.flags.drivable).toBe(true);
    }
    for (const b of JAPA_BUILDING_GAMEPLAY_DEFS) {
      expect(resolveAsset(b.exteriorAssetId).runtimeUrl).toBeTruthy();
    }
  });

  it('contract summary matches catalogues', () => {
    const summary = getContractSummary();
    expect(summary.version).toBe('1.0.0');
    expect(summary.runtimeRoot).toBe('/japa/runtime');
    expect(summary.approvedCount).toBe(listApprovedAssets().length);
    expect(summary.cities.some((c) => c.id === 'lagos')).toBe(true);
  });
});
