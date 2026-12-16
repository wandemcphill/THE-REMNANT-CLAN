export type MinimapMode = 'district' | 'follow';

export type DistrictEdge = 'north' | 'south' | 'east' | 'west';

export interface DistrictBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MinimapViewport {
  mode: MinimapMode;
  mapSizePx: number;
  paddingPx: number;
  centerWorldX: number;
  centerWorldZ: number;
  pixelsPerMeter: number;
}

export interface ProjectedMinimapPoint {
  x: number;
  y: number;
  inBounds: boolean;
}

export interface BoundaryProximity {
  nearestEdge: DistrictEdge;
  distanceMeters: number;
  nearBoundary: boolean;
}

/**
 * Computes world-to-pixel viewport parameters for the HUD minimap.
 * - `district`: fits the entire city district bounds cleanly inside `mapSizePx` with padding.
 * - `follow`: centers on the player at a zoomed-in tactical scale (~2.2x closer) for driving/walking.
 */
export function computeMinimapViewport(
  bounds: DistrictBounds2D,
  playerPos: { x: number; z: number },
  mode: MinimapMode,
  mapSizePx = 188,
  paddingPx = 14,
): MinimapViewport {
  const usablePx = Math.max(32, mapSizePx - paddingPx * 2);
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
  const districtScale = usablePx / Math.max(spanX, spanZ);

  if (mode === 'follow') {
    // 44m visible diameter in zoomed follow radar mode
    const followScale = usablePx / 44;
    return {
      mode,
      mapSizePx,
      paddingPx,
      centerWorldX: playerPos.x,
      centerWorldZ: playerPos.z,
      pixelsPerMeter: Math.max(districtScale * 1.4, followScale),
    };
  }

  return {
    mode,
    mapSizePx,
    paddingPx,
    centerWorldX: (bounds.minX + bounds.maxX) * 0.5,
    centerWorldZ: (bounds.minZ + bounds.maxZ) * 0.5,
    pixelsPerMeter: districtScale,
  };
}

/**
 * Projects Three.js right-handed world XZ coordinates (+X East, -Z North)
 * into North-up 2D minimap SVG pixel coordinates.
 */
export function projectWorldToMinimap(
  worldX: number,
  worldZ: number,
  viewport: MinimapViewport,
): ProjectedMinimapPoint {
  const half = viewport.mapSizePx * 0.5;
  const x = half + (worldX - viewport.centerWorldX) * viewport.pixelsPerMeter;
  const y = half + (worldZ - viewport.centerWorldZ) * viewport.pixelsPerMeter;
  const inBounds = x >= 0 && x <= viewport.mapSizePx && y >= 0 && y <= viewport.mapSizePx;
  return { x, y, inBounds };
}

/**
 * Converts Three.js Y-up heading radians (where forward is (sin(h), cos(h)),
 * so PI = North/-Z, PI/2 = East/+X, 0 = South/+Z, -PI/2 = West/-X)
 * into clockwise CSS/SVG rotation degrees from North (0 deg = Up).
 */
export function computeHeadingSvgDegrees(headingRad: number): number {
  const deg = (Math.atan2(Math.sin(headingRad), -Math.cos(headingRad)) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function formatCardinalBearing(headingRad: number): string {
  const deg = computeHeadingSvgDegrees(headingRad);
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
  const idx = Math.round(deg / 45) % 8;
  return labels[idx];
}

/**
 * Measures distance from player/vehicle position to the nearest district boundary edge
 * so the HUD minimap can highlight approaching district borders.
 */
export function getBoundaryProximity(
  pos: { x: number; z: number },
  bounds: DistrictBounds2D,
  warningMarginMeters = 5,
): BoundaryProximity {
  const distances: { edge: DistrictEdge; dist: number }[] = [
    { edge: 'north', dist: Math.max(0, pos.z - bounds.minZ) },
    { edge: 'south', dist: Math.max(0, bounds.maxZ - pos.z) },
    { edge: 'west', dist: Math.max(0, pos.x - bounds.minX) },
    { edge: 'east', dist: Math.max(0, bounds.maxX - pos.x) },
  ];
  distances.sort((a, b) => a.dist - b.dist);
  const nearest = distances[0];
  return {
    nearestEdge: nearest.edge,
    distanceMeters: Number(nearest.dist.toFixed(1)),
    nearBoundary: nearest.dist <= warningMarginMeters,
  };
}
