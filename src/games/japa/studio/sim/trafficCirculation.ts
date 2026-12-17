import { AABB2D, CityId, WeatherMode } from '../contracts/types';

export type TrafficLaneId =
  | 'boulevard_north'
  | 'boulevard_south'
  | 'cross_east'
  | 'cross_west';

export type TrafficSignalPhase = 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow';

export type TrafficAiState =
  | 'cruising'
  | 'yielding_signal'
  | 'yielding_crosswalk'
  | 'yielding_obstacle'
  | 'following';

export interface TrafficVehicleTemplate {
  templateId: string;
  assetId: string;
  displayName: string;
  colorHex: number;
  accentHex: number;
  halfWidth: number;
  halfLength: number;
  cruiseSpeed: number; // m/s
}

export interface TrafficVehicleAgent {
  id: string;
  cityId: CityId;
  templateId: string;
  assetId: string;
  displayName: string;
  colorHex: number;
  accentHex: number;
  laneId: TrafficLaneId;
  axis: 'z' | 'x';
  direction: 1 | -1;
  laneCoord: number; // fixed x for z-lanes, fixed z for x-lanes
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  cruiseSpeed: number;
  halfWidth: number;
  halfLength: number;
  wheelSpin: number;
  isBraking: boolean;
  aiState: TrafficAiState;
  visibilityBlend: number;
}

export interface TrafficObstacle {
  x: number;
  z: number;
  halfWidth: number;
  halfLength: number;
}

export interface CrossingPedestrianRef {
  x: number;
  z: number;
  isCrossing: boolean;
}

export interface TrafficStepInput {
  cityId: CityId;
  timeOfDay: number;
  weather: WeatherMode;
  playerX: number;
  playerZ: number;
  isPlayerOutdoors: boolean;
  playerVehicles: TrafficObstacle[];
  pedestrians: CrossingPedestrianRef[];
}

export interface TrafficCirculationState {
  cityId: CityId;
  driveSide: 'right' | 'left';
  signalPhase: TrafficSignalPhase;
  signalTimer: number;
  vehicles: TrafficVehicleAgent[];
  nextSerial: number;
  rngState: number;
  targetCount: number;
}

export interface TrafficStepResult {
  spawned: TrafficVehicleAgent[];
  despawnedIds: string[];
  signalPhase: TrafficSignalPhase;
}

export const TRAFFIC_BOULEVARD_LIMIT = 64;
export const TRAFFIC_CROSSROAD_LIMIT = 64;
export const INTERSECTION_CENTER_Z = -30;
export const CROSSWALK_NORTH_Z = -22;
export const CROSSWALK_SOUTH_Z = 22;

const SIGNAL_DURATIONS: Record<TrafficSignalPhase, number> = {
  ns_green: 11.5,
  ns_yellow: 2.2,
  ew_green: 8.5,
  ew_yellow: 2.2,
};

const NEXT_SIGNAL_PHASE: Record<TrafficSignalPhase, TrafficSignalPhase> = {
  ns_green: 'ns_yellow',
  ns_yellow: 'ew_green',
  ew_green: 'ew_yellow',
  ew_yellow: 'ns_green',
};

