/**
 * TRC Danfo — Geometry-Matched Real Lagos Road Network Mesh Builder
 *
 * Generates continuous, full-width Lagos road surfaces and physical road structure
 * directly from the exact V9 EPSG:32631 lane network (`oshodi_v9_lanes.json`) used
 * by vehicle navigation, physics, and collision systems:
 * - Full-width expressway, urban arterial, residential/patched, and service roads
 * - Raised kerbs (Lagos black-and-white painted & weathered concrete)
 * - Open concrete drainage gutters & precast culvert cover slabs
 * - Raised concrete sidewalks & compacted reddish-brown laterite verges
 * - Central concrete medians & barriers (with openings at junctions)
 * - Seamless 69-junction asphalt aprons, white stop lines & 69 zebra crossings
 * - Oshodi Terminal 1–3 loading bays & bus-stop road markings
 * - Elevated flyover concrete decks, parapets, bridge piers & smooth approach ramps
 * - Surface repair patches, potholes & rainy-season reflective gutter puddles
 *
 * All geometry is merged per material into ~17 static draw calls for smooth desktop & mobile FPS.
 */

import * as THREE from 'three';
import type { GraphicsQuality } from '../../types';
import type {
  RealLaneNetworkData,
  RealRoadLaneSegment,
} from './laneNetwork';
import type { LagosRoadMaterialSet } from './lagosRoadMaterials';

export type RoadSurfaceTier = 'expressway' | 'urban' | 'residential';

export const ROAD_SPATIAL_CELL_SIZE_M = 200;

export const ROAD_VISIBILITY_RADIUS_M: Record<GraphicsQuality, number> = {
  ultra_low: 320,
  low: 420,
  medium: 600,
  high: 960,
};

export interface RoadNetworkGeometryAudit {
  segmentCount: number;
  expresswaySegments: number;
  urbanSegments: number;
  residentialSegments: number;
  junctionApronCount: number;
  zebraCrossingCount: number;
  flyoverSegmentCount: number;
  rampSegmentCount: number;
  medianSegmentCount: number;
  potholeAndPatchCount: number;
  drawCallCount: number;
  totalTriangles: number;
  totalRoadSurfaceAreaM2: number;
  boundsMinX: number;
  boundsMaxX: number;
  boundsMinZ: number;
  boundsMaxZ: number;
  spatialCellSizeM: number;
  spatialCellCount: number;
  visibleCellCount: number;
  visibleTriangles: number;
  visibleDrawCalls: number;
}

export interface LagosRoadNetworkRuntime {
  group: THREE.Group;
  puddlesMesh: THREE.Mesh | null;
  puddleMeshes: THREE.Mesh[];
  audit: RoadNetworkGeometryAudit;
  updateVisibility: (params: {
    playerX: number;
    playerZ: number;
    camera: THREE.Camera;
    quality: GraphicsQuality;
  }) => void;
  updateWeather: (isRaining: boolean, isHeavyRain: boolean) => void;
  dispose: () => void;
}

