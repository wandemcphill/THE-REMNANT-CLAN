/**
 * TRC Danfo — Connected Lagos Road Graph & Navigation Pathfinder
 *
 * Geographical approximation (documented in TECHNICAL_ARCHITECTURE.md):
 * - Mainland North-to-South spine: Ojota (-Z) -> Maryland -> Ikorodu Rd -> Oyingbo/Iddo
 * - East connector: Maryland -> Anthony Village -> Third Mainland Bridge (elevated over Lagos Lagoon) -> Marina / Victoria Island
 * - West connector: Ikorodu Rd -> Yaba/Sabo -> Oyingbo/Iddo -> Carter Bridge (steel truss waterfront bridge) -> Marina / CMS
 * - Right-hand traffic (Nigerian convention).
 */

import type {
  DistrictId,
  RoadConditionDefect,
  RoadEdge,
  RoadNode,
  RoutePlan,
  RoutePreference,
  RouteStep,
  TrafficSegmentStatus,
  TurnInstruction,
  VehicleClassId,
  WeatherType,
} from '../../types';
import { VEHICLE_SPECS } from '../config/gameData';

export const LAGOS_ROAD_NODES: RoadNode[] = [
  {
    id: 'ojota_park',
    name: 'Ojota Motor Park',
    district: 'ojota',
    x: 0,
    y: 0,
    z: -190,
    isBusStop: true,
    isPark: true,
    hasAgbero: true,
    baseDemand: 0.95,
  },
  {
    id: 'maryland_jct',
    name: 'Maryland Junction',
    district: 'maryland',
    x: 0,
    y: 0,
    z: -80,
    isBusStop: true,
    hasTrafficLight: true,
    baseDemand: 0.9,
  },
  {
    id: 'anthony_jct',
    name: 'Anthony Village',
    district: 'anthony',
    x: 118,
    y: 0,
    z: -52,
    isBusStop: true,
    hasTrafficLight: true,
    baseDemand: 0.78,
  },
  {
    id: 'ikorodu_central',
    name: 'Ikorodu Road (Fadeyi)',
    district: 'ikorodu_rd',
    x: 0,
    y: 0,
    z: 65,
    isBusStop: true,
    hasTrafficLight: true,
    baseDemand: 0.85,
  },
  {
    id: 'yaba_sabo',
    name: 'Yaba / Sabo Market',
    district: 'yaba',
    x: -105,
    y: 0,
    z: 95,
    isBusStop: true,
    isPark: true,
    hasAgbero: true,
    hasTrafficLight: true,
    baseDemand: 0.95,
  },
  {
    id: 'oyingbo_hub',
    name: 'Oyingbo / Iddo Waterfront',
    district: 'oyingbo',
    x: -45,
    y: 0,
    z: 190,
    isBusStop: true,
    isPark: true,
    hasAgbero: true,
    baseDemand: 0.88,
  },
  {
    id: 'tmb_north_approach',
    name: 'Third Mainland North Ramp',
    district: 'third_mainland',
    x: 118,
    y: 0,
    z: 95,
    baseDemand: 0.25,
  },
  {
    id: 'tmb_mid_span',
    name: 'Third Mainland Mid-Lagoon',
    district: 'third_mainland',
    x: 118,
    y: 9.5,
    z: 225,
    baseDemand: 0.0,
  },
  {
    id: 'tmb_south_ramp',
    name: 'Adeniji Adele / Island Ramp',
    district: 'marina_island',
    x: 118,
    y: 0,
    z: 355,
    isIslandRestricted: true,
    hasEnforcementCheckpoint: true,
    baseDemand: 0.45,
  },
  {
    id: 'carter_mid_span',
    name: 'Carter Bridge Waterfront Span',
    district: 'carter_bridge',
    x: -45,
    y: 6.5,
    z: 278,
    baseDemand: 0.0,
  },
  {
    id: 'marina_cms',
    name: 'Marina / CMS (Lagos Island)',
    district: 'marina_island',
    x: -45,
    y: 0,
    z: 368,
    isBusStop: true,
    isIslandRestricted: true,
    hasTrafficLight: true,
    hasEnforcementCheckpoint: true,
    baseDemand: 0.96,
  },
  {
    id: 'vi_adeola',
    name: 'Victoria Island (Adeola Odeku)',
    district: 'victoria_island',
    x: 118,
    y: 0,
    z: 435,
    isBusStop: true,
    isIslandRestricted: true,
    hasTrafficLight: true,
    baseDemand: 0.92,
  },
];

