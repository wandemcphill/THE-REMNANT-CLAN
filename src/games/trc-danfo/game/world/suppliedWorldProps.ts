/**
 * Places supplied GLB and Surulere FBX props beside the driveable Lagos graph.
 * Models sit off the carriageway so fuel aprons and mechanic bays stay drivable.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { publicModelUrl } from '../assets/publicAssetUrl';
import type { RealRoadLaneSegment } from '../roads/laneNetwork';
import { nudgeOffMappedRoads } from './lagosUrbanEnvironmentBuilder';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';

interface PropPlacement {
  url: string;
  format: 'glb';
  x: number;
  z: number;
  yaw: number;
  targetSizeM: number;
}

const SUPPLIED_WORLD_PROPS: readonly PropPlacement[] = [
  { url: publicModelUrl('world/fuel/modern-gas-station'), format: 'glb', x: -46, z: -165, yaw: Math.PI / 2, targetSizeM: 22 },
  { url: publicModelUrl('world/fuel/modern-fuel-pump'), format: 'glb', x: 46, z: -62, yaw: -Math.PI / 2, targetSizeM: 8 },
  { url: publicModelUrl('world/fuel/highway-truck-stop'), format: 'glb', x: 138, z: -24, yaw: 0, targetSizeM: 28 },
  { url: publicModelUrl('world/fuel/petrol-pump-station'), format: 'glb', x: -46, z: 36, yaw: Math.PI / 2, targetSizeM: 16 },
  { url: publicModelUrl('world/fuel/ev-charging-station'), format: 'glb', x: -148, z: 115, yaw: Math.PI, targetSizeM: 14 },
  { url: publicModelUrl('world/fuel/abandoned-gas-station'), format: 'glb', x: -96, z: 205, yaw: Math.PI / 2, targetSizeM: 24 },
  { url: publicModelUrl('world/fuel/modern-gas-station'), format: 'glb', x: 188, z: 412, yaw: -Math.PI / 2, targetSizeM: 22 },
  { url: publicModelUrl('world/workshops/two-bay-repair-garage'), format: 'glb', x: 48, z: -142, yaw: -Math.PI / 2, targetSizeM: 18 },
  // Mint CC0 warehouses / factories / plants (upgrade pack)
  { url: publicModelUrl('world/industrial/auto-repair-garage'), format: 'glb', x: 72, z: -148, yaw: Math.PI / 2, targetSizeM: 16 },
  { url: publicModelUrl('world/industrial/car-mechanic-workshop'), format: 'glb', x: -58, z: -70, yaw: 0, targetSizeM: 18 },
  { url: publicModelUrl('world/industrial/metal-prefab-garage'), format: 'glb', x: 58, z: 20, yaw: -Math.PI / 2, targetSizeM: 14 },
  { url: publicModelUrl('world/industrial/industrial-metal-warehouse'), format: 'glb', x: 155, z: -90, yaw: 0.2, targetSizeM: 36 },
  { url: publicModelUrl('world/industrial/abandoned-warehouse-building'), format: 'glb', x: -165, z: 40, yaw: -0.3, targetSizeM: 32 },
  { url: publicModelUrl('world/industrial/modern-factory-building'), format: 'glb', x: 200, z: 120, yaw: Math.PI / 2, targetSizeM: 40 },
  { url: publicModelUrl('world/industrial/cement-factory'), format: 'glb', x: -190, z: 220, yaw: 0.5, targetSizeM: 44 },
  { url: publicModelUrl('world/industrial/container-port-terminal'), format: 'glb', x: 230, z: 380, yaw: -0.6, targetSizeM: 48 },
  { url: publicModelUrl('world/industrial/electrical-substation'), format: 'glb', x: -120, z: -250, yaw: 0.1, targetSizeM: 22 },
  { url: publicModelUrl('world/industrial/metal-water-tower'), format: 'glb', x: 95, z: 250, yaw: 0, targetSizeM: 18 },
  { url: publicModelUrl('world/street/stop-sign'), format: 'glb', x: 11, z: -128, yaw: 0, targetSizeM: 2.4 },
  { url: publicModelUrl('world/sports/small-football-stadium'), format: 'glb', x: 210, z: -240, yaw: 0.4, targetSizeM: 70 },
  { url: publicModelUrl('world/sports/soccer-stadium'), format: 'glb', x: -175, z: -30, yaw: 0.3, targetSizeM: 48 },
  { url: publicModelUrl('world/sports/sports-complex-diorama'), format: 'glb', x: 176, z: 48, yaw: -0.4, targetSizeM: 36 },
  { url: publicModelUrl('world/sports/skateboard-half-pipe'), format: 'glb', x: -158, z: 150, yaw: 0.6, targetSizeM: 14 },
  // Tracked runtime Surulere GLBs (converted from Surulere Nigerian pack with embedded textures)
  { url: publicModelUrl('world/surulere-runtime/ng-bungalow-3bed-lived-in'), format: 'glb', x: -62, z: -210, yaw: 0.2, targetSizeM: 16 },
  { url: publicModelUrl('world/surulere-runtime/ng-face-me-i-face-you-lived-in'), format: 'glb', x: 62, z: -210, yaw: -0.3, targetSizeM: 18 },
  { url: publicModelUrl('world/surulere-runtime/ng-duplex-lived-in'), format: 'glb', x: -64, z: 78, yaw: 0.15, targetSizeM: 16 },
  { url: publicModelUrl('world/surulere-runtime/ng-block-of-flats-3storey-lived-in'), format: 'glb', x: 66, z: 78, yaw: -0.2, targetSizeM: 22 },
  { url: publicModelUrl('world/surulere-runtime/ng-prop-generator'), format: 'glb', x: -48, z: -198, yaw: 0.4, targetSizeM: 1.6 },
  { url: publicModelUrl('world/surulere-runtime/ng-prop-water-tank'), format: 'glb', x: 50, z: -198, yaw: 0.2, targetSizeM: 2.2 },
  { url: publicModelUrl('world/surulere-runtime/ng-road-rk-div-tyre'), format: 'glb', x: 16, z: -120, yaw: 0, targetSizeM: 5 },
  { url: publicModelUrl('world/surulere-runtime/ng-road-rk-tree-palm'), format: 'glb', x: 12, z: -150, yaw: 0, targetSizeM: 7 },
  { url: publicModelUrl('world/surulere-runtime/ng-road-rk-shrub'), format: 'glb', x: -12, z: -110, yaw: 0.4, targetSizeM: 1.6 },
  { url: publicModelUrl('world/surulere-runtime/ng-road-rk-street-sign'), format: 'glb', x: 12, z: -80, yaw: Math.PI, targetSizeM: 2.8 },
  { url: publicModelUrl('world/surulere-runtime/ng-road-rk-road-open-drain'), format: 'glb', x: -11, z: -40, yaw: 0, targetSizeM: 6 },
  { url: publicModelUrl('world/surulere-runtime/ng-road-rk-zebra-worn-7m'), format: 'glb', x: 0, z: -96, yaw: 0, targetSizeM: 7 },
  // Curated hero residential & commercial Nigerian Surulere GLBs visible along Oshodi Rd & Agege Motor Rd
  { url: publicModelUrl('world/surulere-runtime/ng-bungalow-3bed-lived-in'), format: 'glb', x: -165, z: 64, yaw: 0.05, targetSizeM: 15 },
  { url: publicModelUrl('world/surulere-runtime/ng-face-me-i-face-you-lived-in'), format: 'glb', x: -145, z: 112, yaw: Math.PI, targetSizeM: 17 },
  { url: publicModelUrl('world/surulere-runtime/ng-duplex-lived-in'), format: 'glb', x: -215, z: 64, yaw: 0.0, targetSizeM: 16 },
  { url: publicModelUrl('world/surulere-runtime/ng-block-of-flats-3storey-lived-in'), format: 'glb', x: -190, z: 112, yaw: Math.PI, targetSizeM: 21 },
  { url: publicModelUrl('world/industrial/car-mechanic-workshop'), format: 'glb', x: -115, z: -125, yaw: 0.4, targetSizeM: 18 },
  { url: publicModelUrl('world/fuel/modern-gas-station'), format: 'glb', x: -56, z: -98, yaw: 0.4, targetSizeM: 20 },
  { url: publicModelUrl('world/surulere-runtime/ng-prop-generator'), format: 'glb', x: -154, z: 72, yaw: 0.4, targetSizeM: 1.6 },
  { url: publicModelUrl('world/surulere-runtime/ng-prop-water-tank'), format: 'glb', x: -176, z: 72, yaw: 0.2, targetSizeM: 2.2 },
  // Mint CC0 static Lagos crowd fillers (unrigged static background figures only; animated street population uses rigged Nigerian Ara3D GLBs)
  { url: publicModelUrl('characters/static/nigerian-man-in-agbada'), format: 'glb', x: -14, z: -198, yaw: 0.4, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-woman-in-ankara-dress'), format: 'glb', x: 14, z: -198, yaw: -0.5, targetSizeM: 1.72 },
  { url: publicModelUrl('characters/static/realistic-young-black-man'), format: 'glb', x: -18, z: -182, yaw: 2.6, targetSizeM: 1.76 },
  { url: publicModelUrl('characters/static/ghanaian-man-in-kente-cloth'), format: 'glb', x: 16, z: -182, yaw: -2.2, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-man-in-agbada'), format: 'glb', x: -118, z: 88, yaw: 1.1, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-woman-in-ankara-dress'), format: 'glb', x: -92, z: 102, yaw: -0.8, targetSizeM: 1.72 },
  { url: publicModelUrl('characters/static/realistic-young-black-man'), format: 'glb', x: -58, z: 182, yaw: 0.3, targetSizeM: 1.76 },
  { url: publicModelUrl('characters/static/ghanaian-man-in-kente-cloth'), format: 'glb', x: -32, z: 198, yaw: -1.4, targetSizeM: 1.78 },
  { url: publicModelUrl('characters/static/nigerian-woman-in-ankara-dress'), format: 'glb', x: -58, z: 360, yaw: 2.1, targetSizeM: 1.72 },
  { url: publicModelUrl('characters/static/realistic-young-black-man'), format: 'glb', x: -32, z: 376, yaw: -0.4, targetSizeM: 1.76 },
];

function fitToGround(object: THREE.Object3D, targetSizeM: number): void {
  object.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  const size = bounds.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z, 0.01);
  object.scale.multiplyScalar(targetSizeM / longest);
  object.updateMatrixWorld(true);
  const grounded = new THREE.Box3().setFromObject(object);
  object.position.y -= grounded.min.y;
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
  });
}

export function mountSuppliedWorldProps(scene: THREE.Scene): {
  updateVisibility: (playerX: number, playerZ: number, maxDistM: number) => void;
  applyRoadClearance: (segments: readonly RealRoadLaneSegment[]) => void;
  dispose: () => void;
} {
  const roots: THREE.Object3D[] = [];
  let disposed = false;
  const gltfLoader = new GLTFLoader();
  const glbCache = new Map<string, Promise<THREE.Group | null>>();

  const loadPropTemplate = (url: string): Promise<THREE.Group | null> => {
    const cached = glbCache.get(url);
    if (cached) return cached;
    const p = gltfLoader
      .loadAsync(url)
      .then((gltf) => {
        const metrics = inspectObject3DAssetMetrics(gltf.scene, gltf.animations);
        if (metrics.isDegenerate) {
          throw new Error(`Supplied world prop GLB has 0 meshes: ${url}`);
        }
        reportAssetHealth({
          game: 'trc-danfo',
          scene: 'world_props',
          assetId: `prop:${url.split('/').pop() ?? url}`,
          expectedUrl: url,
          actualUrl: url,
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
          required: false,
        });
        return gltf.scene;
      })
      .catch((err) => {
        glbCache.delete(url);
        reportAssetHealth({
          game: 'trc-danfo',
          scene: 'world_props',
          assetId: `prop:${url.split('/').pop() ?? url}`,
          expectedUrl: url,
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
          errorReason: err instanceof Error ? err.message : String(err),
          httpStatus: extractHttpStatusFromError(err),
          required: false,
        });
        return null;
      });
    glbCache.set(url, p);
    return p;
  };

  for (const placement of SUPPLIED_WORLD_PROPS) {
    const root = new THREE.Group();
    root.position.set(placement.x, 0, placement.z);
    root.rotation.y = placement.yaw;
    root.name = `supplied:${placement.url}`;
    scene.add(root);
    roots.push(root);
  }

  let loadsStarted = false;
  const startBackgroundLoads = () => {
    if (loadsStarted || disposed) return;
    loadsStarted = true;
    void (async () => {
      for (let i = 0; i < SUPPLIED_WORLD_PROPS.length; i += 2) {
        if (disposed || lastMaxDist <= 0) break;
        const batch = SUPPLIED_WORLD_PROPS.slice(i, i + 2);
        await Promise.all(
          batch.map(async (placement, offset) => {
            const tpl = await loadPropTemplate(placement.url);
            if (disposed || !tpl || lastMaxDist <= 0) return;
            const clone = tpl.clone(true);
            fitToGround(clone, placement.targetSizeM);
            roots[i + offset]?.add(clone);
          }),
        );
        await new Promise((r) => setTimeout(r, 20));
      }
    })();
  };

  let lastCullX = Number.NaN;
  let lastCullZ = Number.NaN;
  let lastMaxDist = -1;

  return {
    applyRoadClearance(segments: readonly RealRoadLaneSegment[]) {
      if (!segments.length) return;
      for (let i = 0; i < SUPPLIED_WORLD_PROPS.length; i++) {
        const placement = SUPPLIED_WORLD_PROPS[i];
        const root = roots[i];
        if (!root) continue;
        const pad = placement.targetSizeM >= 10 ? placement.targetSizeM * 0.42 : 2.2;
        const res = nudgeOffMappedRoads(placement.x, placement.z, pad, segments);
        if (res.nudged) {
          root.position.set(res.x, 0, res.z);
        }
      }
      lastCullX = Number.NaN;
    },
    updateVisibility(playerX: number, playerZ: number, maxDistM: number) {
      if (maxDistM > 0 && !loadsStarted) {
        startBackgroundLoads();
      }
      if (
        !Number.isNaN(lastCullX) &&
        lastMaxDist === maxDistM &&
        Math.hypot(playerX - lastCullX, playerZ - lastCullZ) < 15
      ) {
        return;
      }
      lastCullX = playerX;
      lastCullZ = playerZ;
      lastMaxDist = maxDistM;
      if (maxDistM <= 0) {
        for (const root of roots) root.visible = false;
        return;
      }
      const maxSq = maxDistM * maxDistM;
      for (const root of roots) {
        const dx = root.position.x - playerX;
        const dz = root.position.z - playerZ;
        root.visible = dx * dx + dz * dz <= maxSq;
      }
    },
    dispose() {
      disposed = true;
      for (const root of roots) {
        scene.remove(root);
      }
    },
  };
}
