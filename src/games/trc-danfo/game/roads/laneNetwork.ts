/**
 * TRC Danfo — Real V9 Road-and-Lane Network (EPSG:32631 Local Coordinates)
 *
 * Uses actual road geometry exported from `oshodi_core_road_graph_v3.json`
 * into `/assets/world/oshodi_v9/oshodi_v9_lanes.json`.
 * Enforces Nigeria's right-hand driving convention and keeps vehicles
 * strictly inside valid drivable road boundaries (off sidewalks/compounds/market aisles).
 */

export interface RealRoadLaneSegment {
  id: string;
  name: string;
  roadClass: string;
  oneWay: boolean;
  laneCount: number;
  laneWidthM: number;
  widthM: number;
  speedLimitKmh: number;
  elevationY: number;
  points: [number, number][]; // [localX, localZ]
}

export interface RealLaneNetworkData {
  version: string;
  crs: string;
  localOriginUtm: [number, number];
  source: string;
  segmentCount: number;
  segments: RealRoadLaneSegment[];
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
