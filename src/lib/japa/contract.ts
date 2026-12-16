/**
 * JAPA Asset Integration Contract — stable surface for Gemini and Danfo.
 * Consumers resolve by ID; they do not participate in acquisition.
 */

import {
  getCity,
  listApprovedAssets,
  listCityRoster,
  listQuarantinedAssets,
  resolveAsset,
  resolveCityCollection,
} from './resolve';
import type { JapaAssetRecord, JapaResolvedAsset, JapaCityRecord } from './types';
import { AssetNotFoundError, AssetQuarantinedError, CityNotFoundError } from './types';

export const JAPA_ASSET_CONTRACT_VERSION = '1.0.0' as const;

/** Served from `public/japa/` (not under the Danfo `public/assets` junction). */
export const JAPA_RUNTIME_ROOT = '/japa/runtime' as const;

export {
  resolveAsset,
  resolveCityCollection,
  getCity,
  listApprovedAssets,
  listQuarantinedAssets,
  listCityRoster,
  AssetNotFoundError,
  AssetQuarantinedError,
  CityNotFoundError,
};

export type { JapaAssetRecord, JapaResolvedAsset, JapaCityRecord };

export interface JapaAssetContractSummary {
  version: typeof JAPA_ASSET_CONTRACT_VERSION;
  runtimeRoot: typeof JAPA_RUNTIME_ROOT;
  approvedCount: number;
  quarantinedCount: number;
  cities: Array<{ id: string; displayName: string }>;
}

export function getContractSummary(): JapaAssetContractSummary {
  return {
    version: JAPA_ASSET_CONTRACT_VERSION,
    runtimeRoot: JAPA_RUNTIME_ROOT,
    approvedCount: listApprovedAssets().length,
    quarantinedCount: listQuarantinedAssets().length,
    cities: listCityRoster().map((c) => ({ id: c.id, displayName: c.displayName })),
  };
}

/** Safe resolve that returns a result object instead of throwing (for UI / Gemini tooling). */
export function tryResolveAsset(
  assetId: string,
):
  | { ok: true; asset: JapaResolvedAsset }
  | { ok: false; code: 'not_found' | 'quarantined' | 'unavailable'; message: string } {
  try {
    return { ok: true, asset: resolveAsset(assetId) };
  } catch (err) {
    if (err instanceof AssetNotFoundError) {
      return { ok: false, code: 'not_found', message: err.message };
    }
    if (err instanceof AssetQuarantinedError) {
      return { ok: false, code: 'quarantined', message: err.message };
    }
    return {
      ok: false,
      code: 'unavailable',
      message: err instanceof Error ? err.message : 'Unknown asset resolve error',
    };
  }
}

export function assetHasLod(assetId: string): boolean {
  return resolveAsset(assetId).record.lod.available;
}

export function assetHasCollision(assetId: string): boolean {
  return resolveAsset(assetId).record.collision.available;
}

export function assetHasInterior(assetId: string): boolean {
  return resolveAsset(assetId).record.flags.hasInterior;
}

export function assetIsDrivable(assetId: string): boolean {
  return resolveAsset(assetId).record.flags.drivable;
}

export function assetIsAnimated(assetId: string): boolean {
  return resolveAsset(assetId).record.flags.animated;
}
