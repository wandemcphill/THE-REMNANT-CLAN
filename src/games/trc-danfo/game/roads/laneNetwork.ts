/**
 * TRC Danfo — Real V9 Road-and-Lane Network (EPSG:32631 Local Coordinates)
 *
 * Uses actual road geometry exported from `oshodi_core_road_graph_v3.json`
 * into `/assets/world/oshodi_v9/oshodi_v9_lanes.json`.
 * Includes:
 * - Road centrelines, individual lane centrelines, lane widths & boundaries
 * - Travel direction (one-way vs bidirectional), Nigeria right-hand convention
 * - Connected junction turns, divided medians, sidewalk walkable zones & crossings
 * - Flyover & underpass elevation flags
 */

export interface RealRoadLaneSegment {
  id: string;
  name: string;
  roadClass: string;
  oneWay: boolean;
  laneCount: number;
  laneWidthM: number;
  laneCentresM?: number[];
  widthM: number;
  hasMedian?: boolean;
  sidewalkWidthM?: number;
  speedLimitKmh: number;
  elevationY: number;
  isFlyover?: boolean;
  isUnderpass?: boolean;
  fromNode?: string;
  toNode?: string;
  connectedTo?: string[];
  connectedFrom?: string[];
  points: [number, number][]; // [localX, localZ]
}

export interface RealJunctionNode {
  id: string;
  x: number;
  z: number;
  degree: number;
  connectedEdges: string[];
}

export interface RealPedestrianCrossing {
  id: string;
  x: number;
  z: number;
  widthM: number;
}

export interface RealSidewalkZone {
  edgeId: string;
  innerOffsetM: number;
  outerOffsetM: number;
}

export interface RealLaneNetworkData {
  version: string;
  crs: string;
  localOriginUtm: [number, number];
  source: string;
  segmentCount: number;
  junctionCount?: number;
  crossingCount?: number;
  segments: RealRoadLaneSegment[];
  junctions?: RealJunctionNode[];
  crossings?: RealPedestrianCrossing[];
  sidewalkZones?: RealSidewalkZone[];
}

export interface NearestRoadProjection {
  segment: RealRoadLaneSegment;
  closestX: number;
  closestZ: number;
  distanceM: number;
  tangentX: number;
  tangentZ: number;
  rightX: number;
  rightZ: number;
  signedOffsetM: number; // + = right side of tangent (Nigeria drive side)
  insideRoad: boolean;
}

/** Projects point (x, z) onto the nearest real mapped road polyline. */
export function projectOntoLaneNetwork(
  x: number,
  z: number,
  segments: readonly RealRoadLaneSegment[],
  vehicleHalfWidthM = 1.0,
): NearestRoadProjection | null {
  let best: NearestRoadProjection | null = null;
  let bestDistSq = Infinity;

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const seg = segments[sIdx];
    const pts = seg.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i][0];
      const az = pts[i][1];
      const bx = pts[i + 1][0];
      const bz = pts[i + 1][1];
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq));
      const cx = ax + vx * t;
      const cz = az + vz * t;
      const dx = x - cx;
      const dz = z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        const len = Math.sqrt(lenSq);
        const tx = vx / len;
        const tz = vz / len;
        // Right-hand perpendicular vector in XZ plane (+Z forward -> -X right)
        const rx = -tz;
        const rz = tx;
        const signedOffsetM = dx * rx + dz * rz;
        const maxAllowed = Math.max(1.2, seg.widthM * 0.5 - vehicleHalfWidthM * 0.55);
        best = {
          segment: seg,
          closestX: cx,
          closestZ: cz,
          distanceM: Math.sqrt(dSq),
          tangentX: tx,
          tangentZ: tz,
          rightX: rx,
          rightZ: rz,
          signedOffsetM,
          insideRoad: Math.abs(signedOffsetM) <= maxAllowed,
        };
      }
    }
  }
  return best;
}