export function classifyRoadSurfaceTier(seg: RealRoadLaneSegment): RoadSurfaceTier {
  if (
    seg.roadClass === 'motorway' ||
    seg.roadClass === 'trunk' ||
    seg.roadClass === 'motorway_link' ||
    seg.roadClass === 'trunk_link'
  ) {
    return 'expressway';
  }
  if (
    seg.roadClass === 'primary' ||
    seg.roadClass === 'primary_link' ||
    seg.roadClass === 'secondary' ||
    seg.roadClass === 'secondary_link' ||
    seg.roadClass === 'tertiary'
  ) {
    return 'urban';
  }
  return 'residential';
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lightweight BufferGeometry accumulator merging many quads/prisms into 1 draw call. */
class GeometryAccumulator {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];
  private vCount = 0;

  public addQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    desiredNormal: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
  ): void {
    // Check winding against desiredNormal so every face strictly faces outward/upward
    const e1x = p1[0] - p0[0];
    const e1y = p1[1] - p0[1];
    const e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0];
    const e2y = p2[1] - p0[1];
    const e2z = p2[2] - p0[2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const dot = cx * desiredNormal[0] + cy * desiredNormal[1] + cz * desiredNormal[2];

    const base = this.vCount;
    const pts = [p0, p1, p2, p3];
    const tex = [uv0, uv1, uv2, uv3];
    for (let i = 0; i < 4; i++) {
      this.positions.push(pts[i][0], pts[i][1], pts[i][2]);
      this.normals.push(desiredNormal[0], desiredNormal[1], desiredNormal[2]);
      this.uvs.push(tex[i][0], tex[i][1]);
    }
    this.vCount += 4;

    if (dot >= 0) {
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      this.indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  public addPolygonFan(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    sides: number,
    uvScale: number,
  ): void {
    const base = this.vCount;
    this.positions.push(cx, cy, cz);
    this.normals.push(0, 1, 0);
    this.uvs.push(cx * uvScale, cz * uvScale);
    this.vCount += 1;

    for (let i = 0; i < sides; i++) {
      // Negative angle sweep gives CCW upward (+Y) normal in XZ plane
      const a = -(i / sides) * Math.PI * 2;
      const vx = cx + Math.cos(a) * radius;
      const vz = cz + Math.sin(a) * radius;
      this.positions.push(vx, cy, vz);
      this.normals.push(0, 1, 0);
      this.uvs.push(vx * uvScale, vz * uvScale);
      this.vCount += 1;
    }

    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      this.indices.push(base, base + 1 + i, base + 1 + next);
    }
  }

  /** Extrudes a 3D rectangular bar between (ax, az) and (bx, bz) with top, left, right, and end caps. */
  public addOrientedBoxAlongSegment(params: {
    ax: number;
    ay: number;
    az: number;
    bx: number;
    by: number;
    bz: number;
    rx: number;
    rz: number;
    offsetInner: number;
    offsetOuter: number;
    bottomOffsetY: number;
    topOffsetY: number;
    uvU0?: number;
    uvU1?: number;
    uvScaleV?: number;
    includeBottom?: boolean;
  }): void {
    const {
      ax,
      ay,
      az,
      bx,
      by,
      bz,
      rx,
      rz,
      offsetInner,
      offsetOuter,
      bottomOffsetY,
      topOffsetY,
      uvU0 = 0,
      uvU1 = 1,
      uvScaleV = 0.25,
      includeBottom = false,
    } = params;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    const vLen = len * uvScaleV;
    const tx = (bx - ax) / len;
    const tz = (bz - az) / len;

    const aInBot: [number, number, number] = [ax + rx * offsetInner, ay + bottomOffsetY, az + rz * offsetInner];
    const aOutBot: [number, number, number] = [ax + rx * offsetOuter, ay + bottomOffsetY, az + rz * offsetOuter];
    const bOutBot: [number, number, number] = [bx + rx * offsetOuter, by + bottomOffsetY, bz + rz * offsetOuter];
    const bInBot: [number, number, number] = [bx + rx * offsetInner, by + bottomOffsetY, bz + rz * offsetInner];

    const aInTop: [number, number, number] = [ax + rx * offsetInner, ay + topOffsetY, az + rz * offsetInner];
    const aOutTop: [number, number, number] = [ax + rx * offsetOuter, ay + topOffsetY, az + rz * offsetOuter];
    const bOutTop: [number, number, number] = [bx + rx * offsetOuter, by + topOffsetY, bz + rz * offsetOuter];
    const bInTop: [number, number, number] = [bx + rx * offsetInner, by + topOffsetY, bz + rz * offsetInner];

    const sign = offsetOuter >= offsetInner ? 1 : -1;
    // Top face
    this.addQuad(aInTop, aOutTop, bOutTop, bInTop, [0, 1, 0], [uvU0, 0], [uvU1, 0], [uvU1, vLen], [uvU0, vLen]);
    // Inner vertical face (facing road)
    this.addQuad(aInBot, aInTop, bInTop, bInBot, [-rx * sign, 0, -rz * sign], [0, 0], [0, 1], [vLen, 1], [vLen, 0]);
    // Outer vertical face
    this.addQuad(aOutBot, bOutBot, bOutTop, aOutTop, [rx * sign, 0, rz * sign], [0, 0], [vLen, 0], [vLen, 1], [0, 1]);
    // End caps
    this.addQuad(aInBot, aOutBot, aOutTop, aInTop, [-tx, 0, -tz], [0, 0], [1, 0], [1, 1], [0, 1]);
    this.addQuad(bInBot, bInTop, bOutTop, bOutBot, [tx, 0, tz], [0, 0], [0, 1], [1, 1], [1, 0]);

    if (includeBottom) {
      this.addQuad(aInBot, bInBot, bOutBot, aOutBot, [0, -1, 0], [uvU0, 0], [uvU0, vLen], [uvU1, vLen], [uvU1, 0]);
    }
  }

  /** Adds a vertical rectangular pier column from yBottom to yTop centered at (cx, cz). */
  public addColumn(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    yBottom: number,
    yTop: number,
  ): void {
    const x0 = cx - halfW;
    const x1 = cx + halfW;
    const z0 = cz - halfD;
    const z1 = cz + halfD;
    const hUv = (yTop - yBottom) * 0.25;
    this.addQuad([x0, yBottom, z1], [x1, yBottom, z1], [x1, yTop, z1], [x0, yTop, z1], [0, 0, 1], [0, 0], [1, 0], [1, hUv], [0, hUv]);
    this.addQuad([x1, yBottom, z0], [x0, yBottom, z0], [x0, yTop, z0], [x1, yTop, z0], [0, 0, -1], [0, 0], [1, 0], [1, hUv], [0, hUv]);
    this.addQuad([x1, yBottom, z1], [x1, yBottom, z0], [x1, yTop, z0], [x1, yTop, z1], [1, 0, 0], [0, 0], [1, 0], [1, hUv], [0, hUv]);
    this.addQuad([x0, yBottom, z0], [x0, yBottom, z1], [x0, yTop, z1], [x0, yTop, z0], [-1, 0, 0], [0, 0], [1, 0], [1, hUv], [0, hUv]);
  }

  public get triangleCount(): number {
    return this.indices.length / 3;
  }

  public build(): THREE.BufferGeometry | null {
    if (this.indices.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setIndex(this.indices);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

/**
 * Spatial cell router that partitions geometry primitives into ~200m × 200m cells
 * while preserving exact vertex positions (seamless cell boundaries, zero cracks).
 */
class SpatialGeometryAccumulator {
  private readonly cells = new Map<string, GeometryAccumulator>();
  private readonly cellSizeM: number;

  constructor(cellSizeM = ROAD_SPATIAL_CELL_SIZE_M) {
    this.cellSizeM = cellSizeM;
  }

  private getCell(cx: number, cz: number): GeometryAccumulator {
    const gx = Math.floor(cx / this.cellSizeM);
    const gz = Math.floor(cz / this.cellSizeM);
    const key = `${gx}_${gz}`;
    let acc = this.cells.get(key);
    if (!acc) {
      acc = new GeometryAccumulator();
      this.cells.set(key, acc);
    }
    return acc;
  }

  public addQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    desiredNormal: [number, number, number],
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
  ): void {
    const cx = (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25;
    const cz = (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25;
    this.getCell(cx, cz).addQuad(p0, p1, p2, p3, desiredNormal, uv0, uv1, uv2, uv3);
  }

  public addPolygonFan(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    sides: number,
    uvScale: number,
  ): void {
    this.getCell(cx, cz).addPolygonFan(cx, cy, cz, radius, sides, uvScale);
  }

  public addOrientedBoxAlongSegment(params: Parameters<GeometryAccumulator['addOrientedBoxAlongSegment']>[0]): void {
    const midOff = (params.offsetInner + params.offsetOuter) * 0.5;
    const cx = (params.ax + params.bx) * 0.5 + params.rx * midOff;
    const cz = (params.az + params.bz) * 0.5 + params.rz * midOff;
    this.getCell(cx, cz).addOrientedBoxAlongSegment(params);
  }

  public addColumn(
    cx: number,
    cz: number,
    halfW: number,
    halfD: number,
    yBottom: number,
    yTop: number,
  ): void {
    this.getCell(cx, cz).addColumn(cx, cz, halfW, halfD, yBottom, yTop);
  }

  public entries(): IterableIterator<[string, GeometryAccumulator]> {
    return this.cells.entries();
  }
}

interface SampledPolylinePoint {
  x: number;
  y: number;
  z: number;
  cumDist: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  miterX: number;
  miterZ: number;
}

/** Collects all node IDs belonging to elevated flyover segments so connected approaches ramp cleanly. */
function collectFlyoverNodeElevations(
  segments: readonly RealRoadLaneSegment[],
): Map<string, number> {
  const elevatedNodes = new Map<string, number>();
  for (const s of segments) {
    if ((s.isFlyover || s.elevationY > 0.5) && s.elevationY > 0.5) {
      if (s.fromNode) elevatedNodes.set(s.fromNode, Math.max(elevatedNodes.get(s.fromNode) ?? 0, s.elevationY));
      if (s.toNode) elevatedNodes.set(s.toNode, Math.max(elevatedNodes.get(s.toNode) ?? 0, s.elevationY));
    }
  }
  return elevatedNodes;
}

/**
 * Resamples a road polyline with smooth flyover/ramp elevations so ground approaches
 * connecting to elevated flyover viaducts (e.g. Apapa-Oworonshoki Expressway y = 6.2 m)
 * transition smoothly along a cosine ramp profile rather than vertical cliffs.
 */
export function buildSampledSegmentPoints(
  seg: RealRoadLaneSegment,
  elevatedNodes: Map<string, number>,
): { points: SampledPolylinePoint[]; isRamp: boolean; isElevated: boolean } {
  const rawPts = seg.points;
  const baseElev = seg.elevationY || 0;
  const startElev = seg.fromNode ? (elevatedNodes.get(seg.fromNode) ?? baseElev) : baseElev;
  const endElev = seg.toNode ? (elevatedNodes.get(seg.toNode) ?? baseElev) : baseElev;
  const isRamp = baseElev < 0.5 && (startElev > 0.5 || endElev > 0.5);
  const isElevated = baseElev > 0.5;

  // Subdivide ramps into <= 10m slices and straightaways into <= 28m slices so
  // every strip cleanly belongs to a single 200m spatial cell with seamless edges.
  const dense: [number, number, number][] = []; // [x, z, cumDist]
  let totalLen = 0;
  for (let i = 0; i < rawPts.length - 1; i++) {
    const [ax, az] = rawPts[i];
    const [bx, bz] = rawPts[i + 1];
    const d = Math.hypot(bx - ax, bz - az);
    if (d < 0.05) continue;
    const slices = isRamp ? Math.max(2, Math.ceil(d / 10)) : Math.max(1, Math.ceil(d / 28));
    for (let s = 0; s < slices; s++) {
      const f = s / slices;
      dense.push([ax + (bx - ax) * f, az + (bz - az) * f, totalLen + d * f]);
    }
    totalLen += d;
  }
  const last = rawPts[rawPts.length - 1];
  dense.push([last[0], last[1], totalLen]);

  const rampRunM = Math.min(totalLen, 85);
  const sampleY = (cumDist: number): number => {
    if (isElevated) return baseElev;
    if (!isRamp) return 0;
    let y = 0;
    if (startElev > 0.5 && cumDist < rampRunM) {
      const u = 1 - cumDist / Math.max(1, rampRunM);
      y = Math.max(y, startElev * 0.5 * (1 - Math.cos(u * Math.PI)));
    }
    const distFromEnd = totalLen - cumDist;
    if (endElev > 0.5 && distFromEnd < rampRunM) {
      const u = 1 - distFromEnd / Math.max(1, rampRunM);
      y = Math.max(y, endElev * 0.5 * (1 - Math.cos(u * Math.PI)));
    }
    return y;
  };

  // Compute segment tangents & clamped miter normals for seamless bends
  const tangents: [number, number][] = [];
  for (let i = 0; i < dense.length - 1; i++) {
    const dx = dense[i + 1][0] - dense[i][0];
    const dz = dense[i + 1][1] - dense[i][1];
    const len = Math.max(1e-4, Math.hypot(dx, dz));
    tangents.push([dx / len, dz / len]);
  }
  if (tangents.length === 0) tangents.push([0, 1]);

  const sampled: SampledPolylinePoint[] = dense.map(([x, z, cumDist], i) => {
    const tPrev = tangents[Math.max(0, i - 1)];
    const tNext = tangents[Math.min(tangents.length - 1, i)];
    const rPrevX = -tPrev[1];
    const rPrevZ = tPrev[0];
    const rNextX = -tNext[1];
    const rNextZ = tNext[0];

    let mx = rPrevX + rNextX;
    let mz = rPrevZ + rNextZ;
    const mLen = Math.hypot(mx, mz);
    if (mLen < 1e-4) {
      mx = rNextX;
      mz = rNextZ;
    } else {
      mx /= mLen;
      mz /= mLen;
      const denom = Math.max(0.55, mx * rNextX + mz * rNextZ);
      const scale = Math.min(1.55, 1 / denom);
      mx *= scale;
      mz *= scale;
    }

    const tx = i < tangents.length ? tNext[0] : tPrev[0];
    const tz = i < tangents.length ? tNext[1] : tPrev[1];
    return {
      x,
      y: sampleY(cumDist),
      z,
      cumDist,
      tx,
      tz,
      rx: -tz,
      rz: tx,
      miterX: mx,
      miterZ: mz,
    };
  });

  return { points: sampled, isRamp, isElevated };
}

/**
 * Evaluates the exact mapped road surface elevation (including flyovers & ramps)
 * at world coordinate (x, z) so visual road geometry and gameplay vehicle elevation agree.
 */
export function getMappedRoadElevationAt(
  x: number,
  z: number,
  segments: readonly RealRoadLaneSegment[],
  preferElevated = false,
): number {
  const elevatedNodes = collectFlyoverNodeElevations(segments);
  let bestY = 0;
  let bestDistSq = Infinity;

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    if (seg.points.length < 2 || seg.isUnderpass) continue;
    const { points, isElevated, isRamp } = buildSampledSegmentPoints(seg, elevatedNodes);
    if (!preferElevated && isElevated) continue;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const l2 = vx * vx + vz * vz;
      if (l2 < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / l2));
      const cx = a.x + vx * t;
      const cz = a.z + vz * t;
      const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      const halfW = seg.widthM * 0.5 + 0.5;
      if (dSq <= halfW * halfW && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestY = isElevated || isRamp ? a.y + (b.y - a.y) * t : 0;
      }
    }
  }
  return bestY;
}

/** Helper to extrude a continuous flat or sloped strip along sampled points between lateral offsets [off0, off1]. */
function addContinuousStrip(
  acc: SpatialGeometryAccumulator,
  pts: readonly SampledPolylinePoint[],
  off0: number,
  off1: number,
  yOff0: number,
  yOff1: number,
  uvScaleU: number,
  uvScaleV: number,
): void {
  const u0 = off0 * uvScaleU;
  const u1 = off1 * uvScaleU;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const v0 = a.cumDist * uvScaleV;
    const v1 = b.cumDist * uvScaleV;
    acc.addQuad(
      [a.x + a.miterX * off0, a.y + yOff0, a.z + a.miterZ * off0],
      [a.x + a.miterX * off1, a.y + yOff1, a.z + a.miterZ * off1],
      [b.x + b.miterX * off1, b.y + yOff1, b.z + b.miterZ * off1],
      [b.x + b.miterX * off0, b.y + yOff0, b.z + b.miterZ * off0],
      [0, 1, 0],
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    );
  }
}

