/**
 * TRC Danfo — Distance-Based Character LOD, Medium Articulated Pool & GPU Instanced Crowd System
 *
 * Eliminates the 176+ active SkinnedMesh bottleneck on integrated GPUs & mobile browsers
 * while keeping Lagos streets authentically populated from sidewalk to skyline:
 * - Near (`near_skinned`): Full rigged Nigerian PBR character with full animation & interaction
 * - Medium (`medium_rig`): Reusable pool of lightweight procedural articulated rigs (0 SkinnedMeshes,
 *   throttled arm/leg walk, hailing & idle animation — active even on Ultra-Low!)
 * - Far (`far_proxy`): Single-batch GPU InstancedMesh low-poly human silhouettes (2 draw calls total
 *   for up to 240 pedestrians, bus-stop commuters, market traders & zebra crossers, grounded at y=0)
 * - Hysteresis band (`±hysteresisM`) prevents popping and guarantees strictly ONE visual per actor.
 */

import * as THREE from 'three';
import type { GraphicsQuality } from '../../types';
import type { RealLaneNetworkData, RealPedestrianCrossing, RealRoadLaneSegment } from '../roads/laneNetwork';
import {
  createArticulatedHuman,
  updateHumanAnimation,
  type ArticulatedHumanRig,
} from './characterBuilder';

export type CharacterLodTier = 'near_skinned' | 'medium_rig' | 'far_proxy' | 'culled';

export interface CharacterLodConfig {
  /** Max distance for full SkinnedMesh skeletal rig (0 disables roadside/distant SkinnedMeshes). */
  nearFullM: number;
  /** Max distance for lightweight procedural articulated rig (0 SkinnedMeshes). */
  mediumRigM: number;
  /** Max distance for GPU-instanced low-poly crowd silhouette proxy (matches visible camera range). */
  farProxyM: number;
  /** Hysteresis margin preventing boundary oscillation / popping. */
  hysteresisM: number;
  /** Hard cap on simultaneous roadside/world SkinnedMesh actors. */
  maxActiveSkinnedActors: number;
  /** Whether cabin driver/conductor/seated passengers may use SkinnedMeshes (false on ultra_low). */
  allowCabinSkinned: boolean;
  /** Animation update skip stride for medium-distance procedural rigs. */
  mediumAnimStride: number;
  /** Seconds between instanced crowd matrix refreshes. */
  proxyRefreshSec: number;
}

export const CHARACTER_LOD_CONFIGS: Record<GraphicsQuality, CharacterLodConfig> = {
  ultra_low: {
    nearFullM: 0,
    mediumRigM: 22,
    farProxyM: 205,
    hysteresisM: 2.5,
    maxActiveSkinnedActors: 0,
    allowCabinSkinned: false,
    mediumAnimStride: 3,
    proxyRefreshSec: 0.25,
  },
  low: {
    nearFullM: 16,
    mediumRigM: 36,
    farProxyM: 245,
    hysteresisM: 2.5,
    maxActiveSkinnedActors: 2,
    allowCabinSkinned: true,
    mediumAnimStride: 2,
    proxyRefreshSec: 0.2,
  },
  medium: {
    nearFullM: 26,
    mediumRigM: 52,
    farProxyM: 320,
    hysteresisM: 3.0,
    maxActiveSkinnedActors: 4,
    allowCabinSkinned: true,
    mediumAnimStride: 2,
    proxyRefreshSec: 0.16,
  },
  high: {
    nearFullM: 36,
    mediumRigM: 68,
    farProxyM: 420,
    hysteresisM: 3.5,
    maxActiveSkinnedActors: 8,
    allowCabinSkinned: true,
    mediumAnimStride: 1,
    proxyRefreshSec: 0.12,
  },
};

/**
 * Pure, hysteresis-stabilized LOD tier resolver.
 * Guarantees smooth near/medium/far transitions with zero popping or duplicate visibility.
 */
