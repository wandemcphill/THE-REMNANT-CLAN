import { AABB2D, CityId, WeatherMode } from '../contracts/types';
import { resolveCircleVsAABBs } from './collision';

export type PedestrianAiState =
  | 'walking'
  | 'pausing'
  | 'window_shopping'
  | 'crossing'
  | 'yielding'
  | 'despawning';

export type SidewalkSide = 'west' | 'east';

export interface PedestrianAppearanceSpec {
  skinTone: number;
  hairColor: number;
  hairStyle: 'short' | 'afro' | 'bob' | 'tied';
  topColor: number;
  bottomColor: number;
  shoeColor: number;
  heightScale: number;
  araPreset?: string;
}

export type WaypointNodeId =
  | 'w_north_plaza'
  | 'w_cw_north'
  | 'w_shop_north'
  | 'w_shop_mid'
  | 'w_shop_south'
  | 'w_cw_south'
  | 'w_south_plaza'
  | 'e_north_plaza'
  | 'e_cw_north'
  | 'e_shop_north'
  | 'e_shop_mid'
  | 'e_shop_south'
  | 'e_cw_south'
  | 'e_south_plaza';

export interface WaypointNode {
  id: WaypointNodeId;
  side: SidewalkSide;
  x: number;
  z: number;
  kind: 'plaza' | 'crosswalk_curb' | 'storefront';
  neighbors: readonly WaypointNodeId[];
}

export interface PedestrianAgent {
  id: string;
  cityId: CityId;
  displayName: string;
  greetingLine: string;
  side: SidewalkSide;
  laneX: number;
  directionZ: 1 | -1;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  baseWalkSpeed: number;
  aiState: PedestrianAiState;
  stateTimer: number;
  /** Target Z along current sidewalk leg, or target X during crosswalk crossing */
  targetX: number;
  targetZ: number;
  targetSide: SidewalkSide;
  crosswalkZ: number | null;
  storefrontFaceHeading: number | null;
  /** Waypoint graph pathfinding state */
  currentWaypointId: WaypointNodeId;
  routeQueue: WaypointNodeId[];
  greetWaveTimer: number;
  /** Smooth 0..1 visibility blend for edge spawn/despawn */
  visibilityBlend: number;
  /** Remaining sidewalk legs before smoothly heading to boulevard exit */
  legsRemaining: number;
  appearance: PedestrianAppearanceSpec;
}

export interface CrowdVehicleObstacle {
  x: number;
  z: number;
  heading: number;
  speed: number;
}

export interface CrowdStepInput {
  cityId: CityId;
  timeOfDay: number;
  weather: WeatherMode;
  playerX: number;
  playerZ: number;
  colliders: AABB2D[];
  vehicles: CrowdVehicleObstacle[];
}

export interface PedestrianCrowdState {
  cityId: CityId;
  agents: PedestrianAgent[];
  nextSerial: number;
  rngState: number;
  spawnCooldown: number;
  targetCount: number;
}

export interface CityCrowdProfile {
  cityId: CityId;
  dayTargetCount: number;
  eveningTargetCount: number;
  nightTargetCount: number;
  minWalkSpeed: number;
  maxWalkSpeed: number;
  skinTones: number[];
  hairColors: number[];
  hairStyles: Array<'short' | 'afro' | 'bob' | 'tied'>;
  topColors: number[];
  bottomColors: number[];
  shoeColors: number[];
  firstNames: string[];
  greetings: string[];
  araPresets: string[];
}

// Sidewalk & crosswalk geometry constants matching cityBuilder.ts
export const SIDEWALK_WEST_OUTER_X = -9.95;
export const SIDEWALK_WEST_INNER_X = -8.45;
export const SIDEWALK_EAST_INNER_X = 8.45;
export const SIDEWALK_EAST_OUTER_X = 9.95;
export const CROSSWALK_NORTH_Z = -22;
export const CROSSWALK_SOUTH_Z = 22;
export const SIDEWALK_SPAWN_MIN_Z = -33.5;
export const SIDEWALK_SPAWN_MAX_Z = 33.5;
export const SIDEWALK_DESPAWN_LIMIT_Z = 36.2;

const STOREFRONT_STOP_ZS = [-12, 0, 12];

