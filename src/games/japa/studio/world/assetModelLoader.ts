import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';

export interface ModelFitSpec {
  url: string;
  fitMode: 'height' | 'contain' | 'footprint' | 'width';
  targetHeight?: number;
  targetWidth?: number;
  targetDepth?: number;
  /** Optional Y rotation offset in radians to align model front (+Z or facing street) */
  rotationY?: number;
  /** Optional subtle vertical lift/sink in meters after bottom-grounding */
  yOffset?: number;
}

export interface NormalizedTransform {
  scale: { x: number; y: number; z: number };
  position: { x: number; y: number; z: number };
}

/**
 * Pure, unit-testable helper that computes bottom-center ground-flush position
 * and scale so any external GLB (Quaternius or Mint 3D) fits its exact world slot
 * with y = 0 at the base and zero floating or overhang.
 */
export function computeNormalizedModelTransform(
  min: { x: number; y: number; z: number },
  max: { x: number; y: number; z: number },
  spec: Pick<ModelFitSpec, 'fitMode' | 'targetHeight' | 'targetWidth' | 'targetDepth' | 'yOffset'>,
): NormalizedTransform {
  const rawX = Math.max(1e-4, max.x - min.x);
  const rawY = Math.max(1e-4, max.y - min.y);
  const rawZ = Math.max(1e-4, max.z - min.z);

  const cx = (min.x + max.x) * 0.5;
  const cz = (min.z + max.z) * 0.5;

  let sx = 1;
  let sy = 1;
  let sz = 1;

  if (spec.fitMode === 'height') {
    const h = spec.targetHeight ?? 2.0;
    const s = h / rawY;
    sx = s;
    sy = s;
    sz = s;
  } else if (spec.fitMode === 'width') {
    const s = (spec.targetWidth ?? rawX) / rawX;
    sx = s;
    sy = s;
    sz = s;
  } else if (spec.fitMode === 'contain') {
    const ratios: number[] = [];
    if (spec.targetWidth) ratios.push(spec.targetWidth / rawX);
    if (spec.targetHeight) ratios.push(spec.targetHeight / rawY);
    if (spec.targetDepth) ratios.push(spec.targetDepth / rawZ);
    const s = ratios.length > 0 ? Math.min(...ratios) : 1;
    sx = s;
    sy = s;
    sz = s;
  } else {
    // 'footprint': fit building mass closely to its collider footprint while keeping clean proportions
    sx = (spec.targetWidth ?? rawX) / rawX;
    sy = (spec.targetHeight ?? rawY) / rawY;
    sz = (spec.targetDepth ?? rawZ) / rawZ;
  }

  return {
    scale: { x: sx, y: sy, z: sz },
    position: {
      x: -cx * sx + 0,
      y: -min.y * sy + (spec.yOffset ?? 0) + 0,
      z: -cz * sz + 0,
    },
  };
}

export interface UpgradeableAssetSlot {
  id: string;
  spec: ModelFitSpec;
  hostGroup: THREE.Group;
  fallbackGroup: THREE.Group;
}