const CITY_TRAFFIC_FLEETS: Record<'lagos' | 'london' | 'atlanta', readonly TrafficVehicleTemplate[]> = {
  lagos: [
    {
      templateId: 'lagos_danfo',
      assetId: 'veh:lagos_danfo_v1',
      displayName: 'Danfo Commuter',
      colorHex: 0xf2c22e,
      accentHex: 0x1b1b1b,
      halfWidth: 1.08,
      halfLength: 2.85,
      cruiseSpeed: 7.4,
    },
    {
      templateId: 'lagos_sedan_blue',
      assetId: 'veh:sedan_city_v1',
      displayName: 'Lagos Ride Saloon',
      colorHex: 0x244668,
      accentHex: 0xd9dee6,
      halfWidth: 0.94,
      halfLength: 2.25,
      cruiseSpeed: 8.8,
    },
    {
      templateId: 'lagos_suv_silver',
      assetId: 'veh:us_suv_v1',
      displayName: 'VI Executive SUV',
      colorHex: 0x6f7a85,
      accentHex: 0x22262c,
      halfWidth: 1.02,
      halfLength: 2.45,
      cruiseSpeed: 8.4,
    },
    {
      templateId: 'lagos_korope',
      assetId: 'veh:lagos_korope_v1',
      displayName: 'Korope',
      colorHex: 0xf4f1ea,
      accentHex: 0x1d6b52,
      halfWidth: 0.95,
      halfLength: 2.3,
      cruiseSpeed: 7.6,
    },
    {
      templateId: 'lagos_keke',
      assetId: 'veh:lagos_keke_v1',
      displayName: 'Keke Napep',
      colorHex: 0x2c8a4b,
      accentHex: 0xf2c22e,
      halfWidth: 0.72,
      halfLength: 1.35,
      cruiseSpeed: 6.8,
    },
    {
      templateId: 'lagos_sedan_wine',
      assetId: 'veh:sedan_city_v1',
      displayName: 'Island Express',
      colorHex: 0x7b2d3b,
      accentHex: 0xe2dfd7,
      halfWidth: 0.94,
      halfLength: 2.25,
      cruiseSpeed: 8.6,
    },
  ],
  london: [
    {
      templateId: 'london_black_cab',
      assetId: 'veh:sedan_city_v1',
      displayName: 'Hackney Black Cab',
      colorHex: 0x1a1e24,
      accentHex: 0xc9d0d8,
      halfWidth: 0.94,
      halfLength: 2.25,
      cruiseSpeed: 7.9,
    },
    {
      templateId: 'london_red_bus',
      assetId: 'veh:london_doubledecker_v1',
      displayName: 'London Red Bus',
      colorHex: 0xb82222,
      accentHex: 0xe6dfd3,
      halfWidth: 1.18,
      halfLength: 3.35,
      cruiseSpeed: 6.4,
    },
    {
      templateId: 'london_saloon_green',
      assetId: 'veh:sedan_city_v1',
      displayName: 'Shoreditch Saloon',
      colorHex: 0x244237,
      accentHex: 0xd0d4d8,
      halfWidth: 0.94,
      halfLength: 2.25,
      cruiseSpeed: 8.3,
    },
    {
      templateId: 'london_suv_slate',
      assetId: 'veh:us_suv_v1',
      displayName: 'Thames Crossover',
      colorHex: 0x3b4450,
      accentHex: 0xcfd5dc,
      halfWidth: 1.02,
      halfLength: 2.45,
      cruiseSpeed: 8.0,
    },
  ],
  atlanta: [
    {
      templateId: 'atlanta_suv_navy',
      assetId: 'veh:us_suv_v1',
      displayName: 'Midtown Crossover',
      colorHex: 0x314659,
      accentHex: 0xd6dce2,
      halfWidth: 1.02,
      halfLength: 2.45,
      cruiseSpeed: 9.0,
    },
    {
      templateId: 'atlanta_sedan_crimson',
      assetId: 'veh:sedan_city_v1',
      displayName: 'Peachtree Coupe',
      colorHex: 0xa42b26,
      accentHex: 0x1d2026,
      halfWidth: 0.94,
      halfLength: 2.25,
      cruiseSpeed: 9.4,
    },
    {
      templateId: 'atlanta_sedan_pearl',
      assetId: 'veh:sedan_city_v1',
      displayName: 'Atlanta Rideshare',
      colorHex: 0xd9dde2,
      accentHex: 0x232830,
      halfWidth: 0.94,
      halfLength: 2.25,
      cruiseSpeed: 8.8,
    },
    {
      templateId: 'atlanta_suv_forest',
      assetId: 'veh:us_suv_v1',
      displayName: 'Piedmont Utility SUV',
      colorHex: 0x2e4a3d,
      accentHex: 0xd2d6dc,
      halfWidth: 1.02,
      halfLength: 2.45,
      cruiseSpeed: 8.6,
    },
  ],
};

export function getCityDriveSide(cityId: CityId): 'right' | 'left' {
  return cityId === 'london' ? 'left' : 'right';
}

