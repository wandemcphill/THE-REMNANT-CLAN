import approvedCatalog from './catalog/approved.catalog.json';
import quarantineCatalog from './catalog/quarantine.catalog.json';
import type {
  JapaAssetRecord,
  JapaCatalogFile,
  JapaResolvedAsset,
} from './types';
import { AssetNotFoundError, AssetQuarantinedError } from './types';
import { getCity, listCityRoster } from './cities';

export { getCity, listCityRoster, listAvailableStartCities, assertCitySelectableAsStart } from './cities';

const APPROVED = approvedCatalog as JapaCatalogFile;
const QUARANTINE = quarantineCatalog as JapaCatalogFile;

function indexById(catalog: JapaCatalogFile): Map<string, JapaAssetRecord> {
  return new Map(catalog.assets.map((a) => [a.id, a]));
}

const approvedIndex = indexById(APPROVED);
const quarantineIndex = indexById(QUARANTINE);

/** All known records (approved + quarantine). Used for provenance lookups. */
export function findAssetRecord(assetId: string): JapaAssetRecord | undefined {
  return approvedIndex.get(assetId) ?? quarantineIndex.get(assetId);
}

export function listApprovedAssets(): JapaAssetRecord[] {
  return [...approvedIndex.values()];
}

export function listQuarantinedAssets(): JapaAssetRecord[] {
  return [...quarantineIndex.values()];
}

/**
 * Resolve an approved runtime asset by stable JAPA ID.
 * Approved catalogue wins if an ID appears in both files (stale quarantine).
 * Quarantined / awaiting-review assets throw AssetQuarantinedError.
 * Unknown IDs throw AssetNotFoundError.
 */
export function resolveAsset(assetId: string): JapaResolvedAsset {
  const record = approvedIndex.get(assetId);
  if (record) {
    if (record.approvalStatus !== 'approved' || !record.publicRuntimeUrl) {
      throw new AssetQuarantinedError(assetId, record.approvalStatus);
    }
    return {
      id: record.id,
      record,
      runtimeUrl: record.publicRuntimeUrl,
      lodUrls: record.lod.levels,
      collisionUrl: record.collision.path,
    };
  }

  const quarantined = quarantineIndex.get(assetId);
  if (quarantined) {
    throw new AssetQuarantinedError(assetId, quarantined.approvalStatus);
  }

  throw new AssetNotFoundError(assetId);
}

/**
 * Assets tagged for a city, plus global (untagged or tagged `global`).
 * Iterates the live approved index (test-safe).
 */
export function resolveCityCollection(cityId: string): JapaResolvedAsset[] {
  getCity(cityId); // validates city exists
  const results: JapaResolvedAsset[] = [];

  for (const record of approvedIndex.values()) {
    if (record.approvalStatus !== 'approved' || !record.publicRuntimeUrl) continue;

    const tags = record.cityTags;
    const isGlobal = tags.length === 0 || tags.includes('global');
    const isCity = tags.includes(cityId);
    if (!isCity && !isGlobal) continue;

    results.push(resolveAsset(record.id));
  }

  return results;
}

/** Test/helper: rebuild indexes after catalog mutation in the same module graph (rare). */
export function __resetIndexesForTests(
  approved: JapaCatalogFile,
  quarantine: JapaCatalogFile,
): void {
  approvedIndex.clear();
  quarantineIndex.clear();
  for (const a of approved.assets) approvedIndex.set(a.id, a);
  for (const a of quarantine.assets) quarantineIndex.set(a.id, a);
}
