import { afterEach, describe, expect, it } from 'vitest';
import approvedCatalog from './catalog/approved.catalog.json';
import quarantineCatalog from './catalog/quarantine.catalog.json';
import {
  getCity,
  listCityRoster,
  resolveAsset,
  resolveCityCollection,
  __resetIndexesForTests,
} from './resolve';
import {
  AssetNotFoundError,
  AssetQuarantinedError,
  CityNotFoundError,
  type JapaAssetRecord,
  type JapaCatalogFile,
} from './types';
import { getContractSummary, tryResolveAsset } from './contract';

afterEach(() => {
  __resetIndexesForTests(
    approvedCatalog as JapaCatalogFile,
    quarantineCatalog as JapaCatalogFile,
  );
});

function makeRecord(
  partial: Partial<JapaAssetRecord> & Pick<JapaAssetRecord, 'id' | 'approvalStatus'>,
): JapaAssetRecord {
  return {
    id: partial.id,
    name: partial.name ?? partial.id,
    category: partial.category ?? 'furniture_appliance',
    publisher: partial.publisher ?? 'Poly Haven',
    originalCreator: partial.originalCreator ?? 'Poly Haven',
    sourcePageUrl: partial.sourcePageUrl ?? 'https://polyhaven.com/a/example',
    downloadSourceUrl: partial.downloadSourceUrl ?? null,
    licence: partial.licence ?? {
      name: 'CC0',
      version: '1.0',
      evidencePath: 'japa/evidence/polyhaven-cc0.txt',
      evidenceUrl: 'https://polyhaven.com/license',
      commercialUse: 'yes',
      modification: 'yes',
      attributionRequired: 'no',
      redistributionStandalone: 'yes',
      notes: null,
    },
    dateAcquired: partial.dateAcquired ?? '2026-12-15T00:00:00.000Z',
    localSourcePath: partial.localSourcePath ?? null,
    localRuntimePath: partial.localRuntimePath ?? null,
    publicRuntimeUrl: partial.publicRuntimeUrl ?? null,
    checksumSha256: partial.checksumSha256 ?? null,
    fileFormat: partial.fileFormat ?? 'glb',
    fileSizeBytes: partial.fileSizeBytes ?? null,
    triangleCount: partial.triangleCount ?? null,
    textures: partial.textures ?? { count: null, maxResolutionPx: null },
    dimensions: partial.dimensions ?? {
      widthM: null,
      heightM: null,
      depthM: null,
      units: 'meters',
    },
    materials: partial.materials ?? [],
    rig: partial.rig ?? {
      hasSkeleton: false,
      hasAnimations: false,
      animationNames: [],
      notes: null,
    },
    lod: partial.lod ?? { available: false, levels: [] },
    collision: partial.collision ?? { available: false, path: null },
    cityTags: partial.cityTags ?? ['global'],
    environmentTags: partial.environmentTags ?? [],
    validationStatus: partial.validationStatus ?? 'validated',
    optimisationStatus: partial.optimisationStatus ?? 'optimised',
    approvalStatus: partial.approvalStatus,
    concerns: partial.concerns ?? [],
    flags: partial.flags ?? { drivable: false, hasInterior: false, animated: false },
  };
}

describe('JAPA resolve + contract', () => {
  it('lists Lagos in the city roster and loads city config', () => {
    const roster = listCityRoster();
    expect(roster.some((c) => c.id === 'lagos')).toBe(true);
    const lagos = getCity('lagos');
    expect(lagos.timeZone).toBe('Africa/Lagos');
    expect(lagos.districts.length).toBeGreaterThanOrEqual(10);
  });

  it('throws CityNotFoundError for unknown cities', () => {
    expect(() => getCity('atlantis')).toThrow(CityNotFoundError);
  });

  it('throws AssetNotFoundError for missing IDs', () => {
    expect(() => resolveAsset('japa.missing.none')).toThrow(AssetNotFoundError);
    const result = tryResolveAsset('japa.missing.none');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('not_found');
  });

  it('throws AssetQuarantinedError for quarantined assets', () => {
    const quarantine: JapaCatalogFile = {
      version: 1,
      updatedAt: new Date().toISOString(),
      assets: [
        makeRecord({
          id: 'japa.test.quarantined',
          approvalStatus: 'quarantined',
          publicRuntimeUrl: '/japa/runtime/global/furniture/x.glb',
        }),
      ],
    };
    __resetIndexesForTests({ version: 1, updatedAt: '', assets: [] }, quarantine);

    expect(() => resolveAsset('japa.test.quarantined')).toThrow(AssetQuarantinedError);
    const result = tryResolveAsset('japa.test.quarantined');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('quarantined');
  });

  it('resolves approved assets and city collections', () => {
    const approved: JapaCatalogFile = {
      version: 1,
      updatedAt: new Date().toISOString(),
      assets: [
        makeRecord({
          id: 'japa.test.chair',
          approvalStatus: 'approved',
          publicRuntimeUrl: '/japa/runtime/global/furniture_appliance/chair.glb',
          cityTags: ['global'],
        }),
        makeRecord({
          id: 'japa.test.lagos_sign',
          approvalStatus: 'approved',
          category: 'street_object',
          publicRuntimeUrl: '/japa/runtime/cities/lagos/street/sign.glb',
          cityTags: ['lagos'],
        }),
      ],
    };
    __resetIndexesForTests(approved, { version: 1, updatedAt: '', assets: [] });

    const chair = resolveAsset('japa.test.chair');
    expect(chair.runtimeUrl).toContain('chair.glb');

    const collection = resolveCityCollection('lagos');
    expect(collection.map((a) => a.id).sort()).toEqual([
      'japa.test.chair',
      'japa.test.lagos_sign',
    ]);

    const summary = getContractSummary();
    expect(summary.version).toBe('1.0.0');
    expect(summary.approvedCount).toBe(2);
  });
});