/**
 * Computes the valid right-hand lane centre offset (Nigeria driving convention).
 * direction = +1 follows polyline order; -1 reverses.
 */
export function getRightHandLaneOffset(
  segment: RealRoadLaneSegment,
  direction: 1 | -1,
  laneIndex = 0,
): number {
  const halfCount = Math.max(1, Math.floor(segment.laneCount / 2));
  const clampedLane = Math.max(0, Math.min(halfCount - 1, laneIndex));
  const mag = (clampedLane + 0.5) * segment.laneWidthM;
  return direction === 1 ? mag : -mag;
}

/**
 * Finds the next connected lane segment at a junction for continuous turn navigation
 * (used by both Auto-Drive and AI traffic).
 */
export function findNextConnectedLaneSegment(
  current: RealRoadLaneSegment,
  segmentsById: Map<string, RealRoadLaneSegment>,
  direction: 1 | -1,
): RealRoadLaneSegment | null {
  const candidates = direction === 1 ? current.connectedTo : current.connectedFrom;
  if (!candidates || candidates.length === 0) return null;
  for (const id of candidates) {
    const next = segmentsById.get(id);
    if (next && next.points.length >= 2) return next;
  }
  return null;
}

/**
 * Prevents vehicles from illegally cutting across a divided highway median
 * mid-segment (outside mapped junction openings).
 */
export function enforceMedianCrossingRule(
  prevOffsetM: number,
  nextOffsetM: number,
  segment: RealRoadLaneSegment,
): { offsetM: number; blocked: boolean } {
  if (!segment.hasMedian) return { offsetM: nextOffsetM, blocked: false };
  const crossedCentre =
    (prevOffsetM > 0.45 && nextOffsetM < -0.45) ||
    (prevOffsetM < -0.45 && nextOffsetM > 0.45);
  if (!crossedCentre) return { offsetM: nextOffsetM, blocked: false };
  return {
    offsetM: prevOffsetM >= 0 ? 0.55 : -0.55,
    blocked: true,
  };
}

/**
 * Clamps a vehicle softly inside the valid drivable carriageway boundary
 * so neither Self-Drive nor Auto-Drive can cut onto pavements or compounds.
 */
export function clampVehicleToRoadBoundary(
  x: number,
  z: number,
  vehicleHalfWidthM: number,
  segments: readonly RealRoadLaneSegment[],
): { x: number; z: number; clamped: boolean; onRoad: boolean; speedFactor: number } {
  const proj = projectOntoLaneNetwork(x, z, segments, vehicleHalfWidthM);
  if (!proj) {
    return { x, z, clamped: false, onRoad: true, speedFactor: 1 };
  }
  const maxOffset = Math.max(1.2, proj.segment.widthM * 0.5 - vehicleHalfWidthM * 0.55);
  if (Math.abs(proj.signedOffsetM) <= maxOffset && proj.distanceM <= maxOffset + 0.25) {
    return { x, z, clamped: false, onRoad: true, speedFactor: 1 };
  }
  // Gently clamp back strictly inside the road edge (prevent pavement/compound driving)
  const clampedOffset = Math.sign(proj.signedOffsetM || 1) * Math.max(0, maxOffset - 0.05);
  return {
    x: proj.closestX + proj.rightX * clampedOffset,
    z: proj.closestZ + proj.rightZ * clampedOffset,
    clamped: true,
    onRoad: false,
    speedFactor: 0.72,
  };
}

/**
 * Enforces Nigeria's right-hand driving lane and legal travel direction.
 * - On one-way segments: flags wrong-way driving (heading opposed to polyline tangent)
 *   and gently caps speed so the driver can safely reverse/turn around.
 * - On bidirectional segments: allows safe lane changes within the player's own
 *   right-hand half, and resists drifting across into oncoming lanes mid-block.
 */
