/**
 * TRC Danfo — Distance-Based Character LOD & GPU Instanced Crowd Proxy System
 *
 * Eliminates the 176+ active SkinnedMesh bottleneck on integrated GPUs & mobile browsers
 * without emptying Lagos streets or breaking pedestrian collision / boarding / hailing:
 * - Near (`near_skinned`): Full rigged Nigerian PBR character with full animation & interaction
 * - Medium (`medium_rig`): Lightweight procedural articulated human rig (0 SkinnedMeshes, throttled anim)
 * - Far (`far_proxy`): Single-batch GPU InstancedMesh low-poly human silhouettes (2 draw calls total for
 *   up to 160 pedestrians/traders/mechanics/officials, grounded at y = 0, shirt & skin tinted per actor)
 * - Hysteresis band (`±hysteresisM`) prevents popping and guarantees strictly ONE visual per actor.
 */

import * as THREE from 'three';
import type { GraphicsQuality } from '../../types';

export type CharacterLodTier = 'near_skinned' | 'medium_rig' | 'far_proxy' | 'culled';

export interface CharacterLodConfig {
  /** Max distance for full SkinnedMesh skeletal rig (0 disables roadside/distant SkinnedMeshes). */
  nearFullM: number;
  /** Max distance for lightweight procedural articulated rig (0 SkinnedMeshes). */
  mediumRigM: number;
  /** Max distance for GPU-instanced low-poly crowd silhouette proxy. */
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
    mediumRigM: 16,
    farProxyM: 82,
    hysteresisM: 2.5,
    maxActiveSkinnedActors: 0,
    allowCabinSkinned: false,
    mediumAnimStride: 3,
    proxyRefreshSec: 0.25,
  },
  low: {
    nearFullM: 15,
    mediumRigM: 32,
    farProxyM: 96,
    hysteresisM: 2.5,
    maxActiveSkinnedActors: 2,
    allowCabinSkinned: true,
    mediumAnimStride: 2,
    proxyRefreshSec: 0.2,
  },
  medium: {
    nearFullM: 24,
    mediumRigM: 44,
    farProxyM: 118,
    hysteresisM: 3.0,
    maxActiveSkinnedActors: 4,
    allowCabinSkinned: true,
    mediumAnimStride: 2,
    proxyRefreshSec: 0.16,
  },
  high: {
    nearFullM: 34,
    mediumRigM: 60,
    farProxyM: 145,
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
  private readonly maxInstances: number;
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private activeCount = 0;

  constructor(maxInstances = 160) {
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
    const outfitMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.02,
    });

    // Head + trousers/shoes grounded strictly at y = 0.0 (total height ~1.72m)
    const head = new THREE.BoxGeometry(0.22, 0.26, 0.22);
    head.translate(0, 1.56, 0);
    const legL = new THREE.BoxGeometry(0.15, 0.84, 0.16);
    legL.translate(-0.11, 0.42, 0);
    const legR = new THREE.BoxGeometry(0.15, 0.84, 0.16);
    legR.translate(0.11, 0.42, 0);
    const headLegsGeo = mergeStaticGeometries([head, legL, legR]);
    const headLegsMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
    });

    this.outfitMesh = new THREE.InstancedMesh(outfitGeo, outfitMat, maxInstances);
    this.outfitMesh.name = 'CrowdProxy_Outfits';
    this.outfitMesh.castShadow = false;
    this.outfitMesh.receiveShadow = false;
    this.outfitMesh.frustumCulled = false;
    this.outfitMesh.count = 0;

    this.headLegsMesh = new THREE.InstancedMesh(headLegsGeo, headLegsMat, maxInstances);
    this.headLegsMesh.name = 'CrowdProxy_Silhouettes';
    this.headLegsMesh.castShadow = false;
    this.headLegsMesh.receiveShadow = false;
    this.headLegsMesh.frustumCulled = false;
    this.headLegsMesh.count = 0;

    this.group.add(this.outfitMesh, this.headLegsMesh);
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
    (this.outfitMesh.material as THREE.Material).dispose();
    this.headLegsMesh.geometry.dispose();
    (this.headLegsMesh.material as THREE.Material).dispose();
  }
}