export const PEDESTRIAN_WAYPOINT_GRAPH: Readonly<Record<WaypointNodeId, WaypointNode>> = Object.freeze({
  w_north_plaza: { id: 'w_north_plaza', side: 'west', x: -9.2, z: -27, kind: 'plaza', neighbors: ['w_cw_north'] },
  w_cw_north: { id: 'w_cw_north', side: 'west', x: -7.75, z: CROSSWALK_NORTH_Z, kind: 'crosswalk_curb', neighbors: ['w_north_plaza', 'w_shop_north', 'e_cw_north'] },
  w_shop_north: { id: 'w_shop_north', side: 'west', x: -9.85, z: -12, kind: 'storefront', neighbors: ['w_cw_north', 'w_shop_mid'] },
  w_shop_mid: { id: 'w_shop_mid', side: 'west', x: -9.85, z: 0, kind: 'storefront', neighbors: ['w_shop_north', 'w_shop_south'] },
  w_shop_south: { id: 'w_shop_south', side: 'west', x: -9.85, z: 12, kind: 'storefront', neighbors: ['w_shop_mid', 'w_cw_south'] },
  w_cw_south: { id: 'w_cw_south', side: 'west', x: -7.75, z: CROSSWALK_SOUTH_Z, kind: 'crosswalk_curb', neighbors: ['w_shop_south', 'w_south_plaza', 'e_cw_south'] },
  w_south_plaza: { id: 'w_south_plaza', side: 'west', x: -9.2, z: 29, kind: 'plaza', neighbors: ['w_cw_south'] },
  e_north_plaza: { id: 'e_north_plaza', side: 'east', x: 9.2, z: -27, kind: 'plaza', neighbors: ['e_cw_north'] },
  e_cw_north: { id: 'e_cw_north', side: 'east', x: 7.75, z: CROSSWALK_NORTH_Z, kind: 'crosswalk_curb', neighbors: ['e_north_plaza', 'e_shop_north', 'w_cw_north'] },
  e_shop_north: { id: 'e_shop_north', side: 'east', x: 9.85, z: -12, kind: 'storefront', neighbors: ['e_cw_north', 'e_shop_mid'] },
  e_shop_mid: { id: 'e_shop_mid', side: 'east', x: 9.85, z: 0, kind: 'storefront', neighbors: ['e_shop_north', 'e_shop_south'] },
  e_shop_south: { id: 'e_shop_south', side: 'east', x: 9.85, z: 12, kind: 'storefront', neighbors: ['e_shop_mid', 'e_cw_south'] },
  e_cw_south: { id: 'e_cw_south', side: 'east', x: 7.75, z: CROSSWALK_SOUTH_Z, kind: 'crosswalk_curb', neighbors: ['e_shop_south', 'e_south_plaza', 'w_cw_south'] },
  e_south_plaza: { id: 'e_south_plaza', side: 'east', x: 9.2, z: 29, kind: 'plaza', neighbors: ['e_cw_south'] },
});

const ALL_WAYPOINT_IDS = Object.keys(PEDESTRIAN_WAYPOINT_GRAPH) as WaypointNodeId[];