export function getTrafficFleet(cityId: CityId): readonly TrafficVehicleTemplate[] {
  if (cityId === 'london') return CITY_TRAFFIC_FLEETS.london;
  if (cityId === 'atlanta') return CITY_TRAFFIC_FLEETS.atlanta;
  return CITY_TRAFFIC_FLEETS.lagos;
}

export function computeTargetTrafficCount(
  cityId: CityId,
  timeOfDay: number,
  weather: WeatherMode,
): number {
  const h = ((timeOfDay % 24) + 24) % 24;
  let base = cityId === 'lagos' ? 7 : 6;
  if (h >= 7.0 && h <= 20.5) {
    base = cityId === 'lagos' ? 7 : 6;
  } else if (h > 20.5 && h <= 23.25) {
    base = 5;
  } else {
    base = 4;
  }
  if (weather === 'rain') {
    return Math.max(3, base - 1);
  }
  return base;
}

interface LaneGeometry {
  laneId: TrafficLaneId;
  axis: 'z' | 'x';
  direction: 1 | -1;
  laneCoord: number;
  heading: number;
  spawnPos: number;
  despawnLimit: number;
  stopLinePos: number;
}

/**
 * Returns the 4 lane geometries respecting regional right-hand (Lagos, Atlanta)
 * vs left-hand (London) driving rules along the boulevard (x = ±2.0) and
 * northern crossroad (z = -27.0 / -33.0).
 */
export function getTrafficLaneGeometries(driveSide: 'right' | 'left'): Record<TrafficLaneId, LaneGeometry> {
  const rightHand = driveSide === 'right';
  return {
    boulevard_north: {
      laneId: 'boulevard_north',
      axis: 'z',
      direction: -1,
      laneCoord: rightHand ? 2.0 : -2.0,
      heading: Math.PI,
      spawnPos: 58,
      despawnLimit: -TRAFFIC_BOULEVARD_LIMIT,
      stopLinePos: -18.5, // Stop just south of north crosswalk (z=-22) when NS red
    },
    boulevard_south: {
      laneId: 'boulevard_south',
      axis: 'z',
      direction: 1,
      laneCoord: rightHand ? -2.0 : 2.0,
      heading: 0,
      spawnPos: -58,
      despawnLimit: TRAFFIC_BOULEVARD_LIMIT,
      stopLinePos: -38.5, // Stop north of crossroad (z=-36.25) when NS red
    },
    cross_east: {
      laneId: 'cross_east',
      axis: 'x',
      direction: 1,
      laneCoord: rightHand ? -27.2 : -32.8,
      heading: Math.PI / 2,
      spawnPos: -58,
      despawnLimit: TRAFFIC_CROSSROAD_LIMIT,
      stopLinePos: -10.2,
    },
    cross_west: {
      laneId: 'cross_west',
      axis: 'x',
      direction: -1,
      laneCoord: rightHand ? -32.8 : -27.2,
      heading: -Math.PI / 2,
      spawnPos: 58,
      despawnLimit: -TRAFFIC_CROSSROAD_LIMIT,
      stopLinePos: 10.2,
    },
  };
}

