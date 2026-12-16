import * as THREE from 'three';
import { createCharacter } from 'ara3d';
import { AraVehicleSpec } from '../contracts/types';

export interface LoadedAraVehicle {
  scene: THREE.Group;
  driverSeatLocal: THREE.Vector3;
  exitOffsetLocal: THREE.Vector3;
  size: THREE.Vector3;
  dispose: () => void;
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
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const val of Object.values(mat)) {
          if (val && typeof val === 'object' && 'isTexture' in val && typeof (val as THREE.Texture).dispose === 'function') {
            (val as THREE.Texture).dispose();
          }
        }
        mat.dispose();
      }
    }
  });
}

/**
 * Builds a real Ara 3D vehicle GLB (danfo, keke, bus, saloon, suv, car, motorcycle, etc.)
 * via ara3d's background worker and returns a centered, ground-flush Three.js Group
 * together with the exact millimeter-aligned driver seat offset.
 */
export async function loadAraVehicleProp(
  spec: AraVehicleSpec,
  isSoftwareGl: boolean,
): Promise<LoadedAraVehicle> {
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

  const wrapper = new THREE.Group();
  wrapper.name = `ara_vehicle:${spec.body ?? spec.vehicle}`;

  const rawScene = prop.scene;
  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  const aligned = computeAraVehicleAlignment(box.min, box.max);

  rawScene.position.set(aligned.meshOffset.x, aligned.meshOffset.y, aligned.meshOffset.z);
  rawScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
    }
  });
  wrapper.add(rawScene);

  return {
    scene: wrapper,
    driverSeatLocal: new THREE.Vector3(
      aligned.driverSeatLocal.x,
      aligned.driverSeatLocal.y,
      aligned.driverSeatLocal.z,
    ),
    exitOffsetLocal: new THREE.Vector3(
      aligned.exitOffsetLocal.x,
      aligned.exitOffsetLocal.y,
      aligned.exitOffsetLocal.z,
    ),
    size: new THREE.Vector3(aligned.size.x, aligned.size.y, aligned.size.z),
    dispose: () => {
      if (wrapper.parent) {
        wrapper.parent.remove(wrapper);
      }
      disposeObjectTree(wrapper);
    },
  };
}
