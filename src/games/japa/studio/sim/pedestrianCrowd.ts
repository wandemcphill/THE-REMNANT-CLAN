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

function chooseNextSidewalkGoal(
  agent: PedestrianAgent,
  rng: { rngState: number },
  shouldDespawnSoon: boolean,
): void {
  if (shouldDespawnSoon || agent.legsRemaining <= 0) {
    agent.aiState = 'despawning';
    agent.directionZ = agent.z >= 0 ? 1 : -1;
    agent.laneX = getLaneX(agent.side, agent.directionZ);
    agent.targetX = agent.laneX;
    agent.targetZ = agent.directionZ > 0 ? SIDEWALK_DESPAWN_LIMIT_Z + 1.0 : -(SIDEWALK_DESPAWN_LIMIT_Z + 1.0);
    agent.crosswalkZ = null;
    agent.storefrontFaceHeading = null;
    return;
  }

  agent.legsRemaining -= 1;
  const roll = nextRand(rng);

  // 28% chance to walk to a zebra crosswalk and cross to the opposite sidewalk
  if (roll < 0.28) {
    const cwZ = nextRand(rng) < 0.5 ? CROSSWALK_NORTH_Z : CROSSWALK_SOUTH_Z;
    agent.directionZ = cwZ >= agent.z ? 1 : -1;
    agent.laneX = getLaneX(agent.side, agent.directionZ);
    agent.targetX = agent.side === 'west' ? -7.65 : 7.65;
    agent.targetZ = cwZ;
    agent.targetSide = agent.side === 'west' ? 'east' : 'west';
    agent.crosswalkZ = cwZ;
    agent.storefrontFaceHeading = null;
    agent.aiState = 'walking';
    return;
  }

  // 34% chance to stroll to a storefront along this sidewalk and window-shop
  if (roll < 0.62) {
    const stopZ = pick(STOREFRONT_STOP_ZS, rng) + (nextRand(rng) - 0.5) * 3.0;
    agent.directionZ = stopZ >= agent.z ? 1 : -1;
    agent.laneX = agent.side === 'west' ? SIDEWALK_WEST_OUTER_X - 0.15 : SIDEWALK_EAST_OUTER_X + 0.15;
    agent.targetX = agent.laneX;
    agent.targetZ = stopZ;
    agent.crosswalkZ = null;
    // Turn toward building facade (-PI/2 faces west buildings, +PI/2 faces east buildings)
    agent.storefrontFaceHeading = agent.side === 'west' ? -Math.PI / 2 : Math.PI / 2;
    agent.aiState = 'walking';
    return;
  }

  // Otherwise stroll along the boulevard sidewalk to a new Z coordinate
  const nextZ = -24 + nextRand(rng) * 50;
  agent.directionZ = nextZ >= agent.z ? 1 : -1;
  agent.laneX = getLaneX(agent.side, agent.directionZ);
  agent.targetX = agent.laneX;
  agent.targetZ = nextZ;
  agent.crosswalkZ = null;
  agent.storefrontFaceHeading = null;
  agent.aiState = 'walking';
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