/** Adds dashed road markings along a sampled polyline at a given lateral offset. */
function addDashedLine(
  acc: SpatialGeometryAccumulator,
  pts: readonly SampledPolylinePoint[],
  lateralOffset: number,
  lineHalfWidth: number,
  yLift: number,
  dashLenM: number,
  gapLenM: number,
  trimEndsM = 4,
): void {
  const totalLen = pts[pts.length - 1]?.cumDist ?? 0;
  if (totalLen <= trimEndsM * 2 + 1) return;
  const cycle = dashLenM + gapLenM;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const subLen = b.cumDist - a.cumDist;
    if (subLen < 0.2) continue;

    let d = Math.max(a.cumDist, trimEndsM);
    const dEnd = Math.min(b.cumDist, totalLen - trimEndsM);
    while (d < dEnd) {
      const inCycle = d % cycle;
      if (inCycle >= dashLenM) {
        d += cycle - inCycle;
        continue;
      }
      const segEnd = Math.min(dEnd, d + (dashLenM - inCycle));
      if (segEnd - d > 0.35) {
        const f0 = (d - a.cumDist) / subLen;
        const f1 = (segEnd - a.cumDist) / subLen;
        const x0 = a.x + (b.x - a.x) * f0;
        const y0 = a.y + (b.y - a.y) * f0 + yLift;
        const z0 = a.z + (b.z - a.z) * f0;
        const x1 = a.x + (b.x - a.x) * f1;
        const y1 = a.y + (b.y - a.y) * f1 + yLift;
        const z1 = a.z + (b.z - a.z) * f1;
        const oL = lateralOffset - lineHalfWidth;
        const oR = lateralOffset + lineHalfWidth;
        acc.addQuad(
          [x0 + a.rx * oL, y0, z0 + a.rz * oL],
          [x0 + a.rx * oR, y0, z0 + a.rz * oR],
          [x1 + a.rx * oR, y1, z1 + a.rz * oR],
          [x1 + a.rx * oL, y1, z1 + a.rz * oL],
          [0, 1, 0],
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        );
      }
      d = segEnd + gapLenM;
    }
  }
}