export function resolveCharacterLodTier(params: {
  distanceM: number;
  prevTier: CharacterLodTier;
  quality: GraphicsQuality;
  hasSkinnedRig: boolean;
  isInteractivePriority?: boolean;
  skinnedSlotsRemaining?: number;
}): CharacterLodTier {
  const cfg = CHARACTER_LOD_CONFIGS[params.quality] ?? CHARACTER_LOD_CONFIGS.low;
  const { distanceM, prevTier, hasSkinnedRig, isInteractivePriority = false } = params;
  const h = cfg.hysteresisM;
  const slotsLeft = params.skinnedSlotsRemaining ?? cfg.maxActiveSkinnedActors;

  // Interactive priority (e.g. passenger actively walking to vehicle door to board)
  if (isInteractivePriority && distanceM <= cfg.mediumRigM + 10) {
    if (hasSkinnedRig && cfg.nearFullM > 0 && slotsLeft > 0) return 'near_skinned';
    return 'medium_rig';
  }

  // Far cull with hysteresis
  const farCutoff = prevTier === 'culled' ? cfg.farProxyM - h : cfg.farProxyM + h;
  if (distanceM > farCutoff) return 'culled';

  // Near full skeletal tier (only when preset permits, rig exists & slot available)
  if (hasSkinnedRig && cfg.nearFullM > 0 && slotsLeft > 0) {
    const nearCutoff = prevTier === 'near_skinned' ? cfg.nearFullM + h : Math.max(0, cfg.nearFullM - h);
    if (distanceM <= nearCutoff) return 'near_skinned';
  }

  // Medium lightweight procedural articulated rig tier (0 SkinnedMeshes)
  const medCutoff = prevTier === 'medium_rig' || prevTier === 'near_skinned'
    ? cfg.mediumRigM + h
    : Math.max(0, cfg.mediumRigM - h);
  if (distanceM <= medCutoff) return 'medium_rig';

  // Distant GPU-instanced crowd silhouette proxy
  return 'far_proxy';
}

function mergeStaticGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.getAttribute('position').count;
  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  let off = 0;
  for (let p = 0; p < nonIndexed.length; p++) {
    const g = nonIndexed[p];
    const pos = g.getAttribute('position');
    let norm = g.getAttribute('normal');
    if (!norm) {
      g.computeVertexNormals();
      norm = g.getAttribute('normal');
    }
    for (let i = 0; i < pos.count; i++) {
      const idx = (off + i) * 3;
      posArr[idx] = pos.getX(i);
      posArr[idx + 1] = pos.getY(i);
      posArr[idx + 2] = pos.getZ(i);
      normArr[idx] = norm.getX(i);
      normArr[idx + 1] = norm.getY(i);
      normArr[idx + 2] = norm.getZ(i);
    }
    off += pos.count;
    if (g !== parts[p]) g.dispose();
  }
  parts.forEach((p) => p.dispose());
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  return merged;
}

export interface CrowdProxyEntry {
  x: number;
  y?: number;
  z: number;
  heading: number;
  shirtHex: string | number;
  skinHex?: string | number;
  scale?: number;
}

/**
 * 2-draw-call GPU InstancedMesh pool rendering up to `maxInstances` low-poly grounded
 * Nigerian pedestrian silhouettes (torso/arms tinted by outfit color, head/legs grounded at y=0).
 */
export class InstancedCrowdProxyPool {
  public readonly group: THREE.Group;
  private readonly outfitMesh: THREE.InstancedMesh;
  private readonly headLegsMesh: THREE.InstancedMesh;
  private readonly outfitMatPbr: THREE.MeshStandardMaterial;
  private readonly headLegsMatPbr: THREE.MeshStandardMaterial;
  private readonly outfitMatLambert: THREE.MeshLambertMaterial;
  private readonly headLegsMatLambert: THREE.MeshLambertMaterial;
  private readonly maxInstances: number;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private activeCount = 0;
  private usingLambert = false;