export const LAGOS_ROAD_EDGES: RoadEdge[] = [
  {
    id: 'edge_ojota_maryland',
    from: 'ojota_park',
    to: 'maryland_jct',
    streetName: 'Ikorodu Road (Ojota–Maryland)',
    roadType: 'arterial',
    lanes: 4,
    width: 18,
    speedLimitKmh: 70,
    hasBrtLane: true,
    floodProne: false,
    potholeDensity: 0.25,
    baseTraffic: 0.68,
    bidirectional: true,
    realDistanceKm: 3.2,
  },
  {
    id: 'edge_maryland_anthony',
    from: 'maryland_jct',
    to: 'anthony_jct',
    streetName: 'Anthony Link Road',
    roadType: 'arterial',
    lanes: 2,
    width: 14,
    speedLimitKmh: 60,
    floodProne: false,
    potholeDensity: 0.35,
    baseTraffic: 0.52,
    bidirectional: true,
    realDistanceKm: 2.6,
  },
  {
    id: 'edge_maryland_ikorodu',
    from: 'maryland_jct',
    to: 'ikorodu_central',
    streetName: 'Ikorodu Road Express',
    roadType: 'arterial',
    lanes: 4,
    width: 18,
    speedLimitKmh: 75,
    hasBrtLane: true,
    floodProne: true,
    potholeDensity: 0.3,
    baseTraffic: 0.78,
    bidirectional: true,
    realDistanceKm: 4.5,
  },
  {
    id: 'edge_ikorodu_yaba',
    from: 'ikorodu_central',
    to: 'yaba_sabo',
    streetName: 'Herbert Macaulay Way',
    roadType: 'street',
    lanes: 2,
    width: 13,
    speedLimitKmh: 50,
    floodProne: true,
    potholeDensity: 0.45,
    baseTraffic: 0.74,
    bidirectional: true,
    realDistanceKm: 3.4,
  },
  {
    id: 'edge_maryland_yaba_shortcut',
    from: 'maryland_jct',
    to: 'yaba_sabo',
    streetName: 'Shomolu–Yaba Backstreet',
    roadType: 'street',
    lanes: 2,
    width: 11.5,
    speedLimitKmh: 45,
    floodProne: true,
    potholeDensity: 0.65,
    baseTraffic: 0.34,
    bidirectional: true,
    realDistanceKm: 5.1,
  },
  {
    id: 'edge_ikorodu_oyingbo',
    from: 'ikorodu_central',
    to: 'oyingbo_hub',
    streetName: 'Jibowu–Oyingbo Corridor',
    roadType: 'arterial',
    lanes: 2,
    width: 14,
    speedLimitKmh: 60,
    floodProne: true,
    potholeDensity: 0.4,
    baseTraffic: 0.62,
    bidirectional: true,
    realDistanceKm: 5.4,
  },
  {
    id: 'edge_yaba_oyingbo',
    from: 'yaba_sabo',
    to: 'oyingbo_hub',
    streetName: 'Murtala Muhammed Way',
    roadType: 'street',
    lanes: 2,
    width: 13,
    speedLimitKmh: 50,
    floodProne: true,
    potholeDensity: 0.5,
    baseTraffic: 0.58,
    bidirectional: true,
    realDistanceKm: 2.8,
  },
  {
    id: 'edge_anthony_tmb',
    from: 'anthony_jct',
    to: 'tmb_north_approach',
    streetName: 'Oworonshoki Expressway',
    roadType: 'arterial',
    lanes: 4,
    width: 16,
    speedLimitKmh: 80,
    floodProne: false,
    potholeDensity: 0.18,
    baseTraffic: 0.6,
    bidirectional: true,
    realDistanceKm: 4.9,
  },
  {
    id: 'edge_ikorodu_tmb',
    from: 'ikorodu_central',
    to: 'tmb_north_approach',
    streetName: 'Adekunle Connector',
    roadType: 'arterial',
    lanes: 2,
    width: 14,
    speedLimitKmh: 65,
    floodProne: false,
    potholeDensity: 0.28,
    baseTraffic: 0.55,
    bidirectional: true,
    realDistanceKm: 3.8,
  },
  {
    id: 'edge_tmb_north_mid',
    from: 'tmb_north_approach',
    to: 'tmb_mid_span',
    streetName: 'Third Mainland Bridge (North Span)',
    roadType: 'bridge',
    bridgeKind: 'third_mainland',
    lanes: 4,
    width: 16.5,
    speedLimitKmh: 85,
    floodProne: false,
    potholeDensity: 0.12,
    baseTraffic: 0.72,
    bidirectional: true,
    realDistanceKm: 5.9,
  },
  {
    id: 'edge_tmb_mid_south',
    from: 'tmb_mid_span',
    to: 'tmb_south_ramp',
    streetName: 'Third Mainland Bridge (Lagoon Span)',
    roadType: 'bridge',
    bridgeKind: 'third_mainland',
    lanes: 4,
    width: 16.5,
    speedLimitKmh: 85,
    floodProne: false,
    potholeDensity: 0.12,
    baseTraffic: 0.72,
    bidirectional: true,
    realDistanceKm: 5.9,
  },
  {
    id: 'edge_oyingbo_carter',
    from: 'oyingbo_hub',
    to: 'carter_mid_span',
    streetName: 'Carter Bridge (Iddo Approach)',
    roadType: 'bridge',
    bridgeKind: 'carter',
    lanes: 2,
    width: 13.5,
    speedLimitKmh: 55,
    floodProne: false,
    potholeDensity: 0.32,
    baseTraffic: 0.65,
    bidirectional: true,
    realDistanceKm: 2.8,
  },
  {
    id: 'edge_carter_marina',
    from: 'carter_mid_span',
    to: 'marina_cms',
    streetName: 'Carter Bridge (Idumota–Marina)',
    roadType: 'bridge',
    bridgeKind: 'carter',
    lanes: 2,
    width: 13.5,
    speedLimitKmh: 55,
    floodProne: false,
    potholeDensity: 0.3,
    baseTraffic: 0.7,
    bidirectional: true,
    realDistanceKm: 2.8,
  },
  {
    id: 'edge_marina_adeniji',
    from: 'marina_cms',
    to: 'tmb_south_ramp',
    streetName: 'Marina Ring Road (Island Restricted)',
    roadType: 'island_restricted',
    lanes: 4,
    width: 16,
    speedLimitKmh: 65,
    floodProne: false,
    potholeDensity: 0.1,
    baseTraffic: 0.6,
    bidirectional: true,
    realDistanceKm: 3.1,
  },
  {
    id: 'edge_adeniji_vi',
    from: 'tmb_south_ramp',
    to: 'vi_adeola',
    streetName: 'Ahmadu Bello Way (Island Restricted)',
    roadType: 'island_restricted',
    lanes: 4,
    width: 16,
    speedLimitKmh: 70,
    floodProne: false,
    potholeDensity: 0.08,
    baseTraffic: 0.64,
    bidirectional: true,
    realDistanceKm: 3.8,
  },
  {
    id: 'edge_marina_vi',
    from: 'marina_cms',
    to: 'vi_adeola',
    streetName: 'Broad Street – Victoria Island Causeway',
    roadType: 'island_restricted',
    lanes: 2,
    width: 14,
    speedLimitKmh: 60,
    floodProne: false,
    potholeDensity: 0.1,
    baseTraffic: 0.58,
    bidirectional: true,
    realDistanceKm: 4.2,
  },
];