/**
 * Builds the complete merged Lagos road network from `oshodi_v9_lanes.json`.
 */
export function buildLagosRoadNetworkMeshes(
  data: RealLaneNetworkData,
  mats: LagosRoadMaterialSet,
  options?: { cellSizeM?: number },
): LagosRoadNetworkRuntime {
  const group = new THREE.Group();
  group.name = 'LagosRealTarmacRoadNetwork';
  const cellSizeM = options?.cellSizeM ?? ROAD_SPATIAL_CELL_SIZE_M;

  const accExpressway = new SpatialGeometryAccumulator(cellSizeM);
  const accUrban = new SpatialGeometryAccumulator(cellSizeM);
  const accResidential = new SpatialGeometryAccumulator(cellSizeM);
  const accJunction = new SpatialGeometryAccumulator(cellSizeM);
  const accKerbPainted = new SpatialGeometryAccumulator(cellSizeM);
  const accKerbConcrete = new SpatialGeometryAccumulator(cellSizeM);
  const accDrainage = new SpatialGeometryAccumulator(cellSizeM);
  const accDrainCover = new SpatialGeometryAccumulator(cellSizeM);
  const accSidewalk = new SpatialGeometryAccumulator(cellSizeM);
  const accVerge = new SpatialGeometryAccumulator(cellSizeM);
  const accMedian = new SpatialGeometryAccumulator(cellSizeM);
  const accBridge = new SpatialGeometryAccumulator(cellSizeM);
  const accMarkWhite = new SpatialGeometryAccumulator(cellSizeM);
  const accMarkYellow = new SpatialGeometryAccumulator(cellSizeM);
  const accBrtTint = new SpatialGeometryAccumulator(cellSizeM);
  const accPothole = new SpatialGeometryAccumulator(cellSizeM);
  const accPuddle = new SpatialGeometryAccumulator(cellSizeM);

  const segments = data.segments.filter((s) => s.points.length >= 2 && !s.isUnderpass);
  const segById = new Map(segments.map((s) => [s.id, s]));
  const elevatedNodes = collectFlyoverNodeElevations(segments);
  const rand = mulberry32(20261226);

  let expresswaySegments = 0;
  let urbanSegments = 0;
  let residentialSegments = 0;
  let flyoverSegmentCount = 0;
  let rampSegmentCount = 0;
  let medianSegmentCount = 0;
  let potholeAndPatchCount = 0;
  let totalRoadSurfaceAreaM2 = 0;
  let boundsMinX = Infinity;
  let boundsMaxX = -Infinity;
  let boundsMinZ = Infinity;
  let boundsMaxZ = -Infinity;

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    const tier = classifyRoadSurfaceTier(seg);
    if (tier === 'expressway') expresswaySegments += 1;
    else if (tier === 'urban') urbanSegments += 1;
    else residentialSegments += 1;

    const { points: pts, isRamp, isElevated } = buildSampledSegmentPoints(seg, elevatedNodes);
    if (pts.length < 2) continue;
    if (isElevated) flyoverSegmentCount += 1;
    if (isRamp) rampSegmentCount += 1;

    const halfW = seg.widthM * 0.5;
    const totalLen = pts[pts.length - 1].cumDist;
    totalRoadSurfaceAreaM2 += totalLen * seg.widthM;

    for (const p of pts) {
      if (p.x < boundsMinX) boundsMinX = p.x;
      if (p.x > boundsMaxX) boundsMaxX = p.x;
      if (p.z < boundsMinZ) boundsMinZ = p.z;
      if (p.z > boundsMaxZ) boundsMaxZ = p.z;
    }

    // 1. Full-width asphalt carriageway
    const roadY =
      tier === 'expressway' ? 0.048 : tier === 'urban' ? 0.042 : 0.036;
    const roadAcc =
      tier === 'expressway'
        ? accExpressway
        : tier === 'urban'
          ? accUrban
          : accResidential;
    addContinuousStrip(roadAcc, pts, -halfW, halfW, roadY, roadY, 0.16, 0.14);

    // 2. Elevated flyover & ramp concrete deck slab, side Jersey parapets, and support piers
    if (isElevated || isRamp) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const maxY = Math.max(a.y, b.y);
        if (maxY < 0.35) continue;
        // Concrete deck slab thickness underneath tarmac
        accBridge.addOrientedBoxAlongSegment({
          ax: a.x,
          ay: a.y,
          az: a.z,
          bx: b.x,
          by: b.y,
          bz: b.z,
          rx: a.rx,
          rz: a.rz,
          offsetInner: -halfW - 0.55,
          offsetOuter: halfW + 0.55,
          bottomOffsetY: -0.92,
          topOffsetY: 0.01,
          includeBottom: true,
        });
        // Left & right raised concrete Jersey parapets along flyover/ramp
        for (const side of [-1, 1] as const) {
          const inner = side * (halfW + 0.04);
          const outer = side * (halfW + 0.52);
          accMedian.addOrientedBoxAlongSegment({
            ax: a.x,
            ay: a.y,
            az: a.z,
            bx: b.x,
            by: b.y,
            bz: b.z,
            rx: a.rx,
            rz: a.rz,
            offsetInner: Math.min(inner, outer),
            offsetOuter: Math.max(inner, outer),
            bottomOffsetY: 0.0,
            topOffsetY: 1.05,
            uvScaleV: 0.3,
          });
        }
      }
      // Solid concrete support piers every ~28m where deck height >= 2.2m
      for (let d = 14; d < totalLen - 10; d += 28) {
        const idx = pts.findIndex((p) => p.cumDist >= d);
        if (idx <= 0) continue;
        const p = pts[idx];
        if (p.y < 2.2) continue;
        // Twin pier columns supporting the 14m viaduct deck
        for (const side of [-1, 1] as const) {
          const px = p.x + p.rx * side * Math.max(2.6, halfW * 0.45);
          const pz = p.z + p.rz * side * Math.max(2.6, halfW * 0.45);
          accBridge.addColumn(px, pz, 0.85, 0.85, -0.4, p.y - 0.85);
        }
      }
    }

    // 3. At-grade physical Lagos road structure: kerbs, drainage gutters, cover slabs, sidewalks, laterite verges
    if (!isElevated) {
      const sidewalkW = Math.max(1.4, seg.sidewalkWidthM ?? (tier === 'expressway' ? 2.4 : tier === 'urban' ? 2.0 : 1.5));
      const kerbAcc = tier === 'residential' ? accKerbConcrete : accKerbPainted;
      const kerbInner = halfW;
      const kerbOuter = halfW + 0.28;
      const drainOuter = kerbOuter + 0.58;
      const walkOuter = drainOuter + sidewalkW;
      const vergeOuter = walkOuter + (tier === 'expressway' ? 3.2 : 2.2);

      for (const side of [-1, 1] as const) {
        // Raised 3D kerb blocks along each carriageway edge
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          if (Math.max(a.y, b.y) > 0.65) continue;
          const offA = side * kerbInner;
          const offB = side * kerbOuter;
          kerbAcc.addOrientedBoxAlongSegment({
            ax: a.x,
            ay: a.y,
            az: a.z,
            bx: b.x,
            by: b.y,
            bz: b.z,
            rx: a.rx,
            rz: a.rz,
            offsetInner: Math.min(offA, offB),
            offsetOuter: Math.max(offA, offB),
            bottomOffsetY: 0.0,
            topOffsetY: 0.18,
            uvScaleV: 0.4,
          });
        }

        // Open concrete drainage gutter channel outside kerb
        const flatPts = pts.filter((p) => p.y <= 0.65);
        if (flatPts.length >= 2) {
          addContinuousStrip(
            accDrainage,
            flatPts,
            side * kerbOuter,
            side * drainOuter,
            0.015,
            0.015,
            1.6,
            0.35,
          );
          // Raised concrete sidewalk slabs outside drainage gutter
          addContinuousStrip(
            accSidewalk,
            flatPts,
            side * drainOuter,
            side * walkOuter,
            0.15,
            0.14,
            0.26,
            0.26,
          );
          // Compacted reddish-brown Lagos laterite shoulder & grass verge sloping down to ground
          addContinuousStrip(
            accVerge,
            flatPts,
            side * walkOuter,
            side * vergeOuter,
            0.12,
            0.008,
            0.15,
            0.15,
          );
        }

        // Precast concrete culvert cover slabs bridging the open gutter every ~11m
        for (let d = 7; d < totalLen - 7; d += 11) {
          const idx = pts.findIndex((p) => p.cumDist >= d);
          if (idx <= 0 || idx >= pts.length) continue;
          const p = pts[idx];
          if (p.y > 0.5) continue;
          const cA = side * (kerbOuter - 0.02);
          const cB = side * (drainOuter + 0.06);
          accDrainCover.addOrientedBoxAlongSegment({
            ax: p.x - p.tx * 1.1,
            ay: p.y,
            az: p.z - p.tz * 1.1,
            bx: p.x + p.tx * 1.1,
            by: p.y,
            bz: p.z + p.tz * 1.1,
            rx: p.rx,
            rz: p.rz,
            offsetInner: Math.min(cA, cB),
            offsetOuter: Math.max(cA, cB),
            bottomOffsetY: 0.08,
            topOffsetY: 0.16,
          });
        }
      }
    }

    // 4. Central concrete medians & Jersey barriers on divided expressways/arterials
    const shouldHaveMedian =
      Boolean(seg.hasMedian) ||
      (!seg.oneWay && seg.laneCount >= 4 && seg.widthM >= 12 && !isElevated);
    if (shouldHaveMedian && totalLen > 10) {
      medianSegmentCount += 1;
      const medTrim = Math.min(8, totalLen * 0.16);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (b.cumDist <= medTrim || a.cumDist >= totalLen - medTrim) continue;
        accMedian.addOrientedBoxAlongSegment({
          ax: a.x,
          ay: a.y,
          az: a.z,
          bx: b.x,
          by: b.y,
          bz: b.z,
          rx: a.rx,
          rz: a.rz,
          offsetInner: -0.45,
          offsetOuter: 0.45,
          bottomOffsetY: 0.02,
          topOffsetY: tier === 'expressway' ? 0.72 : 0.32,
          uvScaleV: 0.35,
        });
      }
    }

    // 5. Road lane markings (solid edge lines, centerlines, multi-lane dashes, BRT tint, arrows)
    const markY = roadY + 0.026;
    // Solid white outer edge lines on expressways & urban roads
    if (tier !== 'residential' || seg.widthM >= 6) {
      const edgeOff = Math.max(1.2, halfW - 0.24);
      addContinuousStrip(accMarkWhite, pts, edgeOff - 0.08, edgeOff + 0.08, markY, markY, 1, 0.2);
      addContinuousStrip(accMarkWhite, pts, -edgeOff - 0.08, -edgeOff + 0.08, markY, markY, 1, 0.2);
    }

    if (!seg.oneWay && !shouldHaveMedian) {
      if (tier === 'expressway' || seg.roadClass === 'primary') {
        // Double solid yellow centerline on major bidirectional roads
        addContinuousStrip(accMarkYellow, pts, -0.2, -0.06, markY, markY, 1, 0.2);
        addContinuousStrip(accMarkYellow, pts, 0.06, 0.2, markY, markY, 1, 0.2);
      } else {
        // Dashed yellow/white centerline on ordinary urban & residential streets
        addDashedLine(
          tier === 'urban' ? accMarkYellow : accMarkWhite,
          pts,
          0,
          0.08,
          markY,
          3.4,
          4.6,
          5,
        );
      }
    }

    // Dashed white intra-direction lane dividers on multi-lane roads (4+ lanes)
    if (seg.laneCount >= 4) {
      const lw = Math.max(2.8, seg.laneWidthM || seg.widthM / seg.laneCount);
      if (seg.oneWay) {
        for (let l = 1; l < seg.laneCount; l++) {
          const off = -halfW + l * lw;
          if (Math.abs(off) < halfW - 0.8) {
            addDashedLine(accMarkWhite, pts, off, 0.075, markY, 3.6, 5.4, 6);
          }
        }
      } else {
        // One dashed divider on each carriageway half
        if (lw < halfW - 0.8) {
          addDashedLine(accMarkWhite, pts, lw, 0.075, markY, 3.6, 5.4, 6);
          addDashedLine(accMarkWhite, pts, -lw, 0.075, markY, 3.6, 5.4, 6);
        }
      }
    }

    // Red-oxide BRT dedicated lane tint on Agege Motor Road trunk corridor
    if (seg.name.includes('Agege Motor Road') && seg.widthM >= 12) {
      addContinuousStrip(accBrtTint, pts, -halfW + 0.35, -halfW + 3.45, roadY + 0.015, roadY + 0.015, 0.2, 0.2);
    }

    // 6. Authentic Lagos surface distress: tar patches, potholes & rainy-season gutter puddles
    const distressStep = tier === 'residential' ? 18 : tier === 'urban' ? 28 : 48;
    for (let d = 10; d < totalLen - 10; d += distressStep) {
      const idx = pts.findIndex((p) => p.cumDist >= d);
      if (idx <= 0 || idx >= pts.length) continue;
      const p = pts[idx];
      if (p.y > 0.5) continue;

      // Rectangular tar repair patch or pothole on worn urban & residential streets
      if (tier !== 'expressway' || rand() < 0.35) {
        const lat = (rand() - 0.5) * Math.max(1.6, seg.widthM - 2.2);
        const pw = tier === 'residential' ? 1.1 + rand() * 1.4 : 0.9 + rand() * 1.1;
        const pl = tier === 'residential' ? 1.4 + rand() * 2.2 : 1.2 + rand() * 1.8;
        const cx = p.x + p.rx * lat;
        const cz = p.z + p.rz * lat;
        const py = p.y + roadY + 0.012;
        accPothole.addQuad(
          [cx - p.rx * pw * 0.5 - p.tx * pl * 0.5, py, cz - p.rz * pw * 0.5 - p.tz * pl * 0.5],
          [cx + p.rx * pw * 0.5 - p.tx * pl * 0.5, py, cz + p.rz * pw * 0.5 - p.tz * pl * 0.5],
          [cx + p.rx * pw * 0.5 + p.tx * pl * 0.5, py, cz + p.rz * pw * 0.5 + p.tz * pl * 0.5],
          [cx - p.rx * pw * 0.5 + p.tx * pl * 0.5, py, cz - p.rz * pw * 0.5 + p.tz * pl * 0.5],
          [0, 1, 0],
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        );
        potholeAndPatchCount += 1;
      }

      // Glossy rainwater puddle along gutter edges (toggled visible during rain!)
      const pSide = rand() > 0.5 ? 1 : -1;
      const puddleLat = pSide * Math.max(0.8, halfW - 1.35);
      const puddleR = 1.65 + rand() * 1.95;
      accPuddle.addPolygonFan(
        p.x + p.rx * puddleLat,
        p.y + roadY + 0.032,
        p.z + p.rz * puddleLat,
        puddleR,
        10,
        0.2,
      );
      if (seg.widthM >= 10) {
        // Secondary rainwater sheen pool in worn wheel-track on wide arterials & expressways
        const trackLat = -pSide * (halfW * 0.38);
        accPuddle.addPolygonFan(
          p.x + p.rx * trackLat + p.tx * 5.5,
          p.y + roadY + 0.032,
          p.z + p.rz * trackLat + p.tz * 5.5,
          1.4 + rand() * 1.6,
          10,
          0.2,
        );
      }
    }
  }

  // 7. 69 Seamless Junction Aprons + White Stop Lines on every incoming arm
  const junctions = data.junctions ?? [];
  let junctionApronCount = 0;
  for (const jct of junctions) {
    let maxW = 7;
    let isElevatedJct = false;
    for (const eid of jct.connectedEdges) {
      const s = segById.get(eid);
      if (!s) continue;
      if (s.widthM > maxW) maxW = s.widthM;
      if (s.isFlyover || s.elevationY > 0.5) isElevatedJct = true;
    }
    if (isElevatedJct) continue;
    const apronRadius = Math.max(5.5, Math.min(13.5, maxW * 0.64 + 1.4));
    accJunction.addPolygonFan(jct.x, 0.056, jct.z, apronRadius, 16, 0.14);
    junctionApronCount += 1;

    // White stop lines across each connected road arm right outside the junction apron
    for (const eid of jct.connectedEdges) {
      const s = segById.get(eid);
      if (!s || s.points.length < 2 || s.elevationY > 0.5) continue;
      const pStart = s.points[0];
      const pEnd = s.points[s.points.length - 1];
      const dStart = Math.hypot(pStart[0] - jct.x, pStart[1] - jct.z);
      const dEnd = Math.hypot(pEnd[0] - jct.x, pEnd[1] - jct.z);
      const nearPt = dStart <= dEnd ? pStart : pEnd;
      const nextPt = dStart <= dEnd ? s.points[1] : s.points[s.points.length - 2];
      const dx = nextPt[0] - nearPt[0];
      const dz = nextPt[1] - nearPt[1];
      const len = Math.hypot(dx, dz);
      if (len < apronRadius + 2) continue;
      const tx = dx / len;
      const tz = dz / len;
      const rx = -tz;
      const rz = tx;
      const stopDist = apronRadius + 0.65;
      const sx = jct.x + tx * stopDist;
      const sz = jct.z + tz * stopDist;
      const hw = Math.max(2.0, s.widthM * 0.45);
      accMarkWhite.addQuad(
        [sx - rx * hw - tx * 0.22, 0.075, sz - rz * hw - tz * 0.22],
        [sx + rx * hw - tx * 0.22, 0.075, sz + rz * hw - tz * 0.22],
        [sx + rx * hw + tx * 0.22, 0.075, sz + rz * hw + tz * 0.22],
        [sx - rx * hw + tx * 0.22, 0.075, sz - rz * hw + tz * 0.22],
        [0, 1, 0],
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      );
    }
  }

  // 8. 69 Mapped Zebra Pedestrian Crossings aligned to nearest road tangent
  const crossings = data.crossings ?? [];
  let zebraCrossingCount = 0;
  for (const xing of crossings) {
    // Find nearest at-grade segment tangent at crossing point
    let bestSeg: RealRoadLaneSegment | null = null;
    let bestTx = 0;
    let bestTz = 1;
    let bestD2 = Infinity;
    for (const seg of segments) {
      if (seg.elevationY > 0.5) continue;
      for (let i = 0; i < seg.points.length - 1; i++) {
        const [ax, az] = seg.points[i];
        const [bx, bz] = seg.points[i + 1];
        const vx = bx - ax;
        const vz = bz - az;
        const l2 = vx * vx + vz * vz;
        if (l2 < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((xing.x - ax) * vx + (xing.z - az) * vz) / l2));
        const cx = ax + vx * t;
        const cz = az + vz * t;
        const d2 = (xing.x - cx) * (xing.x - cx) + (xing.z - cz) * (xing.z - cz);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestSeg = seg;
          const l = Math.sqrt(l2);
          bestTx = vx / l;
          bestTz = vz / l;
        }
      }
    }
    if (!bestSeg || bestD2 > 400) continue;
    const rx = -bestTz;
    const rz = bestTx;
    const halfSpan = Math.max(2.6, Math.min(6.4, bestSeg.widthM * 0.44));
    const stripeLen = Math.max(2.6, Math.min(3.6, xing.widthM * 0.8));
    // Place crossing slightly offset from junction center along arm
    const cx = xing.x + bestTx * 4.5;
    const cz = xing.z + bestTz * 4.5;
    for (let off = -halfSpan + 0.4; off <= halfSpan - 0.4; off += 1.1) {
      const bx = cx + rx * off;
      const bz = cz + rz * off;
      accMarkWhite.addQuad(
        [bx - rx * 0.26 - bestTx * stripeLen * 0.5, 0.076, bz - rz * 0.26 - bestTz * stripeLen * 0.5],
        [bx + rx * 0.26 - bestTx * stripeLen * 0.5, 0.076, bz + rz * 0.26 - bestTz * stripeLen * 0.5],
        [bx + rx * 0.26 + bestTx * stripeLen * 0.5, 0.076, bz + rz * 0.26 + bestTz * stripeLen * 0.5],
        [bx - rx * 0.26 + bestTx * stripeLen * 0.5, 0.076, bz - rz * 0.26 + bestTz * stripeLen * 0.5],
        [0, 1, 0],
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      );
    }
    zebraCrossingCount += 1;
  }

  // 9. Oshodi Bus-Terminal Loading Bays & Yellow Box Markings (Terminals 1, 2, 3)
  const terminalBays = [
    { x: -18.5, z: 196, w: 12, l: 22 },
    { x: -56, z: 112, w: 11, l: 18 },
    { x: 132, z: 24, w: 12, l: 18 },
  ];
  for (const bay of terminalBays) {
    // Paved terminal bay concrete apron
    accSidewalk.addQuad(
      [bay.x - bay.w * 0.5, 0.044, bay.z - bay.l * 0.5],
      [bay.x + bay.w * 0.5, 0.044, bay.z - bay.l * 0.5],
      [bay.x + bay.w * 0.5, 0.044, bay.z + bay.l * 0.5],
      [bay.x - bay.w * 0.5, 0.044, bay.z + bay.l * 0.5],
      [0, 1, 0],
      [0, 0],
      [bay.w * 0.25, 0],
      [bay.w * 0.25, bay.l * 0.25],
      [0, bay.l * 0.25],
    );
    // Yellow BUS BAY perimeter stripes
    const border = 0.24;
    accMarkYellow.addQuad(
      [bay.x - bay.w * 0.46, 0.074, bay.z - bay.l * 0.46],
      [bay.x + bay.w * 0.46, 0.074, bay.z - bay.l * 0.46],
      [bay.x + bay.w * 0.46, 0.074, bay.z - bay.l * 0.46 + border],
      [bay.x - bay.w * 0.46, 0.074, bay.z - bay.l * 0.46 + border],
      [0, 1, 0],
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    );
    accMarkYellow.addQuad(
      [bay.x - bay.w * 0.46, 0.074, bay.z + bay.l * 0.46 - border],
      [bay.x + bay.w * 0.46, 0.074, bay.z + bay.l * 0.46 - border],
      [bay.x + bay.w * 0.46, 0.074, bay.z + bay.l * 0.46],
      [bay.x - bay.w * 0.46, 0.074, bay.z + bay.l * 0.46],
      [0, 1, 0],
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    );
  }

  // Finalize spatially chunked merged meshes (per ~200m cell & per shared material)
  const buckets: [string, SpatialGeometryAccumulator, THREE.Material, boolean][] = [
    ['RoadExpresswayAsphalt', accExpressway, mats.expresswayAsphalt, true],
    ['RoadUrbanAsphalt', accUrban, mats.urbanAsphalt, true],
    ['RoadResidentialAsphalt', accResidential, mats.residentialAsphalt, true],
    ['RoadJunctionAprons', accJunction, mats.junctionAsphalt, true],
    ['RoadKerbsPainted', accKerbPainted, mats.kerbPainted, true],
    ['RoadKerbsConcrete', accKerbConcrete, mats.kerbConcrete, true],
    ['RoadDrainageGutters', accDrainage, mats.drainageGutter, true],
    ['RoadDrainageCovers', accDrainCover, mats.drainageCover, true],
    ['RoadSidewalks', accSidewalk, mats.sidewalkPaver, true],
    ['RoadShouldersVerges', accVerge, mats.shoulderVerge, true],
    ['RoadMediansBarriers', accMedian, mats.medianBarrier, true],
    ['RoadFlyoverConcrete', accBridge, mats.bridgeConcrete, true],
    ['RoadMarkingsWhite', accMarkWhite, mats.markingWhite, false],
    ['RoadMarkingsYellow', accMarkYellow, mats.markingYellow, false],
    ['RoadBrtLaneTint', accBrtTint, mats.brtTint, false],
    ['RoadPotholesPatches', accPothole, mats.potholePatch, false],
    ['RoadRainwaterPuddles', accPuddle, mats.wetPuddle, false],
  ];

  interface RoadSpatialCell {
    key: string;
    group: THREE.Group;
    box: THREE.Box3;
    paddedBox: THREE.Box3;
    triangles: number;
    drawCalls: number;
    microMeshes: THREE.Mesh[];
    microTriangles: number;
    puddleTriangles: number;
    puddleMesh: THREE.Mesh | null;
  }

  const MICRO_ROAD_LAYERS = new Set([
    'RoadPotholesPatches',
    'RoadDrainageCovers',
    'RoadShouldersVerges',
    'RoadDrainageGutters',
    'RoadBrtLaneTint',
  ]);

  const geosToDispose: THREE.BufferGeometry[] = [];
  const cellMap = new Map<string, RoadSpatialCell>();
  const puddleMeshes: THREE.Mesh[] = [];
  let drawCallCount = 0;
  let totalTriangles = 0;
  let isRainActive = false;

  const ensureCell = (key: string): RoadSpatialCell => {
    let cell = cellMap.get(key);
    if (!cell) {
      const cellGroup = new THREE.Group();
      cellGroup.name = `RoadCell_${key}`;
      cellGroup.matrixAutoUpdate = false;
      cellGroup.updateMatrix();
      group.add(cellGroup);
      cell = {
        key,
        group: cellGroup,
        box: new THREE.Box3(),
        paddedBox: new THREE.Box3(),
        triangles: 0,
        drawCalls: 0,
        microMeshes: [],
        microTriangles: 0,
        puddleTriangles: 0,
        puddleMesh: null,
      };
      cellMap.set(key, cell);
    }
    return cell;
  };

  for (const [name, spatialAcc, mat, receiveShadow] of buckets) {
    for (const [cellKey, acc] of spatialAcc.entries()) {
      const geo = acc.build();
      if (!geo) continue;
      geosToDispose.push(geo);
      const cell = ensureCell(cellKey);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `${name}_${cellKey}`;
      mesh.castShadow = false;
      mesh.receiveShadow = receiveShadow;
      mesh.frustumCulled = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      if (geo.boundingBox) {
        cell.box.union(geo.boundingBox);
      }
      if (name === 'RoadRainwaterPuddles') {
        mesh.visible = false; // Enabled dynamically during rain
        puddleMeshes.push(mesh);
        cell.puddleMesh = mesh;
        cell.puddleTriangles += acc.triangleCount;
      } else {
        cell.triangles += acc.triangleCount;
        cell.drawCalls += 1;
        if (MICRO_ROAD_LAYERS.has(name)) {
          cell.microMeshes.push(mesh);
          cell.microTriangles += acc.triangleCount;
        }
      }
      cell.group.add(mesh);
      drawCallCount += 1;
      totalTriangles += acc.triangleCount;
    }
  }

  const spatialCells: RoadSpatialCell[] = [];
  for (const cell of cellMap.values()) {
    // Pad frustum culling AABB generously (±16m XZ, ±8m Y) so neighbouring cells activate
    // seamlessly before the camera or vehicle approaches any cell boundary (zero cracks/flashing).
    cell.paddedBox.copy(cell.box).expandByVector(new THREE.Vector3(16, 8, 16));
    spatialCells.push(cell);
  }

  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();

  const distToBox2D = (px: number, pz: number, box: THREE.Box3): number => {
    const dx = Math.max(box.min.x - px, 0, px - box.max.x);
    const dz = Math.max(box.min.z - pz, 0, pz - box.max.z);
    return Math.hypot(dx, dz);
  };

  const audit: RoadNetworkGeometryAudit = {
    segmentCount: segments.length,
    expresswaySegments,
    urbanSegments,
    residentialSegments,
    junctionApronCount,
    zebraCrossingCount,
    flyoverSegmentCount,
    rampSegmentCount,
    medianSegmentCount,
    potholeAndPatchCount,
    drawCallCount,
    totalTriangles: Math.round(totalTriangles),
    totalRoadSurfaceAreaM2: Math.round(totalRoadSurfaceAreaM2),
    boundsMinX: Number(boundsMinX.toFixed(1)),
    boundsMaxX: Number(boundsMaxX.toFixed(1)),
    boundsMinZ: Number(boundsMinZ.toFixed(1)),
    boundsMaxZ: Number(boundsMaxZ.toFixed(1)),
    spatialCellSizeM: cellSizeM,
    spatialCellCount: spatialCells.length,
    visibleCellCount: spatialCells.length,
    visibleTriangles: Math.round(totalTriangles),
    visibleDrawCalls: drawCallCount,
  };

  return {
    group,
    puddlesMesh: puddleMeshes[0] ?? null,
    puddleMeshes,
    audit,
    updateVisibility({ playerX, playerZ, camera, quality }) {
      camera.updateMatrixWorld();
      projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMatrix);
      const presetRadius = ROAD_VISIBILITY_RADIUS_M[quality];
      const maxDist =
        camera instanceof THREE.PerspectiveCamera
          ? Math.max(presetRadius, Math.min(presetRadius + 120, camera.far + 60))
          : presetRadius;

      let visibleCells = 0;
      let visibleTris = 0;
      let visibleDcs = 0;

      const microDetailCutoff =
        quality === 'ultra_low' ? 90 : quality === 'low' ? 150 : Infinity;

      for (let i = 0; i < spatialCells.length; i++) {
        const cell = spatialCells[i];
        const dist = distToBox2D(playerX, playerZ, cell.box);
        // Keep the player's own cell and immediate approach zone (<95m) always visible so
        // rapid camera pans, reverse views, or junction turns never flash or show gaps.
        const isVis = dist <= maxDist && (dist <= 95 || frustum.intersectsBox(cell.paddedBox));
        cell.group.visible = isVis;
        if (isVis) {
          const showMicro = dist <= microDetailCutoff;
          for (let m = 0; m < cell.microMeshes.length; m++) {
            cell.microMeshes[m].visible = showMicro;
          }
          visibleCells += 1;
          visibleTris +=
            cell.triangles -
            (showMicro ? 0 : cell.microTriangles) +
            (isRainActive ? cell.puddleTriangles : 0);
          visibleDcs +=
            cell.drawCalls -
            (showMicro ? 0 : cell.microMeshes.length) +
            (isRainActive && cell.puddleMesh ? 1 : 0);
        }
      }

      audit.visibleCellCount = visibleCells;
      audit.visibleTriangles = Math.round(visibleTris);
      audit.visibleDrawCalls = visibleDcs;
    },
    updateWeather(isRaining: boolean, isHeavyRain: boolean) {
      isRainActive = isRaining || isHeavyRain;
      mats.updateWeather(isRaining, isHeavyRain);
      for (let i = 0; i < puddleMeshes.length; i++) {
        puddleMeshes[i].visible = isRainActive;
      }
    },
    dispose() {
      geosToDispose.forEach((g) => g.dispose());
      group.clear();
    },
  };
}