  constructor(maxInstances = 240) {
    this.maxInstances = maxInstances;
    this.group = new THREE.Group();
    this.group.name = 'LagosInstancedCrowdProxies';

    // Upper outfit geometry (shirt torso + two sleeves, y = 0.84..1.42)
    const torso = new THREE.BoxGeometry(0.42, 0.56, 0.24);
    torso.translate(0, 1.12, 0);
    const armL = new THREE.BoxGeometry(0.12, 0.48, 0.14);
    armL.translate(-0.27, 1.08, 0);
    const armR = new THREE.BoxGeometry(0.12, 0.48, 0.14);
    armR.translate(0.27, 1.08, 0);
    const outfitGeo = mergeStaticGeometries([torso, armL, armR]);

    this.outfitMatPbr = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });
    this.outfitMatLambert = new THREE.MeshLambertMaterial({ color: 0xffffff });

    // Head + trousers/shoes grounded strictly at y = 0.0 (total height ~1.72m)
    const head = new THREE.BoxGeometry(0.22, 0.26, 0.22);
    head.translate(0, 1.56, 0);
    const legL = new THREE.BoxGeometry(0.15, 0.84, 0.16);
    legL.translate(-0.11, 0.42, 0);
    const legR = new THREE.BoxGeometry(0.15, 0.84, 0.16);
    legR.translate(0.11, 0.42, 0);
    const headLegsGeo = mergeStaticGeometries([head, legL, legR]);

    this.headLegsMatPbr = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
    });
    this.headLegsMatLambert = new THREE.MeshLambertMaterial({ color: 0xffffff });

    this.outfitMesh = new THREE.InstancedMesh(outfitGeo, this.outfitMatPbr, maxInstances);
    this.outfitMesh.name = 'CrowdProxy_Outfits';
    this.outfitMesh.castShadow = false;
    this.outfitMesh.receiveShadow = false;
    this.outfitMesh.frustumCulled = false;
    this.outfitMesh.userData.__skipMaterialTier = true;
    this.outfitMesh.count = 0;

    this.headLegsMesh = new THREE.InstancedMesh(headLegsGeo, this.headLegsMatPbr, maxInstances);
    this.headLegsMesh.name = 'CrowdProxy_Silhouettes';
    this.headLegsMesh.castShadow = false;
    this.headLegsMesh.receiveShadow = false;
    this.headLegsMesh.frustumCulled = false;
    this.headLegsMesh.userData.__skipMaterialTier = true;
    this.headLegsMesh.count = 0;

    this.group.add(this.outfitMesh, this.headLegsMesh);
  }

  public setUseLambert(enabled: boolean): void {
    if (this.usingLambert === enabled) return;
    this.usingLambert = enabled;
    this.outfitMesh.material = enabled ? this.outfitMatLambert : this.outfitMatPbr;
    this.headLegsMesh.material = enabled ? this.headLegsMatLambert : this.headLegsMatPbr;
  }

  public updateEntries(entries: readonly CrowdProxyEntry[]): void {
    const count = Math.min(entries.length, this.maxInstances);
    this.activeCount = count;
    for (let i = 0; i < count; i++) {
      const e = entries[i];
      const sc = e.scale ?? 1;
      this.dummy.position.set(e.x, e.y ?? 0, e.z);
      this.dummy.rotation.set(0, e.heading, 0);
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.updateMatrix();
      this.outfitMesh.setMatrixAt(i, this.dummy.matrix);
      this.headLegsMesh.setMatrixAt(i, this.dummy.matrix);

      this.color.set(e.shirtHex as THREE.ColorRepresentation);
      this.outfitMesh.setColorAt(i, this.color);
      this.color.set((e.skinHex ?? '#3a2c24') as THREE.ColorRepresentation);
      this.headLegsMesh.setColorAt(i, this.color);
    }
    this.outfitMesh.count = count;
    this.headLegsMesh.count = count;
    this.outfitMesh.instanceMatrix.needsUpdate = true;
    this.headLegsMesh.instanceMatrix.needsUpdate = true;
    if (this.outfitMesh.instanceColor) this.outfitMesh.instanceColor.needsUpdate = true;
    if (this.headLegsMesh.instanceColor) this.headLegsMesh.instanceColor.needsUpdate = true;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public dispose(): void {
    this.outfitMesh.geometry.dispose();
    this.headLegsMesh.geometry.dispose();
    this.outfitMatPbr.dispose();
    this.headLegsMatPbr.dispose();
    this.outfitMatLambert.dispose();
    this.headLegsMatLambert.dispose();
  }
}