// Curated catalogue of verified local CC0 GLBs downloaded from Quaternius & Mint 3D
export const JAPA_GLB_ASSETS = {
  // Quaternius CC0 — Buildings
  qBuilding1Large: '/japa/models/quaternius/Building1_Large.glb',
  qBuilding2Large: '/japa/models/quaternius/Building2_Large.glb',
  qBuilding3Big: '/japa/models/quaternius/Building3_Big.glb',
  qBuilding4: '/japa/models/quaternius/Building4.glb',
  q2StoryBalcony: '/japa/models/quaternius/2Story_Balcony_Mat.glb',
  q2StorySign: '/japa/models/quaternius/2Story_Sign_Mat.glb',
  q3StoryBalcony: '/japa/models/quaternius/3Story_Balcony_Mat.glb',
  q4StoryWide: '/japa/models/quaternius/4Story_Wide_2Doors_Mat.glb',
  q4StoryCenter: '/japa/models/quaternius/4Story_Center_Mat.glb',
  q6StoryStack: '/japa/models/quaternius/6Story_Stack_Mat.glb',
  qStreet2Lane: '/japa/runtime/global/road_infrastructure/quaternius_downtown_street_2lane.glb',
  qStreet4Way: '/japa/runtime/global/road_infrastructure/quaternius_downtown_street_4way.glb',
  // Approved Quaternius Downtown City MegaKit (CC0). Used for the far skyline.
  qDowntownLarge: '/japa/runtime/global/architecture/quaternius_downtown_building_large.glb',
  qDowntownMedium: '/japa/runtime/global/architecture/quaternius_downtown_building_medium.glb',
  qDowntownSmall: '/japa/runtime/global/architecture/quaternius_downtown_building_small.glb',

  // Quaternius CC0 — Street & Nature
  qStreetlightSingle: '/japa/models/quaternius/Streetlight_Single.glb',
  qStreetlightDouble: '/japa/models/quaternius/Streetlight_Double.glb',
  qTrafficLight: '/japa/models/quaternius/TrafficLight.glb',
  qSignStop: '/japa/models/quaternius/Sign_Stop.glb',
  qSignNoParking: '/japa/models/quaternius/Sign_NoParking.glb',
  qPalmTree: '/japa/models/quaternius/PalmTree_1.glb',
  qBirchTree: '/japa/models/quaternius/BirchTree_1.glb',
  qCommonTree: '/japa/models/quaternius/CommonTree_1.glb',
  qBushBerries: '/japa/models/quaternius/BushBerries_1.glb',
  qBushGreen: '/japa/models/quaternius/Bush_1.glb',

  // Quaternius CC0 — Interiors
  qBookshelf: '/japa/models/quaternius/Bookshelf.glb',
  qChair: '/japa/models/quaternius/Chair_2.glb',
  qFridge: '/japa/models/quaternius/Kitchen_Fridge.glb',
  qHouseplant1: '/japa/models/quaternius/Houseplant_1.glb',
  qHouseplant2: '/japa/models/quaternius/Houseplant_2.glb',

  // Mint 3D CC0 — Regional Trees & Urban Street Landmarks
  mRoyalPalm: '/japa/models/mint/royal-palm-tree.glb',
  mAlderTree: '/japa/models/mint/alder-tree.glb',
  mOakTree: '/japa/models/mint/low-poly-oak-tree.glb',
  mBusStopShelter: '/japa/models/mint/bus-stop-shelter.glb',
  mParkBench: '/japa/models/mint/slatted-park-bench.glb',
  mStreetLamp: '/japa/models/mint/low-poly-street-lamp.glb',
  mTrashCan: '/japa/models/mint/metal-street-trash-can.glb',
  mFireHydrant: '/japa/models/mint/red-fire-hydrant.glb',
  mPostBox: '/japa/models/mint/cylindrical-pillar-post-box.glb',
  mTrafficLight: '/japa/models/mint/low-poly-traffic-light.glb',
  mStreetPlanter: '/japa/models/mint/concrete-street-planter.glb',

  // Mint 3D CC0 — Enterable Interior Hero Furniture
  mSofa: '/japa/models/mint/beige-three-seat-sofa.glb',
  mBed: '/japa/models/mint/double-bed-with-headboard.glb',
  mCafeBistroTable: '/japa/models/mint/cafe-bistro-table.glb',
  mOfficeDesk: '/japa/models/mint/executive-office-desk.glb',
  mOfficeChair: '/japa/models/mint/office-desk-chair.glb',
  mIndoorPalm: '/japa/models/mint/areca-palm-in-white-planter.glb',
} as const;

interface CachedTemplate {
  scene: THREE.Group;
  min: THREE.Vector3;
  max: THREE.Vector3;
}

const gltfLoader = new GLTFLoader();
const fbxLoader = new FBXLoader();
const templateCache = new Map<string, Promise<CachedTemplate>>();

function prepareImportedMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const masked = /bar|rail|security|gate|fence/i.test(`${mesh.name} ${mats.map((m) => m?.name ?? '').join(' ')}`);
    for (const mat of mats) {
      const standard = mat as THREE.MeshStandardMaterial;
      if (!standard) continue;
      if (masked || standard.alphaMap || (standard.transparent && standard.opacity < 0.999)) {
        standard.alphaTest = Math.max(standard.alphaTest || 0, 0.45);
        standard.transparent = false;
        standard.depthWrite = true;
        standard.needsUpdate = true;
      }
    }
  });
}