export function enforceRightHandLaneAndDirection(params: {
  x: number;
  z: number;
  heading: number;
  vehicleHalfWidthM: number;
  segments: readonly RealRoadLaneSegment[];
}): {
  x: number;
  z: number;
  wrongWay: boolean;
  oncomingDrift: boolean;
  laneIndex: number;
  speedFactor: number;
} {
  const { x, z, heading, vehicleHalfWidthM, segments } = params;
  const proj = projectOntoLaneNetwork(x, z, segments, vehicleHalfWidthM);
  if (!proj) {
    return { x, z, wrongWay: false, oncomingDrift: false, laneIndex: 0, speedFactor: 1 };
  }
  const fwdX = Math.sin(heading);
  const fwdZ = Math.cos(heading);
  const dot = fwdX * proj.tangentX + fwdZ * proj.tangentZ;

  // One-way wrong-way detection
  if (proj.segment.oneWay && dot < -0.35) {
    return {
      x,
      z,
      wrongWay: true,
      oncomingDrift: false,
      laneIndex: 0,
      speedFactor: 0.55,
    };
  }

  // Bidirectional right-hand lane half check (direction matches heading vs tangent)
  const direction: 1 | -1 = dot >= 0 ? 1 : -1;
  const expectedSideSign = direction === 1 ? 1 : -1;
  const halfWidth = proj.segment.widthM * 0.5;
  const minRightHalfOffset = Math.min(halfWidth - 0.5, 0.35);

  if (!proj.segment.oneWay && proj.signedOffsetM * expectedSideSign < -0.45) {
    // Drifted into oncoming traffic lane -> softly guide back to right-hand lane edge
    const safeOffset = expectedSideSign * minRightHalfOffset;
    return {
      x: proj.closestX + proj.rightX * safeOffset,
      z: proj.closestZ + proj.rightZ * safeOffset,
      wrongWay: false,
      oncomingDrift: true,
      laneIndex: 0,
      speedFactor: 0.78,
    };
  }

  const laneIndex = Math.max(
    0,
    Math.min(
      Math.max(0, Math.floor(proj.segment.laneCount / 2) - 1),
      Math.floor(Math.abs(proj.signedOffsetM) / Math.max(2.0, proj.segment.laneWidthM)),
    ),
  );
  return {
    x,
    z,
    wrongWay: false,
    oncomingDrift: false,
    laneIndex,
    speedFactor: 1,
  };
}

/**
 * Keeps waiting and walking pedestrians inside mapped sidewalk zones outside
 * active vehicle lanes (except when crossing at a mapped crossing point).
 */
export function clampPedestrianToSidewalk(
  x: number,
  z: number,
  segments: readonly RealRoadLaneSegment[],
  crossings: readonly RealPedestrianCrossing[] = [],
): { x: number; z: number; onSidewalk: boolean } {
  // Allow safe passage inside mapped zebra crossings
  for (let i = 0; i < crossings.length; i++) {
    const c = crossings[i];
    if (Math.hypot(x - c.x, z - c.z) <= Math.max(3.5, c.widthM)) {
      return { x, z, onSidewalk: false };
    }
  }
  const proj = projectOntoLaneNetwork(x, z, segments, 0.35);
  if (!proj) return { x, z, onSidewalk: true };
  const minInner = proj.segment.widthM * 0.5 + 0.45;
  const maxOuter = minInner + (proj.segment.sidewalkWidthM ?? 2.2);
  const absOff = Math.abs(proj.signedOffsetM);
  if (absOff >= minInner && absOff <= maxOuter) {
    return { x, z, onSidewalk: true };
  }
  const sign = proj.signedOffsetM >= 0 ? 1 : -1;
  const clampedOff = absOff < minInner ? minInner : maxOuter;
  return {
    x: proj.closestX + proj.rightX * sign * clampedOff,
    z: proj.closestZ + proj.rightZ * sign * clampedOff,
    onSidewalk: true,
  };
}