function nextRand(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function createTrafficAgent(
  state: TrafficCirculationState,
  laneId: TrafficLaneId,
  alongPos: number,
  initialBlend: number,
): TrafficVehicleAgent {
  const lanes = getTrafficLaneGeometries(state.driveSide);
  const lane = lanes[laneId];
  const fleet = getTrafficFleet(state.cityId);
  const serial = state.nextSerial++;
  const tpl = fleet[serial % fleet.length];
  const speedJitter = 0.92 + nextRand(state) * 0.16;

  const x = lane.axis === 'z' ? lane.laneCoord : alongPos;
  const z = lane.axis === 'z' ? alongPos : lane.laneCoord;

  return {
    id: `traffic:${state.cityId}:${serial}`,
    cityId: state.cityId,
    templateId: tpl.templateId,
    assetId: tpl.assetId,
    displayName: tpl.displayName,
    colorHex: tpl.colorHex,
    accentHex: tpl.accentHex,
    laneId,
    axis: lane.axis,
    direction: lane.direction,
    laneCoord: lane.laneCoord,
    x,
    y: 0,
    z,
    heading: lane.heading,
    speed: tpl.cruiseSpeed * speedJitter * 0.65,
    cruiseSpeed: tpl.cruiseSpeed * speedJitter,
    halfWidth: tpl.halfWidth,
    halfLength: tpl.halfLength,
    wheelSpin: 0,
    isBraking: false,
    aiState: 'cruising',
    visibilityBlend: initialBlend,
  };
}

/**
 * Seeds a balanced, collision-free initial circulating traffic flow across the
 * boulevard and northern crossroad so streets feel alive immediately on load.
 */
export function seedTrafficCirculation(
  cityId: CityId,
  timeOfDay: number,
  weather: WeatherMode,
): TrafficCirculationState {
  const driveSide = getCityDriveSide(cityId);
  const seed = cityId === 'lagos' ? 91123 : cityId === 'london' ? 182411 : 274903;
  const targetCount = computeTargetTrafficCount(cityId, timeOfDay, weather);

  const state: TrafficCirculationState = {
    cityId,
    driveSide,
    signalPhase: 'ns_green',
    signalTimer: SIGNAL_DURATIONS.ns_green,
    vehicles: [],
    nextSerial: 1,
    rngState: seed,
    targetCount,
  };

  // Curated initial placements well-spaced from one another & intersection center
  const seedSlots: Array<{ laneId: TrafficLaneId; alongPos: number }> = [
    { laneId: 'boulevard_north', alongPos: 32 },
    { laneId: 'boulevard_south', alongPos: -10 },
    { laneId: 'boulevard_north', alongPos: -4 },
    { laneId: 'cross_east', alongPos: -32 },
    { laneId: 'cross_west', alongPos: 34 },
    { laneId: 'boulevard_south', alongPos: -46 },
    { laneId: 'boulevard_north', alongPos: 54 },
  ];

  const count = Math.min(targetCount, seedSlots.length);
  for (let i = 0; i < count; i++) {
    const slot = seedSlots[i];
    state.vehicles.push(createTrafficAgent(state, slot.laneId, slot.alongPos, 1.0));
  }

  return state;
}

function isSignalAllowingAxis(phase: TrafficSignalPhase, axis: 'z' | 'x'): boolean {
  return axis === 'z' ? phase === 'ns_green' : phase === 'ew_green';
}

function getVehicleAlongPos(v: TrafficVehicleAgent): number {
  return v.axis === 'z' ? v.z : v.x;
}

/**
 * Computes longitudinal clearance to an obstacle in the vehicle's forward corridor.
 * Returns null if the obstacle is behind the vehicle or outside its lane envelope.
 */
function forwardClearanceToBox(
  v: TrafficVehicleAgent,
  ox: number,
  oz: number,
  oHalfW: number,
  oHalfL: number,
): number | null {
  const lateralOffset = v.axis === 'z' ? Math.abs(ox - v.x) : Math.abs(oz - v.z);
  const lateralThreshold = v.halfWidth + (v.axis === 'z' ? oHalfW : oHalfL) + 0.45;
  if (lateralOffset > lateralThreshold) return null;

  const alongDiff =
    v.axis === 'z' ? (oz - v.z) * v.direction : (ox - v.x) * v.direction;
  if (alongDiff <= 0) return null;

  const ownHalfAlong = v.halfLength;
  const obsHalfAlong = v.axis === 'z' ? oHalfL : oHalfW;
  return alongDiff - ownHalfAlong - obsHalfAlong;
}

/**
 * Steps all circulating AI traffic vehicles and the intersection traffic signal by `dt` seconds.
 */
export function stepTrafficCirculation(
  state: TrafficCirculationState,
  input: TrafficStepInput,
  dt: number,
): TrafficStepResult {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
  const spawned: TrafficVehicleAgent[] = [];
  const despawnedIds: string[] = [];

  state.targetCount = computeTargetTrafficCount(input.cityId, input.timeOfDay, input.weather);

  // 1. Advance synchronized intersection signal controller
  state.signalTimer -= safeDt;
  if (state.signalTimer <= 0) {
    state.signalPhase = NEXT_SIGNAL_PHASE[state.signalPhase];
    state.signalTimer = SIGNAL_DURATIONS[state.signalPhase];
  }

  const lanes = getTrafficLaneGeometries(state.driveSide);
  const rainSpeedScale = input.weather === 'rain' ? 0.82 : 1.0;

  // 2. Step each traffic vehicle with signal compliance, car-following, and crosswalk/player yielding
  const surviving: TrafficVehicleAgent[] = [];

  for (const v of state.vehicles) {
    const lane = lanes[v.laneId];
    const along = getVehicleAlongPos(v);
    let desiredSpeed = v.cruiseSpeed * rainSpeedScale;
    let aiState: TrafficAiState = 'cruising';

    // A. Intersection traffic signal compliance (only before crossing stop line)
    const signalGreen = isSignalAllowingAxis(state.signalPhase, v.axis);
    if (!signalGreen) {
      const distToStopLine = (lane.stopLinePos - along) * v.direction - v.halfLength;
      if (distToStopLine >= -0.4 && distToStopLine < 16.5) {
        if (distToStopLine <= 1.2) {
          desiredSpeed = 0;
        } else {
          desiredSpeed = Math.min(desiredSpeed, Math.max(0.8, (distToStopLine / 16.5) * v.cruiseSpeed));
        }
        aiState = 'yielding_signal';
      }
    }

    // B. Yield for pedestrians actively crossing the boulevard at north (z=-22) or south (z=22) zebra crosswalks
    if (v.axis === 'z') {
      for (const ped of input.pedestrians) {
        if (!ped.isCrossing && Math.abs(ped.x) >= 6.8) continue;
        // Pedestrian is on or stepping onto roadway corridor
        if (Math.abs(ped.x) > 7.2) continue;
        const distAhead = (ped.z - v.z) * v.direction - v.halfLength - 0.8;
        if (distAhead >= -0.5 && distAhead < 14.0) {
          if (distAhead <= 2.4) {
            desiredSpeed = 0;
          } else {
            desiredSpeed = Math.min(desiredSpeed, Math.max(0.5, (distAhead / 14.0) * v.cruiseSpeed));
          }
          aiState = 'yielding_crosswalk';
        }
      }
    }

    // C. Safe headway behind other circulating vehicles ahead (same lane OR crossing intersection box)
    for (const other of state.vehicles) {
      if (other.id === v.id) continue;
      if (other.laneId === v.laneId) {
        const gap = (getVehicleAlongPos(other) - along) * v.direction - v.halfLength - other.halfLength;
        if (gap > -1.0 && gap < 15.0) {
          if (gap <= 3.6) {
            desiredSpeed = 0;
          } else {
            const followSpeed = Math.min(other.speed + 0.5, (gap / 15.0) * v.cruiseSpeed);
            desiredSpeed = Math.min(desiredSpeed, Math.max(0, followSpeed));
          }
          if (aiState === 'cruising') aiState = 'following';
        }
      } else {
        // Cross-traffic collision guard inside the intersection box
        const clearance = forwardClearanceToBox(
          v,
          other.x,
          other.z,
          other.axis === 'z' ? other.halfWidth : other.halfLength,
          other.axis === 'z' ? other.halfLength : other.halfWidth,
        );
        if (clearance !== null && clearance < 9.5) {
          desiredSpeed = clearance <= 2.8 ? 0 : Math.min(desiredSpeed, (clearance / 9.5) * 4.0);
          aiState = 'yielding_obstacle';
        }
      }
    }

    // D. Yield for player character standing on the road
    if (input.isPlayerOutdoors) {
      const clearance = forwardClearanceToBox(v, input.playerX, input.playerZ, 0.65, 0.65);
      if (clearance !== null && clearance < 11.5) {
        desiredSpeed = clearance <= 2.4 ? 0 : Math.min(desiredSpeed, (clearance / 11.5) * 4.5);
        aiState = 'yielding_obstacle';
      }
    }

    // E. Yield for player-driven or parked drivable vehicles that enter this traffic lane
    for (const pv of input.playerVehicles) {
      const clearance = forwardClearanceToBox(v, pv.x, pv.z, pv.halfWidth, pv.halfLength);
      if (clearance !== null && clearance < 12.5) {
        desiredSpeed = clearance <= 2.8 ? 0 : Math.min(desiredSpeed, (clearance / 12.5) * 4.5);
        aiState = 'yielding_obstacle';
      }
    }

    // Smooth acceleration / braking kinematics
    const accelRate = 4.6;
    const brakeRate = 11.5;
    if (desiredSpeed < v.speed - 0.15) {
      v.speed = Math.max(desiredSpeed, v.speed - brakeRate * safeDt);
      v.isBraking = true;
    } else if (desiredSpeed > v.speed + 0.05) {
      v.speed = Math.min(desiredSpeed, v.speed + accelRate * safeDt);
      v.isBraking = false;
    } else {
      v.speed = desiredSpeed;
      v.isBraking = desiredSpeed <= 0.15;
    }

    v.aiState = aiState;

    const delta = v.speed * safeDt * v.direction;
    if (v.axis === 'z') {
      v.z += delta;
      v.x = v.laneCoord;
    } else {
      v.x += delta;
      v.z = v.laneCoord;
    }
    v.wheelSpin += (v.speed * safeDt) / 0.38;

    const nextAlong = getVehicleAlongPos(v);
    const edgeDist = Math.abs(nextAlong);
    if (edgeDist > 52) {
      v.visibilityBlend = Math.max(0.05, 1 - (edgeDist - 52) / 12);
    } else if (v.visibilityBlend < 1) {
      v.visibilityBlend = Math.min(1, v.visibilityBlend + safeDt * 2.0);
    }

    // Despawn past outer corridor limit so a fresh city vehicle can enter cleanly
    if ((v.direction > 0 && nextAlong > lane.despawnLimit) || (v.direction < 0 && nextAlong < lane.despawnLimit)) {
      despawnedIds.push(v.id);
      continue;
    }

    surviving.push(v);
  }

  state.vehicles = surviving;

  // 3. Replenish circulating traffic from boulevard/crossroad entries when below targetCount
  if (state.vehicles.length < state.targetCount) {
    const laneOrder: TrafficLaneId[] = [
      'boulevard_north',
      'boulevard_south',
      'cross_east',
      'cross_west',
    ];
    const startIdx = Math.floor(nextRand(state) * laneOrder.length);
    for (let i = 0; i < laneOrder.length; i++) {
      if (state.vehicles.length >= state.targetCount) break;
      const laneId = laneOrder[(startIdx + i) % laneOrder.length];
      const lane = lanes[laneId];
      const spawnX = lane.axis === 'z' ? lane.laneCoord : lane.spawnPos;
      const spawnZ = lane.axis === 'z' ? lane.spawnPos : lane.laneCoord;

      // Keep spawn entry clear of existing vehicles & player
      const blocked = state.vehicles.some((other) => Math.hypot(other.x - spawnX, other.z - spawnZ) < 16.0);
      if (blocked) continue;
      if (Math.hypot(input.playerX - spawnX, input.playerZ - spawnZ) < 14.0) continue;

      const fresh = createTrafficAgent(state, laneId, lane.spawnPos, 0.15);
      state.vehicles.push(fresh);
      spawned.push(fresh);
    }
  }

  return {
    spawned,
    despawnedIds,
    signalPhase: state.signalPhase,
  };
}

/**
 * Returns collision AABBs for all currently active circulating traffic vehicles
 * so player driving & walking collisions respect ambient traffic cleanly.
 */
export function getTrafficVehicleAABBs(vehicles: readonly TrafficVehicleAgent[]): AABB2D[] {
  return vehicles.map((v) => {
    const hw = v.axis === 'z' ? v.halfWidth : v.halfLength;
    const hl = v.axis === 'z' ? v.halfLength : v.halfWidth;
    return {
      id: v.id,
      minX: v.x - hw,
      maxX: v.x + hw,
      minZ: v.z - hl,
      maxZ: v.z + hl,
      maxY: 2.8,
    };
  });
}
