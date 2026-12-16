/**
 * Thin Danfo ↔ JAPA adapter (lives in TRC-owned src/lib/japa).
 * `src/games/trc-danfo` is a Windows junction into DANFO APP, so game-tree
 * relative imports cannot reach TRC `src/lib/japa`. Consumers import from here.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  tryResolveAsset,
  resolveCityCollection,
  type JapaResolvedAsset,
} from './contract';

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group | null>>();

export type JapaLoadResult =
  | { ok: true; assetId: string; root: THREE.Group; runtimeUrl: string }
  | {
      ok: false;
      assetId: string;
      code: 'not_found' | 'quarantined' | 'unavailable' | 'load_failed';
      message: string;
    };

export function loadJapaAsset(assetId: string): Promise<JapaLoadResult> {
  const resolved = tryResolveAsset(assetId);
  if (!resolved.ok) {
    return Promise.resolve({
      ok: false,
      assetId,
      code: resolved.code,
      message: resolved.message,
    });
  }

  const { runtimeUrl } = resolved.asset;
  let pending = cache.get(assetId);
  if (!pending) {
    pending = new Promise((resolve) => {
      try {
        loader.load(
          runtimeUrl,
          (gltf) => resolve(gltf.scene),
          undefined,
          () => resolve(null),
        );
      } catch {
        resolve(null);
      }
    });
    cache.set(assetId, pending);
  }

  return pending.then((scene) => {
    if (!scene) {
      return {
        ok: false as const,
        assetId,
        code: 'load_failed' as const,
        message: `Failed to load GLB for ${assetId} from ${runtimeUrl}`,
      };
    }
    return {
      ok: true as const,
      assetId,
      root: scene.clone(true),
      runtimeUrl,
    };
  });
}

export function listJapaCityAssets(cityId: string): JapaResolvedAsset[] {
  return resolveCityCollection(cityId);
}

export function clearJapaAssetCache(): void {
  cache.clear();
}
