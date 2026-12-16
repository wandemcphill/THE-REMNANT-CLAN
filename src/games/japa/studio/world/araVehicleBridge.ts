import * as THREE from 'three';
import { createCharacter } from 'ara3d';
import { AraVehicleSpec } from '../contracts/types';
import { AraVehiclePrototypeCache, getAraVehicleCacheKey } from '../sim/trafficAraSpecs';

export { getAraVehicleCacheKey };

export const MAX_CONCURRENT_ARA_VEHICLE_BUILDS = 2;

export interface LoadedAraVehicle {
  scene: THREE.Group;
  driverSeatLocal: THREE.Vector3;
  exitOffsetLocal: THREE.Vector3;
  size: THREE.Vector3;
  /** True when backed by a module-cached Ara prototype whose GPU buffers must not be disposed per instance. */
  isSharedPrototypeClone?: boolean;
  dispose: () => void;
}

export interface AraVehiclePrototype {
  rawScene: THREE.Object3D;
  meshOffset: { x: number; y: number; z: number };
  driverSeatLocal: { x: number; y: number; z: number };
  exitOffsetLocal: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
}

/**
 * Pure helper computing the centered ground-flush mesh offset and matching
 * driver seat position from an Ara vehicle prop's raw bounding box.
 *
 * In Ara's export, the driver's origin is at (0, 0, 0) and the vehicle sits around it.
 * Shifting the vehicle by (-center.x, -min.y, -center.z) centers the chassis at (0, 0, 0)
 * flush with y = 0, placing the driver seat at that exact same offset!
 */
