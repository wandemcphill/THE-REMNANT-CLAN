/**
 * TRC Danfo — Bundled GLB Vehicle Asset Catalog, Normalizer & Cached Loader
 *
 * Preserves and loads all 19 real GLB vehicle models supplied in `/public/assets/vehicles/`:
 * - Player Commercial Fleet: Keke Napep, White Korope, Yellow Lagos Danfo, City Transit Bus
 * - Lagos Road Traffic: Okada Motocross Bike, LAWMA-style Garbage Truck, Tourist & School Buses,
 *   everyday sedans/hatchback/taxi (Mint upgrades), VI sports cars,
 *   SUVs, Luxury & Everyday Sedans, Coupes, Sports Cars, Classic Cars & Street Bicycle.
 *
 * Every GLB is loaded once, uniformly scaled to real-world Lagos dimensions, centered on X/Z,
 * grounded flush at y = 0.01, and cloned across active fleet & AI traffic with zero duplicate fetches.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { VehicleClassId } from '../../types';
import type { VehicleRig } from './vehicleFactory';
import { publicModelUrl } from '../assets/publicAssetUrl';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';

export type TrafficVehicleKind =
  | 'danfo'
  | 'korope'
  | 'keke'
  | 'bus'
  | 'okada'
  | 'bicycle'
  | 'truck'
  | 'suv'
  | 'sedan'
  | 'sports';

export interface VehicleGlbSpec {
  id: string;
  label: string;
  url: string;
  targetLengthM: number;
  /** Optional minimum world width/height so narrow-authored GLBs (e.g. Korope) keep true Lagos vehicle proportions & cabin clearance. */
  minWidthM?: number;
  minHeightM?: number;
  yawOffsetRad: number;
  trafficKind: TrafficVehicleKind;
  playerClass?: VehicleClassId;
}