export const NODE_MAP: Record<string, RoadNode> = Object.fromEntries(
  LAGOS_ROAD_NODES.map((n) => [n.id, n]),
);

export const EDGE_MAP: Record<string, RoadEdge> = Object.fromEntries(
  LAGOS_ROAD_EDGES.map((e) => [e.id, e]),
);

export function getEdgeLength(edge: RoadEdge): number {
  const a = NODE_MAP[edge.from];
  const b = NODE_MAP[edge.to];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Computes ground/road elevation at world (x, z), supporting Third Mainland & Carter Bridge ramps.
 */
export function getRoadElevationAt(x: number, z: number): number {
  // Check Third Mainland Bridge elevated corridor (x near 118, z between 95 and 355)
  if (Math.abs(x - 118) < 12 && z >= 95 && z <= 355) {
    const mid = 225;
    const halfSpan = 130;
    const norm = Math.max(0, 1 - Math.abs(z - mid) / halfSpan);
    // Smooth cosine arch peaking at 9.5m
    return 9.5 * Math.sin(norm * Math.PI * 0.5);
  }
  // Check Carter Bridge elevated corridor (x near -45, z between 190 and 368)
  if (Math.abs(x - -45) < 10 && z >= 190 && z <= 368) {
    const mid = 278;
    const halfSpan = 89;
    const norm = Math.max(0, 1 - Math.abs(z - mid) / halfSpan);
    return 6.5 * Math.sin(norm * Math.PI * 0.5);
  }
  return 0;
}

/** Returns whether world (x, z) is inside Lagos Lagoon water (not on mainland, island, or bridges) */
export function isOverLagoonWater(x: number, z: number): boolean {
  return z > 205 && z < 342;
}

/** Returns whether (x, z) is inside the Yellow Danfo prohibited Lagos Island / VI zone */
export function isInIslandRestrictedZone(x: number, z: number): boolean {
  return z >= 348 && x >= -120 && x <= 210;
}

/** Stop a prohibited vehicle on the mainland side of the island line and mark it for a LASTMA citation. */
export function resolveIslandBarrier(params: {
  x: number;
  z: number;
  prohibited: boolean;
}): { x: number; z: number; blocked: boolean } {
  if (!params.prohibited || !isInIslandRestrictedZone(params.x, params.z)) {
    return { x: params.x, z: params.z, blocked: false };
  }
  return { x: params.x, z: 346, blocked: true };
}

/** Find nearest road node and edge to a world coordinate */
export function findNearestLocation(x: number, z: number): {
  nearestNode: RoadNode;
  nearestEdge: RoadEdge;
  distanceToEdge: number;
  district: DistrictId;
} {
  let nearestNode = LAGOS_ROAD_NODES[0];
  let minNodeDist = Infinity;
  for (const node of LAGOS_ROAD_NODES) {
    const d = Math.hypot(x - node.x, z - node.z);
    if (d < minNodeDist) {
      minNodeDist = d;
      nearestNode = node;
    }
  }

  let nearestEdge = LAGOS_ROAD_EDGES[0];
  let minEdgeDist = Infinity;
  for (const edge of LAGOS_ROAD_EDGES) {
    const a = NODE_MAP[edge.from];
    const b = NODE_MAP[edge.to];
    const dist = pointToSegmentDistance(x, z, a.x, a.z, b.x, b.z);
    if (dist < minEdgeDist) {
      minEdgeDist = dist;
      nearestEdge = edge;
    }
  }

  return {
    nearestNode,
    nearestEdge,
    distanceToEdge: minEdgeDist,
    district: nearestNode.district,
  };
}

export function pointToSegmentDistance(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  const projX = ax + t * vx;
  const projZ = az + t * vz;
  return Math.hypot(px - projX, pz - projZ);
}

/** A Keke may use mainland streets. Third Mainland and Carter are closed to it. */
export function kekeTurnedBackFromBridge(params: {
  vehicleClass: VehicleClassId;
  x: number;
  z: number;
}): boolean {
  if (params.vehicleClass !== 'keke_napep') return false;
  const loc = findNearestLocation(params.x, params.z);
  return loc.nearestEdge.roadType === 'bridge' && loc.distanceToEdge < 7;
}

function kekeCanLeaveAt(nodeId: string): boolean {
  const node = NODE_MAP[nodeId];
  if (!node || node.isIslandRestricted) return false;
  return LAGOS_ROAD_EDGES.some((edge) => {
    if (edge.from !== nodeId && edge.to !== nodeId) return false;
    return edge.roadType !== 'bridge' && edge.roadType !== 'island_restricted';
  });
}

/** Mainland end of the bridge a Keke has entered, so it is not left stranded on the span. */
export function kekeBridgeEscapePoint(x: number, z: number): { x: number; z: number } | null {
  if (!kekeTurnedBackFromBridge({ vehicleClass: 'keke_napep', x, z })) return null;
  const loc = findNearestLocation(x, z);
  const ends = [NODE_MAP[loc.nearestEdge.from], NODE_MAP[loc.nearestEdge.to]].filter(Boolean);
  const legal = ends.filter((node) => kekeCanLeaveAt(node.id));
  const pool = legal.length > 0 ? legal : ends;
  pool.sort(
    (a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z),
  );
  const target = pool[0];
  if (!target) return null;
  return { x: target.x, z: target.z };
}

export type DistanceMeasurementBasis =
  | 'measured_epsg32631_geodata'
  | 'published_bridge_length_split_estimate'
  | 'calibrated_corridor_estimate';

export interface RoadDistanceProvenanceEntry {
  edgeId: string;
  streetName: string;
  realDistanceKm: number;
  basis: DistanceMeasurementBasis;
  notes: string;
}

/**
 * Explicit distance provenance for every macro corridor in `LAGOS_ROAD_EDGES`.
 * - Local Oshodi road/lane geometry (`public/assets/world/oshodi_v9/oshodi_v9_lanes.json`)
 *   is directly measured in metric EPSG:32631 coordinates from `oshodi_core_road_graph_v3.json`.
 * - Macro city-wide corridors in `LAGOS_ROAD_EDGES` below remain calibrated corridor estimates
 *   (with Third Mainland Bridge's 11.8 km total matching the published civil bridge span, split
 *   5.9 km + 5.9 km across its two graph segments).
 */
export const LAGOS_ROAD_DISTANCE_PROVENANCE: readonly RoadDistanceProvenanceEntry[] = [
  { edgeId: 'edge_ojota_maryland', streetName: 'Ikorodu Road (Ojota–Maryland)', realDistanceKm: 3.2, basis: 'calibrated_corridor_estimate', notes: 'Calibrated urban driving corridor estimate along Ikorodu Rd.' },
  { edgeId: 'edge_maryland_anthony', streetName: 'Anthony Link Road', realDistanceKm: 2.6, basis: 'calibrated_corridor_estimate', notes: 'Calibrated urban driving corridor estimate between Maryland and Anthony.' },
  { edgeId: 'edge_maryland_ikorodu', streetName: 'Ikorodu Road Express', realDistanceKm: 4.5, basis: 'calibrated_corridor_estimate', notes: 'Calibrated corridor estimate Maryland to Fadeyi.' },
  { edgeId: 'edge_ikorodu_yaba', streetName: 'Herbert Macaulay Way', realDistanceKm: 3.4, basis: 'calibrated_corridor_estimate', notes: 'Calibrated corridor estimate Fadeyi to Yaba/Sabo.' },
  { edgeId: 'edge_maryland_yaba_shortcut', streetName: 'Shomolu–Yaba Backstreet', realDistanceKm: 5.1, basis: 'calibrated_corridor_estimate', notes: 'Calibrated inner-street corridor estimate via Shomolu.' },
  { edgeId: 'edge_ikorodu_oyingbo', streetName: 'Jibowu–Oyingbo Corridor', realDistanceKm: 5.4, basis: 'calibrated_corridor_estimate', notes: 'Calibrated corridor estimate Fadeyi/Jibowu to Oyingbo.' },
  { edgeId: 'edge_yaba_oyingbo', streetName: 'Murtala Muhammed Way', realDistanceKm: 2.8, basis: 'calibrated_corridor_estimate', notes: 'Calibrated corridor estimate Yaba/Sabo to Oyingbo.' },
  { edgeId: 'edge_anthony_tmb', streetName: 'Oworonshoki Expressway', realDistanceKm: 4.9, basis: 'calibrated_corridor_estimate', notes: 'Calibrated expressway corridor estimate Anthony to TMB north ramp.' },
  { edgeId: 'edge_ikorodu_tmb', streetName: 'Adekunle Connector', realDistanceKm: 3.8, basis: 'calibrated_corridor_estimate', notes: 'Calibrated connector estimate Ikorodu Rd to TMB ramp.' },
  { edgeId: 'edge_tmb_north_mid', streetName: 'Third Mainland Bridge (North Span)', realDistanceKm: 5.9, basis: 'published_bridge_length_split_estimate', notes: 'Half of published ~11.8 km Third Mainland Bridge span.' },
  { edgeId: 'edge_tmb_mid_south', streetName: 'Third Mainland Bridge (Lagoon Span)', realDistanceKm: 5.9, basis: 'published_bridge_length_split_estimate', notes: 'Half of published ~11.8 km Third Mainland Bridge span.' },
  { edgeId: 'edge_oyingbo_carter', streetName: 'Carter Bridge (Iddo Approach)', realDistanceKm: 2.8, basis: 'calibrated_corridor_estimate', notes: 'Urban corridor estimate (Oyingbo–Iddo–approach; exceeds ~1.5 km bridge deck alone).' },
  { edgeId: 'edge_carter_marina', streetName: 'Carter Bridge (Idumota–Marina)', realDistanceKm: 2.8, basis: 'calibrated_corridor_estimate', notes: 'Urban corridor estimate (bridge exit–Idumota–Marina CMS).' },
  { edgeId: 'edge_marina_adeniji', streetName: 'Marina Ring Road (Island Restricted)', realDistanceKm: 3.1, basis: 'calibrated_corridor_estimate', notes: 'Calibrated Lagos Island ring corridor estimate.' },
  { edgeId: 'edge_adeniji_vi', streetName: 'Ahmadu Bello Way (Island Restricted)', realDistanceKm: 3.8, basis: 'calibrated_corridor_estimate', notes: 'Calibrated Adeniji Adele to Victoria Island corridor estimate.' },
  { edgeId: 'edge_marina_vi', streetName: 'Broad Street – Victoria Island Causeway', realDistanceKm: 4.2, basis: 'calibrated_corridor_estimate', notes: 'Calibrated Marina CMS to Victoria Island corridor estimate.' },
];

/** Returns calibrated real Lagos road length in meters (never compressed world units). */
export function getCalibratedEdgeDistanceM(edge: RoadEdge): number {
  return edge.realDistanceKm ? Math.round(edge.realDistanceKm * 1000) : Math.round(getEdgeLength(edge) * 26);
}

/** Check whether a given vehicle class is restricted on an edge */
export function isEdgeRestrictedForVehicle(edge: RoadEdge, vehicleClass: VehicleClassId): boolean {
  const spec = VEHICLE_SPECS[vehicleClass];
  const touchesIslandRestricted =
    edge.roadType === 'island_restricted' ||
    Boolean(NODE_MAP[edge.to]?.isIslandRestricted) ||
    Boolean(NODE_MAP[edge.from]?.isIslandRestricted);
  if (touchesIslandRestricted && spec.prohibitedOnIslandRestricted) {
    return true;
  }
  if (edge.roadType === 'bridge' && vehicleClass === 'keke_napep') {
    return true;
  }
  return false;
}

/**
 * Dijkstra pathfinder across the Lagos road network.
 * Supports primary (fastest) and alternative (avoid congestion/flood) route planning.
 */
export function computeRoutePlan(params: {
  fromNodeId: string;
  toNodeId: string;
  vehicleClass: VehicleClassId;
  weather: WeatherType;
  rushHourMultiplier: number;
  avoidCongestion?: boolean;
  edges?: readonly RoadEdge[];
}): RoutePlan | null {
  const {
    fromNodeId,
    toNodeId,
    vehicleClass,
    weather,
    rushHourMultiplier,
    avoidCongestion,
    edges = LAGOS_ROAD_EDGES,
  } = params;
  if (!NODE_MAP[fromNodeId] || !NODE_MAP[toNodeId]) return null;

  const isFlooding = weather === 'heavy_rain';
  const dist: Record<string, number> = {};
  const prev: Record<string, { nodeId: string; edge: RoadEdge } | null> = {};
  const unvisited = new Set<string>();

  for (const node of LAGOS_ROAD_NODES) {
    dist[node.id] = Infinity;
    prev[node.id] = null;
    unvisited.add(node.id);
  }
  dist[fromNodeId] = 0;

  while (unvisited.size > 0) {
    let curr: string | null = null;
    let best = Infinity;
    for (const id of unvisited) {
      if (dist[id] < best) {
        best = dist[id];
        curr = id;
      }
    }
    if (!curr || best === Infinity) break;
    unvisited.delete(curr);
    if (curr === toNodeId) break;

    for (const edge of edges) {
      let nextId: string | null = null;
      if (edge.from === curr) nextId = edge.to;
      else if (edge.bidirectional && edge.to === curr) nextId = edge.from;
      if (!nextId || !unvisited.has(nextId)) continue;

      const lengthM = getCalibratedEdgeDistanceM(edge);
      const congestion = Math.min(0.95, edge.baseTraffic * rushHourMultiplier);
      const flooded = Boolean(edge.floodProne && isFlooding);
      const restricted = isEdgeRestrictedForVehicle(edge, vehicleClass);
      if (restricted) {
        continue;
      }

      const speedMps = (edge.speedLimitKmh / 3.6) * (1 - congestion * 0.55) * (flooded ? 0.55 : 1);
      let weight = lengthM / Math.max(3, speedMps);
      if (avoidCongestion) {
        weight *= 1 + congestion * 1.4;
      }
      if (flooded) {
        weight *= 1.65;
      }

      const alt = dist[curr] + weight;
      if (alt < dist[nextId]) {
        dist[nextId] = alt;
        prev[nextId] = { nodeId: curr, edge };
      }
    }
  }

  if (fromNodeId !== toNodeId && !prev[toNodeId]) return null;

  const nodeIds: string[] = [];
  const steps: RouteStep[] = [];
  let cursor: string | null = toNodeId;
  while (cursor) {
    nodeIds.unshift(cursor);
    const p: { nodeId: string; edge: RoadEdge } | null | undefined = prev[cursor];
    if (!p) break;
    const congestion = Math.min(0.95, p.edge.baseTraffic * rushHourMultiplier);
    const flooded = Boolean(p.edge.floodProne && isFlooding);
    const restricted = isEdgeRestrictedForVehicle(p.edge, vehicleClass);
    const speedMps = (p.edge.speedLimitKmh / 3.6) * (1 - congestion * 0.55) * (flooded ? 0.55 : 1);
    const realM = getCalibratedEdgeDistanceM(p.edge);
    steps.unshift({
      edgeId: p.edge.id,
      fromNodeId: p.nodeId,
      toNodeId: cursor,
      streetName: p.edge.streetName,
      distanceM: realM,
      estimatedSec: Math.round(realM / Math.max(3.5, speedMps)),
      isRestrictedForVehicle: restricted,
      isFlooded: flooded,
      congestionLevel: congestion,
    });
    cursor = p.nodeId;
  }

  const totalDistanceM = steps.reduce((acc, s) => acc + s.distanceM, 0);
  const totalSec = steps.reduce((acc, s) => acc + s.estimatedSec, 0);
  const hasRestrictionWarning = steps.some((s) => s.isRestrictedForVehicle);
  const hasFloodWarning = steps.some((s) => s.isFlooded);
  const hasCongestionWarning = steps.some((s) => s.congestionLevel > 0.72);

  let conductorNote = 'Road clear, Oga — steady cruise.';
  if (hasFloodWarning) {
    conductorNote = 'Heavy rain don flood low-lying gutter ahead — watch engine water level and slow down!';
  } else if (hasCongestionWarning) {
    conductorNote = 'Go-slow heavy for main expressway! Consider Anthony or Shomolu backstreet shortcut.';
  }

  return {
    id: `route_${fromNodeId}_${toNodeId}_${avoidCongestion ? 'alt' : 'fast'}`,
    label: avoidCongestion ? 'Shortcut / Low-Traffic Route' : 'Recommended Corridor',
    destinationNodeId: toNodeId,
    destinationName: NODE_MAP[toNodeId].name,
    nodeIds,
    steps,
    totalDistanceM,
    estimatedMinutes: Math.max(1, Math.round(totalSec / 60)),
    hasRestrictionWarning,
    hasFloodWarning,
    hasCongestionWarning,
    conductorNote,
  };
}

/** Next street on an already computed route, based on the closest node to the driver. */
export function nextRouteInstruction(
  route: RoutePlan,
  x: number,
  z: number,
): { streetName: string; distanceToTurnM: number } | null {
  if (route.steps.length === 0 || route.nodeIds.length < 2) return null;
  let closestIndex = 0;
  let closest = Infinity;
  for (let i = 0; i < route.nodeIds.length; i++) {
    const node = NODE_MAP[route.nodeIds[i]];
    if (!node) continue;
    const distance = Math.hypot(x - node.x, z - node.z);
    if (distance < closest) {
      closest = distance;
      closestIndex = i;
    }
  }
  const step = route.steps[Math.min(closestIndex, route.steps.length - 1)];
  if (!step) return null;
  const target = NODE_MAP[step.toNodeId];
  return {
    streetName: step.streetName,
    distanceToTurnM: target
      ? Math.round(Math.hypot(x - target.x, z - target.z))
      : step.distanceM,
  };
}

/**
 * Computes Fastest, Shortest, and Low-Traffic / Shortcut routes factoring in
 * traffic segments and road-condition defects (potholes, roadworks, flood closures).
 */
export function computeAlternativeRoutes(params: {
  fromNodeId: string;
  toNodeId: string;
  vehicleClass: VehicleClassId;
  weather: WeatherType;
  rushHourMultiplier: number;
  trafficSegments?: Record<string, TrafficSegmentStatus>;
  roadConditions?: RoadConditionDefect[];
  edges?: readonly RoadEdge[];
}): { preference: RoutePreference; label: string; route: RoutePlan }[] {
  const {
    fromNodeId,
    toNodeId,
    vehicleClass,
    weather,
    rushHourMultiplier,
    trafficSegments,
    roadConditions,
    edges = LAGOS_ROAD_EDGES,
  } = params;
  if (!NODE_MAP[fromNodeId] || !NODE_MAP[toNodeId]) return [];

  const runForPref = (pref: RoutePreference): RoutePlan | null => {
    const isFlooding = weather === 'heavy_rain';
    const dist: Record<string, number> = {};
    const prev: Record<string, { nodeId: string; edge: RoadEdge } | null> = {};
    const unvisited = new Set<string>();
    for (const node of LAGOS_ROAD_NODES) {
      dist[node.id] = Infinity;
      prev[node.id] = null;
      unvisited.add(node.id);
    }
    dist[fromNodeId] = 0;

    while (unvisited.size > 0) {
      let curr: string | null = null;
      let best = Infinity;
      for (const id of unvisited) {
        if (dist[id] < best) {
          best = dist[id];
          curr = id;
        }
      }
      if (!curr || best === Infinity) break;
      unvisited.delete(curr);
      if (curr === toNodeId) break;

      for (const edge of edges) {
        let nextId: string | null = null;
        if (edge.from === curr) nextId = edge.to;
        else if (edge.bidirectional && edge.to === curr) nextId = edge.from;
        if (!nextId || !unvisited.has(nextId)) continue;
        if (isEdgeRestrictedForVehicle(edge, vehicleClass)) continue;

        const defects = (roadConditions ?? []).filter((d) => d.edgeId === edge.id);
        const closed = defects.some((d) => d.kind === 'temp_closure');
        if (closed) continue;

        const lengthM = getCalibratedEdgeDistanceM(edge);
        const seg = trafficSegments?.[edge.id];
        const congestion = seg
          ? seg.congestion
          : Math.min(0.95, edge.baseTraffic * rushHourMultiplier);
        const flooded = Boolean(
          (edge.floodProne && isFlooding) || defects.some((d) => d.kind === 'flooded_road'),
        );
        const defectSpeedMult = defects.reduce((acc, d) => Math.min(acc, d.speedMultiplier), 1);
        const speedMps =
          (edge.speedLimitKmh / 3.6) *
          (1 - congestion * 0.55) *
          (flooded ? 0.55 : 1) *
          Math.max(0.25, defectSpeedMult);

        let weight: number;
        if (pref === 'shortest') {
          weight = lengthM;
        } else if (pref === 'low_traffic') {
          weight = (lengthM / Math.max(3, speedMps)) * (1 + congestion * 2.2) * (flooded ? 1.9 : 1);
        } else {
          weight = (lengthM / Math.max(3, speedMps)) * (flooded ? 1.5 : 1);
        }
        const alt = dist[curr] + weight;
        if (alt < dist[nextId]) {
          dist[nextId] = alt;
          prev[nextId] = { nodeId: curr, edge };
        }
      }
    }

    if (fromNodeId !== toNodeId && !prev[toNodeId]) return null;
    const nodeIds: string[] = [];
    const steps: RouteStep[] = [];
    let cursor: string | null = toNodeId;
    while (cursor) {
      nodeIds.unshift(cursor);
      const p: { nodeId: string; edge: RoadEdge } | null | undefined = prev[cursor];
      if (!p) break;
      const seg = trafficSegments?.[p.edge.id];
      const congestion = seg
        ? seg.congestion
        : Math.min(0.95, p.edge.baseTraffic * rushHourMultiplier);
      const flooded = Boolean(p.edge.floodProne && isFlooding);
      const speedMps = (p.edge.speedLimitKmh / 3.6) * (1 - congestion * 0.55) * (flooded ? 0.55 : 1);
      const realM = getCalibratedEdgeDistanceM(p.edge);
      steps.unshift({
        edgeId: p.edge.id,
        fromNodeId: p.nodeId,
        toNodeId: cursor,
        streetName: p.edge.streetName,
        distanceM: realM,
        estimatedSec: Math.round(realM / Math.max(3.5, speedMps)),
        isRestrictedForVehicle: false,
        isFlooded: flooded,
        congestionLevel: congestion,
      });
      cursor = p.nodeId;
    }

    const totalDistanceM = steps.reduce((acc, s) => acc + s.distanceM, 0);
    const totalSec = steps.reduce((acc, s) => acc + s.estimatedSec, 0);
    const labelMap: Record<RoutePreference, string> = {
      fastest: 'Fastest Route',
      shortest: 'Shortest Distance',
      low_traffic: 'Low-Traffic Shortcut',
    };
    return {
      id: `route_${fromNodeId}_${toNodeId}_${pref}`,
      label: labelMap[pref],
      destinationNodeId: toNodeId,
      destinationName: NODE_MAP[toNodeId].name,
      nodeIds,
      steps,
      totalDistanceM,
      estimatedMinutes: Math.max(1, Math.round(totalSec / 60)),
      hasRestrictionWarning: false,
      hasFloodWarning: steps.some((s) => s.isFlooded),
      hasCongestionWarning: steps.some((s) => s.congestionLevel > 0.7),
      conductorNote:
        pref === 'low_traffic'
          ? 'Avoids main expressway go-slow — watch for uneven backstreet patches.'
          : pref === 'shortest'
            ? 'Direct shortest path — may hit heavier traffic or puddles.'
            : 'Balanced fastest corridor under current road & traffic conditions.',
    };
  };

  const results: { preference: RoutePreference; label: string; route: RoutePlan }[] = [];
  for (const pref of ['fastest', 'shortest', 'low_traffic'] as RoutePreference[]) {
    const r = runForPref(pref);
    if (r) results.push({ preference: pref, label: r.label, route: r });
  }
  return results;
}

/** Detects whether the player deviated > thresholdM from every active route segment. */
export function detectOffRoute(
  route: RoutePlan | null,
  playerX: number,
  playerZ: number,
  thresholdM = 42,
): boolean {
  if (!route || route.nodeIds.length < 2) return false;
  let minDist = Infinity;
  for (let i = 0; i < route.nodeIds.length - 1; i++) {
    const a = NODE_MAP[route.nodeIds[i]];
    const b = NODE_MAP[route.nodeIds[i + 1]];
    if (!a || !b) continue;
    const d = pointToSegmentDistance(playerX, playerZ, a.x, a.z, b.x, b.z);
    if (d < minDist) minDist = d;
  }
  return minDist > thresholdM;
}

/** Produces a Google Maps–style upcoming turn instruction with direction arrow & ETA. */
export function turnInstructionForStep(
  route: RoutePlan | null,
  playerX: number,
  playerZ: number,
): TurnInstruction | null {
  if (!route || route.steps.length === 0 || route.nodeIds.length < 2) return null;
  const dest = NODE_MAP[route.destinationNodeId];
  if (dest && Math.hypot(playerX - dest.x, playerZ - dest.z) < 28) {
    return {
      direction: 'arrive',
      streetName: dest.name,
      distanceToTurnM: Math.round(Math.hypot(playerX - dest.x, playerZ - dest.z)),
      etaMinutes: 0,
    };
  }
  let closestIdx = 0;
  let closest = Infinity;
  for (let i = 0; i < route.nodeIds.length; i++) {
    const n = NODE_MAP[route.nodeIds[i]];
    if (!n) continue;
    const d = Math.hypot(playerX - n.x, playerZ - n.z);
    if (d < closest) {
      closest = d;
      closestIdx = i;
    }
  }
  const stepIdx = Math.min(closestIdx, route.steps.length - 1);
  const currStep = route.steps[stepIdx];
  const nextStep = route.steps[stepIdx + 1];
  const target = NODE_MAP[currStep.toNodeId];
  const distToTurn = target ? Math.round(Math.hypot(playerX - target.x, playerZ - target.z)) : currStep.distanceM;

  let direction: TurnInstruction['direction'] = 'straight';
  if (nextStep) {
    const a = NODE_MAP[currStep.fromNodeId];
    const b = NODE_MAP[currStep.toNodeId];
    const c = NODE_MAP[nextStep.toNodeId];
    if (a && b && c) {
      const v1x = b.x - a.x;
      const v1z = b.z - a.z;
      const v2x = c.x - b.x;
      const v2z = c.z - b.z;
      const cross = v1x * v2z - v1z * v2x;
      if (cross > 180) direction = 'right';
      else if (cross < -180) direction = 'left';
    }
  }

  return {
    direction,
    streetName: nextStep ? nextStep.streetName : currStep.streetName,
    distanceToTurnM: distToTurn,
    etaMinutes: route.estimatedMinutes,
  };
}