export type StreetCrowdRole =
  | 'sidewalk_walker'
  | 'bus_stop_commuter'
  | 'market_trader'
  | 'zebra_crosser';

export interface StreetCrowdActor {
  id: string;
  role: StreetCrowdRole;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  heading: number;
  progress: number;
  dir: 1 | -1;
  speedMps: number;
  walkPhase: number;
  shirtHex: string;
  skinHex: string;
  gender: 'male' | 'female';
  lodTier: CharacterLodTier;
  /** True while actively walking inside a mapped zebra crossing corridor. */
  isCrossingRoad: boolean;
}

const CROWD_SHIRTS = [
  '#eab308', '#dc2626', '#15803d', '#1d4ed8', '#c2410c',
  '#f8fafc', '#0e7490', '#7c2d12', '#6d28d9', '#374151',
];
const CROWD_SKINS = ['#5a3520', '#6f4328', '#4c2c1a', '#7a4d32', '#3d2416'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildEdgeClearanceTest(segments: readonly RealRoadLaneSegment[]) {
  const recs: Array<{ ax: number; az: number; bx: number; bz: number; hw: number }> = [];
  for (const seg of segments) {
    if (seg.isUnderpass || seg.elevationY > 1.5) continue;
    const hw = seg.widthM * 0.5;
    for (let i = 0; i < seg.points.length - 1; i++) {
      recs.push({
        ax: seg.points[i][0],
        az: seg.points[i][1],
        bx: seg.points[i + 1][0],
        bz: seg.points[i + 1][1],
        hw,
      });
    }
  }
  return (x: number, z: number, minEdgeClearanceM: number): boolean => {
    for (let i = 0; i < recs.length; i++) {
      const s = recs[i];
      const vx = s.bx - s.ax;
      const vz = s.bz - s.az;
      const l2 = vx * vx + vz * vz;
      const t = l2 < 1e-4 ? 0 : Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / l2));
      const d = Math.hypot(x - (s.ax + vx * t), z - (s.az + vz * t));
      if (d < s.hw + minEdgeClearanceM) return false;
    }
    return true;
  };
}

/**
 * Deterministic spatial Lagos street crowd generator strictly grounded off drivable tarmac:
 * - Sidewalk pedestrians patrolling mapped sidewalks (`>= halfW + 1.1m` clear of ALL roads)
 * - Market traders & roadside vendors outside Oshodi market stalls & terminals
 * - Bus-stop commuters waiting along mapped Oshodi shelters & stops
 * - Zebra-crossing walkers positioned safely at mapped crossing kerb approaches
 */