export const VEHICLE_GLB_CATALOG: readonly VehicleGlbSpec[] = [
  // 4 Player Commercial Fleet + AI Commercial Traffic
  {
    id: 'keke_napep',
    label: 'Lagos Keke Napep',
    url: publicModelUrl('vehicles/keke-napep'),
    targetLengthM: 2.65,
    yawOffsetRad: 0,
    trafficKind: 'keke',
    playerClass: 'keke_napep',
  },
  {
    id: 'korope_bus',
    label: 'Lagos Korope Minibus',
    url: publicModelUrl('vehicles/korope-bus'),
    targetLengthM: 3.55,
    minWidthM: 1.48,
    minHeightM: 1.82,
    yawOffsetRad: 0,
    trafficKind: 'korope',
    playerClass: 'white_korope',
  },
  {
    id: 'lagos_danfo_bus',
    label: 'Yellow Lagos Danfo Bus',
    url: publicModelUrl('vehicles/lagos-danfo-bus'),
    targetLengthM: 4.85,
    yawOffsetRad: 0,
    trafficKind: 'danfo',
    playerClass: 'yellow_danfo',
  },
  {
    id: 'city_transit_bus',
    label: 'Lagos City Transit Bus',
    url: publicModelUrl('vehicles/city-transit-bus'),
    targetLengthM: 8.4,
    yawOffsetRad: 0,
    trafficKind: 'bus',
    playerClass: 'lagos_transit',
  },

  // Additional Buses, Commercial Truck, Motorcycle & Bicycle
  {
    id: 'indian_tourist_bus',
    label: 'Intercity Charter Bus',
    url: publicModelUrl('vehicles/indian-tourist-bus'),
    targetLengthM: 8.2,
    yawOffsetRad: 0,
    trafficKind: 'bus',
  },
  {
    id: 'yellow_school_bus',
    label: 'Lagos School Bus',
    url: publicModelUrl('vehicles/yellow-school-bus'),
    targetLengthM: 8.1,
    yawOffsetRad: 0,
    trafficKind: 'bus',
  },
  {
    id: 'green_garbage_truck',
    label: 'LAWMA Green Garbage Truck',
    url: publicModelUrl('vehicles/green-garbage-truck'),
    targetLengthM: 6.8,
    yawOffsetRad: 0,
    trafficKind: 'truck',
  },
  {
    id: 'blue_motocross_bike',
    label: 'Okada / Motocross Bike',
    url: publicModelUrl('vehicles/blue-motocross-bike'),
    targetLengthM: 2.15,
    yawOffsetRad: 0,
    trafficKind: 'okada',
  },
  {
    id: 'classic_roadster_bicycle',
    label: 'Street Roadster Bicycle',
    url: publicModelUrl('vehicles/classic-roadster-bicycle'),
    targetLengthM: 1.85,
    yawOffsetRad: 0,
    trafficKind: 'bicycle',
  },

  // Lagos Everyday Cars, SUVs, Luxury Sedans, Classics & Island Sports Cars
  {
    id: 'champagne_gold_suv',
    label: 'Champagne Gold SUV',
    url: publicModelUrl('vehicles/champagne-gold-suv'),
    targetLengthM: 4.8,
    yawOffsetRad: 0,
    trafficKind: 'suv',
  },
  {
    id: 'champagne_luxury_sedan',
    label: 'Champagne Luxury Sedan',
    url: publicModelUrl('vehicles/champagne-luxury-sedan'),
    targetLengthM: 4.75,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
  {
    id: 'green_sedan_car',
    label: 'Green Lagos Sedan',
    url: publicModelUrl('vehicles/green-sedan-car'),
    targetLengthM: 4.55,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
  {
    id: 'burgundy_coupe_car',
    label: 'Burgundy Coupe',
    url: publicModelUrl('vehicles/burgundy-coupe-car'),
    targetLengthM: 4.5,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
  {
    id: 'beige_sedan_car',
    label: 'Beige Lagos Sedan',
    url: publicModelUrl('vehicles/beige-sedan-car'),
    targetLengthM: 4.55,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
  {
    id: 'cream_hatchback_car',
    label: 'Cream Lagos Hatchback',
    url: publicModelUrl('vehicles/cream-hatchback-car'),
    targetLengthM: 4.2,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
  {
    id: 'black_sports_car',
    label: 'Black Victoria Island Sports Car',
    url: publicModelUrl('vehicles/black-sports-car'),
    targetLengthM: 4.55,
    yawOffsetRad: 0,
    trafficKind: 'sports',
  },
  {
    id: 'blue_sports_car',
    label: 'Blue Sports Car',
    url: publicModelUrl('vehicles/blue-sports-car'),
    targetLengthM: 4.5,
    yawOffsetRad: 0,
    trafficKind: 'sports',
  },
  {
    id: 'family_sedan_1990s',
    label: '1990s Family Sedan',
    url: publicModelUrl('vehicles/1990s-family-sedan'),
    targetLengthM: 4.55,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
  {
    id: 'black_city_taxi',
    label: 'Black City Taxi',
    url: publicModelUrl('vehicles/black-city-taxi'),
    targetLengthM: 4.65,
    yawOffsetRad: 0,
    trafficKind: 'sedan',
  },
] as const;

export const VEHICLE_GLB_BY_ID: Record<string, VehicleGlbSpec> = Object.fromEntries(
  VEHICLE_GLB_CATALOG.map((spec) => [spec.id, spec]),
);

export const PLAYER_CLASS_TO_GLB_ID: Record<VehicleClassId, string> = {
  keke_napep: 'keke_napep',
  white_korope: 'korope_bus',
  yellow_danfo: 'lagos_danfo_bus',
  lagos_transit: 'city_transit_bus',
};

const gltfLoader = new GLTFLoader();
const templateCache = new Map<string, Promise<THREE.Group | null>>();

/**
 * Pure normalization helper: scales any loaded vehicle model uniformly to `targetLengthM`
 * along its forward Z-axis, centers X/Z at 0, and places wheels flush on `y = 0.01`.
 */
export function normalizeGlbVehicleModel(
  rawScene: THREE.Object3D,
  targetLengthM: number,
  yawOffsetRad = 0,
  minBounds?: { minWidthM?: number; minHeightM?: number },
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = 'trc_glb_vehicle_wrapper';

  const pivot = new THREE.Group();
  pivot.add(rawScene);
  if (yawOffsetRad !== 0) {
    pivot.rotation.y = yawOffsetRad;
  }
  pivot.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(pivot);
  const initialSize = initialBox.getSize(new THREE.Vector3());
  const rawLength = Math.max(initialSize.z, 0.01);
  const scaleZ = targetLengthM / rawLength;
  const scaledW = initialSize.x * scaleZ;
  const scaledH = initialSize.y * scaleZ;
  const scaleX =
    minBounds?.minWidthM && scaledW > 0.01 && scaledW < minBounds.minWidthM
      ? minBounds.minWidthM / initialSize.x
      : scaleZ;
  const scaleY =
    minBounds?.minHeightM && scaledH > 0.01 && scaledH < minBounds.minHeightM
      ? minBounds.minHeightM / initialSize.y
      : scaleZ;
  pivot.scale.set(scaleX, scaleY, scaleZ);
  pivot.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(pivot);
  const center = scaledBox.getCenter(new THREE.Vector3());
  pivot.position.set(-center.x, -scaledBox.min.y + 0.01, -center.z);

  pivot.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m && 'envMapIntensity' in m) {
        (m as THREE.MeshStandardMaterial).envMapIntensity = 0.85;
      }
    }
  });

  wrapper.add(pivot);
  return wrapper;
}

async function loadGltfWithSingleRetry(url: string) {
  try {
    return await gltfLoader.loadAsync(url);
  } catch (firstErr) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    try {
      return await gltfLoader.loadAsync(url);
    } catch {
      throw firstErr;
    }
  }
}

/** Loads and caches a normalized GLB vehicle template once per model ID (evicting failures so retries succeed). */
export function loadVehicleGlbTemplate(modelId: string): Promise<THREE.Group | null> {
  const spec = VEHICLE_GLB_BY_ID[modelId];
  if (!spec) {
    reportAssetHealth({
      game: 'trc-danfo',
      scene: 'vehicles',
      assetId: `vehicle:${modelId}`,
      expectedUrl: 'unknown',
      actualUrl: null,
      status: 'failed',
      loaderType: 'GLTFLoader',
      meshCount: 0,
      vertexCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      animationClips: [],
      materialCount: 0,
      textureCount: 0,
      boundingBox: null,
      fallbackUsed: null,
      errorReason: `Unknown vehicle model ID "${modelId}"`,
      httpStatus: null,
      required: true,
    });
    return Promise.resolve(null);
  }

  const existing = templateCache.get(modelId);
  if (existing) return existing;

  reportAssetHealth({
    game: 'trc-danfo',
    scene: 'vehicles',
    assetId: `vehicle:${spec.id}`,
    expectedUrl: spec.url,
    actualUrl: null,
    status: 'loading',
    loaderType: 'GLTFLoader',
    meshCount: 0,
    vertexCount: 0,
    skinnedMeshCount: 0,
    boneCount: 0,
    animationClips: [],
    materialCount: 0,
    textureCount: 0,
    boundingBox: null,
    fallbackUsed: null,
    errorReason: null,
    httpStatus: null,
    required: Boolean(spec.playerClass),
  });

  const promise = loadGltfWithSingleRetry(spec.url)
    .then((gltf) => {
      const normalized = normalizeGlbVehicleModel(gltf.scene, spec.targetLengthM, spec.yawOffsetRad, {
        minWidthM: spec.minWidthM,
        minHeightM: spec.minHeightM,
      });
      const metrics = inspectObject3DAssetMetrics(normalized, gltf.animations);
      if (metrics.isDegenerate) {
        throw new Error(`Vehicle GLB "${spec.id}" parsed with 0 valid meshes or degenerate bounds`);
      }
      reportAssetHealth({
        game: 'trc-danfo',
        scene: 'vehicles',
        assetId: `vehicle:${spec.id}`,
        expectedUrl: spec.url,
        actualUrl: spec.url,
        status: 'loaded',
        loaderType: 'GLTFLoader',
        meshCount: metrics.meshCount,
        vertexCount: metrics.vertexCount,
        skinnedMeshCount: metrics.skinnedMeshCount,
        boneCount: metrics.boneCount,
        animationClips: metrics.animationClips,
        materialCount: metrics.materialCount,
        textureCount: metrics.textureCount,
        boundingBox: metrics.boundingBox,
        fallbackUsed: null,
        errorReason: null,
        httpStatus: 200,
        required: Boolean(spec.playerClass),
      });
      return normalized;
    })
    .catch((err) => {
      // Never permanently cache a transient failure as null
      templateCache.delete(modelId);
      reportAssetHealth({
        game: 'trc-danfo',
        scene: 'vehicles',
        assetId: `vehicle:${spec.id}`,
        expectedUrl: spec.url,
        actualUrl: null,
        status: 'failed',
        loaderType: 'GLTFLoader',
        meshCount: 0,
        vertexCount: 0,
        skinnedMeshCount: 0,
        boneCount: 0,
        animationClips: [],
        materialCount: 0,
        textureCount: 0,
        boundingBox: null,
        fallbackUsed: 'loading_silhouette_unupgraded',
        errorReason: err instanceof Error ? err.message : String(err),
        httpStatus: extractHttpStatusFromError(err),
        required: Boolean(spec.playerClass),
      });
      return null;
    });

  templateCache.set(modelId, promise);
  return promise;
}

/**
 * Replaces the procedural chassis & wheels of a playable `VehicleRig` with its real GLB model
 * while preserving contact shadows, attached Mixamo characters, cameras, and physics pivots.
 */
export async function upgradePlayerVehicleRigWithGlb(
  rig: VehicleRig,
  classId: VehicleClassId,
  isStale: () => boolean,
): Promise<boolean> {
  const modelId = PLAYER_CLASS_TO_GLB_ID[classId];
  const template = await loadVehicleGlbTemplate(modelId);
  if (!template || isStale()) return false;

  // Hide procedural placeholder meshes on root (wheels) and bodyGroup (boxy chassis),
  // preserving contact shadow (`__trcContactShadow`) and any attached human characters (`__trcCharacterRoot`).
  for (const child of rig.root.children) {
    if (child === rig.bodyGroup) continue;
    if (child.userData?.__trcContactShadow) continue;
    child.visible = false;
  }
  for (const child of rig.bodyGroup.children) {
    if (child.userData?.__trcGlbVehicle || child.userData?.__trcCharacterRoot) continue;
    child.visible = false;
  }

  const clone = template.clone(true);
  clone.userData.__trcGlbVehicle = true;
  rig.bodyGroup.add(clone);
  return true;
}

/**
 * Replaces the procedural placeholder mesh of an AI Lagos road traffic agent with its real GLB model,
 * preserving the grounded contact shadow plane underneath.
 */
export async function upgradeTrafficMeshWithGlb(
  targetGroup: THREE.Group,
  modelId: string,
  isStale: () => boolean,
): Promise<boolean> {
  const template = await loadVehicleGlbTemplate(modelId);
  if (!template || isStale()) return false;

  for (const child of targetGroup.children) {
    if (child.userData?.__trcContactShadow || child.userData?.__trcGlbVehicle) continue;
    child.visible = false;
  }

  const clone = template.clone(true);
  clone.userData.__trcGlbVehicle = true;
  targetGroup.add(clone);
  return true;
}

/** Returns all GLB model IDs matching a given AI traffic vehicle kind. */
export function getTrafficGlbIdsForKind(kind: TrafficVehicleKind): string[] {
  return VEHICLE_GLB_CATALOG.filter((s) => s.trafficKind === kind).map((s) => s.id);
}

/**
 * Toggles an AI traffic vehicle between its ~19k-tri GLB model (near camera)
 * and its crisp ~250-tri procedural silhouette matching the same class colours (medium/far),
 * keeping contact shadow visible and cutting distant vehicle triangle cost by ~98%.
 */
export function setTrafficVehicleLod(targetGroup: THREE.Group, useGlb: boolean): void {
  let hasGlb = false;
  for (const child of targetGroup.children) {
    if (child.userData?.__trcGlbVehicle) {
      hasGlb = true;
      break;
    }
  }
  if (!hasGlb) return;
  for (const child of targetGroup.children) {
    if (child.userData?.__trcContactShadow) continue;
    if (child.userData?.__trcGlbVehicle) {
      child.visible = useGlb;
    } else {
      child.visible = !useGlb;
    }
  }
}