export function findNearestWaypointNode(
  x: number,
  z: number,
  preferredSide?: SidewalkSide,
): WaypointNodeId {
  let bestId: WaypointNodeId = preferredSide === 'east' ? 'e_shop_mid' : 'w_shop_mid';
  let bestDist = Infinity;
  for (const id of ALL_WAYPOINT_IDS) {
    const node = PEDESTRIAN_WAYPOINT_GRAPH[id];
    if (preferredSide && node.side !== preferredSide) continue;
    const d = Math.hypot(node.x - x, node.z - z);
    if (d < bestDist) {
      bestDist = d;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Deterministic Dijkstra shortest-path solver over the district sidewalk &
 * zebra-crosswalk waypoint graph. Routes pedestrians cleanly along sidewalks
 * and through the nearest zebra crosswalk when changing sides.
 */
export function findShortestWaypointPath(
  startId: WaypointNodeId,
  goalId: WaypointNodeId,
): WaypointNodeId[] {
  if (startId === goalId) return [startId];
  const dist = new Map<WaypointNodeId, number>();
  const prev = new Map<WaypointNodeId, WaypointNodeId>();
  const unvisited = new Set<WaypointNodeId>(ALL_WAYPOINT_IDS);

  for (const id of ALL_WAYPOINT_IDS) {
    dist.set(id, id === startId ? 0 : Infinity);
  }

  while (unvisited.size > 0) {
    let curr: WaypointNodeId | null = null;
    let currDist = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < currDist) {
        currDist = d;
        curr = id;
      }
    }
    if (!curr || !Number.isFinite(currDist)) break;
    if (curr === goalId) break;
    unvisited.delete(curr);

    const node = PEDESTRIAN_WAYPOINT_GRAPH[curr];
    for (const nbId of node.neighbors) {
      if (!unvisited.has(nbId)) continue;
      const nb = PEDESTRIAN_WAYPOINT_GRAPH[nbId];
      const edgeCost = Math.hypot(nb.x - node.x, nb.z - node.z);
      const alt = currDist + edgeCost;
      if (alt < (dist.get(nbId) ?? Infinity)) {
        dist.set(nbId, alt);
        prev.set(nbId, curr);
      }
    }
  }

  const path: WaypointNodeId[] = [];
  let step: WaypointNodeId | undefined = goalId;
  while (step) {
    path.unshift(step);
    if (step === startId) break;
    step = prev.get(step);
  }
  return path[0] === startId ? path : [startId, goalId];
}

export const CITY_CROWD_PROFILES: Record<'lagos' | 'london' | 'atlanta', CityCrowdProfile> = {
  lagos: {
    cityId: 'lagos',
    dayTargetCount: 12,
    eveningTargetCount: 9,
    nightTargetCount: 5,
    minWalkSpeed: 1.15,
    maxWalkSpeed: 1.65,
    skinTones: [0x593420, 0x6b3f28, 0x7a4a30, 0x4c2c1b, 0x87563a],
    hairColors: [0x121010, 0x1a1512, 0x241b16],
    hairStyles: ['afro', 'short', 'tied', 'bob'],
    topColors: [
      0xd99b43, // warm ochre
      0x1d6b52, // emerald Ankara
      0xf4f1ea, // crisp white linen
      0xc45a3b, // terracotta
      0x204d70, // Lagos royal blue
      0x8b2e43, // burgundy agbada tone
      0x2c6e78, // lagoon teal
      0xe0b65a, // gold accent
    ],
    bottomColors: [0x1f242c, 0x2b323d, 0x3b342c, 0x1c2836, 0x483d33],
    shoeColors: [0x1c1c1e, 0x4a3121, 0xe8e4dc],
    firstNames: [
      'Chinedu',
      'Bimpe',
      'Seyi',
      'Ngozi',
      'Damilola',
      'Yusuf',
      'Amaka',
      'Femi',
      'Khadija',
      'Ibrahim',
      'Tola',
      'Obinna',
    ],
    greetings: [
      'How far! Victoria Island is lively today.',
      'Good day! Watch out for the Danfo buses.',
      'Nice weather along the crescent today.',
      'Safe movement! Heading toward the waterfront.',
      'E kaasan! Lovely afternoon on the Island.',
    ],
    araPresets: [
      'The Photographer',
      'The Sunday Lounger',
      'Athletic woman',
      'The Garden Party Guest',
      'Elder',
      'The Cool Kid',
    ],
  },
  london: {
    cityId: 'london',
    dayTargetCount: 11,
    eveningTargetCount: 8,
    nightTargetCount: 4,
    minWalkSpeed: 1.25,
    maxWalkSpeed: 1.8,
    skinTones: [0xdec2aa, 0xc99c7c, 0x8b5a3c, 0x623b26, 0xebd1bc, 0xa87654],
    hairColors: [0x181512, 0x3e2a1d, 0x6b4b32, 0x9e7b4f, 0x262120],
    hairStyles: ['short', 'bob', 'tied', 'afro'],
    topColors: [
      0x2c343f, // charcoal overcoat
      0x4e5d52, // British olive trench
      0x6d353c, // claret wool
      0x8e7c66, // camel coat
      0x243b55, // navy peacoat
      0x45403d, // slate knit
      0xd8d4cc, // cream sweater
    ],
    bottomColors: [0x1d2026, 0x2a2f38, 0x363432, 0x222c38],
    shoeColors: [0x1b1918, 0x3f2b1f, 0x292b2e],
    firstNames: [
      'Hannah',
      'Callum',
      'Aisha',
      'Benji',
      'Mei',
      'Tariq',
      'Sophie',
      'Darius',
      'Freya',
      'Nikhil',
      'Gemma',
      'Owen',
    ],
    greetings: [
      'Afternoon! Proper brisk stroll down Redchurch today.',
      'Cheers — lovely coffee spot just across the lane.',
      'Mind the black cabs at the zebra crossing!',
      'Busy terrace today, isn’t it?',
      'Good to see you out in Shoreditch.',
    ],
    araPresets: [
      'The Photographer',
      'The Sunday Lounger',
      'The Gentleman',
      'Athletic man',
      'Teen',
      'The Gallery Owner',
    ],
  },
  atlanta: {
    cityId: 'atlanta',
    dayTargetCount: 11,
    eveningTargetCount: 8,
    nightTargetCount: 5,
    minWalkSpeed: 1.18,
    maxWalkSpeed: 1.7,
    skinTones: [0x6e432c, 0x8d5b3e, 0xd8b59a, 0x563321, 0xb88462, 0xe4c6ae],
    hairColors: [0x151313, 0x2d2018, 0x593d28, 0x87633f],
    hairStyles: ['afro', 'short', 'bob', 'tied'],
    topColors: [
      0x34556d, // denim slate
      0xb64a3a, // Atlanta crimson
      0x456b54, // Piedmont pine
      0xeae6de, // crisp studio tee
      0x2b2d34, // studio black
      0xc78f46, // Georgia peach-gold
      0x58466e, // plum hoodie
    ],
    bottomColors: [0x243247, 0x1e2229, 0x4b4338, 0x2d333d],
    shoeColors: [0xf0ede6, 0x212328, 0x5a3b29],
    firstNames: [
      'Brianna',
      'Malik',
      'Jordan',
      'Camila',
      'Andre',
      'Taylor',
      'Deja',
      'Caleb',
      'Sasha',
      'Xavier',
      'Maya',
      'Noah',
    ],
    greetings: [
      'Hey there! Beautiful walk along Peachtree today.',
      'Midtown is buzzing — grabbed a cold brew down the block.',
      'How’s it going? Great energy on the avenue.',
      'Welcome to Midtown! Watch for crossovers at the light.',
      'Good afternoon! Heading over toward the courtyard.',
    ],
    araPresets: [
      'The Basketball Player',
      'Athletic woman',
      'The Gamer',
      'The Cool Kid',
      'The Photographer',
      'The Sunday Lounger',
    ],
  },
};

export function getCrowdProfile(cityId: CityId): CityCrowdProfile {
  if (cityId === 'london') return CITY_CROWD_PROFILES.london;
  if (cityId === 'atlanta') return CITY_CROWD_PROFILES.atlanta;
  return CITY_CROWD_PROFILES.lagos;
}

/** Deterministic fast PRNG (Mulberry32 step) returning [0, 1) and updated state */
export function nextRand(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pick<T>(arr: readonly T[], state: { rngState: number }): T {
  return arr[Math.floor(nextRand(state) * arr.length) % arr.length];
}

/**
 * Computes desired sidewalk pedestrian population based on city, time of day, and weather.
 * Busy during morning/daytime/golden hour, calmer at midnight, slightly leaner in heavy rain.
 */
export function computeTargetPedestrianCount(
  cityId: CityId,
  timeOfDay: number,
  weather: WeatherMode,
): number {
  const profile = getCrowdProfile(cityId);
  const h = ((timeOfDay % 24) + 24) % 24;
  let base: number;
  if (h >= 7.0 && h <= 20.5) {
    base = profile.dayTargetCount;
  } else if (h > 20.5 && h <= 23.25) {
    base = profile.eveningTargetCount;
  } else {
    base = profile.nightTargetCount;
  }
  if (weather === 'rain') {
    return Math.max(3, base - 2);
  }
  return base;
}

/**
 * Smooth ground elevation for pedestrians stepping between raised sidewalks (y=0.14)
 * and asphalt zebra crosswalks (y=0.02).
 */
export function computePedestrianGroundY(x: number): number {
  const absX = Math.abs(x);
  if (absX >= 6.85) return 0.14;
  if (absX <= 6.35) return 0.02;
  const t = (absX - 6.35) / 0.5;
  return 0.02 + t * 0.12;
}

/**
 * Returns true if the zebra crosswalk at `crosswalkZ` is clear of approaching vehicles.
 */
export function isCrosswalkSafeForPedestrian(
  crosswalkZ: number,
  vehicles: CrowdVehicleObstacle[],
): boolean {
  for (const v of vehicles) {
    // Vehicle must be near the road corridor (|x| < 7.8)
    if (Math.abs(v.x) > 7.8) continue;
    const dz = crosswalkZ - v.z;
    const absDz = Math.abs(dz);
    // Immediate proximity inside or right beside the zebra stripes
    if (absDz < 5.5) return false;
    // Check if moving toward the crosswalk within stopping/safety envelope
    const vz = Math.cos(v.heading) * v.speed;
    if (absDz < 13.5 && dz * vz > 0.6) {
      return false;
    }
  }
  return true;
}

function getLaneX(side: SidewalkSide, directionZ: 1 | -1): number {
  if (side === 'west') {
    return directionZ > 0 ? SIDEWALK_WEST_OUTER_X : SIDEWALK_WEST_INNER_X;
  }
  return directionZ > 0 ? SIDEWALK_EAST_INNER_X : SIDEWALK_EAST_OUTER_X;
}

function buildRandomAppearance(
  profile: CityCrowdProfile,
  rng: { rngState: number },
  serial: number,
): PedestrianAppearanceSpec {
  return {
    skinTone: pick(profile.skinTones, rng),
    hairColor: pick(profile.hairColors, rng),
    hairStyle: pick(profile.hairStyles, rng),
    topColor: pick(profile.topColors, rng),
    bottomColor: pick(profile.bottomColors, rng),
    shoeColor: pick(profile.shoeColors, rng),
    heightScale: 0.94 + nextRand(rng) * 0.12,
    araPreset: profile.araPresets[serial % profile.araPresets.length],
  };
}

function applyNextWaypointTarget(
  agent: PedestrianAgent,
  nextNodeId: WaypointNodeId,
): void {
  const currNode = PEDESTRIAN_WAYPOINT_GRAPH[agent.currentWaypointId];
  const nextNode = PEDESTRIAN_WAYPOINT_GRAPH[nextNodeId];

  // Crosswalk transition between opposite curbs
  if (currNode.side !== nextNode.side && currNode.kind === 'crosswalk_curb' && nextNode.kind === 'crosswalk_curb') {
    agent.targetSide = nextNode.side;
    agent.crosswalkZ = nextNode.z;
    agent.targetX = currNode.x;
    agent.targetZ = currNode.z;
    agent.storefrontFaceHeading = null;
    agent.aiState = 'walking';
    return;
  }

  agent.directionZ = nextNode.z >= agent.z ? 1 : -1;
  const laneX =
    nextNode.kind === 'storefront'
      ? nextNode.side === 'west'
        ? SIDEWALK_WEST_OUTER_X - 0.1
        : SIDEWALK_EAST_OUTER_X + 0.1
      : nextNode.kind === 'crosswalk_curb'
        ? nextNode.x
        : getLaneX(nextNode.side, agent.directionZ);

  agent.laneX = laneX;
  agent.targetX = laneX;
  agent.targetZ = nextNode.z;
  agent.targetSide = nextNode.side;
  agent.crosswalkZ = null;
  agent.storefrontFaceHeading =
    agent.routeQueue.length === 0 && nextNode.kind === 'storefront'
      ? nextNode.side === 'west'
        ? -Math.PI / 2
        : Math.PI / 2
      : null;
  agent.aiState = 'walking';
}

function chooseNextSidewalkGoal(
  agent: PedestrianAgent,
  rng: { rngState: number },
  shouldDespawnSoon: boolean,
): void {
  if (shouldDespawnSoon || agent.legsRemaining <= 0) {
    agent.aiState = 'despawning';
    agent.routeQueue = [];
    agent.directionZ = agent.z >= 0 ? 1 : -1;
    agent.laneX = getLaneX(agent.side, agent.directionZ);
    agent.targetX = agent.laneX;
    agent.targetZ = agent.directionZ > 0 ? SIDEWALK_DESPAWN_LIMIT_Z + 1.0 : -(SIDEWALK_DESPAWN_LIMIT_Z + 1.0);
    agent.crosswalkZ = null;
    agent.storefrontFaceHeading = null;
    return;
  }

  // Advance along existing multi-hop waypoint path if queued
  if (agent.routeQueue.length > 0) {
    const nextId = agent.routeQueue.shift()!;
    applyNextWaypointTarget(agent, nextId);
    agent.currentWaypointId = nextId;
    return;
  }

  agent.legsRemaining -= 1;
  const currentId = findNearestWaypointNode(agent.x, agent.z, agent.side);
  agent.currentWaypointId = currentId;

  const roll = nextRand(rng);
  let goalId: WaypointNodeId;

  // 34% chance to route across the boulevard to a destination on the opposite sidewalk via shortest crosswalk
  if (roll < 0.34) {
    const oppositeSide: SidewalkSide = agent.side === 'west' ? 'east' : 'west';
    const oppositeNodes = ALL_WAYPOINT_IDS.filter(
      (id) => PEDESTRIAN_WAYPOINT_GRAPH[id].side === oppositeSide && id !== currentId,
    );
    goalId = pick(oppositeNodes, rng);
  } else if (roll < 0.72) {
    // 38% chance to pick a storefront along the current sidewalk to window-shop
    const sameSideShops = ALL_WAYPOINT_IDS.filter(
      (id) =>
        PEDESTRIAN_WAYPOINT_GRAPH[id].side === agent.side &&
        PEDESTRIAN_WAYPOINT_GRAPH[id].kind === 'storefront' &&
        id !== currentId,
    );
    goalId = sameSideShops.length > 0 ? pick(sameSideShops, rng) : pick(ALL_WAYPOINT_IDS, rng);
  } else {
    // Otherwise stroll to a plaza or far sidewalk waypoint
    const sameSideNodes = ALL_WAYPOINT_IDS.filter(
      (id) => PEDESTRIAN_WAYPOINT_GRAPH[id].side === agent.side && id !== currentId,
    );
    goalId = pick(sameSideNodes, rng);
  }

  const path = findShortestWaypointPath(currentId, goalId);
  // Drop starting node (we are already near it) and queue remaining path legs
  const hops = path.slice(1);
  if (hops.length === 0) {
    const fallbackZ = pick(STOREFRONT_STOP_ZS, rng);
    agent.directionZ = fallbackZ >= agent.z ? 1 : -1;
    agent.laneX = getLaneX(agent.side, agent.directionZ);
    agent.targetX = agent.laneX;
    agent.targetZ = fallbackZ;
    agent.crosswalkZ = null;
    agent.storefrontFaceHeading = null;
    agent.aiState = 'walking';
    return;
  }

  const firstHop = hops.shift()!;
  agent.routeQueue = hops;
  applyNextWaypointTarget(agent, firstHop);
  agent.currentWaypointId = firstHop;
}

function createPedestrianAgent(
  state: PedestrianCrowdState,
  side: SidewalkSide,
  z: number,
  directionZ: 1 | -1,
  initialBlend: number,
  colliders: AABB2D[],
): PedestrianAgent {
  const profile = getCrowdProfile(state.cityId);
  const serial = state.nextSerial++;
  const laneX = getLaneX(side, directionZ);
  const resolved = resolveCircleVsAABBs(laneX, z, 0.36, colliders);
  const clampedX =
    side === 'west'
      ? Math.max(-10.5, Math.min(-7.8, resolved.x))
      : Math.max(7.8, Math.min(10.5, resolved.x));
  const walkSpeed =
    profile.minWalkSpeed + nextRand(state) * (profile.maxWalkSpeed - profile.minWalkSpeed);

  const agent: PedestrianAgent = {
    id: `ped:${state.cityId}:${serial}`,
    cityId: state.cityId,
    displayName: profile.firstNames[serial % profile.firstNames.length],
    greetingLine: pick(profile.greetings, state),
    side,
    laneX,
    directionZ,
    x: clampedX,
    y: computePedestrianGroundY(clampedX),
    z: resolved.z,
    heading: directionZ > 0 ? 0 : Math.PI,
    speed: 0,
    baseWalkSpeed: walkSpeed,
    aiState: 'walking',
    stateTimer: 0,
    targetX: laneX,
    targetZ: z,
    targetSide: side,
    crosswalkZ: null,
    storefrontFaceHeading: null,
    currentWaypointId: findNearestWaypointNode(clampedX, resolved.z, side),
    routeQueue: [],
    greetWaveTimer: 0,
    visibilityBlend: initialBlend,
    legsRemaining: 2 + Math.floor(nextRand(state) * 3),
    appearance: buildRandomAppearance(profile, state, serial),
  };

  chooseNextSidewalkGoal(agent, state, false);
  return agent;
}

/**
 * Seeds a living, balanced initial sidewalk crowd across both West and East sidewalks
 * so the district feels vibrant on frame 1 without crowding the player's immediate spawn point.
 */
export function seedInitialCrowd(
  cityId: CityId,
  timeOfDay: number,
  weather: WeatherMode,
  colliders: AABB2D[],
  playerX: number,
  playerZ: number,
): PedestrianCrowdState {
  const citySeed = cityId === 'lagos' ? 104729 : cityId === 'london' ? 224737 : 350377;
  const targetCount = computeTargetPedestrianCount(cityId, timeOfDay, weather);
  const state: PedestrianCrowdState = {
    cityId,
    agents: [],
    nextSerial: 1,
    rngState: citySeed,
    spawnCooldown: 1.5,
    targetCount,
  };

  // Distribute evenly along West & East sidewalks from z = -25 to +29
  for (let i = 0; i < targetCount; i++) {
    const side: SidewalkSide = i % 2 === 0 ? 'west' : 'east';
    const frac = (i + 0.5) / Math.max(1, targetCount);
    let z = -25 + frac * 54 + (nextRand(state) - 0.5) * 2.8;
    const laneX = getLaneX(side, i % 4 < 2 ? 1 : -1);

    // Keep immediate player spawn clear (>= 3.5m)
    if (Math.hypot(laneX - playerX, z - playerZ) < 3.5) {
      z = z >= playerZ ? z + 5.0 : z - 5.0;
    }

    const dir: 1 | -1 = nextRand(state) < 0.5 ? 1 : -1;
    const agent = createPedestrianAgent(state, side, z, dir, 1.0, colliders);
    state.agents.push(agent);
  }

  return state;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export interface CrowdStepResult {
  spawned: PedestrianAgent[];
  despawnedIds: string[];
}

/**
 * Advances all dynamic pedestrians by `dt` seconds:
 * - Dynamic edge spawning / despawning driven by city, time of day, and weather
 * - Multi-leg sidewalk wandering, storefront window-shopping, and zebra crosswalks
 * - Look-before-crossing vehicle yielding + local pedestrian/player/vehicle avoidance
 */
export function stepPedestrianCrowd(
  state: PedestrianCrowdState,
  input: CrowdStepInput,
  dt: number,
): CrowdStepResult {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
  const spawned: PedestrianAgent[] = [];
  const despawnedIds: string[] = [];

  state.targetCount = computeTargetPedestrianCount(input.cityId, input.timeOfDay, input.weather);
  const rainPaceMultiplier = input.weather === 'rain' ? 1.22 : 1.0;

  // 1. Dynamic spawning at boulevard sidewalk edges if below target density
  state.spawnCooldown = Math.max(0, state.spawnCooldown - safeDt);
  if (state.agents.length < state.targetCount && state.spawnCooldown <= 0) {
    const candidateSlots: Array<{ side: SidewalkSide; z: number; dir: 1 | -1 }> = [
      { side: 'west', z: SIDEWALK_SPAWN_MIN_Z, dir: 1 },
      { side: 'west', z: SIDEWALK_SPAWN_MAX_Z, dir: -1 },
      { side: 'east', z: SIDEWALK_SPAWN_MIN_Z, dir: 1 },
      { side: 'east', z: SIDEWALK_SPAWN_MAX_Z, dir: -1 },
    ];
    // Pick a candidate entry point at least 10m from the player and 2.8m from other agents
    const startOffset = Math.floor(nextRand(state) * candidateSlots.length);
    for (let attempt = 0; attempt < candidateSlots.length; attempt++) {
      const slot = candidateSlots[(startOffset + attempt) % candidateSlots.length];
      const sx = getLaneX(slot.side, slot.dir);
      if (Math.hypot(sx - input.playerX, slot.z - input.playerZ) < 10.0) continue;
      const crowded = state.agents.some((a) => Math.hypot(a.x - sx, a.z - slot.z) < 2.8);
      if (crowded) continue;

      const fresh = createPedestrianAgent(state, slot.side, slot.z, slot.dir, 0.05, input.colliders);
      state.agents.push(fresh);
      spawned.push(fresh);
      state.spawnCooldown = 1.4 + nextRand(state) * 1.4;
      break;
    }
  }

  // If crowd is above targetCount (e.g. nightfall), flag one wandering agent to finish & depart
  const excess = state.agents.length - state.targetCount;
  if (excess > 0) {
    let departingCount = state.agents.filter((a) => a.aiState === 'despawning').length;
    for (const a of state.agents) {
      if (departingCount >= excess) break;
      if (a.aiState === 'walking' || a.aiState === 'pausing' || a.aiState === 'window_shopping') {
        a.legsRemaining = 0;
        chooseNextSidewalkGoal(a, state, true);
        departingCount++;
      }
    }
  }

  // 2. Step each pedestrian agent's AI finite state machine & local steering
  const surviving: PedestrianAgent[] = [];

  for (const agent of state.agents) {
    // Update wave timer if recently greeted by player
    if (agent.greetWaveTimer > 0) {
      agent.greetWaveTimer = Math.max(0, agent.greetWaveTimer - safeDt);
      agent.speed = 0;
      const facePlayer = Math.atan2(input.playerX - agent.x, input.playerZ - agent.z);
      agent.heading += shortestAngleDiff(agent.heading, facePlayer) * Math.min(1, safeDt * 8);
      surviving.push(agent);
      continue;
    }

    // Fade in smoothly at spawn, fade out past z = ±34.5 when despawning
    if (agent.aiState === 'despawning' && Math.abs(agent.z) > 34.0) {
      agent.visibilityBlend = Math.max(0, agent.visibilityBlend - safeDt * 1.6);
      if (Math.abs(agent.z) >= SIDEWALK_DESPAWN_LIMIT_Z || agent.visibilityBlend <= 0.02) {
        despawnedIds.push(agent.id);
        continue;
      }
    } else if (agent.visibilityBlend < 1) {
      agent.visibilityBlend = Math.min(1, agent.visibilityBlend + safeDt * 1.5);
    }

    // Pausing or window shopping along sidewalk
    if (agent.aiState === 'pausing' || agent.aiState === 'window_shopping') {
      agent.stateTimer -= safeDt * (input.weather === 'rain' ? 1.8 : 1.0);
      agent.speed = 0;
      if (agent.aiState === 'window_shopping' && agent.storefrontFaceHeading !== null) {
        agent.heading += shortestAngleDiff(agent.heading, agent.storefrontFaceHeading) * Math.min(1, safeDt * 6);
      }
      if (agent.stateTimer <= 0) {
        chooseNextSidewalkGoal(agent, state, state.agents.length > state.targetCount);
      }
      surviving.push(agent);
      continue;
    }

    // Waiting at zebra crosswalk curb for oncoming vehicle to pass
    if (agent.aiState === 'yielding') {
      agent.speed = 0;
      const cwZ = agent.crosswalkZ ?? CROSSWALK_NORTH_Z;
      const faceRoad = agent.side === 'west' ? Math.PI / 2 : -Math.PI / 2;
      agent.heading += shortestAngleDiff(agent.heading, faceRoad) * Math.min(1, safeDt * 7);
      if (isCrosswalkSafeForPedestrian(cwZ, input.vehicles)) {
        agent.aiState = 'crossing';
        agent.targetX = agent.targetSide === 'east' ? SIDEWALK_EAST_INNER_X : SIDEWALK_WEST_INNER_X;
        agent.targetZ = cwZ;
      } else {
        agent.stateTimer -= safeDt;
        // If blocked for > 7s, abort crossing and stroll along current sidewalk instead
        if (agent.stateTimer <= 0) {
          agent.crosswalkZ = null;
          chooseNextSidewalkGoal(agent, state, false);
        }
      }
      surviving.push(agent);
      continue;
    }

    // Active movement states: 'walking', 'crossing', 'despawning'
    const dxGoal = agent.targetX - agent.x;
    const dzGoal = agent.targetZ - agent.z;
    const distGoal = Math.hypot(dxGoal, dzGoal);

    if (distGoal < 0.55) {
      if (agent.aiState === 'despawning') {
        despawnedIds.push(agent.id);
        continue;
      }

      if (agent.aiState === 'crossing') {
        // Finished crossing boulevard onto opposite sidewalk
        agent.side = agent.targetSide;
        agent.crosswalkZ = null;
        chooseNextSidewalkGoal(agent, state, state.agents.length > state.targetCount);
        surviving.push(agent);
        continue;
      }

      // Reached a zebra crosswalk curb -> check traffic before stepping into road!
      if (agent.crosswalkZ !== null) {
        if (isCrosswalkSafeForPedestrian(agent.crosswalkZ, input.vehicles)) {
          agent.aiState = 'crossing';
          agent.targetX = agent.targetSide === 'east' ? SIDEWALK_EAST_INNER_X : SIDEWALK_WEST_INNER_X;
          agent.targetZ = agent.crosswalkZ;
        } else {
          agent.aiState = 'yielding';
          agent.stateTimer = 7.0;
          agent.speed = 0;
        }
        surviving.push(agent);
        continue;
      }

      // Reached a storefront stop -> window-shop briefly (skipped faster in rain)
      if (agent.storefrontFaceHeading !== null) {
        agent.aiState = 'window_shopping';
        agent.stateTimer = 2.4 + nextRand(state) * 2.8;
        agent.speed = 0;
        surviving.push(agent);
        continue;
      }

      // Reached normal sidewalk waypoint -> brief natural pause or pick next leg
      if (nextRand(state) < 0.35 && input.weather !== 'rain') {
        agent.aiState = 'pausing';
        agent.stateTimer = 1.6 + nextRand(state) * 2.2;
        agent.speed = 0;
      } else {
        chooseNextSidewalkGoal(agent, state, state.agents.length > state.targetCount);
      }
      surviving.push(agent);
      continue;
    }

    // Desired direction toward current goal
    let vx = dxGoal / distGoal;
    let vz = dzGoal / distGoal;

    // Soft social-force separation from other pedestrians
    for (const other of state.agents) {
      if (other.id === agent.id) continue;
      const sx = agent.x - other.x;
      const sz = agent.z - other.z;
      const d = Math.hypot(sx, sz);
      if (d > 0.01 && d < 1.15) {
        const push = ((1.15 - d) / 1.15) * 1.15;
        vx += (sx / d) * push;
        vz += (sz / d) * push;
      }
    }

    // Polite separation from the player
    const px = agent.x - input.playerX;
    const pz = agent.z - input.playerZ;
    const distPlayer = Math.hypot(px, pz);
    if (distPlayer > 0.01 && distPlayer < 1.35) {
      const push = ((1.35 - distPlayer) / 1.35) * 1.35;
      vx += (px / distPlayer) * push;
      vz += (pz / distPlayer) * push;
    }

    // Safety sidestep away from nearby vehicles (especially if driven onto sidewalk or near crosswalk)
    let vehicleSpeedScale = 1.0;
    for (const veh of input.vehicles) {
      const rx = agent.x - veh.x;
      const rz = agent.z - veh.z;
      const dv = Math.hypot(rx, rz);
      if (dv > 0.01 && dv < 3.1) {
        const push = ((3.1 - dv) / 3.1) * 2.2;
        vx += (rx / dv) * push;
        vz += (rz / dv) * push;
        if (agent.aiState === 'crossing') {
          // Hurry across the crosswalk if a vehicle approaches
          vehicleSpeedScale = 1.35;
        }
      }
    }

    const vLen = Math.hypot(vx, vz);
    if (vLen > 1e-4) {
      vx /= vLen;
      vz /= vLen;
    }

    const walkSpeed = agent.baseWalkSpeed * rainPaceMultiplier * vehicleSpeedScale;
    let nextX = agent.x + vx * walkSpeed * safeDt;
    let nextZ = agent.z + vz * walkSpeed * safeDt;

    // Keep sidewalk walkers safely inside their sidewalk corridor (never drift into road lanes unless crossing)
    if (agent.aiState !== 'crossing') {
      if (agent.side === 'west') {
        nextX = Math.max(-10.55, Math.min(-7.55, nextX));
      } else {
        nextX = Math.max(7.55, Math.min(10.55, nextX));
      }
    }

    const resolved = resolveCircleVsAABBs(nextX, nextZ, 0.34, input.colliders);
    const moved = Math.hypot(resolved.x - agent.x, resolved.z - agent.z);
    agent.x = resolved.x;
    agent.z = resolved.z;
    agent.y = computePedestrianGroundY(agent.x);
    agent.speed = moved / safeDt;

    if (moved > 0.002) {
      const desiredHeading = Math.atan2(vx, vz);
      agent.heading += shortestAngleDiff(agent.heading, desiredHeading) * Math.min(1, safeDt * 9);
    }

    surviving.push(agent);
  }

  state.agents = surviving;
  return { spawned, despawnedIds };
}
