/**
 * TRC Danfo — Oshodi–Ikeja V5 Spatial Tile Streamer & LOD Manager
 *
 * Streams the EPSG:32631 Oshodi–Ikeja V5 Lagos world exported from Blender:
 * - Base corridor: `/assets/world/oshodi_v5/oshodi_core_base.glb`
 * - 115 spatial 1km x 1km building tiles (`tile_{tx}_{ty}_lod0.glb` & `lod1.glb`)
 * - Distance-based LOD0 / LOD1 switching, frustum culling, and GPU memory disposal on unload
 * - Quality scaling for desktop browsers, mid-range laptops, and mobile devices
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DistrictId, GraphicsQuality } from '../../types';
import type { MaterialLibrary, V5MaterialSet } from '../assets/proceduralMaterials';

export interface StreamingTileEntry {
  id: string;
  tx: number;
  ty: number;
  district: DistrictId;
  lod0Url: string;
  lod1Url: string | null;
  lod0Tris: number;
  lod1Tris: number;
  bboxThree: [number, number, number, number, number, number];
}

export interface StreamingManifest {
  version: string;
  crs: string;
  localOriginUtm: [number, number];
  baseUrl: string;
  tileSizeMeters: number;
  tiles: StreamingTileEntry[];
}

export interface V5NavStop {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  y: number;
  z: number;
}

export interface V5NavData {
  version: string;
  crs: string;
  localOriginUtm: [number, number];
  terminals: V5NavStop[];
  busStops: V5NavStop[];
}

export interface QualityStreamingConfig {
  lod0RadiusM: number;
  lod1RadiusM: number;
  unloadRadiusM: number;
  maxConcurrentLoads: number;
}

export const QUALITY_STREAMING_PRESETS: Record<GraphicsQuality, QualityStreamingConfig> = {
  ultra_low: { lod0RadiusM: 100, lod1RadiusM: 320, unloadRadiusM: 460, maxConcurrentLoads: 1 },
  low: { lod0RadiusM: 180, lod1RadiusM: 480, unloadRadiusM: 640, maxConcurrentLoads: 1 },
  medium: { lod0RadiusM: 380, lod1RadiusM: 920, unloadRadiusM: 1150, maxConcurrentLoads: 2 },
  high: { lod0RadiusM: 720, lod1RadiusM: 1750, unloadRadiusM: 2100, maxConcurrentLoads: 3 },
};

/** Independent, reversible decimated V9 base-world LOD1 GLB (protected V9 base remains untouched). */
export const OSHODI_BASE_LOD1_URL = '/assets/world/oshodi_v9_lod/oshodi_core_base_lod1_r1.glb';

/**
 * Selects high-detail V9 base (`lod0`) vs decimated `oshodi_core_base_lod1_r1.glb` (`lod1`)
 * using preset tier and distance hysteresis around Oshodi Interchange `(0, 85)` to prevent popping.
 */
export function selectBaseWorldLod(params: {
  playerX: number;
  playerZ: number;
  quality: GraphicsQuality;
  currentLod: 'lod0' | 'lod1';
}): 'lod0' | 'lod1' {
  const { playerX, playerZ, quality, currentLod } = params;
  if (quality === 'ultra_low' || quality === 'low') {
    return 'lod1';
  }
  const distFromCore = Math.hypot(playerX, playerZ - 85);
  const enterLod1 = quality === 'medium' ? 330 : 600;
  const enterLod0 = quality === 'medium' ? 275 : 520;
  if (currentLod === 'lod0') {
    return distFromCore > enterLod1 ? 'lod1' : 'lod0';
  }
  return distFromCore < enterLod0 ? 'lod0' : 'lod1';
}

export const V5_DISTRICT_LABELS: Record<string, string> = {
  oshodi_interchange: 'Oshodi Interchange',
  ikeja: 'Ikeja',
  agege_motor_road: 'Agege Motor Road',
  apapa_oshodi: 'Apapa–Oshodi Exp.',
  oshodi_surrounds: 'Oshodi / Mafoluku',
};

/**
 * Maps Three.js world coordinates (x = East, z = -North) to the corresponding V5 Lagos district.
 */
export function getV5DistrictAt(x: number, z: number): DistrictId {
  const north = -z;
  if (north > 1500 && x < 500) return 'ikeja';
  if (x >= -500 && x <= 500 && north >= -500 && north <= 500) return 'oshodi_interchange';
  if (north > 500) return 'agege_motor_road';
  if (x < -500) return 'apapa_oshodi';
  return 'oshodi_surrounds';
}

export function distanceToBox2D(
  px: number,
  pz: number,
  bbox: [number, number, number, number, number, number],
): number {
  const dx = Math.max(bbox[0] - px, 0, px - bbox[3]);
  const dz = Math.max(bbox[2] - pz, 0, pz - bbox[5]);
  return Math.hypot(dx, dz);
}

export type TileDesiredState = 'lod0' | 'lod1' | 'unload';

export function selectTileState(
  tile: StreamingTileEntry,
  playerX: number,
  playerZ: number,
  cfg: QualityStreamingConfig,
): TileDesiredState {
  const dist = distanceToBox2D(playerX, playerZ, tile.bboxThree);
  if (dist <= cfg.lod0RadiusM) return 'lod0';
  if (dist <= cfg.lod1RadiusM && tile.lod1Url) return 'lod1';
  if (dist > cfg.unloadRadiusM) return 'unload';
  return tile.lod1Url ? 'lod1' : 'unload';
}

interface LoadedTileRecord {
  entry: StreamingTileEntry;
  activeLod: 'lod0' | 'lod1' | null;
  loadingLod: 'lod0' | 'lod1' | null;
  group: THREE.Group | null;
  lod0Group: THREE.Group | null;
  lod1Proxy: THREE.Group | null;
  lod1ProxyTris: number;
  box: THREE.Box3;
}

/**
 * Generates a real lightweight building-cluster LOD1 proxy directly from a loaded V9 LOD0 tile.
 * Replaces the empty 132-byte `tile_*_lod1.glb` shells non-destructively (zero edits to V9 assets):
 * partitions the tile's world-space mesh triangles into a compact 4×4 spatial cell grid and emits
 * simple extruded colour-matched boxes (~120–380 tris total per 1km tile instead of 13k–35k tris).
 */
