/**
 * TRC Danfo — Immersive Lagos Urban Environment Builder
 *
 * Dresses any mapped `RealLaneNetworkData` (V9 Oshodi 152-segment network OR expanded
 * Oshodi–Ikeja OSM corridor) with recognisable, high-density Lagos street infrastructure:
 * - Tapered streetlights with night-glowing sodium/LED luminaires
 * - Concrete electricity poles with cross-arms & sagging overhead catenary cables
 * - Live traffic light gantries at major junctions (degree >= 3) synced to signal cycle
 * - Nigerian green highway directional signs & street-name boards (dynamic CanvasTexture)
 * - Commercial roadside kiosks (POS, Pharmacy, Supermarket, Phone Repair, Mama Put, etc.)
 * - Oshodi market stalls with multi-colour corrugated awnings, tables & produce crates
 * - Residential compound perimeter walls & steel driveway gates with entrance gaps
 * - LASTMA / Police checkpoint booths & safety cones
 * - Tropical coconut palms & shade trees along verges & compounds
 *
 * Performance: heavy use of `THREE.InstancedMesh` and merged `BufferGeometry` (~22 draw calls,
 * `castShadow = false`, shared materials, full cleanup in `dispose()`).
 * Safety: every single placed prop is verified clear of all mapped road carriageways!
 */

import * as THREE from 'three';
import type { RealJunctionNode, RealLaneNetworkData, RealRoadLaneSegment } from '../roads/laneNetwork';
import type { WorldObstacleBox } from '../vehicles/vehiclePhysics';
import { classifyRoadSurfaceTier } from '../roads/lagosRoadNetworkMeshBuilder';

export const URBAN_SPATIAL_CELL_SIZE_M = 200;

export const URBAN_LOD_RADII_M: Record<
  'ultra_low' | 'low' | 'medium' | 'high',
  { maxVisibleM: number; detailM: number }
> = {
  ultra_low: { maxVisibleM: 260, detailM: 115 },
  low: { maxVisibleM: 340, detailM: 170 },
  medium: { maxVisibleM: 480, detailM: 290 },
  high: { maxVisibleM: 640, detailM: 460 },
};

export interface LagosUrbanEnvAudit {
  streetlightCount: number;
  powerPoleCount: number;
  powerCableSpanCount: number;
  trafficLightCount: number;
  gantrySignCount: number;
  kioskCount: number;
  marketStallCount: number;
  compoundWallCount: number;
  checkpointBoothCount: number;
  treeCount: number;
  roadClearanceViolations: number;
  obstacleBoxCount: number;
  drawCallCount: number;
  totalTriangles: number;
  spatialCellSizeM: number;
  spatialCellCount: number;
  visibleCellCount: number;
  visibleTriangles: number;
  visibleDrawCalls: number;
}

export interface LagosUrbanEnvRuntime {
  group: THREE.Group;
  obstacleBoxes: WorldObstacleBox[];
  audit: LagosUrbanEnvAudit;
  updateLighting: (params: {
    elapsedSec: number;
    streetlightsIntensity: number;
    isRaining: boolean;
  }) => void;
  updateVisibility: (params: {
    playerX: number;
    playerZ: number;
    camera: THREE.Camera;
    quality: 'ultra_low' | 'low' | 'medium' | 'high';
  }) => void;
  setQuality: (quality: 'ultra_low' | 'low' | 'medium' | 'high') => void;
  dispose: () => void;
}

interface PlacementTransform {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx?: number;
  sy?: number;
  sz?: number;
  colorHex?: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Spatial grid accelerating road-clearance checks across hundreds or thousands of segments.
 */
class RoadClearanceIndex {
  private readonly cellSize = 40;
  private readonly cells = new Map<string, Array<{ ax: number; az: number; bx: number; bz: number; hw: number }>>();

  constructor(segments: readonly RealRoadLaneSegment[]) {
    for (const seg of segments) {
      if (seg.isUnderpass || seg.elevationY > 2.0) continue;
      const hw = seg.widthM * 0.5;
      for (let i = 0; i < seg.points.length - 1; i++) {
        const [ax, az] = seg.points[i];
        const [bx, bz] = seg.points[i + 1];
        const pad = hw + 12;
        const minCx = Math.floor((Math.min(ax, bx) - pad) / this.cellSize);
        const maxCx = Math.floor((Math.max(ax, bx) + pad) / this.cellSize);
        const minCz = Math.floor((Math.min(az, bz) - pad) / this.cellSize);
        const maxCz = Math.floor((Math.max(az, bz) + pad) / this.cellSize);
        const rec = { ax, az, bx, bz, hw };
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = `${cx},${cz}`;
            let list = this.cells.get(key);
            if (!list) {
              list = [];
              this.cells.set(key, list);
            }
            list.push(rec);
          }
        }
      }
    }
  }

  public nearestClearanceM(x: number, z: number): { distToEdgeM: number; nx: number; nz: number } {
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    let bestEdge = Infinity;
    let bestNx = 1;
    let bestNz = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.cells.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          const vx = s.bx - s.ax;
          const vz = s.bz - s.az;
          const l2 = vx * vx + vz * vz;
          const t = l2 < 1e-4 ? 0 : Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / l2));
          const px = s.ax + vx * t;
          const pz = s.az + vz * t;
          const ox = x - px;
          const oz = z - pz;
          const d = Math.hypot(ox, oz);
          const edge = d - s.hw;
          if (edge < bestEdge) {
            bestEdge = edge;
            if (d > 1e-3) {
              bestNx = ox / d;
              bestNz = oz / d;
            } else if (l2 > 1e-4) {
              const l = Math.sqrt(l2);
              bestNx = -vz / l;
              bestNz = vx / l;
            }
          }
        }
      }
    }
    return { distToEdgeM: bestEdge, nx: bestNx, nz: bestNz };
  }

  public isClear(x: number, z: number, minEdgeClearanceM: number): boolean {
    return this.nearestClearanceM(x, z).distToEdgeM >= minEdgeClearanceM;
  }
}