function loadTemplate(url: string): Promise<CachedTemplate> {
  const existing = templateCache.get(url);
  if (existing) return existing;

  const promise = new Promise<CachedTemplate>((resolve, reject) => {
    const finish = (root: THREE.Object3D) => {
        prepareImportedMaterials(root);
        root.updateMatrixWorld(true);
        const metrics = inspectObject3DAssetMetrics(root, []);
        if (metrics.isDegenerate) {
          onError(new Error(`JAPA asset loaded with 0 valid meshes: ${url}`));
          return;
        }
        const box = new THREE.Box3().setFromObject(root);
        if (!isFinite(box.min.x) || !isFinite(box.max.x)) {
          box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
        }
        reportAssetHealth({
          game: 'japa',
          scene: 'world_assets',
          assetId: `japa_model:${url.split('/').pop() ?? url}`,
          expectedUrl: url,
          actualUrl: url,
          status: 'loaded',
          loaderType: url.toLowerCase().endsWith('.fbx') ? 'FBXLoader' : 'GLTFLoader',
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
          required: true,
        });
        resolve({
          scene: root as THREE.Group,
          min: box.min.clone(),
          max: box.max.clone(),
        });
    };
    const onError = (err: unknown) => {
      templateCache.delete(url);
      reportAssetHealth({
        game: 'japa',
        scene: 'world_assets',
        assetId: `japa_model:${url.split('/').pop() ?? url}`,
        expectedUrl: url,
        actualUrl: null,
        status: 'failed',
        loaderType: url.toLowerCase().endsWith('.fbx') ? 'FBXLoader' : 'GLTFLoader',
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
        required: true,
      });
      reject(err);
    };
    if (url.toLowerCase().endsWith('.fbx')) {
      fbxLoader.load(url, (group) => finish(group), undefined, onError);
    } else {
      gltfLoader.load(url, (gltf) => finish(gltf.scene), undefined, onError);
    }
  });

  templateCache.set(url, promise);
  return promise;
}

/**
 * Loads (or clones from cache) a local Quaternius/Mint 3D GLB, normalizes its
 * pivot & dimensions to `spec`, and tags meshes as `sharedAssetMesh = true`
 * so scene disposal never destroys shared cached GPU geometry/textures.
 */
export async function createNormalizedModelInstance(
  spec: ModelFitSpec,
  isSoftwareGl: boolean,
): Promise<THREE.Group> {
  const tpl = await loadTemplate(spec.url);
  const clone = tpl.scene.clone(true);
  const tr = computeNormalizedModelTransform(tpl.min, tpl.max, spec);

  clone.scale.set(tr.scale.x, tr.scale.y, tr.scale.z);
  clone.position.set(tr.position.x, tr.position.y, tr.position.z);

  clone.traverse((obj) => {
    obj.userData.sharedAssetMesh = true;
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = true;
    }
  });

  const wrapper = new THREE.Group();
  wrapper.name = `glb:${spec.url.split('/').pop() ?? 'asset'}`;
  wrapper.userData.sharedAssetMesh = true;
  if (spec.rotationY) {
    wrapper.rotation.y = spec.rotationY;
  }
  wrapper.add(clone);
  return wrapper;
}

/**
 * Hydrates an array of upgradeable world slots concurrently (bounded concurrency
 * so software WebGL & browser main thread stay silky smooth).
 */
export async function hydrateUpgradeableSlots(
  slots: UpgradeableAssetSlot[],
  isSoftwareGl: boolean,
  isCancelled: () => boolean,
  onSlotLoaded?: (loadedCount: number, totalCount: number) => void,
): Promise<number> {
  let loaded = 0;
  const total = slots.length;
  const concurrency = isSoftwareGl ? 3 : 6;
  let cursor = 0;

  const worker = async () => {
    while (cursor < slots.length) {
      if (isCancelled()) return;
      const slot = slots[cursor++];
      try {
        const instance = await createNormalizedModelInstance(slot.spec, isSoftwareGl);
        if (isCancelled()) return;
        // Near: the real mesh. Far: the simple stand-in, so a full street does not stay at hero detail.
        slot.hostGroup.remove(slot.fallbackGroup);
        const lod = new THREE.LOD();
        lod.addLevel(instance, 0);
        lod.addLevel(slot.fallbackGroup, 70);
        slot.fallbackGroup.visible = true;
        slot.hostGroup.add(lod);
        loaded++;
        onSlotLoaded?.(loaded, total);
      } catch {
        // Keep instant procedural fallback visible if any single asset fails
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, slots.length) }, () => worker()));
  return loaded;
}
