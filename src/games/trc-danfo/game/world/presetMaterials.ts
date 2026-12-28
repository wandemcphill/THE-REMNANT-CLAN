/**
 * TRC Danfo — Reversible Non-PBR Material Tier Path for Ultra-Low & Low Presets
 *
 * Integrated GPUs (e.g. Intel HD Graphics 620) and budget mobile browsers spend
 * massive fragment-shader time evaluating Cook-Torrance GGX PBR + bumpMap dFdx/dFdy
 * derivatives on every world building, road surface, kerb, and urban prop.
 *
 * This utility swaps `MeshStandardMaterial` / `MeshPhysicalMaterial` to a cached
 * `MeshLambertMaterial` on `ultra_low` and `low` while preserving:
 * - Diffuse textures (`map`), colours (`color`), emissives (`emissive`, `emissiveMap`)
 * - Polygon offsets (so lane markings, puddles & junctions never Z-fight)
 * - Transparency, opacity, depthWrite, side, alphaTest & vertexColors
 *
 * On `medium` and `high`, the exact original PBR materials are restored losslessly.
 * SkinnedMesh, ShaderMaterial, LineBasicMaterial, and PointsMaterial are untouched.
 */

import * as THREE from 'three';
import type { GraphicsQuality } from '../../types';

interface MaterialSwapEntry {
  pbr: THREE.MeshStandardMaterial;
  lambert: THREE.MeshLambertMaterial;
}

const swapByUuid = new Map<string, MaterialSwapEntry>();
const meshOriginalMat = new WeakMap<THREE.Mesh, THREE.Material | THREE.Material[]>();

function isNonPbrQuality(quality: GraphicsQuality): boolean {
  return quality === 'ultra_low' || quality === 'low';
}

function getOrCreateLambert(pbr: THREE.MeshStandardMaterial): THREE.MeshLambertMaterial {
  let entry = swapByUuid.get(pbr.uuid);
  if (!entry) {
    const lambert = new THREE.MeshLambertMaterial({
      name: `${pbr.name || 'mat'}_lambert`,
      color: pbr.color.clone(),
      map: pbr.map,
      emissive: pbr.emissive.clone(),
      emissiveIntensity: pbr.emissiveIntensity,
      emissiveMap: pbr.emissiveMap,
      transparent: pbr.transparent,
      opacity: pbr.opacity,
      depthWrite: pbr.depthWrite,
      side: pbr.side,
      alphaTest: pbr.alphaTest,
      vertexColors: pbr.vertexColors,
      polygonOffset: pbr.polygonOffset,
      polygonOffsetFactor: pbr.polygonOffsetFactor,
      polygonOffsetUnits: pbr.polygonOffsetUnits,
      visible: pbr.visible,
    });
    entry = { pbr, lambert };
    swapByUuid.set(pbr.uuid, entry);
  } else {
    // Keep dynamic properties (e.g. rain-wet asphalt color/emissive, traffic lights, puddles) synced
    entry.lambert.color.copy(pbr.color);
    entry.lambert.emissive.copy(pbr.emissive);
    entry.lambert.emissiveIntensity = pbr.emissiveIntensity;
    entry.lambert.opacity = pbr.opacity;
    entry.lambert.visible = pbr.visible;
    entry.lambert.map = pbr.map;
    entry.lambert.emissiveMap = pbr.emissiveMap;
  }
  return entry.lambert;
}

export interface MaterialTierResult {
  swappedToLambert: number;
  restoredToPbr: number;
  cachedMaterials: number;
}

/**
 * Applies lightweight Lambert shading on `ultra_low`/`low` or restores full PBR on `medium`/`high`
 * across all eligible static/instanced meshes under `root`.
 */
export function applyPresetMaterialTier(
  root: THREE.Object3D,
  quality: GraphicsQuality,
): MaterialTierResult {
  const useLambert = isNonPbrQuality(quality);
  let swappedToLambert = 0;
  let restoredToPbr = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (obj.userData?.__skipMaterialTier === true) return;

    const currentMat = mesh.material;
    if (!currentMat) return;

    if (!meshOriginalMat.has(mesh)) {
      meshOriginalMat.set(mesh, currentMat);
    }
    const orig = meshOriginalMat.get(mesh)!;

    if (useLambert) {
      if (Array.isArray(orig)) {
        const nextArr = orig.map((m) =>
          (m as THREE.MeshStandardMaterial).isMeshStandardMaterial
            ? getOrCreateLambert(m as THREE.MeshStandardMaterial)
            : m,
        );
        if (nextArr.some((m, i) => m !== (Array.isArray(currentMat) ? currentMat[i] : null))) {
          mesh.material = nextArr;
          swappedToLambert += 1;
        }
      } else if ((orig as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        const lam = getOrCreateLambert(orig as THREE.MeshStandardMaterial);
        if (mesh.material !== lam) {
          mesh.material = lam;
          swappedToLambert += 1;
        }
      }
    } else if (mesh.material !== orig) {
      mesh.material = orig;
      restoredToPbr += 1;
    }
  });

  return {
    swappedToLambert,
    restoredToPbr,
    cachedMaterials: swapByUuid.size,
  };
}

/**
 * Syncs dynamic runtime changes on PBR materials (such as rainy-season wet asphalt darkening
 * or traffic-light emissive intensity) to their cached Lambert equivalents so `ultra_low` & `low`
 * remain visually reactive without re-traversing the scene graph.
 */
export function syncCachedLambertMaterials(): void {
  for (const { pbr, lambert } of swapByUuid.values()) {
    lambert.color.copy(pbr.color);
    lambert.emissive.copy(pbr.emissive);
    lambert.emissiveIntensity = pbr.emissiveIntensity;
    lambert.opacity = pbr.opacity;
    lambert.visible = pbr.visible;
  }
}

export function disposeCachedLambertMaterials(): void {
  for (const { lambert } of swapByUuid.values()) {
    lambert.dispose();
  }
  swapByUuid.clear();
}