export function buildSimplifiedTileProxy(
  lod0Group: THREE.Object3D,
  namePrefix: string,
): { group: THREE.Group; triangles: number } {
  const proxyGroup = new THREE.Group();
  proxyGroup.name = `${namePrefix}_LOD1Proxy`;

  const buckets = new Map<string, { mat: THREE.Material; boxes: THREE.BufferGeometry[] }>();
  const cells = new Map<string, {
    minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
    mat: THREE.Material;
    count: number;
  }>();
  const CELL = 48;

  lod0Group.updateMatrixWorld(true);
  lod0Group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos || pos.count < 3) return;
    // Skip huge flat ground slabs; keep vertical building massing blocks
    const mMat = mesh.material;
    const stride = Math.max(1, Math.floor(pos.count / 1200));
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (v.y < 1.2) continue;
      const cx = Math.floor(v.x / CELL);
      const cz = Math.floor(v.z / CELL);
      const key = `${cx},${cz}`;
      let c = cells.get(key);
      if (!c) {
        c = {
          minX: v.x, maxX: v.x, minY: 0, maxY: v.y, minZ: v.z, maxZ: v.z,
          mat: mMat,
          count: 1,
        };
        cells.set(key, c);
      } else {
        if (v.x < c.minX) c.minX = v.x;
        if (v.x > c.maxX) c.maxX = v.x;
        if (v.y > c.maxY) c.maxY = v.y;
        if (v.z < c.minZ) c.minZ = v.z;
        if (v.z > c.maxZ) c.maxZ = v.z;
        c.count += 1;
      }
    }
  });

  let triangles = 0;
  for (const c of cells.values()) {
    const w = Math.max(6, Math.min(CELL - 4, c.maxX - c.minX));
    const d = Math.max(6, Math.min(CELL - 4, c.maxZ - c.minZ));
    const h = Math.max(3.5, Math.min(34, c.maxY));
    const box = new THREE.BoxGeometry(w, h, d);
    box.translate((c.minX + c.maxX) * 0.5, h * 0.5, (c.minZ + c.maxZ) * 0.5);
    const nonIdx = box.index ? box.toNonIndexed() : box;
    if (nonIdx !== box) box.dispose();
    const key = c.mat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat: c.mat, boxes: [] };
      buckets.set(key, bucket);
    }
    bucket.boxes.push(nonIdx);
    triangles += 12;
  }

  for (const [key, bucket] of buckets.entries()) {
    const merged = bucket.boxes.length === 1 ? bucket.boxes[0] : mergeGeometries(bucket.boxes, false);
    if (bucket.boxes.length > 1) bucket.boxes.forEach((b) => b.dispose());
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, bucket.mat);
    mesh.name = `${proxyGroup.name}_${key.slice(0, 6)}`;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    proxyGroup.add(mesh);
  }

  return { group: proxyGroup, triangles };
}

export interface OshodiTileStreamer {
  init: () => Promise<void>;
  tick: (params: {
    playerX: number;
    playerZ: number;
    camera: THREE.Camera;
    quality: GraphicsQuality;
  }) => void;
  setSuppressBaseRoadRibbons: (suppress: boolean) => void;
  getStats: () => {
    baseLoaded: boolean;
    baseLod1Loaded: boolean;
    activeBaseLod: 'lod0' | 'lod1';
    baseMeshCount: number;
    v5Bbox: [number, number, number, number, number, number] | null;
    activeTiles: number;
    lod0Count: number;
    lod1Count: number;
    totalTriangles: number;
    batchedFromMeshes: number;
    batchedDrawCalls: number;
  };
  getNavData: () => V5NavData | null;
  dispose: () => void;
}

const TEXTURE_MAP_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
] as const;

function disposeObject3D(root: THREE.Object3D, sharedSet?: Set<THREE.Material>): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (!m || sharedSet?.has(m)) continue;
        const record = m as unknown as Record<string, unknown>;
        for (const key of TEXTURE_MAP_KEYS) {
          const tex = record[key];
          if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
            (tex as THREE.Texture).dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function ensureWorldBoxUVs(geo: THREE.BufferGeometry, uvScale: number): void {
  if (geo.getAttribute('uv')) return;
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos) return;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 1;
    const nz = norm ? Math.abs(norm.getZ(i)) : 0;
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else if (nx >= nz) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Merges static meshes sharing the same material into a single draw call.
 * Preserves excluded meshes (e.g. toggleable road ribbons) untouched.
 */
export function batchStaticMeshesByMaterial(
  root: THREE.Object3D,
  options?: {
    namePrefix?: string;
    exclude?: (obj: THREE.Object3D) => boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
  },
): {
  group: THREE.Group;
  originalMeshCount: number;
  batchedMeshCount: number;
} {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const kept: THREE.Mesh[] = [];
  const toDispose: THREE.BufferGeometry[] = [];
  let originalMeshCount = 0;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (Array.isArray(mesh.material)) {
      kept.push(mesh);
      return;
    }
    if (options?.exclude?.(mesh)) {
      kept.push(mesh);
      return;
    }
    const rawGeo = mesh.geometry;
    if (!rawGeo || !rawGeo.getAttribute('position')) return;
    originalMeshCount += 1;

    // Normalize attributes so mergeGeometries never fails on index or extra attribute mismatch
    const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    g.applyMatrix4(mesh.matrixWorld);
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (!g.getAttribute('uv')) {
      ensureWorldBoxUVs(g, 0.08);
    }
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        g.deleteAttribute(attrName);
      }
    }

    const mat = mesh.material;
    const key = mat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { mat, geos: [] };
      buckets.set(key, bucket);
    }
    bucket.geos.push(g);
    toDispose.push(rawGeo);
  });

  const out = new THREE.Group();
  out.name = options?.namePrefix ?? 'BatchedGroup';
  let batchedMeshCount = 0;

  for (const [key, bucket] of buckets.entries()) {
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, bucket.mat);
    m.name = `${out.name}_${key.slice(0, 8)}`;
    m.castShadow = Boolean(options?.castShadow);
    m.receiveShadow = Boolean(options?.receiveShadow);
    m.frustumCulled = true;
    out.add(m);
    batchedMeshCount += 1;
  }

  for (const old of kept) {
    // Preserve world transform when reparenting excluded toggleable meshes
    old.updateMatrixWorld(true);
    const cloned = old.clone();
    cloned.matrix.copy(old.matrixWorld);
    cloned.matrix.decompose(cloned.position, cloned.quaternion, cloned.scale);
    cloned.visible = old.visible;
    out.add(cloned);
  }

  for (const g of toDispose) g.dispose();
  return { group: out, originalMeshCount, batchedMeshCount };
}