export function computeAraVehicleAlignment(
  min: { x: number; y: number; z: number },
  max: { x: number; y: number; z: number },
): {
  meshOffset: { x: number; y: number; z: number };
  driverSeatLocal: { x: number; y: number; z: number };
  exitOffsetLocal: { x: number; y: number; z: number };
  size: { x: number; y: number; z: number };
} {
  const sizeX = Math.max(0.4, max.x - min.x);
  const sizeY = Math.max(0.4, max.y - min.y);
  const sizeZ = Math.max(0.8, max.z - min.z);

  const centerX = (min.x + max.x) * 0.5;
  const centerZ = (min.z + max.z) * 0.5;

  const offsetX = -centerX;
  const offsetY = -min.y;
  const offsetZ = -centerZ;

  // Safe exit side just outside the driver's door/side
  const exitSideX = offsetX >= 0 ? sizeX * 0.5 + 0.85 : -(sizeX * 0.5 + 0.85);

  return {
    meshOffset: { x: offsetX, y: offsetY, z: offsetZ },
    driverSeatLocal: { x: offsetX, y: offsetY, z: offsetZ },
    exitOffsetLocal: { x: exitSideX, y: 0, z: offsetZ },
    size: { x: sizeX, y: sizeY, z: sizeZ },
  };
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj.userData?.sharedAssetMesh) return;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const val of Object.values(mat)) {
          if (
            val &&
            typeof val === 'object' &&
            'isTexture' in val &&
            typeof (val as THREE.Texture).dispose === 'function'
          ) {
            (val as THREE.Texture).dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

/**
 * Wraps a raw Ara vehicle prop scene into an aligned prototype ready to be
 * cloned across any number of parked, drivable, or ambient traffic vehicles.
 */
export function buildAraVehiclePrototypeFromScene(rawScene: THREE.Object3D): AraVehiclePrototype {
  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  if (!isFinite(box.min.x) || !isFinite(box.max.x)) {
    box.set(new THREE.Vector3(-0.9, 0, -2.1), new THREE.Vector3(0.9, 1.5, 2.1));
  }
  const aligned = computeAraVehicleAlignment(box.min, box.max);
  rawScene.position.set(aligned.meshOffset.x, aligned.meshOffset.y, aligned.meshOffset.z);

  rawScene.traverse((obj) => {
    obj.userData.sharedAssetMesh = true;
  });

  return {
    rawScene,
    meshOffset: aligned.meshOffset,
    driverSeatLocal: aligned.driverSeatLocal,
    exitOffsetLocal: aligned.exitOffsetLocal,
    size: aligned.size,
  };
}

/**
 * Clones a cached Ara vehicle prototype into an independent scene-graph instance
 * sharing its prototype geometries, materials, and textures.
 *
 * Every node is tagged `userData.sharedAssetMesh = true` and `dispose()` only
 * detaches the clone from its parent, keeping cached GPU buffers safely outside
 * district and traffic disposal paths.
 */
export function cloneAraVehiclePrototype(
  prototype: AraVehiclePrototype,
  spec: AraVehicleSpec,
  isSoftwareGl: boolean,
): LoadedAraVehicle {
  const wrapper = new THREE.Group();
  wrapper.name = `ara_vehicle:${spec.body ?? spec.vehicle}`;
  wrapper.userData.sharedAssetMesh = true;

  const clonedScene = prototype.rawScene.clone(true);
  clonedScene.position.set(
    prototype.meshOffset.x,
    prototype.meshOffset.y,
    prototype.meshOffset.z,
  );
  clonedScene.traverse((obj) => {
    obj.userData.sharedAssetMesh = true;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
    }
  });
  wrapper.add(clonedScene);

  return {
    scene: wrapper,
    driverSeatLocal: new THREE.Vector3(
      prototype.driverSeatLocal.x,
      prototype.driverSeatLocal.y,
      prototype.driverSeatLocal.z,
    ),
    exitOffsetLocal: new THREE.Vector3(
      prototype.exitOffsetLocal.x,
      prototype.exitOffsetLocal.y,
      prototype.exitOffsetLocal.z,
    ),
    size: new THREE.Vector3(prototype.size.x, prototype.size.y, prototype.size.z),
    isSharedPrototypeClone: true,
    dispose: () => {
      // Detach this clone only; never dispose shared cached prototype GPU buffers.
      if (wrapper.parent) {
        wrapper.parent.remove(wrapper);
      }
    },
  };
}

async function buildAraVehiclePrototype(spec: AraVehicleSpec): Promise<AraVehiclePrototype> {
  const vehicleStyle: Record<string, unknown> = {
    color: spec.color,
    accentColor: spec.accentColor,
    seatColor: '#26282b',
    finish: spec.finish ?? 'gloss',
    variant: spec.variant ?? 'classic',
  };
  if (spec.body) vehicleStyle.body = spec.body;
  if (spec.livery && spec.livery !== 'none') vehicleStyle.livery = spec.livery;
  if (spec.deliveryBox) vehicleStyle.deliveryBox = true;

  // Build with a single driving clip so Ara exports the exact fitted vehicle prop GLB
  const built = await createCharacter(
    {
      preset: 'The Corporate High-Flier',
      params: {
        vehicle: spec.vehicle,
        vehicleStyle,
      },
    },
    {
      detail: 'low',
      animations: [spec.driveClip],
      vehicle: spec.vehicle,
    },
  );

  // Immediately free the temporary character mesh; keep only the exported vehicle prop
  disposeObjectTree(built.scene);

  const prop = built.props[0];
  if (!prop || !prop.scene) {
    built.dispose();
    throw new Error(`Ara did not export vehicle prop for ${spec.vehicle}/${spec.body ?? 'base'}`);
  }

  return buildAraVehiclePrototypeFromScene(prop.scene);
}

let sharedAraVehicleCache: AraVehiclePrototypeCache<
  AraVehiclePrototype,
  LoadedAraVehicle,
  boolean
> | null = null;

function getSharedAraVehicleCache(
  isSoftwareGl: boolean,
): AraVehiclePrototypeCache<AraVehiclePrototype, LoadedAraVehicle, boolean> {
  if (!sharedAraVehicleCache) {
    sharedAraVehicleCache = new AraVehiclePrototypeCache<
      AraVehiclePrototype,
      LoadedAraVehicle,
      boolean
    >({
      maxConcurrentBuilds: isSoftwareGl ? 1 : MAX_CONCURRENT_ARA_VEHICLE_BUILDS,
      buildPrototype: buildAraVehiclePrototype,
      clonePrototype: cloneAraVehiclePrototype,
    });
  }
  return sharedAraVehicleCache;
}

/**
 * Loads (or clones from the module-level concurrency-capped cache) a real Ara 3D
 * vehicle GLB (danfo, keke, bus, saloon, suv, muscle, car, motorcycle, etc.).
 *
 * Each unique (vehicle, body, colour, accent, livery, variant) prototype is built
 * once and cached outside district disposal paths, then cloned for every parked,
 * drivable, or ambient traffic vehicle.
 */
export async function loadAraVehicleProp(
  spec: AraVehicleSpec,
  isSoftwareGl: boolean,
): Promise<LoadedAraVehicle> {
  return getSharedAraVehicleCache(isSoftwareGl).acquireClone(spec, isSoftwareGl);
}