export function generateLagosStreetCrowd(
  data: RealLaneNetworkData,
  options?: { maxRadiusM?: number; maxActors?: number },
): StreetCrowdActor[] {
  const maxRadiusM = options?.maxRadiusM ?? 420;
  const maxActors = options?.maxActors ?? 140;
  const rand = mulberry32(80802026);
  const actors: StreetCrowdActor[] = [];
  const segments = data.segments.filter((s) => s.points.length >= 2 && !s.isUnderpass && s.elevationY < 1.0);
  const isClear = buildEdgeClearanceTest(segments);

  const pushActor = (spec: Omit<StreetCrowdActor, 'id' | 'lodTier' | 'walkPhase' | 'shirtHex' | 'skinHex' | 'gender'>) => {
    if (actors.length >= maxActors) return;
    const idx = actors.length;
    actors.push({
      ...spec,
      id: `crowd_${spec.role}_${idx}`,
      shirtHex: CROWD_SHIRTS[Math.floor(rand() * CROWD_SHIRTS.length)],
      skinHex: CROWD_SKINS[Math.floor(rand() * CROWD_SKINS.length)],
      gender: idx % 2 === 0 ? 'female' : 'male',
      walkPhase: rand() * Math.PI * 2,
      lodTier: 'culled',
    });
  };

  // 1. Market traders & vendors around Oshodi market & Terminal 1–3 plazas (strictly off road!)
  const marketAnchors = [
    { x: -16, z: 62 }, { x: -16, z: 72 }, { x: 16, z: 82 }, { x: 16, z: 92 },
    { x: -16, z: 132 }, { x: 16, z: 142 }, { x: -24, z: 204 }, { x: -30, z: 206 },
    { x: -58, z: 108 }, { x: -64, z: 106 }, { x: 132, z: 18 }, { x: 142, z: 19 },
    { x: -13, z: 165 }, { x: 13, z: 160 }, { x: 13, z: 175 }, { x: -13, z: 180 },
    { x: -12, z: 118 }, { x: 12, z: 118 },
  ];
  for (const m of marketAnchors) {
    for (let k = 0; k < 2; k++) {
      const x = m.x + (k === 0 ? 0 : (rand() - 0.5) * 4.5);
      const z = m.z + (k === 0 ? 0 : (rand() - 0.5) * 4.5);
      if (Math.hypot(x, z) > maxRadiusM || !isClear(x, z, 1.05)) continue;
      pushActor({
        role: k === 0 ? 'market_trader' : 'bus_stop_commuter',
        x, z, homeX: x, homeZ: z, ax: x, az: z, bx: x, bz: z,
        heading: Math.atan2(-x, 0) + (rand() - 0.5) * 0.6,
        progress: 0, dir: 1, speedMps: 0, isCrossingRoad: false,
      });
    }
  }

  // 2. Zebra-crossing pedestrians waiting at mapped crossing kerb approaches (perpendicular to actual road)
  const crossings: RealPedestrianCrossing[] = data.crossings ?? [];
  for (let i = 0; i < crossings.length && actors.length < Math.min(maxActors, 56); i += 2) {
    const c = crossings[i];
    if (Math.hypot(c.x, c.z) > maxRadiusM) continue;
    // Find nearest road segment to derive true kerb-to-kerb crossing axis
    let bestD = Infinity;
    let bestSeg: RealRoadLaneSegment | null = null;
    let bestRx = 1;
    let bestRz = 0;
    for (let si = 0; si < segments.length; si++) {
      const seg = segments[si];
      for (let pi = 0; pi < seg.points.length - 1; pi++) {
        const [sx0, sz0] = seg.points[pi];
        const [sx1, sz1] = seg.points[pi + 1];
        const vx = sx1 - sx0;
        const vz = sz1 - sz0;
        const l2 = vx * vx + vz * vz;
        if (l2 < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((c.x - sx0) * vx + (c.z - sz0) * vz) / l2));
        const d = Math.hypot(c.x - (sx0 + vx * t), c.z - (sz0 + vz * t));
        if (d < bestD) {
          bestD = d;
          bestSeg = seg;
          const l = Math.sqrt(l2);
          bestRx = -vz / l;
          bestRz = vx / l;
        }
      }
    }
    if (!bestSeg || bestD > 20) continue;
    const hw = Math.max(4.5, bestSeg.widthM * 0.5);
    const offset = hw + 1.5;
    const ax = c.x - bestRx * offset;
    const az = c.z - bestRz * offset;
    const bx = c.x + bestRx * offset;
    const bz = c.z + bestRz * offset;
    if (!isClear(ax, az, 0.9) || !isClear(bx, bz, 0.9)) continue;
    pushActor({
      role: 'zebra_crosser',
      x: ax, z: az, homeX: ax, homeZ: az, ax, az, bx, bz,
      heading: Math.atan2(bx - ax, bz - az),
      progress: 0,
      dir: 1,
      speedMps: 1.15,
      isCrossingRoad: false,
    });
  }

  // 3. Sidewalk walkers patrolling along mapped urban & arterial segments
  for (const seg of segments) {
    if (actors.length >= maxActors) break;
    const hw = seg.widthM * 0.5;
    const sidewalkOff = hw + 1.45 + Math.min(1.1, (seg.sidewalkWidthM ?? 1.8) * 0.35);
    for (let i = 0; i < seg.points.length - 1; i++) {
      if (actors.length >= maxActors) break;
      const [ax0, az0] = seg.points[i];
      const [bx0, bz0] = seg.points[i + 1];
      const len = Math.hypot(bx0 - ax0, bz0 - az0);
      if (len < 16) continue;
      const midX = (ax0 + bx0) * 0.5;
      const midZ = (az0 + bz0) * 0.5;
      if (Math.hypot(midX, midZ) > maxRadiusM) continue;
      const tx = (bx0 - ax0) / len;
      const tz = (bz0 - az0) / len;
      const rx = -tz;
      const rz = tx;
      const side: -1 | 1 = rand() > 0.5 ? 1 : -1;
      const padStart = Math.min(6, len * 0.2);
      const ax = ax0 + tx * padStart + rx * side * sidewalkOff;
      const az = az0 + tz * padStart + rz * side * sidewalkOff;
      const bx = bx0 - tx * padStart + rx * side * sidewalkOff;
      const bz = bz0 - tz * padStart + rz * side * sidewalkOff;
      if (!isClear(ax, az, 1.05) || !isClear(bx, bz, 1.05)) continue;
      const p = rand();
      const wx = ax + (bx - ax) * p;
      const wz = az + (bz - az) * p;
      if (!isClear(wx, wz, 1.05)) continue;
      const dir: 1 | -1 = rand() > 0.5 ? 1 : -1;
      pushActor({
        role: 'sidewalk_walker',
        x: wx, z: wz, homeX: wx, homeZ: wz, ax, az, bx, bz,
        heading: Math.atan2((bx - ax) * dir, (bz - az) * dir),
        progress: p,
        dir,
        speedMps: 1.05 + rand() * 0.55,
        isCrossingRoad: false,
      });
    }
  }

  return actors;
}

