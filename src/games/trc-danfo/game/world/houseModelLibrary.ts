/**
 * TRC Danfo — Bundled 3D House GLB Asset Library (`houses.zip`)
 *
 * Loads and normalizes the 3 architectural house GLB models extracted into `/public/assets/houses/`:
 * - `1-kanal-house.glb` (Wide Executive Lagos Estate Villa)
 * - `10-marla-house.glb` (Modern Two-Storey Mainland Duplex)
 * - `30x40-house.glb` (Compact Multi-Storey Lagos Townhouse)
 *
 * Each GLB is loaded once, baked into a bottom-grounded, centered BufferGeometry + PBR material,
 * and shared across frustum-culled Lagos residential plots.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { publicModelUrl } from '../assets/publicAssetUrl';

export type HouseGlbId = 'kanal_villa' | 'marla_duplex' | 'townhouse_30x40';

export interface HouseGlbSpec {
  id: HouseGlbId;
  label: string;
  url: string;
  targetFootprintM: number;
}

export const HOUSE_GLB_CATALOG: readonly HouseGlbSpec[] = [
  {
    id: 'kanal_villa',
    label: '1-Kanal Executive Villa',
    url: publicModelUrl('houses/1-kanal-house'),
    targetFootprintM: 14.6,
  },
  {
    id: 'marla_duplex',
    label: '10-Marla Lagos Duplex',
    url: publicModelUrl('houses/10-marla-house'),
    targetFootprintM: 12.2,
  },
  {
    id: 'townhouse_30x40',
    label: '30x40 Multi-Storey House',
    url: publicModelUrl('houses/30x40-house'),
    targetFootprintM: 10.4,
  },
] as const;

export interface NormalizedHouseAsset {
  id: HouseGlbId;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  widthM: number;
  heightM: number;
  depthM: number;
}

const houseAssetCache = new Map<HouseGlbId, NormalizedHouseAsset>();
const houseLoadPromises = new Map<HouseGlbId, Promise<NormalizedHouseAsset | null>>();
let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

export function normalizeHouseGlbAsset(
  id: HouseGlbId,
  root: THREE.Object3D,
  targetFootprintM: number,
): NormalizedHouseAsset | null {
  root.updateMatrixWorld(true);

  let primaryMesh: THREE.Mesh | null = null;
  root.traverse((obj) => {
    if (!primaryMesh && (obj as THREE.Mesh).isMesh) {
      primaryMesh = obj as THREE.Mesh;
    }
  });
  if (!primaryMesh) return null;

  const mesh = primaryMesh as THREE.Mesh;
  const geom = mesh.geometry.clone();
  geom.applyMatrix4(mesh.matrixWorld);
  geom.computeBoundingBox();

  const rawBox = geom.boundingBox;
  if (!rawBox) return null;

  const rawSize = rawBox.getSize(new THREE.Vector3());
  const rawCenter = rawBox.getCenter(new THREE.Vector3());
  const horizMax = Math.max(rawSize.x, rawSize.z, 0.001);
  const scale = targetFootprintM / horizMax;

  geom.translate(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  geom.scale(scale, scale, scale);
  geom.computeBoundingBox();
  geom.computeBoundingSphere();

  const finalSize = geom.boundingBox!.getSize(new THREE.Vector3());

  const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const mat = srcMat
    ? srcMat.clone()
    : new THREE.MeshStandardMaterial({ color: 0xd9cdb8, roughness: 0.8 });

  if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const std = mat as THREE.MeshStandardMaterial;
    if (std.map) {
      std.map.colorSpace = THREE.SRGBColorSpace;
    }
    std.metalness = Math.min(std.metalness ?? 0.1, 0.35);
    std.roughness = Math.max(std.roughness ?? 0.78, 0.58);
    std.envMapIntensity = 0.65;
  }

  return {
    id,
    geometry: geom,
    material: mat,
    widthM: Number(finalSize.x.toFixed(2)),
    heightM: Number(finalSize.y.toFixed(2)),
    depthM: Number(finalSize.z.toFixed(2)),
  };
}

export function loadHouseGlbAsset(spec: HouseGlbSpec): Promise<NormalizedHouseAsset | null> {
  const cached = houseAssetCache.get(spec.id);
  if (cached) return Promise.resolve(cached);

  const pending = houseLoadPromises.get(spec.id);
  if (pending) return pending;

  const promise = new Promise<NormalizedHouseAsset | null>((resolve) => {
    getLoader().load(
      spec.url,
      (gltf) => {
        const asset = normalizeHouseGlbAsset(spec.id, gltf.scene, spec.targetFootprintM);
        if (asset) {
          houseAssetCache.set(spec.id, asset);
        }
        resolve(asset);
      },
      undefined,
      () => resolve(null),
    );
  });

  houseLoadPromises.set(spec.id, promise);
  return promise;
}

export async function preloadHouseGlbCatalog(): Promise<Map<HouseGlbId, NormalizedHouseAsset>> {
  const results = await Promise.all(HOUSE_GLB_CATALOG.map((spec) => loadHouseGlbAsset(spec)));
  const map = new Map<HouseGlbId, NormalizedHouseAsset>();
  for (const item of results) {
    if (item) map.set(item.id, item);
  }
  return map;
}