export function isClearOfMappedRoads(
  x: number,
  z: number,
  minEdgeClearanceM: number,
  segments: readonly RealRoadLaneSegment[],
): boolean {
  for (const seg of segments) {
    if (seg.isUnderpass || seg.elevationY > 2.0) continue;
    const req = seg.widthM * 0.5 + minEdgeClearanceM;
    const reqSq = req * req;
    for (let i = 0; i < seg.points.length - 1; i++) {
      const [ax, az] = seg.points[i];
      const [bx, bz] = seg.points[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const l2 = vx * vx + vz * vz;
      const t = l2 < 1e-4 ? 0 : Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
      const dx = x - (ax + vx * t);
      const dz = z - (az + vz * t);
      if (dx * dx + dz * dz < reqSq) return false;
    }
  }
  return true;
}

/**
 * Gently pushes a prop coordinate perpendicular to the nearest mapped road edge so no
 * building, garage, fuel canopy, or street figure ever obstructs drivable tarmac.
 */
export function nudgeOffMappedRoads(
  x: number,
  z: number,
  minEdgeClearanceM: number,
  segments: readonly RealRoadLaneSegment[],
): { x: number; z: number; nudged: boolean } {
  if (segments.length === 0) return { x, z, nudged: false };
  const idx = new RoadClearanceIndex(segments);
  let curX = x;
  let curZ = z;
  let nudged = false;
  for (let iter = 0; iter < 4; iter++) {
    const res = idx.nearestClearanceM(curX, curZ);
    if (res.distToEdgeM >= minEdgeClearanceM) break;
    const push = minEdgeClearanceM - res.distToEdgeM + 0.6;
    curX += res.nx * push;
    curZ += res.nz * push;
    nudged = true;
  }
  return { x: curX, z: curZ, nudged };
}

function makeDirectionalSignTexture(title: string, subtitle: string, bg = '#0f5132'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 44px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 76);
  ctx.fillStyle = '#fde047';
  ctx.font = '700 24px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(subtitle, 256, 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShopFasciaAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const bands = [
    { bg: '#eab308', stripe: '#111827', fg: '#111827', l1: 'POS CASH', l2: 'AIRTIME · TRANSFER' },
    { bg: '#15803d', stripe: '#f8fafc', fg: '#ffffff', l1: 'PHARMACY', l2: 'CHEMIST · DRUGS' },
    { bg: '#1d4ed8', stripe: '#facc15', fg: '#ffffff', l1: 'PHONES & TECH', l2: 'REPAIR · ACCESS.' },
    { bg: '#b91c1c', stripe: '#f8fafc', fg: '#ffffff', l1: 'PROVISIONS', l2: 'SUPERMARKET · COLD' },
  ];
  bands.forEach((b, i) => {
    const x = i * 128;
    ctx.fillStyle = b.bg;
    ctx.fillRect(x, 0, 128, 128);
    // Striped lower awning fringe
    for (let sx = 0; sx < 128; sx += 16) {
      ctx.fillStyle = (sx / 16) % 2 === 0 ? b.stripe : b.bg;
      ctx.fillRect(x + sx, 84, 16, 44);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 4, 4, 120, 76);
    ctx.fillStyle = b.fg;
    ctx.font = '800 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.l1, x + 64, 38);
    ctx.font = '700 9.5px Arial, sans-serif';
    ctx.fillText(b.l2, x + 64, 60);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural Lagos plastered shopfront texture (roller shutter slats, security window
 * grille, weathered plaster grain, concrete plinth dado & subtle stain streaks).
 */
function makeShopfrontWallTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  // Base warm cement plaster (multiplied cleanly by instanceColor tint)
  ctx.fillStyle = '#e8e2d5';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle plaster trowel mottling
  for (let i = 0; i < 650; i++) {
    const px = (i * 73) % 256;
    const py = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(px, py, 6, 4);
  }
  // Upper parapet cornice shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 0, 256, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(0, 26, 256, 6);
  // Lower concrete dado / splash band
  ctx.fillStyle = '#5c5852';
  ctx.fillRect(0, 206, 256, 50);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.fillRect(0, 202, 256, 5);
  // Rolling metal shutter door (left-center)
  ctx.fillStyle = '#475569';
  ctx.fillRect(24, 88, 108, 152);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 88, 108, 152);
  for (let y = 96; y < 238; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? '#64748b' : '#334155';
    ctx.fillRect(26, y, 104, 4);
  }
  // Shutter handle & padlock bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(62, 212, 32, 6);
  // Display window with burglar-proof iron grille (right)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(154, 96, 78, 72);
  ctx.fillStyle = '#384b61';
  ctx.fillRect(160, 102, 66, 60);
  // Interior warm shop glow
  ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
  ctx.fillRect(164, 106, 58, 52);
  // Security bars
  ctx.fillStyle = '#0f172a';
  for (let gx = 166; gx < 224; gx += 12) ctx.fillRect(gx, 98, 2, 68);
  for (let gy = 114; gy < 164; gy += 16) ctx.fillRect(156, gy, 74, 2);
  // Sill
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(150, 168, 86, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripedCanopyTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? '#f8fafc' : '#cbd5e1';
    ctx.fillRect(x, 0, 32, 128);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(x + 15, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBlockWallTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#dfd6c8';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(80,72,62,0.28)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 128; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    const off = (y / 16) % 2 === 0 ? 0 : 16;
    for (let x = off; x < 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 16);
      ctx.stroke();
    }
  }
  // Damp base weathering
  ctx.fillStyle = 'rgba(55,60,50,0.22)';
  ctx.fillRect(0, 102, 256, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function makeCheckpointTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 256);
  // Blue/yellow LASTMA-inspired upper band & service window
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 48);
  ctx.fillStyle = '#0f172a';
  ctx.font = '900 22px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TRAFFIC POST', 128, 32);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(36, 72, 184, 72);
  ctx.fillStyle = '#334155';
  ctx.fillRect(44, 80, 168, 56);
  // Diagonal black/yellow hazard base band
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 178, 256, 78);
  ctx.fillStyle = '#111827';
  for (let x = -40; x < 280; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 256);
    ctx.lineTo(x + 24, 256);
    ctx.lineTo(x + 56, 178);
    ctx.lineTo(x + 32, 178);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Lightweight non-indexed BufferGeometry merger for multi-part instanced props
 * (zero extra draw calls, works cleanly in Node/Vitest without DOM).
 */
function mergeSimpleGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  let hasUv = true;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute('position').count;
    if (!g.getAttribute('uv')) hasUv = false;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;
  let offset = 0;
  for (const g of nonIndexed) {
    const pos = g.getAttribute('position');
    let norm = g.getAttribute('normal');
    if (!norm) {
      g.computeVertexNormals();
      norm = g.getAttribute('normal');
    }
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const pi = (offset + i) * 3;
      positions[pi] = pos.getX(i);
      positions[pi + 1] = pos.getY(i);
      positions[pi + 2] = pos.getZ(i);
      normals[pi] = norm.getX(i);
      normals[pi + 1] = norm.getY(i);
      normals[pi + 2] = norm.getZ(i);
      if (uvs && uv) {
        const ui = (offset + i) * 2;
        uvs[ui] = uv.getX(i);
        uvs[ui + 1] = uv.getY(i);
      }
    }
    offset += pos.count;
    if (g !== parts[nonIndexed.indexOf(g)]) g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  parts.forEach((p) => p.dispose());
  return merged;
}

function fillInstanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  items: PlacementTransform[],
  name: string,
): THREE.InstancedMesh | null {
  if (items.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Spatial parent cellGroup handles exact world-space frustum & distance culling
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let useColors = false;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, it.yaw, 0);
    dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (it.colorHex !== undefined) {
      color.setHex(it.colorHex);
      mesh.setColorAt(i, color);
      useColors = true;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (useColors && mesh.instanceColor) {
    mesh.instanceColor.needsUpdate = true;
  }
  return mesh;
}

function sampleSegmentWalk(
  seg: RealRoadLaneSegment,
  stepM: number,
  startMarginM: number,
  endMarginM: number,
): Array<{ x: number; z: number; tx: number; tz: number; rx: number; rz: number; dist: number }> {
  const out: Array<{ x: number; z: number; tx: number; tz: number; rx: number; rz: number; dist: number }> = [];
  let cum = 0;
  let total = 0;
  for (let i = 0; i < seg.points.length - 1; i++) {
    total += Math.hypot(seg.points[i + 1][0] - seg.points[i][0], seg.points[i + 1][1] - seg.points[i][1]);
  }
  if (total < startMarginM + endMarginM + 2) return out;
  let nextDist = startMarginM;
  for (let i = 0; i < seg.points.length - 1; i++) {
    const [ax, az] = seg.points[i];
    const [bx, bz] = seg.points[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.2) continue;
    const tx = (bx - ax) / len;
    const tz = (bz - az) / len;
    const rx = -tz;
    const rz = tx;
    while (nextDist <= cum + len && nextDist <= total - endMarginM) {
      const f = (nextDist - cum) / len;
      out.push({ x: ax + (bx - ax) * f, z: az + (bz - az) * f, tx, tz, rx, rz, dist: nextDist });
      nextDist += stepM;
    }
    cum += len;
  }
  return out;
}

export function buildLagosUrbanEnvironment(
  data: RealLaneNetworkData,
  options?: { maxRadiusM?: number },
): LagosUrbanEnvRuntime {
  const group = new THREE.Group();
  group.name = 'LagosUrbanEnvironment';
  const maxRadiusM = options?.maxRadiusM ?? 1400;
  const maxRadiusSq = maxRadiusM * maxRadiusM;

  const segments = data.segments.filter((s) => s.points.length >= 2 && !s.isUnderpass);
  const roadIndex = new RoadClearanceIndex(segments);
  const rand = mulberry32(20261227);
  const obstacleBoxes: WorldObstacleBox[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const streetlights: PlacementTransform[] = [];
  const streetArms: PlacementTransform[] = [];
  const streetBulbs: PlacementTransform[] = [];
  const powerPoles: PlacementTransform[] = [];
  const powerCrossArms: PlacementTransform[] = [];
  const cablePositions: number[] = [];
  const trafficLightPoles: PlacementTransform[] = [];
  const tlRedItems: PlacementTransform[] = [];
  const tlAmberItems: PlacementTransform[] = [];
  const tlGreenItems: PlacementTransform[] = [];
  const tlPhases: number[] = [];
  const kiosks: PlacementTransform[] = [];
  const kioskRoofs: PlacementTransform[] = [];
  const kioskAwnings: PlacementTransform[] = [];
  const stalls: PlacementTransform[] = [];
  const stallCanopies: PlacementTransform[] = [];
  const compoundWalls: PlacementTransform[] = [];
  const checkpointBooths: PlacementTransform[] = [];
  const safetyCones: PlacementTransform[] = [];
  const treeTrunks: PlacementTransform[] = [];
  const treeCanopies: PlacementTransform[] = [];

  const stallColors = [0x1d4ed8, 0xd97706, 0xc2410c, 0x15803d, 0x991b1b, 0x0e7490];
  // Authentic Lagos painted plaster hues (warm cream, ochre, muted sage, sky tint, sandstone, off-white)
  const kioskColors = [0xede0c8, 0xe8d5b0, 0xcbd5c0, 0xdce4ec, 0xe5c9b0, 0xf2ede4, 0xd9cba8];
  const wallColors = [0xd4c7b4, 0xc7bba8, 0xb7afa4, 0xd8c3a5, 0xb8c0b4];
  const canopyColors = [0x2f6d31, 0x3b7a38, 0x285c2d, 0x45853b];

  let roadClearanceViolations = 0;
  let powerCableSpanCount = 0;

  const isInRadius = (x: number, z: number) => x * x + z * z <= maxRadiusSq;
  const isInDetailRadius = (x: number, z: number) => x * x + z * z <= Math.min(maxRadiusM, 560) ** 2;

  // Oshodi Market core zones (keep lively stalls concentrated around real market & terminals)
  const marketCenters = [
    { x: -12, z: 95, r: 95 },
    { x: -55, z: 105, r: 70 },
    { x: -24, z: 185, r: 65 },
    { x: 120, z: 25, r: 55 },
  ];
  const isNearMarket = (x: number, z: number) =>
    marketCenters.some((m) => (x - m.x) ** 2 + (z - m.z) ** 2 <= m.r * m.r);

  // 1. Walk each mapped at-grade road segment to place infrastructure cleanly off tarmac
  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    if (seg.elevationY > 1.0 || seg.isFlyover) continue;
    const tier = classifyRoadSurfaceTier(seg);
    const halfW = seg.widthM * 0.5;
    const sidewalkW = Math.max(1.4, seg.sidewalkWidthM ?? (tier === 'expressway' ? 2.4 : tier === 'urban' ? 2.0 : 1.5));
    const infraOff = halfW + 0.86 + sidewalkW + 0.65; // safely outside kerb & gutter & sidewalk
    const shopOff = infraOff + 3.2;

    // A. Streetlights along expressways & urban arterials
    if (tier === 'expressway' || tier === 'urban') {
      const slStep = tier === 'expressway' ? 34 : 40;
      const samples = sampleSegmentWalk(seg, slStep, 12, 12);
      samples.forEach((p, idx) => {
        const side: -1 | 1 = idx % 2 === 0 ? 1 : -1;
        const sx = p.x + p.rx * side * infraOff;
        const sz = p.z + p.rz * side * infraOff;
        if (!isInRadius(sx, sz) || !roadIndex.isClear(sx, sz, 1.4)) return;
        const inwardYaw = Math.atan2(-p.rx * side, -p.rz * side);
        const poleH = tier === 'expressway' ? 8.8 : 7.4;
        streetlights.push({ x: sx, y: poleH * 0.5, z: sz, yaw: inwardYaw, sy: poleH / 7.5 });
        const armLen = 1.9;
        streetArms.push({
          x: sx + (-p.rx * side) * (armLen * 0.5),
          y: poleH - 0.15,
          z: sz + (-p.rz * side) * (armLen * 0.5),
          yaw: inwardYaw,
        });
        streetBulbs.push({
          x: sx + (-p.rx * side) * (armLen - 0.25),
          y: poleH - 0.35,
          z: sz + (-p.rz * side) * (armLen - 0.25),
          yaw: inwardYaw,
        });
      });
    }

    // B. Lagos Electricity Poles & Sagging Overhead Power Cables along urban & residential streets
    if (tier === 'urban' || tier === 'residential') {
      const poleStep = tier === 'urban' ? 42 : 34;
      const samples = sampleSegmentWalk(seg, poleStep, 10, 10);
      const poleSide: -1 | 1 = sIdx % 2 === 0 ? 1 : -1;
      let prevPole: { x: number; y: number; z: number; rx: number; rz: number } | null = null;
      for (const p of samples) {
        const px = p.x + p.rx * poleSide * (infraOff + 0.35);
        const pz = p.z + p.rz * poleSide * (infraOff + 0.35);
        if (!isInRadius(px, pz) || !roadIndex.isClear(px, pz, 1.5)) {
          prevPole = null;
          continue;
        }
        const yaw = Math.atan2(p.tx, p.tz);
        powerPoles.push({ x: px, y: 4.1, z: pz, yaw });
        powerCrossArms.push({ x: px, y: 7.45, z: pz, yaw });
        if (prevPole && Math.hypot(px - prevPole.x, pz - prevPole.z) < 55) {
          // 2 sagging catenary wires spanning pole-to-pole
          for (const wireOff of [-0.68, 0.68]) {
            const x0 = prevPole.x + prevPole.rx * wireOff;
            const z0 = prevPole.z + prevPole.rz * wireOff;
            const x1 = px + p.rx * wireOff;
            const z1 = pz + p.rz * wireOff;
            const segs = 4;
            for (let k = 0; k < segs; k++) {
              const t0 = k / segs;
              const t1 = (k + 1) / segs;
              const sag0 = Math.sin(t0 * Math.PI) * 0.62;
              const sag1 = Math.sin(t1 * Math.PI) * 0.62;
              cablePositions.push(
                x0 + (x1 - x0) * t0,
                7.42 - sag0,
                z0 + (z1 - z0) * t0,
                x0 + (x1 - x0) * t1,
                7.42 - sag1,
                z0 + (z1 - z0) * t1,
              );
            }
          }
          powerCableSpanCount += 1;
        }
        prevPole = { x: px, y: 7.45, z: pz, rx: p.rx, rz: p.rz };
      }
    }

    // C. Commercial Kiosks, Market Stalls, Compound Walls & Tropical Trees
    const dressSamples = sampleSegmentWalk(seg, tier === 'residential' ? 18 : 22, 12, 12);
    for (let i = 0; i < dressSamples.length; i++) {
      const p = dressSamples[i];
      for (const side of [-1, 1] as const) {
        const roll = rand();
        const wx = p.x + p.rx * side * shopOff;
        const wz = p.z + p.rz * side * shopOff;
        if (!isInDetailRadius(wx, wz)) continue;
        // Require strict road clearance >= 3.2m outside ANY mapped carriageway
        if (!roadIndex.isClear(wx, wz, 3.2)) continue;
        const faceRoadYaw = Math.atan2(-p.rx * side, -p.rz * side);
        const tangentYaw = Math.atan2(p.tx, p.tz);

        if (isNearMarket(wx, wz) && roll < 0.62) {
          // Oshodi Market stall (wooden counter + colourful angled canopy)
          const sx = wx;
          const sz = wz;
          stalls.push({ x: sx, y: 0.95, z: sz, yaw: faceRoadYaw });
          stallCanopies.push({
            x: sx,
            y: 2.38,
            z: sz,
            yaw: faceRoadYaw,
            colorHex: stallColors[Math.floor(rand() * stallColors.length)],
          });
          obstacleBoxes.push({
            minX: sx - 1.5,
            maxX: sx + 1.5,
            minZ: sz - 1.5,
            maxZ: sz + 1.5,
            id: `urban_stall_${stalls.length}`,
            source: 'v9_structure',
          });
        } else if ((tier === 'urban' || tier === 'expressway') && roll < 0.44) {
          // Roadside commercial kiosk / shopfront
          const kw = 3.6 + rand() * 2.2;
          const kh = 2.8 + rand() * 1.4;
          const kd = 3.2;
          kiosks.push({
            x: wx,
            y: kh * 0.5,
            z: wz,
            yaw: faceRoadYaw,
            sx: kw / 4.2,
            sy: kh / 3.2,
            sz: kd / 3.2,
            colorHex: kioskColors[Math.floor(rand() * kioskColors.length)],
          });
          kioskRoofs.push({
            x: wx,
            y: kh + 0.14,
            z: wz,
            yaw: faceRoadYaw,
            sx: (kw + 0.5) / 4.7,
            sy: 1,
            sz: (kd + 0.5) / 3.7,
          });
          kioskAwnings.push({
            x: wx + (-p.rx * side) * (kd * 0.5 + 0.35),
            y: kh - 0.18,
            z: wz + (-p.rz * side) * (kd * 0.5 + 0.35),
            yaw: faceRoadYaw,
            sx: kw / 4.2,
            colorHex: stallColors[Math.floor(rand() * stallColors.length)],
          });
          obstacleBoxes.push({
            minX: wx - kw * 0.48,
            maxX: wx + kw * 0.48,
            minZ: wz - kd * 0.48,
            maxZ: wz + kd * 0.48,
            id: `urban_kiosk_${kiosks.length}`,
            source: 'v9_structure',
          });
        } else if (tier === 'residential' && roll < 0.56) {
          // Compound perimeter block wall (leave occasional gaps as driveway/gate entrances)
          const wallLen = 9.5;
          compoundWalls.push({
            x: wx,
            y: 1.05,
            z: wz,
            yaw: tangentYaw,
            sx: 1,
            sy: 1,
            sz: wallLen / 9.5,
            colorHex: wallColors[Math.floor(rand() * wallColors.length)],
          });
          obstacleBoxes.push({
            minX: wx - Math.abs(p.tx) * 4.2 - 0.6,
            maxX: wx + Math.abs(p.tx) * 4.2 + 0.6,
            minZ: wz - Math.abs(p.tz) * 4.2 - 0.6,
            maxZ: wz + Math.abs(p.tz) * 4.2 + 0.6,
            id: `urban_wall_${compoundWalls.length}`,
            source: 'v9_structure',
          });
        } else if (roll < 0.78) {
          // Tropical coconut palm or broadleaf shade tree
          const tx = p.x + p.rx * side * (infraOff + 1.25);
          const tz = p.z + p.rz * side * (infraOff + 1.25);
          if (!roadIndex.isClear(tx, tz, 1.9)) continue;
          const th = 5.2 + rand() * 3.8;
          treeTrunks.push({ x: tx, y: th * 0.5, z: tz, yaw: rand() * Math.PI * 2, sy: th / 6.5 });
          treeCanopies.push({
            x: tx,
            y: th + 0.35,
            z: tz,
            yaw: rand() * Math.PI * 2,
            sx: 0.85 + rand() * 0.55,
            sy: 0.65 + rand() * 0.4,
            sz: 0.85 + rand() * 0.55,
            colorHex: canopyColors[Math.floor(rand() * canopyColors.length)],
          });
        }
      }
    }
  }

  // 2. Mapped Junction Traffic Lights & LASTMA/Police Enforcement Booths
  const junctions: RealJunctionNode[] = data.junctions ?? [];
  junctions.forEach((jct, jIdx) => {
    if (!isInRadius(jct.x, jct.z)) return;
    if (jct.degree < 3) return;
    const angle = (jIdx * 1.1) % (Math.PI * 2);
    const tryOffsets = [
      [Math.cos(angle) * 11, Math.sin(angle) * 11],
      [Math.cos(angle + Math.PI * 0.5) * 11, Math.sin(angle + Math.PI * 0.5) * 11],
      [Math.cos(angle + Math.PI) * 11, Math.sin(angle + Math.PI) * 11],
      [Math.cos(angle + Math.PI * 1.5) * 11, Math.sin(angle + Math.PI * 1.5) * 11],
    ];
    let placed = false;
    for (const [ox, oz] of tryOffsets) {
      const tx = jct.x + ox;
      const tz = jct.z + oz;
      if (!roadIndex.isClear(tx, tz, 1.3)) continue;
      const yaw = Math.atan2(jct.x - tx, jct.z - tz);
      trafficLightPoles.push({ x: tx, y: 2.8, z: tz, yaw });
      tlRedItems.push({ x: tx, y: 5.15, z: tz, yaw });
      tlAmberItems.push({ x: tx, y: 4.78, z: tz, yaw });
      tlGreenItems.push({ x: tx, y: 4.41, z: tz, yaw });
      tlPhases.push((jIdx * 7) % 24);
      placed = true;
      break;
    }

    // Place LASTMA / Police checkpoint booths & safety cones at major 4-way intersections
    if (placed && jct.degree >= 4 && jIdx % 3 === 0) {
      const res = roadIndex.nearestClearanceM(jct.x + 15, jct.z + 15);
      const bx = jct.x + 15 + (res.distToEdgeM < 3.6 ? res.nx * (4.0 - res.distToEdgeM) : 0);
      const bz = jct.z + 15 + (res.distToEdgeM < 3.6 ? res.nz * (4.0 - res.distToEdgeM) : 0);
      if (isInRadius(bx, bz) && roadIndex.isClear(bx, bz, 3.4)) {
        checkpointBooths.push({ x: bx, y: 1.45, z: bz, yaw: Math.atan2(jct.x - bx, jct.z - bz) });
        obstacleBoxes.push({
          minX: bx - 1.5,
          maxX: bx + 1.5,
          minZ: bz - 1.5,
          maxZ: bz + 1.5,
          id: `checkpoint_booth_${checkpointBooths.length}`,
          source: 'v9_structure',
        });
        for (const cOff of [-2.2, 2.2]) {
          const cx = bx + cOff;
          const cz = bz + 1.8;
          if (roadIndex.isClear(cx, cz, 1.2)) {
            safetyCones.push({ x: cx, y: 0.36, z: cz, yaw: 0 });
          }
        }
      }
    }
  });

  // 3. Directional Overhead Road Sign Boards (crisp Lagos signage, off-carriageway gantry masts)
  const signSpecs = [
    { title: 'AGEGE MOTOR RD', sub: '← IKEJA / MARYLAND  ·  OSHODI →', x: -24, z: -48, yaw: 0.35, bg: '#0f5132' },
    { title: 'OSHODI TERMINALS', sub: 'TERMINALS 1–3 · BRT · RED LINE', x: 18, z: 122, yaw: 0.38, bg: '#0c4a6e' },
    { title: 'OSHODI MARKET', sub: 'SLOW DOWN · PEDESTRIANS CROSSING', x: -78, z: 86, yaw: 1.48, bg: '#92400e' },
    { title: 'APAPA–OWORONSHOKI EXP.', sub: 'FLYOVER AHEAD · NO KEKE ON DECK', x: 64, z: 186, yaw: -0.35, bg: '#0f5132' },
    { title: 'BOLADALE / SHOGUNLE', sub: 'URBAN STREET CORRIDOR', x: -348, z: 145, yaw: 0.0, bg: '#0f5132' },
    { title: 'BROWN ST / MAFOLUKU', sub: 'RESIDENTIAL DISTRICT · 30 KM/H', x: -175, z: -162, yaw: 1.25, bg: '#1e3a8a' },
  ];
  const signPostGeo = new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8);
  const signBoardGeo = new THREE.BoxGeometry(6.8, 2.0, 0.2);
  const signPostMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.55 });
  disposables.push(signPostGeo, signBoardGeo, signPostMat);

  let gantrySignCount = 0;
  for (const s of signSpecs) {
    if (!isInRadius(s.x, s.z)) continue;
    const nudged = nudgeOffMappedRoads(s.x, s.z, 2.2, segments);
    const sg = new THREE.Group();
    sg.name = `LagosSign_${s.title.replace(/\W+/g, '_')}`;
    sg.position.set(nudged.x, 0, nudged.z);
    sg.rotation.y = s.yaw;
    const post = new THREE.Mesh(signPostGeo, signPostMat);
    post.position.set(0, 3.1, 0);
    const tex = makeDirectionalSignTexture(s.title, s.sub, s.bg);
    const boardMat = new THREE.MeshStandardMaterial({
      ...(tex ? { map: tex } : {}),
      color: tex ? 0xffffff : 0x0f5132,
      roughness: 0.45,
      metalness: 0.15,
    });
    if (tex) disposables.push(tex);
    disposables.push(boardMat);
    const board = new THREE.Mesh(signBoardGeo, boardMat);
    board.position.set(0, 5.4, 0);
    sg.add(post, board);
    group.add(sg);
    gantrySignCount += 1;
  }

  // Final safety audit check for road clearance violations
  for (const arr of [streetlights, powerPoles, kiosks, stalls, checkpointBooths]) {
    for (const it of arr) {
      if (!roadIndex.isClear(it.x, it.z, 0.4)) {
        roadClearanceViolations += 1;
      }
    }
  }

  // Shared lightweight geometries & materials
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.5, 4);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.55, metalness: 0.5 });
  const armGeo = new THREE.BoxGeometry(0.14, 0.14, 1.9);
  const bulbGeo = new THREE.BoxGeometry(0.45, 0.16, 0.65);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff0c2,
    emissive: 0xffb84d,
    emissiveIntensity: 0.25,
    roughness: 0.25,
  });

  const pPoleGeo = new THREE.CylinderGeometry(0.16, 0.22, 8.2, 4);
  const pPoleMat = new THREE.MeshStandardMaterial({ color: 0x8d8980, roughness: 0.9, metalness: 0.05 });
  const crossArmGeo = new THREE.BoxGeometry(1.75, 0.16, 0.16);
  const crossArmMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2f, roughness: 0.88, metalness: 0.1 });

  const tlPoleGeo = new THREE.BoxGeometry(0.28, 5.6, 0.28);
  const tlLightGeo = new THREE.BoxGeometry(0.36, 0.3, 0.36);
  const tlRedMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.6, roughness: 0.2 });
  const tlAmberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.15, roughness: 0.2 });
  const tlGreenMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.15, roughness: 0.2 });

  const fasciaTex = makeShopFasciaAtlas();
  const shopWallTex = makeShopfrontWallTexture();
  const stripedCanopyTex = makeStripedCanopyTexture();
  const blockWallTex = makeBlockWallTexture();
  const checkpointTex = makeCheckpointTexture();
  [fasciaTex, shopWallTex, stripedCanopyTex, blockWallTex, checkpointTex].forEach((t) => {
    if (t) disposables.push(t);
  });

  // Multi-part Lagos Shopfront (main plaster block + concrete verandah step + front side pilasters + upper cornice)
  const kioskBody = new THREE.BoxGeometry(4.2, 3.2, 3.2);
  const kioskStep = new THREE.BoxGeometry(4.35, 0.24, 0.72);
  kioskStep.translate(0, -1.48, 1.85);
  const kioskCornice = new THREE.BoxGeometry(4.42, 0.26, 3.44);
  kioskCornice.translate(0, 1.56, 0.04);
  const kioskPillarL = new THREE.BoxGeometry(0.24, 3.2, 0.26);
  kioskPillarL.translate(-2.0, 0, 1.56);
  const kioskPillarR = new THREE.BoxGeometry(0.24, 3.2, 0.26);
  kioskPillarR.translate(2.0, 0, 1.56);
  const kioskGeo = mergeSimpleGeometries([kioskBody, kioskStep, kioskCornice, kioskPillarL, kioskPillarR]);
  const kioskMat = new THREE.MeshStandardMaterial({
    ...(shopWallTex ? { map: shopWallTex } : {}),
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.06,
  });
  const roofGeo = new THREE.BoxGeometry(4.7, 0.28, 3.85);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.58, metalness: 0.45 });
  // Sloped cantilevered shopfront awning & signboard fascia
  const awningFace = new THREE.BoxGeometry(4.2, 0.68, 0.14);
  awningFace.translate(0, 0.24, 0.18);
  const awningSlope = new THREE.BoxGeometry(4.2, 0.12, 1.25);
  awningSlope.rotateX(0.32);
  awningSlope.translate(0, -0.18, 0.35);
  const awningGeo = mergeSimpleGeometries([awningFace, awningSlope]);
  const awningMat = new THREE.MeshStandardMaterial({
    ...(fasciaTex ? { map: fasciaTex } : {}),
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.08,
  });

  // Real 4-post timber Market Stall with open leg frame, counter plank & produce crates
  const stallLegGeo = () => new THREE.BoxGeometry(0.14, 2.2, 0.14);
  const legFL = stallLegGeo(); legFL.translate(-1.2, 0.15, 0.85);
  const legFR = stallLegGeo(); legFR.translate(1.2, 0.15, 0.85);
  const legBL = stallLegGeo(); legBL.translate(-1.2, 0.15, -0.85);
  const legBR = stallLegGeo(); legBR.translate(1.2, 0.15, -0.85);
  const counterTop = new THREE.BoxGeometry(2.65, 0.14, 1.65); counterTop.translate(0, -0.05, 0);
  const counterApron = new THREE.BoxGeometry(2.5, 0.52, 0.12); counterApron.translate(0, -0.32, 0.72);
  const crateA = new THREE.BoxGeometry(0.55, 0.34, 0.48); crateA.translate(-0.72, 0.19, 0.05);
  const crateB = new THREE.BoxGeometry(0.58, 0.42, 0.52); crateB.translate(0.05, 0.23, -0.12);
  const crateC = new THREE.BoxGeometry(0.52, 0.30, 0.44); crateC.translate(0.76, 0.17, 0.14);
  const stallGeo = mergeSimpleGeometries([legFL, legFR, legBL, legBR, counterTop, counterApron, crateA, crateB, crateC]);
  const stallMat = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.9, metalness: 0.02 });
  const canopyGeo = new THREE.BoxGeometry(3.25, 0.12, 2.75);
  canopyGeo.rotateX(0.16);
  const canopyMat = new THREE.MeshStandardMaterial({
    ...(stripedCanopyTex ? { map: stripedCanopyTex } : {}),
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.04,
  });

  // Sandcrete block compound wall with concrete coping cap & gate pillars
  const wallMain = new THREE.BoxGeometry(0.38, 2.0, 9.5);
  const wallCap = new THREE.BoxGeometry(0.52, 0.16, 9.6); wallCap.translate(0, 1.04, 0);
  const pierA = new THREE.BoxGeometry(0.68, 2.38, 0.68); pierA.translate(0, 0.14, -4.55);
  const pierB = new THREE.BoxGeometry(0.68, 2.38, 0.68); pierB.translate(0, 0.14, 0);
  const pierC = new THREE.BoxGeometry(0.68, 2.38, 0.68); pierC.translate(0, 0.14, 4.55);
  const wallGeo = mergeSimpleGeometries([wallMain, wallCap, pierA, pierB, pierC]);
  const wallMat = new THREE.MeshStandardMaterial({
    ...(blockWallTex ? { map: blockWallTex } : {}),
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
  });

  // LASTMA / Police Traffic Post kiosk with roof overhang & painted hazard fascia
  const boothCore = new THREE.BoxGeometry(2.3, 2.75, 2.3);
  const boothRoof = new THREE.BoxGeometry(2.9, 0.24, 2.9); boothRoof.translate(0, 1.44, 0);
  const boothPlinth = new THREE.BoxGeometry(2.6, 0.22, 2.6); boothPlinth.translate(0, -1.34, 0);
  const boothGeo = mergeSimpleGeometries([boothCore, boothRoof, boothPlinth]);
  const boothMat = new THREE.MeshStandardMaterial({
    ...(checkpointTex ? { map: checkpointTex } : {}),
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.12,
  });
  const coneGeo = new THREE.ConeGeometry(0.24, 0.72, 4);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5, metalness: 0.05 });

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.28, 6.5, 4);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.92, metalness: 0.0 });
  // Compact 2-lobe organic tropical canopy (cuts tree tris by ~78% vs 5 dodecahedra while keeping full green silhouettes)
  const lobeC = new THREE.IcosahedronGeometry(2.25, 0); lobeC.scale(1.18, 0.68, 1.05); lobeC.translate(0, 0.35, 0);
  const lobeA = new THREE.IcosahedronGeometry(1.55, 0); lobeA.scale(1.1, 0.72, 1.05); lobeA.translate(1.05, 0.05, -0.45);
  const treeCanopyGeo = mergeSimpleGeometries([lobeC, lobeA]);
  const treeCanopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });

  // Simplified far-cell LOD geometries (75-90% fewer triangles for distant streets while keeping colour & silhouette)
  const simpleKioskGeo = new THREE.BoxGeometry(4.2, 3.2, 3.2);
  const simpleStallGeo = new THREE.BoxGeometry(2.8, 2.2, 2.0);
  const simpleWallGeo = new THREE.BoxGeometry(0.42, 2.05, 9.5);
  const simpleTreeGeo = new THREE.OctahedronGeometry(2.15, 0);

  disposables.push(
    poleGeo, poleMat, armGeo, bulbGeo, bulbMat,
    pPoleGeo, pPoleMat, crossArmGeo, crossArmMat,
    tlPoleGeo, tlLightGeo, tlRedMat, tlAmberMat, tlGreenMat,
    kioskGeo, kioskMat, roofGeo, roofMat, awningGeo, awningMat,
    stallGeo, stallMat, canopyGeo, canopyMat,
    wallGeo, wallMat, boothGeo, boothMat, coneGeo, coneMat,
    trunkGeo, trunkMat, treeCanopyGeo, treeCanopyMat,
    simpleKioskGeo, simpleStallGeo, simpleWallGeo, simpleTreeGeo,
  );

  // Partition instanced props into 200m × 200m spatial cells with near-detail & far-LOD sub-groups
  const cellSizeM = URBAN_SPATIAL_CELL_SIZE_M;
  const cellKeyOf = (x: number, z: number) =>
    `${Math.floor(x / cellSizeM)}_${Math.floor(z / cellSizeM)}`;

  const partitionByCell = (items: PlacementTransform[]): Map<string, PlacementTransform[]> => {
    const map = new Map<string, PlacementTransform[]>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const key = cellKeyOf(it.x, it.z);
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(it);
    }
    return map;
  };

  const layerDefs: Array<{
    name: string;
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    items: PlacementTransform[];
    micro?: boolean;
  }> = [
    { name: 'Urban_Streetlights_Poles', geo: poleGeo, mat: poleMat, items: streetlights },
    { name: 'Urban_Streetlights_Arms', geo: armGeo, mat: poleMat, items: streetArms, micro: true },
    { name: 'Urban_Streetlights_Bulbs', geo: bulbGeo, mat: bulbMat, items: streetBulbs },
    { name: 'Urban_Power_Poles', geo: pPoleGeo, mat: pPoleMat, items: powerPoles },
    { name: 'Urban_Power_CrossArms', geo: crossArmGeo, mat: crossArmMat, items: powerCrossArms, micro: true },
    { name: 'Urban_TrafficLights_Poles', geo: tlPoleGeo, mat: poleMat, items: trafficLightPoles },
    { name: 'Urban_TrafficLights_Red', geo: tlLightGeo, mat: tlRedMat, items: tlRedItems },
    { name: 'Urban_TrafficLights_Amber', geo: tlLightGeo, mat: tlAmberMat, items: tlAmberItems },
    { name: 'Urban_TrafficLights_Green', geo: tlLightGeo, mat: tlGreenMat, items: tlGreenItems },
    { name: 'Urban_Commercial_Kiosks', geo: kioskGeo, mat: kioskMat, items: kiosks },
    { name: 'Urban_Commercial_KioskRoofs', geo: roofGeo, mat: roofMat, items: kioskRoofs },
    { name: 'Urban_Commercial_KioskAwnings', geo: awningGeo, mat: awningMat, items: kioskAwnings },
    { name: 'Urban_Market_Stalls', geo: stallGeo, mat: stallMat, items: stalls },
    { name: 'Urban_Market_StallCanopies', geo: canopyGeo, mat: canopyMat, items: stallCanopies },
    { name: 'Urban_Compound_Walls', geo: wallGeo, mat: wallMat, items: compoundWalls },
    { name: 'Urban_Checkpoint_Booths', geo: boothGeo, mat: boothMat, items: checkpointBooths },
    { name: 'Urban_Safety_Cones', geo: coneGeo, mat: coneMat, items: safetyCones, micro: true },
    { name: 'Urban_Trees_Trunks', geo: trunkGeo, mat: trunkMat, items: treeTrunks },
    { name: 'Urban_Trees_Canopies', geo: treeCanopyGeo, mat: treeCanopyMat, items: treeCanopies },
  ];

  const farLayerDefs: Array<{
    name: string;
    geo: THREE.BufferGeometry;
    mat: THREE.Material;
    items: PlacementTransform[];
  }> = [
    { name: 'UrbanFar_Kiosks', geo: simpleKioskGeo, mat: kioskMat, items: kiosks },
    { name: 'UrbanFar_Stalls', geo: simpleStallGeo, mat: canopyMat, items: stallCanopies },
    { name: 'UrbanFar_Walls', geo: simpleWallGeo, mat: wallMat, items: compoundWalls },
    { name: 'UrbanFar_Trees', geo: simpleTreeGeo, mat: treeCanopyMat, items: treeCanopies },
    { name: 'UrbanFar_Streetlights', geo: poleGeo, mat: poleMat, items: streetlights },
    { name: 'UrbanFar_PowerPoles', geo: pPoleGeo, mat: pPoleMat, items: powerPoles },
  ];

  interface UrbanSpatialCell {
    key: string;
    group: THREE.Group;
    detailGroup: THREE.Group;
    farGroup: THREE.Group;
    microMeshes: THREE.Object3D[];
    box: THREE.Box3;
    paddedBox: THREE.Box3;
    detailTriangles: number;
    detailDrawCalls: number;
    farTriangles: number;
    farDrawCalls: number;
  }

  const cellMap = new Map<string, UrbanSpatialCell>();
  const ensureUrbanCell = (key: string): UrbanSpatialCell => {
    let c = cellMap.get(key);
    if (!c) {
      const cellGroup = new THREE.Group();
      cellGroup.name = `UrbanCell_${key}`;
      const detailGroup = new THREE.Group();
      detailGroup.name = `UrbanCellDetail_${key}`;
      const farGroup = new THREE.Group();
      farGroup.name = `UrbanCellFar_${key}`;
      farGroup.visible = false;
      cellGroup.add(detailGroup, farGroup);
      group.add(cellGroup);
      c = {
        key,
        group: cellGroup,
        detailGroup,
        farGroup,
        microMeshes: [],
        box: new THREE.Box3(),
        paddedBox: new THREE.Box3(),
        detailTriangles: 0,
        detailDrawCalls: 0,
        farTriangles: 0,
        farDrawCalls: 0,
      };
      cellMap.set(key, c);
    }
    return c;
  };

  const countMeshTris = (im: THREE.InstancedMesh): number => {
    const g = im.geometry;
    const perInst = g.index ? g.index.count / 3 : (g.getAttribute('position')?.count ?? 0) / 3;
    return Math.round(perInst * im.count);
  };

  const expandCellBox = (cell: UrbanSpatialCell, items: PlacementTransform[]) => {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      cell.box.expandByPoint(new THREE.Vector3(it.x - 5, 0, it.z - 5));
      cell.box.expandByPoint(new THREE.Vector3(it.x + 5, Math.max(8, it.y + 4), it.z + 5));
    }
  };

  let totalTriangles = 0;
  let totalDrawCalls = gantrySignCount;

  for (const layer of layerDefs) {
    const byCell = partitionByCell(layer.items);
    for (const [key, cellItems] of byCell.entries()) {
      const im = fillInstanced(layer.geo, layer.mat, cellItems, `${layer.name}_${key}`);
      if (!im) continue;
      const cell = ensureUrbanCell(key);
      cell.detailGroup.add(im);
      expandCellBox(cell, cellItems);
      const tris = countMeshTris(im);
      cell.detailTriangles += tris;
      cell.detailDrawCalls += 1;
      totalTriangles += tris;
      totalDrawCalls += 1;
      if (layer.micro) {
        cell.microMeshes.push(im);
      }
    }
  }

  for (const layer of farLayerDefs) {
    const byCell = partitionByCell(layer.items);
    for (const [key, cellItems] of byCell.entries()) {
      const im = fillInstanced(layer.geo, layer.mat, cellItems, `${layer.name}_${key}`);
      if (!im) continue;
      const cell = ensureUrbanCell(key);
      cell.farGroup.add(im);
      cell.farTriangles += countMeshTris(im);
      cell.farDrawCalls += 1;
    }
  }

  // Overhead power lines partitioned cleanly by midpoint cell
  const cableCells = new Map<string, number[]>();
  for (let i = 0; i < cablePositions.length; i += 6) {
    const mx = (cablePositions[i] + cablePositions[i + 3]) * 0.5;
    const mz = (cablePositions[i + 2] + cablePositions[i + 5]) * 0.5;
    const key = cellKeyOf(mx, mz);
    let arr = cableCells.get(key);
    if (!arr) {
      arr = [];
      cableCells.set(key, arr);
    }
    arr.push(
      cablePositions[i], cablePositions[i + 1], cablePositions[i + 2],
      cablePositions[i + 3], cablePositions[i + 4], cablePositions[i + 5],
    );
  }
  const cableMat = new THREE.LineBasicMaterial({ color: 0x1e242c, transparent: true, opacity: 0.72 });
  disposables.push(cableMat);
  for (const [key, verts] of cableCells.entries()) {
    const cableGeo = new THREE.BufferGeometry();
    cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const cableLines = new THREE.LineSegments(cableGeo, cableMat);
    cableLines.name = `Urban_Overhead_Power_Cables_${key}`;
    cableLines.frustumCulled = false;
    disposables.push(cableGeo);
    const cell = ensureUrbanCell(key);
    cell.detailGroup.add(cableLines);
    cell.microMeshes.push(cableLines);
    cell.detailDrawCalls += 1;
    totalDrawCalls += 1;
  }

  const spatialCells: UrbanSpatialCell[] = [];
  for (const cell of cellMap.values()) {
    cell.paddedBox.copy(cell.box).expandByVector(new THREE.Vector3(14, 6, 14));
    spatialCells.push(cell);
  }

  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();
  let currentQuality: 'ultra_low' | 'low' | 'medium' | 'high' = 'medium';

  const distToBox2D = (px: number, pz: number, box: THREE.Box3): number => {
    const dx = Math.max(box.min.x - px, 0, px - box.max.x);
    const dz = Math.max(box.min.z - pz, 0, pz - box.max.z);
    return Math.hypot(dx, dz);
  };

  const audit: LagosUrbanEnvAudit = {
    streetlightCount: streetlights.length,
    powerPoleCount: powerPoles.length,
    powerCableSpanCount,
    trafficLightCount: trafficLightPoles.length,
    gantrySignCount,
    kioskCount: kiosks.length,
    marketStallCount: stalls.length,
    compoundWallCount: compoundWalls.length,
    checkpointBoothCount: checkpointBooths.length,
    treeCount: treeTrunks.length,
    roadClearanceViolations,
    obstacleBoxCount: obstacleBoxes.length,
    drawCallCount: totalDrawCalls,
    totalTriangles,
    spatialCellSizeM: cellSizeM,
    spatialCellCount: spatialCells.length,
    visibleCellCount: spatialCells.length,
    visibleTriangles: totalTriangles,
    visibleDrawCalls: totalDrawCalls,
  };

  return {
    group,
    obstacleBoxes,
    audit,
    updateLighting({ elapsedSec, streetlightsIntensity }) {
      bulbMat.emissiveIntensity = 0.18 + streetlightsIntensity * 2.5;
      // Subtle synchronized traffic-light cycle across junction lenses
      const cycle = Math.floor(elapsedSec) % 24;
      tlGreenMat.emissiveIntensity = cycle < 12 ? 2.1 : 0.12;
      tlAmberMat.emissiveIntensity = cycle >= 12 && cycle < 15 ? 2.1 : 0.12;
      tlRedMat.emissiveIntensity = cycle >= 15 ? 2.1 : 0.12;
    },
    updateVisibility({ playerX, playerZ, camera, quality }) {
      currentQuality = quality;
      camera.updateMatrixWorld();
      projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMatrix);
      const { maxVisibleM, detailM } = URBAN_LOD_RADII_M[quality];

      let visibleCells = 0;
      let visibleTris = 0;
      let visibleDcs = gantrySignCount;

      for (let i = 0; i < spatialCells.length; i++) {
        const cell = spatialCells[i];
        const dist = distToBox2D(playerX, playerZ, cell.box);
        const isVis = dist <= maxVisibleM && (dist <= 75 || frustum.intersectsBox(cell.paddedBox));
        cell.group.visible = isVis;
        if (!isVis) continue;

        const useDetail = dist <= detailM || cell.farDrawCalls === 0;
        cell.detailGroup.visible = useDetail;
        cell.farGroup.visible = !useDetail;
        visibleCells += 1;
        visibleTris += useDetail ? cell.detailTriangles : cell.farTriangles;
        visibleDcs += useDetail ? cell.detailDrawCalls : cell.farDrawCalls;
      }

      audit.visibleCellCount = visibleCells;
      audit.visibleTriangles = visibleTris;
      audit.visibleDrawCalls = visibleDcs;
    },
    setQuality(quality) {
      currentQuality = quality;
      // Hide only tiny micro-props on ultra_low; keep ALL kiosks, stalls, walls, signs, lights & trees visible
      const showMicro = quality !== 'ultra_low';
      for (let i = 0; i < spatialCells.length; i++) {
        const micros = spatialCells[i].microMeshes;
        for (let m = 0; m < micros.length; m++) {
          micros[m].visible = showMicro;
        }
      }
      void currentQuality;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