function resolveV5Material(
  matName: string,
  meshName: string,
  v5: V5MaterialSet,
): { mat: THREE.Material; uvScale: number } | null {
  // V9 Canonical Shared PBR Palette (zero flat untextured surfaces)
  switch (matName) {
    case 'TRC_V9_Asphalt': return { mat: v5.asphalt, uvScale: 0.08 };
    case 'TRC_V9_Junction_Asphalt': return { mat: v5.junctionAsphalt, uvScale: 0.08 };
    case 'TRC_V9_Lane_Marking': return { mat: v5.laneMarking, uvScale: 0.1 };
    case 'TRC_V9_Sidewalk': return { mat: v5.sidewalk, uvScale: 0.12 };
    case 'TRC_V9_Drainage': return { mat: v5.drainage, uvScale: 0.15 };
    case 'TRC_V9_Laterite': return { mat: v5.lateriteGround, uvScale: 0.015 };
    case 'TRC_V9_Compound_Concrete': return { mat: v5.landuseUrban, uvScale: 0.015 };
    case 'TRC_V9_Grass': return { mat: v5.landuseGreen, uvScale: 0.04 };
    case 'TRC_V9_Water': return { mat: v5.water, uvScale: 0.05 };
    case 'TRC_V9_Concrete': return { mat: v5.flyoverConcrete, uvScale: 0.08 };
    case 'TRC_V9_Wall_Cream': return { mat: v5.bldgResWarm, uvScale: 0.075 };
    case 'TRC_V9_Wall_Ochre': return { mat: v5.wallOchre, uvScale: 0.075 };
    case 'TRC_V9_Wall_Terracotta': return { mat: v5.wallTerracotta, uvScale: 0.075 };
    case 'TRC_V9_Wall_Cool': return { mat: v5.bldgResCool, uvScale: 0.075 };
    case 'TRC_V9_Wall_Mint': return { mat: v5.wallMint, uvScale: 0.075 };
    case 'TRC_V9_Wall_Block': return { mat: v5.wallBlock, uvScale: 0.08 };
    case 'TRC_V9_Roof_Zinc': return { mat: v5.roofZinc, uvScale: 0.12 };
    case 'TRC_V9_Roof_Rust': return { mat: v5.roofRust, uvScale: 0.12 };
    case 'TRC_V9_Roof_Red': return { mat: v5.roofRed, uvScale: 0.12 };
    case 'TRC_V9_Roof_Blue': return { mat: v5.roofBlue, uvScale: 0.12 };
    case 'TRC_V9_Roof_Green': return { mat: v5.roofGreen, uvScale: 0.12 };
    case 'TRC_V9_Steel_Dark': return { mat: v5.steelDark, uvScale: 0.15 };
    case 'TRC_V9_Glass_Tinted': return { mat: v5.glassTinted, uvScale: 0.12 };
    case 'TRC_V9_Shop_Shutter': return { mat: v5.shopShutter, uvScale: 0.15 };
    case 'TRC_V9_BRT_Yellow': return { mat: v5.brtYellow, uvScale: 0.1 };
    case 'TRC_V9_BRT_Blue': return { mat: v5.brtBlue, uvScale: 0.1 };
    case 'TRC_V9_Danfo_Orange': return { mat: v5.danfoOrange, uvScale: 0.1 };
    case 'TRC_V9_Tarp_Red': return { mat: v5.tarpRed, uvScale: 0.12 };
    case 'TRC_V9_Tarp_Blue': return { mat: v5.tarpBlue, uvScale: 0.12 };
    case 'TRC_V9_Tarp_Green': return { mat: v5.tarpGreen, uvScale: 0.12 };
    case 'TRC_V9_Tarp_Yellow': return { mat: v5.tarpYellow, uvScale: 0.12 };
    case 'TRC_V9_Wood': return { mat: v5.wood, uvScale: 0.12 };
    case 'TRC_V9_Foliage': return { mat: v5.foliage, uvScale: 0.15 };
    case 'TRC_V9_Foliage_Deep': return { mat: v5.foliageDeep, uvScale: 0.15 };
    case 'TRC_V9_Lamp_Glow': return { mat: v5.lampGlow, uvScale: 0.1 };
    case 'TRC_V9_Tyre': return { mat: v5.tyre, uvScale: 0.2 };
    case 'TRC_V9_Vehicle_Silver': return { mat: v5.vehicleSilver, uvScale: 0.15 };
    case 'TRC_V9_Vehicle_White': return { mat: v5.vehicleWhite, uvScale: 0.15 };
    case 'TRC_V9_Vehicle_Dark': return { mat: v5.vehicleDark, uvScale: 0.15 };
    case 'TRC_V9_Sign_Dark': return { mat: v5.signDark, uvScale: 0.1 };
    case 'TRC_V9_Skin': return { mat: v5.skin, uvScale: 0.2 };
    case 'TRC_V9_Produce': return { mat: v5.produce, uvScale: 0.2 };
    case 'TRC_V9_Tank_Blue': return { mat: v5.tankBlue, uvScale: 0.15 };
    case 'TRC_V9_Term_Teal': return { mat: v5.termTeal, uvScale: 0.1 };
  }
  if (matName.startsWith('TRC_Asphalt_') || matName === 'TRC_V6_Asphalt' || matName === 'TRC_V7_Asphalt_Dark' || matName === 'TRC_V7_Asphalt_Worn' || matName === 'TRC_V7_Flyover_Deck_Asphalt') return { mat: v5.asphalt, uvScale: 0.08 };
  if (matName === 'TRC_Junction_Surface_v3' || matName === 'TRC_V6_Junction_Asphalt') return { mat: v5.junctionAsphalt, uvScale: 0.08 };
  if (matName === 'TRC_Mat_Road_LaneMarking' || matName === 'TRC_V6_Lane_Marking') return { mat: v5.laneMarking, uvScale: 0.1 };
  if (matName === 'TRC_Mat_Road_Sidewalk' || matName === 'TRC_V6_Sidewalk' || matName === 'TRC_V7_Sidewalk_Paver') return { mat: v5.sidewalk, uvScale: 0.12 };
  if (matName === 'TRC_Mat_Road_Drainage' || matName === 'TRC_V6_Drainage' || matName === 'TRC_V7_Drainage_Channel') return { mat: v5.drainage, uvScale: 0.15 };
  if (matName === 'TRC_Mat_Ground_Laterite' || matName === 'TRC_V6_Laterite' || matName === 'TRC_V7_Laterite_Earth') return { mat: v5.lateriteGround, uvScale: 0.03 };
  if (matName === 'TRC_Mat_Landuse_Urban' || matName === 'TRC_V6_Compound_Paved' || matName === 'TRC_V7_Compound_Concrete') return { mat: v5.landuseUrban, uvScale: 0.04 };
  if (matName === 'TRC_Mat_Landuse_Green' || matName === 'TRC_V6_Grass' || matName === 'TRC_V7_Grass_Median') return { mat: v5.landuseGreen, uvScale: 0.04 };
  if (matName === 'TRC_Mat_Water_Lagos' || matName === 'TRC_V6_Water') return { mat: v5.water, uvScale: 0.05 };
  if (matName === 'TRC_Mat_Provisional_Elevated' || matName === 'TRC_V6_Concrete' || matName === 'TRC_V7_Flyover_Parapet') return { mat: v5.flyoverConcrete, uvScale: 0.08 };
  if (matName === 'TRC_Mat_Rail_Ballast') return { mat: v5.railBallast, uvScale: 0.1 };
  if (matName === 'TRC_Mat_Rail_Platform_Prov') return { mat: v5.railPlatform, uvScale: 0.1 };
  if (matName === 'TRC_Interchange_Massing' || matName === 'TRC_V6_Terminal_Wall') {
    return { mat: v5.terminalFacade, uvScale: 0.045 };
  }
  if (meshName.startsWith('TRC_Env_Bldg_Tile_')) {
    if (
      matName === 'TRC_V7_Wall_Cream' || matName === 'TRC_V7_Wall_Ochre' || matName === 'TRC_V7_Wall_Terracotta' ||
      matName === 'TRC_V8_Wall_Cream' || matName === 'TRC_V8_Wall_Ochre' || matName === 'TRC_V8_Wall_Terracotta' || matName === 'TRC_V8_Wall_Peach'
    ) {
      return { mat: v5.bldgResWarm, uvScale: 0.075 };
    }
    if (
      matName === 'TRC_V7_Wall_White_Weathered' || matName === 'TRC_V7_Wall_Sage' || matName === 'TRC_V7_Wall_Commercial_Blue' ||
      matName === 'TRC_V8_Wall_Whitewash' || matName === 'TRC_V8_Wall_Mint' || matName === 'TRC_V8_Wall_DustyBlue'
    ) {
      return { mat: v5.bldgResCool, uvScale: 0.075 };
    }
    if (
      matName === 'TRC_V7_Wall_Concrete_Grey' || matName === 'TRC_V7_Wall_Brick_Red' ||
      matName === 'TRC_V8_Wall_Block_Grey' || matName === 'TRC_V8_Wall_Brick_Dark'
    ) {
      return { mat: v5.bldgIndustrial, uvScale: 0.06 };
    }
  }
  if (matName === 'TRC_Mat_Bldg_Res_Warm' || matName === 'TRC_V6_Stucco_Warm' || matName === 'TRC_V6_Stucco_Ochre') {
    return { mat: v5.bldgResWarm, uvScale: 0.075 };
  }
  if (matName === 'TRC_Mat_Bldg_Res_Cool' || matName === 'TRC_V6_Stucco_Cool') return { mat: v5.bldgResCool, uvScale: 0.075 };
  if (matName === 'TRC_Mat_Bldg_Industrial') return { mat: v5.bldgIndustrial, uvScale: 0.06 };
  return null;
}

function makeTerminalSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#f4b806';
  ctx.fillRect(0, 0, 512, 14);
  ctx.fillRect(0, 114, 512, 14);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 62);
  ctx.fillStyle = '#f4b806';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 256, 98);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mountOshodiTerminalArchitecture(
  parent: THREE.Group,
  mats: MaterialLibrary,
): { dispose: () => void } {
  const group = new THREE.Group();
  group.name = 'OshodiTerminalArchitecturalDetails';
  const geos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];
  const localTexs: THREE.Texture[] = [];

  const terminals = [
    { name: 'OSHODI BRT TERMINAL 1', sub: 'IKORODU · MILE 12 · CMS', x: -18.7, z: 214.5, y: 8.6 },
    { name: 'OSHODI BRT TERMINAL 2', sub: 'AGEGE MOTOR RD · IKEJA · ABULE EGBA', x: -62.9, z: 114.8, y: 8.2 },
    { name: 'OSHODI BRT TERMINAL 3', sub: 'APAPA · CELE · FESTAC CORRIDOR', x: 144.4, z: 23.6, y: 8.4 },
  ];

  const signBoardGeo = new THREE.BoxGeometry(8.6, 1.85, 0.32);
  const zebraGeo = new THREE.PlaneGeometry(1.1, 4.8);
  geos.push(signBoardGeo, zebraGeo);

  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.55, metalness: 0.35 });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: 0xf4b806, roughness: 0.42, metalness: 0.15 });
  const zebraMat = new THREE.MeshStandardMaterial({ color: 0xf2ede0, roughness: 0.65 });
  localMats.push(canopyMat, fasciaMat, zebraMat);

  for (const t of terminals) {
    // Proportional BRT Terminal Fascia Sign mounted cleanly above loading bays (never blocking cameras)
    const signTex = makeTerminalSignTexture(t.name, t.sub);
    localTexs.push(signTex);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.28,
      roughness: 0.38,
    });
    localMats.push(signMat);
    const sign = new THREE.Mesh(signBoardGeo, signMat);
    sign.position.set(t.x, t.y, t.z);
    group.add(sign);
  }

  // Pedestrian Zebra Crossings at Oshodi Interchange (0, 0, 85) & Terminal Approaches
  const zebraCoords = [
    { x: 0, z: 72 },
    { x: 0, z: 102 },
    { x: -18, z: 196 },
  ];
  for (const zc of zebraCoords) {
    for (let sx = -5; sx <= 5; sx += 2.2) {
      const stripe = new THREE.Mesh(zebraGeo, zebraMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(zc.x + sx, 0.045, zc.z);
      group.add(stripe);
    }
  }

  // Instanced Lagos Street Character (1 draw call per prop type)
  const dummy = new THREE.Object3D();

  // 1. Nigerian Concrete Electric Poles along road shoulders (pushed clear of Oshodi driving lanes!)
  const polePts: [number, number][] = [];
  for (let z = -120; z <= 280; z += 40) {
    polePts.push([-18.5, z], [18.5, z]);
  }
  const elecPoleGeo = new THREE.CylinderGeometry(0.16, 0.22, 8.2, 6);
  const crossArmGeo = new THREE.BoxGeometry(1.8, 0.14, 0.14);
  const elecPoleMat = new THREE.MeshStandardMaterial({ color: 0x7c7b74, roughness: 0.9 });
  geos.push(elecPoleGeo, crossArmGeo);
  localMats.push(elecPoleMat);
  const elecPoles = new THREE.InstancedMesh(elecPoleGeo, elecPoleMat, polePts.length);
  const crossArms = new THREE.InstancedMesh(crossArmGeo, mats.carterSteel, polePts.length);
  polePts.forEach(([px, pz], idx) => {
    dummy.position.set(px, 4.1, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    elecPoles.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(px, 7.7, pz);
    dummy.updateMatrix();
    crossArms.setMatrixAt(idx, dummy.matrix);
  });
  group.add(elecPoles, crossArms);

  // 2. Streetlights with Warm Lamp Heads
  const slPts: [number, number, number][] = [];
  for (let z = -80; z <= 260; z += 28) {
    slPts.push([-11.5, z, 0], [11.5, z, Math.PI]);
  }
  const slPoleGeo = new THREE.CylinderGeometry(0.1, 0.14, 6.8, 6);
  const slLampGeo = new THREE.BoxGeometry(1.1, 0.22, 0.45);
  geos.push(slPoleGeo, slLampGeo);
  const slPoles = new THREE.InstancedMesh(slPoleGeo, mats.carterSteel, slPts.length);
  const slLamps = new THREE.InstancedMesh(slLampGeo, mats.streetlightBulb, slPts.length);
  slPts.forEach(([sx, sz, rotY], idx) => {
    dummy.position.set(sx, 3.4, sz);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    slPoles.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(sx + (rotY === 0 ? 0.5 : -0.5), 6.8, sz);
    dummy.updateMatrix();
    slLamps.setMatrixAt(idx, dummy.matrix);
  });
  group.add(slPoles, slLamps);

  // 3. Roadside Market Trader Umbrellas & Stalls around Oshodi Terminals & Stops
  const umbrellaPts: [number, number, number][] = [
    [-22, 204, 0xdc2626], [-26, 208, 0xf4b806], [-30, 204, 0x16a34a], [-34, 208, 0x2563eb],
    [-58, 108, 0xf4b806], [-62, 106, 0xdc2626], [-66, 109, 0x16a34a], [-70, 106, 0xf97316],
    [130, 18, 0x2563eb], [135, 19, 0xf4b806], [140, 18, 0xdc2626], [145, 19, 0x16a34a],
    [-16, 62, 0xdc2626], [-16, 67, 0xf4b806], [-16, 72, 0x2563eb], [-16, 77, 0x16a34a],
    [16, 82, 0xf97316], [16, 87, 0xf4b806], [16, 92, 0xdc2626], [16, 97, 0x2563eb],
    [-16, 130, 0xf4b806], [-16, 136, 0x16a34a], [16, 140, 0xdc2626], [16, 146, 0xf4b806],
  ];
  const umbTopGeo = new THREE.ConeGeometry(1.65, 0.75, 6);
  const umbPoleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.3, 5);
  const umbTopMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  const tableGeo = new THREE.BoxGeometry(2.1, 0.75, 1.1);
  const tableMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
  geos.push(umbTopGeo, umbPoleGeo, tableGeo);
  localMats.push(umbTopMat, tableMat);
  const umbTops = new THREE.InstancedMesh(umbTopGeo, umbTopMat, umbrellaPts.length);
  const umbPoles = new THREE.InstancedMesh(umbPoleGeo, mats.carterSteel, umbrellaPts.length);
  const stallTables = new THREE.InstancedMesh(tableGeo, tableMat, umbrellaPts.length);
  const col = new THREE.Color();
  umbrellaPts.forEach(([ux, uz, hex], idx) => {
    dummy.position.set(ux, 2.45, uz);
    dummy.rotation.set(0, idx * 0.4, 0);
    dummy.updateMatrix();
    umbTops.setMatrixAt(idx, dummy.matrix);
    umbTops.setColorAt(idx, col.setHex(hex));
    dummy.position.set(ux, 1.15, uz);
    dummy.updateMatrix();
    umbPoles.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(ux, 0.38, uz);
    dummy.updateMatrix();
    stallTables.setMatrixAt(idx, dummy.matrix);
  });
  group.add(umbTops, umbPoles, stallTables);

  // 4. Danfo Bus-Stop Shelters along Oshodi Corridor
  const shelterPts: [number, number, number][] = [
    [-12.5, 86, Math.PI / 2],
    [12.5, 118, -Math.PI / 2],
    [-12.5, 165, Math.PI / 2],
    [12.5, 42, -Math.PI / 2],
    [-12.5, -20, Math.PI / 2],
  ];
  const shelterRoofGeo = new THREE.BoxGeometry(5.6, 0.2, 2.2);
  const shelterBackGeo = new THREE.BoxGeometry(5.4, 2.4, 0.16);
  geos.push(shelterRoofGeo, shelterBackGeo);
  const shelterRoofs = new THREE.InstancedMesh(shelterRoofGeo, fasciaMat, shelterPts.length);
  const shelterBacks = new THREE.InstancedMesh(shelterBackGeo, canopyMat, shelterPts.length);
  shelterPts.forEach(([bx, bz, rotY], idx) => {
    dummy.position.set(bx, 2.55, bz);
    dummy.rotation.set(0, rotY, 0);
    dummy.updateMatrix();
    shelterRoofs.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(bx + (rotY > 0 ? -0.9 : 0.9), 1.3, bz);
    dummy.updateMatrix();
    shelterBacks.setMatrixAt(idx, dummy.matrix);
  });
  group.add(shelterRoofs, shelterBacks);

  // 5. Concrete Jersey Barriers along Oshodi median shoulder (leaving Terminal 1 approach lane clear!)
  const barrierPts: [number, number][] = [];
  for (let z = 40; z <= 145; z += 14) {
    barrierPts.push([0, z]);
  }
  const barrierGeo = new THREE.BoxGeometry(0.65, 0.85, 4.2);
  geos.push(barrierGeo);
  const barriers = new THREE.InstancedMesh(barrierGeo, mats.v5Materials.flyoverConcrete, barrierPts.length);
  barrierPts.forEach(([bx, bz], idx) => {
    dummy.position.set(bx - 12.2, 0.42, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    barriers.setMatrixAt(idx, dummy.matrix);
  });
  group.add(barriers);

  parent.add(group);
  return {
    dispose() {
      parent.remove(group);
      geos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
      localTexs.forEach((t) => t.dispose());
    },
  };
}

export function createOshodiTileStreamer(scene: THREE.Scene, mats?: MaterialLibrary): OshodiTileStreamer {
  const sharedV5Mats = new Set<THREE.Material>(
    mats ? Object.values(mats.v5Materials) : [],
  );
  const applyV5Materials = (root: THREE.Object3D) => {
    if (!mats) return;
    root.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const mesh = obj as THREE.Mesh;
      const origMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const matName = origMat?.name || '';
      const resolved = resolveV5Material(matName, mesh.name || '', mats.v5Materials);
      if (resolved) {
        ensureWorldBoxUVs(mesh.geometry, resolved.uvScale);
        mesh.material = resolved.mat;
      }
    });
  };
  const loader = new GLTFLoader();
  const rootGroup = new THREE.Group();
  rootGroup.name = 'OshodiV5StreamedWorld';
  // Keep exact Blender Y=0 elevation so V5 roads, lane markings, and terminals align cleanly
  rootGroup.position.set(0, 0, 0);
  scene.add(rootGroup);

  let baseLoaded = false;
  let baseLod1Loaded = false;
  let activeBaseLod: 'lod0' | 'lod1' = 'lod0';
  let baseLod0Loading = false;
  let baseLod1Loading = false;
  let baseLod1Failed = false;
  let baseMeshCount = 0;
  let batchedFromMeshes = 0;
  let batchedDrawCalls = 0;
  let v5Bbox: [number, number, number, number, number, number] | null = null;
  let baseLod0Object: THREE.Object3D | null = null;
  let baseLod1Object: THREE.Object3D | null = null;
  let suppressBaseRoadRibbons = false;
  let terminalDetails: { dispose: () => void } | null = null;

  const isLegacyBaseRoadRibbon = (name: string): boolean =>
    name.startsWith('RoadSurface_') ||
    name === 'TRC_Road_LaneMarkings_v5' ||
    name === 'TRC_Road_Sidewalks_Curbs_v5' ||
    name === 'TRC_Road_Drainage_v5' ||
    name === 'Verified_AtGrade_JunctionSurfaces_v3';

  const applyBaseRoadRibbonSuppression = () => {
    if (baseLod0Object) {
      baseLod0Object.traverse((obj) => {
        if (isLegacyBaseRoadRibbon(obj.name || '')) {
          obj.visible = !suppressBaseRoadRibbons;
        }
      });
    }
    if (baseLod1Object) {
      baseLod1Object.traverse((obj) => {
        if (isLegacyBaseRoadRibbon(obj.name || '')) {
          obj.visible = !suppressBaseRoadRibbons;
        }
      });
    }
  };

  /** Guarantees strict mutual exclusion: base LOD0 and LOD1 NEVER overlap simultaneously. */
  const syncBaseLodVisibility = (desired: 'lod0' | 'lod1') => {
    const resolved: 'lod0' | 'lod1' =
      desired === 'lod1' && baseLod1Object
        ? 'lod1'
        : desired === 'lod0' && baseLod0Object
          ? 'lod0'
          : baseLod1Object
            ? 'lod1'
            : 'lod0';
    activeBaseLod = resolved;
    if (baseLod0Object) baseLod0Object.visible = resolved === 'lod0';
    if (baseLod1Object) baseLod1Object.visible = resolved === 'lod1';
  };

  const finalizeLoadedBase = (
    rawScene: THREE.Object3D,
    lodKind: 'lod0' | 'lod1',
  ) => {
    rawScene.name = lodKind === 'lod0' ? 'OshodiV5CoreBase' : 'OshodiV5CoreBaseLod1';
    applyV5Materials(rawScene);
    const batchedBase = batchStaticMeshesByMaterial(rawScene, {
      namePrefix: lodKind === 'lod0' ? 'OshodiBaseBatched' : 'OshodiBaseLod1Batched',
      exclude: (o) => isLegacyBaseRoadRibbon(o.name || ''),
      castShadow: false,
      receiveShadow: lodKind === 'lod0',
    });
    batchedFromMeshes += batchedBase.originalMeshCount;
    batchedDrawCalls += batchedBase.batchedMeshCount;
    let meshes = 0;
    batchedBase.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.receiveShadow = lodKind === 'lod0';
        meshes += 1;
      }
    });
    if (lodKind === 'lod0') {
      baseLod0Object = batchedBase.group;
      baseMeshCount = meshes;
    } else {
      baseLod1Object = batchedBase.group;
      baseLod1Loaded = true;
      if (baseMeshCount === 0) baseMeshCount = meshes;
    }
    if (!v5Bbox) {
      const box = new THREE.Box3().setFromObject(batchedBase.group);
      v5Bbox = [
        Number(box.min.x.toFixed(2)),
        Number(box.min.y.toFixed(2)),
        Number(box.min.z.toFixed(2)),
        Number(box.max.x.toFixed(2)),
        Number(box.max.y.toFixed(2)),
        Number(box.max.z.toFixed(2)),
      ];
    }
    applyBaseRoadRibbonSuppression();
    rootGroup.add(batchedBase.group);
    if (mats && !terminalDetails) {
      terminalDetails = mountOshodiTerminalArchitecture(rootGroup, mats);
    }
    baseLoaded = true;
    const desired = selectBaseWorldLod({
      playerX: Number.isNaN(lastEvalX) ? 0 : lastEvalX,
      playerZ: Number.isNaN(lastEvalZ) ? 85 : lastEvalZ,
      quality: currentQuality,
      currentLod: activeBaseLod,
    });
    syncBaseLodVisibility(desired);
  };

  const ensureBaseLodLoaded = (targetLod: 'lod0' | 'lod1') => {
    if (disposed || !manifest) return;
    if (targetLod === 'lod1' && !baseLod1Object && !baseLod1Loading && !baseLod1Failed) {
      baseLod1Loading = true;
      loader.load(
        OSHODI_BASE_LOD1_URL,
        (gltf) => {
          baseLod1Loading = false;
          if (disposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          finalizeLoadedBase(gltf.scene, 'lod1');
        },
        undefined,
        () => {
          baseLod1Loading = false;
          baseLod1Failed = true;
          // Reversible fallback: load protected V9 base if independent LOD1 GLB is absent
          ensureBaseLodLoaded('lod0');
        },
      );
    } else if (targetLod === 'lod0' && !baseLod0Object && !baseLod0Loading) {
      baseLod0Loading = true;
      loader.load(
        manifest.baseUrl,
        (gltf) => {
          baseLod0Loading = false;
          if (disposed) {
            disposeObject3D(gltf.scene);
            return;
          }
          finalizeLoadedBase(gltf.scene, 'lod0');
        },
        undefined,
        () => {
          baseLod0Loading = false;
        },
      );
    }
  };
  let manifest: StreamingManifest | null = null;
  let navData: V5NavData | null = null;
  let disposed = false;
  let activeLoads = 0;
  let lastEvalX = Number.NaN;
  let lastEvalZ = Number.NaN;
  let tickCount = 0;
  let currentQuality: GraphicsQuality = 'medium';

  const tileRecords = new Map<string, LoadedTileRecord>();
  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();

  async function init(): Promise<void> {
    try {
      const [mRes, nRes] = await Promise.all([
        fetch('/assets/world/oshodi_v9/oshodi_v9_streaming_manifest.json'),
        fetch('/assets/world/oshodi_v9/oshodi_v9_nav.json'),
      ]);
      if (!mRes.ok || disposed) return;
      manifest = (await mRes.json()) as StreamingManifest;
      if (nRes.ok) {
        navData = (await nRes.json()) as V5NavData;
      }

      for (const entry of manifest.tiles) {
        const b = entry.bboxThree;
        tileRecords.set(entry.id, {
          entry,
          activeLod: null,
          loadingLod: null,
          group: null,
          lod0Group: null,
          lod1Proxy: null,
          lod1ProxyTris: 0,
          box: new THREE.Box3(
            new THREE.Vector3(b[0], b[1], b[2]),
            new THREE.Vector3(b[3], b[4], b[5]),
          ),
        });
      }

      // Load fast decimated LOD1 base immediately for instant startup & low-end presets;
      // high-detail protected V9 base loads on demand for medium/high close-up views.
      const initialBaseLod = selectBaseWorldLod({
        playerX: 0,
        playerZ: 85,
        quality: currentQuality,
        currentLod: activeBaseLod,
      });
      ensureBaseLodLoaded(initialBaseLod);
      if (initialBaseLod === 'lod0') {
        // Pre-warm LOD1 in background for seamless distance switching without popping
        ensureBaseLodLoaded('lod1');
      }
    } catch {
      // Non-fatal if offline or assets missing in unit test env
    }
  }

  function loadTileLod(rec: LoadedTileRecord, targetLod: 'lod0' | 'lod1'): void {
    // Always fetch lod0 source (existing `tile_*_lod1.glb` assets are empty 132-byte shells)
    // and derive a real lightweight merged LOD1 building-cluster proxy from it non-destructively.
    if (rec.lod0Group && rec.lod1Proxy) {
      rec.activeLod = targetLod;
      rec.lod0Group.visible = targetLod === 'lod0';
      rec.lod1Proxy.visible = targetLod === 'lod1';
      rec.group = targetLod === 'lod0' ? rec.lod0Group : rec.lod1Proxy;
      return;
    }
    const url = rec.entry.lod0Url;
    if (!url || rec.loadingLod) return;
    rec.loadingLod = targetLod;
    activeLoads += 1;

    loader.load(
      url,
      (gltf) => {
        activeLoads = Math.max(0, activeLoads - 1);
        rec.loadingLod = null;
        if (disposed) {
          disposeObject3D(gltf.scene);
          return;
        }
        if (rec.lod0Group) {
          rootGroup.remove(rec.lod0Group);
          disposeObject3D(rec.lod0Group, sharedV5Mats);
        }
        if (rec.lod1Proxy) {
          rootGroup.remove(rec.lod1Proxy);
          disposeObject3D(rec.lod1Proxy, sharedV5Mats);
        }
        const grp = gltf.scene;
        grp.name = `Tile_${rec.entry.id}_lod0`;
        applyV5Materials(grp);
        const batchedTile = batchStaticMeshesByMaterial(grp, {
          namePrefix: `Tile_${rec.entry.id}_lod0`,
          castShadow: targetLod === 'lod0' && currentQuality === 'high',
          receiveShadow: currentQuality !== 'ultra_low' && currentQuality !== 'low',
        });
        batchedFromMeshes += batchedTile.originalMeshCount;
        batchedDrawCalls += batchedTile.batchedMeshCount;
        const proxy = buildSimplifiedTileProxy(batchedTile.group, `Tile_${rec.entry.id}`);
        rec.lod0Group = batchedTile.group;
        rec.lod1Proxy = proxy.group;
        rec.lod1ProxyTris = proxy.triangles;
        rec.activeLod = targetLod;
        rec.lod0Group.visible = targetLod === 'lod0';
        rec.lod1Proxy.visible = targetLod === 'lod1';
        rec.group = targetLod === 'lod0' ? rec.lod0Group : rec.lod1Proxy;
        rootGroup.add(rec.lod0Group, rec.lod1Proxy);
      },
      undefined,
      () => {
        activeLoads = Math.max(0, activeLoads - 1);
        rec.loadingLod = null;
      },
    );
  }

  function tick({
    playerX,
    playerZ,
    camera,
    quality,
  }: {
    playerX: number;
    playerZ: number;
    camera: THREE.Camera;
    quality: GraphicsQuality;
  }): void {
    if (disposed || tileRecords.size === 0) return;
    currentQuality = quality;
    const cfg = QUALITY_STREAMING_PRESETS[quality];

    // Switch V9 base corridor between full LOD0 and decimated LOD1 (`oshodi_core_base_lod1_r1.glb`)
    const desiredBaseLod = selectBaseWorldLod({
      playerX,
      playerZ,
      quality,
      currentLod: activeBaseLod,
    });
    ensureBaseLodLoaded(desiredBaseLod);
    syncBaseLodVisibility(desiredBaseLod);

    tickCount += 1;
    const movedDist = Number.isNaN(lastEvalX)
      ? Infinity
      : Math.hypot(playerX - lastEvalX, playerZ - lastEvalZ);
    const shouldReevalStreaming = movedDist >= 12 || tickCount % 15 === 0;

    camera.updateMatrixWorld();
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);
    const maxVisibleDist =
      camera instanceof THREE.PerspectiveCamera ? camera.far + 160 : cfg.lod1RadiusM;

    if (!shouldReevalStreaming) {
      for (const rec of tileRecords.values()) {
        if (rec.lod0Group && rec.lod1Proxy) {
          const dist = distanceToBox2D(playerX, playerZ, rec.entry.bboxThree);
          const vis = dist <= maxVisibleDist && frustum.intersectsBox(rec.box);
          rec.lod0Group.visible = vis && rec.activeLod === 'lod0';
          rec.lod1Proxy.visible = vis && rec.activeLod === 'lod1';
        } else if (rec.group) {
          const dist = distanceToBox2D(playerX, playerZ, rec.entry.bboxThree);
          rec.group.visible = dist <= maxVisibleDist && frustum.intersectsBox(rec.box);
        }
      }
      return;
    }

    lastEvalX = playerX;
    lastEvalZ = playerZ;

    // Sort candidates by distance so closest tiles load first
    const toLoad: { rec: LoadedTileRecord; lod: 'lod0' | 'lod1'; dist: number }[] = [];

    for (const rec of tileRecords.values()) {
      const desired = selectTileState(rec.entry, playerX, playerZ, cfg);
      if (desired === 'unload') {
        if (rec.lod0Group) {
          rootGroup.remove(rec.lod0Group);
          disposeObject3D(rec.lod0Group, sharedV5Mats);
          rec.lod0Group = null;
        }
        if (rec.lod1Proxy) {
          rootGroup.remove(rec.lod1Proxy);
          disposeObject3D(rec.lod1Proxy, sharedV5Mats);
          rec.lod1Proxy = null;
          rec.lod1ProxyTris = 0;
        }
        rec.group = null;
        rec.activeLod = null;
        continue;
      }

      const dist = distanceToBox2D(playerX, playerZ, rec.entry.bboxThree);
      if (rec.lod0Group && rec.lod1Proxy) {
        // Instant zero-fetch swap between full batched LOD0 and simplified LOD1 proxy!
        if (rec.activeLod !== desired) {
          rec.activeLod = desired;
          rec.group = desired === 'lod0' ? rec.lod0Group : rec.lod1Proxy;
        }
        const isVis = dist <= maxVisibleDist && frustum.intersectsBox(rec.box);
        rec.lod0Group.visible = isVis && desired === 'lod0';
        rec.lod1Proxy.visible = isVis && desired === 'lod1';
        continue;
      }

      if (rec.activeLod !== desired && !rec.loadingLod) {
        toLoad.push({ rec, lod: desired, dist });
      }
    }

    if (toLoad.length > 0 && activeLoads < cfg.maxConcurrentLoads) {
      toLoad.sort((a, b) => a.dist - b.dist);
      for (const item of toLoad) {
        if (activeLoads >= cfg.maxConcurrentLoads) break;
        loadTileLod(item.rec, item.lod);
      }
    }
  }

  function getStats() {
    let activeTiles = 0;
    let lod0Count = 0;
    let lod1Count = 0;
    let totalTriangles = 0;
    for (const rec of tileRecords.values()) {
      if (rec.group && rec.activeLod) {
        activeTiles += 1;
        if (rec.activeLod === 'lod0') {
          lod0Count += 1;
          totalTriangles += rec.entry.lod0Tris;
        } else {
          lod1Count += 1;
          totalTriangles += rec.lod1ProxyTris || rec.entry.lod1Tris;
        }
      }
    }
    return {
      baseLoaded,
      baseLod1Loaded,
      activeBaseLod,
      baseMeshCount,
      v5Bbox,
      activeTiles,
      lod0Count,
      lod1Count,
      totalTriangles,
      batchedFromMeshes,
      batchedDrawCalls,
    };
  }

  function dispose(): void {
    disposed = true;
    for (const rec of tileRecords.values()) {
      if (rec.lod0Group) {
        disposeObject3D(rec.lod0Group, sharedV5Mats);
        rec.lod0Group = null;
      }
      if (rec.lod1Proxy) {
        disposeObject3D(rec.lod1Proxy, sharedV5Mats);
        rec.lod1Proxy = null;
      }
      rec.group = null;
    }
    tileRecords.clear();
    if (terminalDetails) {
      terminalDetails.dispose();
      terminalDetails = null;
    }
    if (baseLod0Object) {
      disposeObject3D(baseLod0Object, sharedV5Mats);
      baseLod0Object = null;
    }
    if (baseLod1Object) {
      disposeObject3D(baseLod1Object, sharedV5Mats);
      baseLod1Object = null;
    }
    scene.remove(rootGroup);
  }

  return {
    init,
    tick,
    setSuppressBaseRoadRibbons(suppress: boolean) {
      suppressBaseRoadRibbons = suppress;
      applyBaseRoadRibbonSuppression();
    },
    getStats,
    getNavData: () => navData,
    dispose,
  };
}