/**
 * Reusable pool of lightweight articulated procedural rigs (`0` SkinnedMeshes!) assigned
 * dynamically to the closest `medium_rig` street crowd actors so Lagos streets feel alive
 * even on `Ultra-Low` with zero skeletal skinning overhead.
 */
export class ArticulatedMediumRigPool {
  public readonly group: THREE.Group;
  private readonly rigs: ArticulatedHumanRig[] = [];
  private activeCount = 0;

  constructor(maxRigs = 14) {
    this.group = new THREE.Group();
    this.group.name = 'LagosMediumArticulatedCrowdPool';
    for (let i = 0; i < maxRigs; i++) {
      const rig = createArticulatedHuman({
        gender: i % 2 === 0 ? 'female' : 'male',
        skinTone: CROWD_SKINS[i % CROWD_SKINS.length],
        shirtColor: CROWD_SHIRTS[i % CROWD_SHIRTS.length],
        trouserColor: i % 2 === 0 ? '#1f2937' : '#3b2f2f',
        hairstyle: i % 2 === 0 ? (i % 4 === 0 ? 'headwrap' : 'braids') : 'low_cut',
      });
      rig.root.visible = false;
      this.group.add(rig.root);
      this.rigs.push(rig);
    }
  }

  public sync(
    actors: readonly StreetCrowdActor[],
    stepAnim: boolean,
  ): void {
    const count = Math.min(actors.length, this.rigs.length);
    this.activeCount = count;
    for (let i = 0; i < this.rigs.length; i++) {
      const rig = this.rigs[i];
      if (i >= count) {
        rig.root.visible = false;
        continue;
      }
      const a = actors[i];
      rig.root.visible = true;
      rig.root.position.set(a.x, 0, a.z);
      rig.root.rotation.y = a.heading;
      if (stepAnim) {
        const animState =
          a.speedMps > 0.1 || a.isCrossingRoad
            ? 'walking'
            : a.role === 'bus_stop_commuter'
              ? 'hailing'
              : 'standing_idle';
        updateHumanAnimation(rig, animState, a.walkPhase);
      }
    }
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public dispose(): void {
    this.rigs.forEach((r) => r.dispose());
  }
}
