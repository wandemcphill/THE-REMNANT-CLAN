/**
 * TRC Danfo — Lagos Right-Hand Traffic AI & Bus-Stop Passenger / Pedestrian AI
 *
 * - Right-hand Nigerian driving convention across connected road graph edges
 * - Stops at red traffic lights, keeps safe distance behind player & lead traffic
 * - Bus-stop waiting passengers hail vehicles, physically walk to the vehicle door to board,
 *   sit inside visible seats, and physically walk away upon alighting!
 */

import * as THREE from 'three';
import type { GraphicsQuality } from '../../types';
import {
  ArticulatedMediumRigPool,
  CHARACTER_LOD_CONFIGS,
  generateLagosStreetCrowd,
  InstancedCrowdProxyPool,
  resolveCharacterLodTier,
  type CharacterLodTier,
  type CrowdProxyEntry,
  type StreetCrowdActor,
} from '../characters/characterLodCrowd';
import type { MaterialLibrary } from '../assets/proceduralMaterials';
import {
  createArticulatedHuman,
  updateHumanAnimation,
  type ArticulatedHumanRig,
} from '../characters/characterBuilder';
import type { AnimationActionKey } from '../characters/mixamoManifest';
import {
  instantiateMixamoCharacter,
  stepMixamoCharacter,
  type BundledMixamoLibrary,
  type LoadedMixamoCharacter,
} from '../characters/mixamoPipeline';
import { resolveCharterBoarding } from '../encounters/encounterService';
import {
  createUalCharacter,
  type UalCharacter,
  type UalRole,
  type UniversalAnimationLibrary,
} from '../characters/universalAnimationLibrary';
import {
  calculateTenderedDenomination,
  getLagosCommuterArchetype,
  getLagosCommuterName,
  type WaitingCommuterInfo,
} from '../boarding/fareCollectionService';
import { SHIRT_COLORS, SKIN_TONES } from '../config/gameData';
import {
  getRoadElevationAt,
  LAGOS_ROAD_EDGES,
  LAGOS_ROAD_NODES,
  NODE_MAP,
} from '../roads/roadGraph';
import {
  clampPedestrianToSidewalk,
  evaluateMappedLanePose,
  getRightHandLaneOffset,
  projectOntoLaneNetwork,
  resolveMappedJunctionTransition,
  type RealPedestrianCrossing,
  type RealRoadLaneSegment,
} from '../roads/laneNetwork';
import type { HumanHazardActor } from '../vehicles/collisionSystem';
import { createTrafficVehicleMesh } from '../vehicles/vehicleFactory';
import {
  setTrafficVehicleLod,
  upgradeTrafficMeshWithGlb,
  VEHICLE_GLB_CATALOG,
  type TrafficVehicleKind,
} from '../vehicles/vehicleModelLibrary';

export const PLAYER_SPAWN_POSITION = { x: 2, z: 172 } as const;
export const MIN_AI_SPAWN_CLEARANCE_M = 24;

export interface TrafficAgent {
  id: string;
  kind: TrafficVehicleKind;
  glbModelId: string;
  mesh: THREE.Group;
  // Legacy macro roadGraph state (used ONLY when no V9 lane network is attached)
  edgeIndex: number;
  direction: 1 | -1;
  t: number; // 0..1 along legacy roadGraph edge
  speedMps: number;
  maxSpeedMps: number;
  laneOffset: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  isBrokenDown: boolean;
  // Dedicated V9 mapped-lane state (completely isolated from legacy roadGraph)
  laneSegId?: string;
  lanePointIdx?: number;
  laneT?: number;
  laneDirection?: 1 | -1;
  laneOffsetM?: number;
  laneSpeedMps?: number;
  laneIndex?: number;
  targetLaneOffsetM?: number;
  isOvertaking?: boolean;
  turningSignal?: 'left' | 'right' | 'hazard' | 'none';
  hazardActive?: boolean;
}

/**
 * Pure helper: determines whether a pedestrian preparing to cross a mapped zebra
 * crossing should wait on the kerb because an active vehicle is approaching too close.
 */
export function shouldPedestrianWaitAtCrossing(
  pedX: number,
  pedZ: number,
  traffic: readonly Pick<TrafficAgent, 'x' | 'z' | 'heading' | 'speedMps'>[],
  safeStopDistanceM = 11.5,
): boolean {
  for (let i = 0; i < traffic.length; i++) {
    const v = traffic[i];
    if (Math.abs(v.speedMps) < 1.5) continue;
    const dx = pedX - v.x;
    const dz = pedZ - v.z;
    const dist = Math.hypot(dx, dz);
    if (dist > safeStopDistanceM) continue;
    const fwdX = Math.sin(v.heading);
    const fwdZ = Math.cos(v.heading);
    const ahead = fwdX * dx + fwdZ * dz;
    const lat = Math.abs(-fwdZ * dx + fwdX * dz);
    if (ahead > -1.0 && lat < 3.6) return true;
  }
  return false;
}

export interface MappedLaneAssignmentResult {
  laneSegId: string;
  lanePointIdx: number;
  laneT: number;
  laneDirection: 1 | -1;
  laneOffsetM: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  clearanceFromSpawnM: number;
  preservedProjection: boolean;
}

/**
 * Assigns an AI vehicle to a valid mapped V9 lane segment while:
 * 1. Preserving the vehicle's actual projected `(pointIndex, segmentT)` along the selected
 *    road segment (never resetting every vehicle to point zero with arbitrary progress).
 * 2. Computing spawn clearance from the vehicle's ACTUAL FINAL assigned world position
 *    (including right-hand lane offset) and guaranteeing `>= minClearanceM` (default 24 m)
 *    from `playerSpawn`.
 */
export function assignAgentToMappedLane(params: {
  refX: number;
  refZ: number;
  kind: TrafficVehicleKind;
  laneIndex?: number;
  preferredDirection?: 1 | -1;
  segments: readonly RealRoadLaneSegment[];
  playerSpawn?: { x: number; z: number };
  minClearanceM?: number;
}): MappedLaneAssignmentResult | null {
  const {
    refX,
    refZ,
    kind,
    laneIndex = 0,
    preferredDirection = 1,
    segments,
    playerSpawn = PLAYER_SPAWN_POSITION,
    minClearanceM = MIN_AI_SPAWN_CLEARANCE_M,
  } = params;

  const baseSegments = segments.filter((s) => s.points.length >= 2 && !s.isUnderpass);
  if (baseSegments.length === 0) return null;

  const disallowMotorway = kind === 'keke' || kind === 'bicycle' || kind === 'okada';
  const eligible = baseSegments.filter((s) => !(disallowMotorway && s.roadClass === 'motorway'));
  const pool = eligible.length > 0 ? eligible : baseSegments;

  const buildAssignment = (
    seg: RealRoadLaneSegment,
    pointIndex: number,
    segmentT: number,
    preservedProjection: boolean,
  ): MappedLaneAssignmentResult => {
    const laneDirection: 1 | -1 = seg.oneWay ? 1 : preferredDirection;
    const laneOffsetM = getRightHandLaneOffset(seg, laneDirection, laneIndex);
    const pose = evaluateMappedLanePose(seg, pointIndex, segmentT, laneDirection, laneOffsetM);
    const y = seg.elevationY || getRoadElevationAt(pose.x, pose.z);
    const clearanceFromSpawnM = Math.hypot(pose.x - playerSpawn.x, pose.z - playerSpawn.z);
    return {
      laneSegId: seg.id,
      lanePointIdx: pointIndex,
      laneT: segmentT,
      laneDirection,
      laneOffsetM,
      x: pose.x,
      y,
      z: pose.z,
      heading: pose.heading,
      clearanceFromSpawnM,
      preservedProjection,
    };
  };

  // 1. Project directly onto the nearest eligible lane segment and preserve exact (pointIndex, segmentT)
  const primaryProj = projectOntoLaneNetwork(refX, refZ, pool, 1.0);
  if (primaryProj) {
    const primary = buildAssignment(
      primaryProj.segment,
      primaryProj.pointIndex,
      primaryProj.segmentT,
      true,
    );
    if (primary.clearanceFromSpawnM >= minClearanceM) {
      return primary;
    }
  }

  // 2. If the primary final assigned position was within minClearanceM of playerSpawn,
  //    select the nearest eligible segment whose projected final assigned position is >= minClearanceM
  let bestClear: { assignment: MappedLaneAssignmentResult; refDist: number } | null = null;
  for (let i = 0; i < pool.length; i++) {
    const seg = pool[i];
    const proj = projectOntoLaneNetwork(refX, refZ, [seg], 1.0);
    if (!proj) continue;
    const candidate = buildAssignment(seg, proj.pointIndex, proj.segmentT, true);
    if (candidate.clearanceFromSpawnM < minClearanceM) continue;
    if (!bestClear || proj.distanceM < bestClear.refDist) {
      bestClear = { assignment: candidate, refDist: proj.distanceM };
    }
  }
  if (bestClear) return bestClear.assignment;

  // 3. Fallback scan along sub-segments when refX/refZ is inside the spawn exclusion disc
  //    and every single-segment projection fell inside minClearanceM
  let bestSample: { assignment: MappedLaneAssignmentResult; refDist: number } | null = null;
  const sampleTs = [0, 0.25, 0.5, 0.75, 1];
  for (let i = 0; i < pool.length; i++) {
    const seg = pool[i];
    for (let ptIdx = 0; ptIdx < seg.points.length - 1; ptIdx++) {
      for (let ti = 0; ti < sampleTs.length; ti++) {
        const candidate = buildAssignment(seg, ptIdx, sampleTs[ti], false);
        if (candidate.clearanceFromSpawnM < minClearanceM) continue;
        const d = Math.hypot(candidate.x - refX, candidate.z - refZ);
        if (!bestSample || d < bestSample.refDist) {
          bestSample = { assignment: candidate, refDist: d };
        }
      }
    }
  }
  if (bestSample) return bestSample.assignment;

  // Only reached on degenerate test networks with zero points >= minClearanceM anywhere
  return primaryProj
    ? buildAssignment(primaryProj.segment, primaryProj.pointIndex, primaryProj.segmentT, true)
    : buildAssignment(pool[0], 0, 0, false);
}

/**
 * Steps a single mapped-lane AI vehicle strictly using its isolated mapped-lane state
 * (`laneSegId`, `lanePointIdx`, `laneT`, `laneDirection`, `laneOffsetM`, `laneSpeedMps`).
 * Never reads or mutates legacy `roadGraph` fields (`edgeIndex`, `direction`, `t`).
 */
export function stepMappedLaneTrafficAgent(params: {
  agent: TrafficAgent;
  laneSegmentsById: Map<string, RealRoadLaneSegment>;
  dt: number;
  elapsedSec: number;
  playerX: number;
  playerZ: number;
  rushHourMultiplier: number;
  isGreenAtNode: (nodeId: string, elapsedSec: number) => boolean;
  humanActors: readonly HumanHazardActor[];
  allTraffic: readonly TrafficAgent[];
}): boolean {
  const {
    agent,
    laneSegmentsById,
    dt,
    elapsedSec,
    playerX,
    playerZ,
    rushHourMultiplier,
    isGreenAtNode,
    humanActors,
    allTraffic,
  } = params;

  if (!agent.laneSegId || !laneSegmentsById.has(agent.laneSegId)) return false;

  let seg = laneSegmentsById.get(agent.laneSegId)!;
  let laneDirection: 1 | -1 = seg.oneWay ? 1 : (agent.laneDirection ?? 1);
  let laneIndex = agent.laneIndex ?? 0;
  let laneOffsetM =
    agent.laneOffsetM ?? getRightHandLaneOffset(seg, laneDirection, laneIndex);
  let ptIdx = Math.max(0, Math.min(seg.points.length - 2, agent.lanePointIdx ?? 0));
  let ptT = Math.max(0, Math.min(1, agent.laneT ?? 0));

  // Breakdown hazard state: pull slowly to outer right-hand kerb and activate hazards
  if (agent.isBrokenDown) {
    agent.hazardActive = true;
    agent.turningSignal = 'hazard';
    const kerbTarget = (seg.oneWay ? 1 : laneDirection) * Math.max(1.2, seg.widthM * 0.5 - 1.35);
    agent.targetLaneOffsetM = kerbTarget;
    laneOffsetM += (kerbTarget - laneOffsetM) * Math.min(1, 1.4 * dt);
    agent.laneOffsetM = laneOffsetM;
  } else {
    agent.hazardActive = false;
  }

  const currPose = evaluateMappedLanePose(seg, ptIdx, ptT, laneDirection, laneOffsetM);
  const sLen = currPose.subSegmentLengthM;

  let targetSpeed = agent.isBrokenDown
    ? 0
    : agent.maxSpeedMps * Math.max(0.35, 0.72 + (1 - rushHourMultiplier) * 0.25);

  // 1. Traffic-light obedience on mapped lane segments
  if (targetSpeed > 0) {
    for (const node of LAGOS_ROAD_NODES) {
      if (!node.hasTrafficLight) continue;
      const dLight = Math.hypot(node.x - agent.x, node.z - agent.z);
      if (dLight < 18 && !isGreenAtNode(node.id, elapsedSec)) {
        const lFwd =
          Math.sin(agent.heading) * (node.x - agent.x) +
          Math.cos(agent.heading) * (node.z - agent.z);
        if (lFwd > 0) {
          targetSpeed = 0;
          break;
        }
      }
    }
  }

  // 2. Pedestrian & human actor yielding (passengers, alighting walkers, roadside NPCs)
  if (targetSpeed > 0) {
    for (let h = 0; h < humanActors.length; h++) {
      const actor = humanActors[h];
      if (Math.hypot(actor.x - agent.x, actor.z - agent.z) < 8.5) {
        targetSpeed = 0;
        break;
      }
    }
  }

  // 3. AI-to-AI safe following distance + smooth multi-lane overtaking on wide carriageways
  const aFwdX = Math.sin(agent.heading);
  const aFwdZ = Math.cos(agent.heading);
  const aRightX = -aFwdZ;
  const aRightZ = aFwdX;
  let emergencyStop = false;
  const sameDirLaneCount = seg.oneWay ? seg.laneCount : Math.max(1, Math.floor(seg.laneCount / 2));
  let blockedBySlowLead = false;
  if (targetSpeed > 0) {
    for (let j = 0; j < allTraffic.length; j++) {
      const other = allTraffic[j];
      if (other.id === agent.id) continue;
      const odx = other.x - agent.x;
      const odz = other.z - agent.z;
      const od = Math.hypot(odx, odz);
      if (od < 11.5) {
        const oFwd = aFwdX * odx + aFwdZ * odz;
        const oLat = Math.abs(aRightX * odx + aRightZ * odz);
        if (oFwd > 0 && oLat < 2.2) {
          const otherSpeed = other.laneSpeedMps ?? other.speedMps;
          blockedBySlowLead = Boolean(other.isBrokenDown) || otherSpeed < agent.maxSpeedMps * 0.65;
          if (blockedBySlowLead && sameDirLaneCount >= 2 && !agent.isBrokenDown && !agent.isOvertaking) {
            const altLane = laneIndex === 0 ? 1 : 0;
            const altOffset = getRightHandLaneOffset(seg, laneDirection, altLane);
            const deltaLat = altOffset - laneOffsetM;
            // Verify adjacent lane is safely clear before smoothly changing lanes
            let laneClear = true;
            for (let k = 0; k < allTraffic.length; k++) {
              const cand = allTraffic[k];
              if (cand.id === agent.id || cand.id === other.id) continue;
              const cdx = cand.x - agent.x;
              const cdz = cand.z - agent.z;
              const cFwd = aFwdX * cdx + aFwdZ * cdz;
              const cLat = aRightX * cdx + aRightZ * cdz;
              if (Math.abs(cFwd) < 9.5 && Math.abs(cLat - deltaLat) < 2.2) {
                laneClear = false;
                break;
              }
            }
            if (laneClear) {
              laneIndex = altLane;
              agent.targetLaneOffsetM = altOffset;
              agent.isOvertaking = true;
              agent.turningSignal = deltaLat > 0 ? 'right' : 'left';
            }
          }
          if (!agent.isOvertaking || od < 6.8) {
            targetSpeed = Math.min(targetSpeed, otherSpeed * 0.85);
            if (od < 6.2) targetSpeed = 0;
            if (oFwd < 4.5) emergencyStop = true;
          }
          break;
        }
      }
    }
  }

  // Smooth lateral lane-offset blend (zero teleportation!)
  const desiredOffset =
    agent.targetLaneOffsetM ?? getRightHandLaneOffset(seg, laneDirection, laneIndex);
  if (!agent.isBrokenDown) {
    const offDiff = desiredOffset - laneOffsetM;
    if (Math.abs(offDiff) > 0.04) {
      laneOffsetM += Math.sign(offDiff) * Math.min(Math.abs(offDiff), 2.4 * dt);
    } else {
      laneOffsetM = desiredOffset;
      if (!blockedBySlowLead) {
        agent.isOvertaking = false;
        agent.turningSignal =
          ptIdx >= seg.points.length - 2 && ptT > 0.72 ? 'right' : 'none';
      }
    }
  }

  // 4. Safe following distance behind player (same lane corridor only; oncoming player passes cleanly).
  //    Covers the full forward bumper zone (pFwd > -0.5) with emergency braking so an AI vehicle
  //    never accelerates through a stationary or newly restored player vehicle.
  if (targetSpeed > 0) {
    const pdx = playerX - agent.x;
    const pdz = playerZ - agent.z;
    const playerDist = Math.hypot(pdx, pdz);
    if (playerDist < 12.0) {
      const pFwd = aFwdX * pdx + aFwdZ * pdz;
      const pLat = Math.abs(aRightX * pdx + aRightZ * pdz);
      if (pFwd > -0.5 && pLat < 2.3) {
        targetSpeed = 0;
        if (pFwd < 5.5) emergencyStop = true;
      }
    }
  }

  const prevSpeed = agent.laneSpeedMps ?? agent.speedMps;
  const decelRate = emergencyStop ? 18.0 : 3.2;
  let nextSpeed = prevSpeed + (targetSpeed - prevSpeed) * Math.min(1, decelRate * dt);
  if (emergencyStop && targetSpeed === 0 && nextSpeed < 1.5) {
    nextSpeed = 0;
  }
  agent.laneSpeedMps = nextSpeed;
  agent.speedMps = nextSpeed;

  const deltaT = (nextSpeed * dt) / sLen;
  const disallowMotorway = agent.kind === 'keke' || agent.kind === 'bicycle' || agent.kind === 'okada';

  if (laneDirection === 1) {
    ptT += deltaT;
    if (ptT >= 1) {
      ptT = 0;
      ptIdx += 1;
      if (ptIdx >= seg.points.length - 1) {
        const transition = resolveMappedJunctionTransition(seg, laneSegmentsById, 1, {
          disallowMotorway,
        });
        if (transition) {
          seg = transition.segment;
          agent.laneSegId = seg.id;
          laneDirection = transition.direction;
          ptIdx = transition.pointIndex;
          ptT = transition.segmentT;
          laneOffsetM = getRightHandLaneOffset(seg, laneDirection, 0);
        } else if (!seg.oneWay) {
          laneDirection = -1;
          ptIdx = Math.max(0, seg.points.length - 2);
          ptT = 1;
          laneOffsetM = getRightHandLaneOffset(seg, laneDirection, 0);
        } else {
          ptIdx = 0;
          ptT = 0;
        }
      }
    }
  } else {
    ptT -= deltaT;
    if (ptT <= 0) {
      ptT = 1;
      ptIdx -= 1;
      if (ptIdx < 0) {
        const transition = resolveMappedJunctionTransition(seg, laneSegmentsById, -1, {
          disallowMotorway,
        });
        if (transition) {
          seg = transition.segment;
          agent.laneSegId = seg.id;
          laneDirection = transition.direction;
          ptIdx = transition.pointIndex;
          ptT = transition.segmentT;
          laneOffsetM = getRightHandLaneOffset(seg, laneDirection, 0);
        } else {
          laneDirection = 1;
          ptIdx = 0;
          ptT = 0;
          laneOffsetM = getRightHandLaneOffset(seg, laneDirection, 0);
        }
      }
    }
  }

  agent.laneDirection = laneDirection;
  agent.laneIndex = laneIndex;
  agent.laneOffsetM = laneOffsetM;
  agent.lanePointIdx = ptIdx;
  agent.laneT = ptT;

  const finalPose = evaluateMappedLanePose(seg, ptIdx, ptT, laneDirection, laneOffsetM);
  agent.x = finalPose.x;
  agent.z = finalPose.z;
  agent.y = seg.elevationY || getRoadElevationAt(agent.x, agent.z);
  agent.heading = finalPose.heading;
  agent.mesh.position.set(agent.x, agent.y, agent.z);
  agent.mesh.rotation.y = agent.heading;
  agent.mesh.visible = Math.hypot(playerX - agent.x, playerZ - agent.z) <= 95;
  return true;
}

export interface WorldPassengerActor {
  id: string;
  nodeId: string;
  name: string;
  archetype: WaitingCommuterInfo['archetype'];
  rig: ArticulatedHumanRig;
  mixamoRig?: LoadedMixamoCharacter;
  idleAction: AnimationActionKey;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  heading: number;
  state: 'waiting' | 'hailing' | 'walking_to_door' | 'seated' | 'walking_away';
  walkPhase: number;
  seatIndex: number;
  destinationNodeId: string;
  destinationName: string;
  fareNaira: number;
  tenderedNaira: number;
  patience: number;
  skinTone: string;
  shirtColor: string;
  trouserColor: string;
  gender: 'male' | 'female';
  groupId?: string;
  ual?: UalCharacter;
  lodTier?: CharacterLodTier;
}

export interface CharterWalkerSpec {
  id: string;
  name: string;
  gender: 'male' | 'female';
  destinationNodeId: string;
  destinationName: string;
  fareNaira: number;
  skinTone: string;
  shirtColor: string;
  trouserColor: string;
}

interface RoadsideNpcActor {
  rig: ArticulatedHumanRig;
  mixamoRig?: LoadedMixamoCharacter;
  ual?: UalCharacter;
  x: number;
  z: number;
  heading: number;
  isOfficial: boolean;
  action: AnimationActionKey;
  lodTier?: CharacterLodTier;
}

export interface CharacterLodStats {
  activeSkinnedActors: number;
  mediumRigActors: number;
  instancedCrowdProxies: number;
  culledActors: number;
  streetCrowdCount: number;
}

export interface TrafficAndPedestrianSystem {
  traffic: TrafficAgent[];
  worldPassengers: WorldPassengerActor[];
  getActiveHumanActors: (nearX: number, nearZ: number, radiusM?: number) => HumanHazardActor[];
  ensureSpawnClearance: (playerX: number, playerZ: number, minClearanceM?: number) => void;
  attachLaneNetwork: (
    segments: RealRoadLaneSegment[],
    crossings?: RealPedestrianCrossing[],
    playerSpawn?: { x: number; z: number },
  ) => void;
  attachMixamoLibrary: (library: BundledMixamoLibrary) => void;
  getSpectatorTarget: (sessionIndex: number) => TrafficAgent | null;
  getWaitingAtNode: (nodeId: string, allowIslandDestinations: boolean) => WaitingCommuterInfo[];
  boardSpecificPassenger: (
    passengerId: string,
    doorWorldX: number,
    doorWorldZ: number,
    allowIslandDestinations: boolean,
  ) => WorldPassengerActor | null;
  summonCommutersToNode: (nodeId: string, maxToAdd?: number) => number;
  beginBoardingAtNode: (
    nodeId: string,
    doorWorldX: number,
    doorWorldZ: number,
    freeSeats: number,
    allowIslandDestinations: boolean,
  ) => WorldPassengerActor[];
  spawnCharterGroup: (nodeId: string, groupId: string, members: CharterWalkerSpec[]) => WorldPassengerActor[];
  attachUniversalLibrary: (library: UniversalAnimationLibrary) => void;
  countWalkingToDoor: () => number;
  getCharacterLodStats: () => CharacterLodStats;
  spawnAlightingPassenger: (
    doorWorldX: number,
    doorWorldZ: number,
    appearance: { skinTone: string; shirtColor: string; trouserColor: string; gender: 'male' | 'female' },
  ) => void;
  tick: (params: {
    dt: number;
    elapsedSec: number;
    playerX: number;
    playerZ: number;
    playerSpeedMps: number;
    doorWorldX: number;
    doorWorldZ: number;
    trafficDensity: number;
    rushHourMultiplier: number;
    quality?: GraphicsQuality;
    isGreenAtNode: (nodeId: string, elapsedSec: number) => boolean;
    onPassengerReachedDoor: (actor: WorldPassengerActor) => void;
    onCharterGroupBoarded: (members: WorldPassengerActor[]) => void;
    onCharterGroupAborted: (groupId: string) => void;
  }) => void;
  dispose: () => void;
}

const TRAFFIC_COLORS = [0x991b1b, 0x1e3a8a, 0x374151, 0xd1d5db, 0x065f46, 0x78350f, 0x1f2937];

export function createTrafficAndPedestrianSystem(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  isSoftwareGl: boolean,
): TrafficAndPedestrianSystem {
  const traffic: TrafficAgent[] = [];
  const worldPassengers: WorldPassengerActor[] = [];
  const roadsideNpcs: RoadsideNpcActor[] = [];
  const transientWalkers: {
    rig: ArticulatedHumanRig;
    mixamoRig?: LoadedMixamoCharacter;
    ual?: UalCharacter;
    x: number;
    z: number;
    vx: number;
    vz: number;
    life: number;
    phase: number;
  }[] = [];
  let mixamoLibrary: BundledMixamoLibrary | null = null;
  let ualLibrary: UniversalAnimationLibrary | null = null;
  let laneSegments: RealRoadLaneSegment[] = [];
  let laneSegmentsById = new Map<string, RealRoadLaneSegment>();
  let pedCrossings: RealPedestrianCrossing[] = [];
  let disposed = false;
  const settledCharters = new Set<string>();
  const crowdProxyPool = new InstancedCrowdProxyPool(240);
  scene.add(crowdProxyPool.group);
  const mediumRigPool = new ArticulatedMediumRigPool(14);
  scene.add(mediumRigPool.group);
  let streetCrowd: StreetCrowdActor[] = [];
  let lastProxyRefreshSec = -99;
  let lodTickCounter = 0;
  let lastLodStats: CharacterLodStats = {
    activeSkinnedActors: 0,
    mediumRigActors: 0,
    instancedCrowdProxies: 0,
    culledActors: 0,
    streetCrowdCount: 0,
  };

  // 1. Spawn authentic, memory-efficient Lagos traffic fleet using a compact 5-GLB shared pool
  // (avoids loading all 23 multi-MB vehicles & 400+ textures simultaneously on integrated GPUs)
  const lagosCorePoolIds = [
    'lagos_danfo_bus',
    'korope_bus',
    'keke_napep',
    'city_transit_bus',
    'green_sedan_car',
  ];
  const orderedCatalog = VEHICLE_GLB_CATALOG.filter((v) => lagosCorePoolIds.includes(v.id));
  const totalTraffic = isSoftwareGl ? 6 : 10;

  for (let i = 0; i < totalTraffic; i++) {
    const glbSpec = orderedCatalog[i % orderedCatalog.length];
    const kind = glbSpec.trafficKind;
    const edgeIndex = i % LAGOS_ROAD_EDGES.length;
    const edge = LAGOS_ROAD_EDGES[edgeIndex];
    // Respect Yellow Danfo / Keke / Bicycle Island restrictions for AI traffic too!
    const safeEdgeIndex =
      (kind === 'danfo' || kind === 'keke' || kind === 'bicycle') && edge.roadType === 'island_restricted'
        ? i % 8
        : edgeIndex;

    const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
    const mesh = createTrafficVehicleMesh(kind, color, mats);
    scene.add(mesh);

    // Upgrade traffic vehicle to its real supplied GLB model asynchronously (cached once per model)
    void upgradeTrafficMeshWithGlb(mesh, glbSpec.id, () => disposed);

    const maxSpeed =
      kind === 'bicycle'
        ? 6.5
        : kind === 'okada'
          ? 15
          : kind === 'keke'
            ? 11
            : kind === 'truck' || kind === 'bus'
              ? 10.5
              : kind === 'danfo'
                ? 14.5
                : kind === 'sports'
                  ? 18.5
                  : 15.8;

    const initDir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const initT = (i * 0.17) % 1;
    const initLaneOffset = kind === 'bicycle' ? 4.3 : 2.8 + (i % 2) * 1.3;
    const initEdge = LAGOS_ROAD_EDGES[safeEdgeIndex];
    const initFrom = NODE_MAP[initDir === 1 ? initEdge.from : initEdge.to];
    const initTo = NODE_MAP[initDir === 1 ? initEdge.to : initEdge.from];
    const initDx = initTo.x - initFrom.x;
    const initDz = initTo.z - initFrom.z;
    const initLen = Math.max(1, Math.hypot(initDx, initDz));
    const initRx = -initDz / initLen;
    const initRz = initDx / initLen;
    const initX = initFrom.x + initDx * initT + initRx * initLaneOffset;
    const initZ = initFrom.z + initDz * initT + initRz * initLaneOffset;
    const initY = getRoadElevationAt(initX, initZ);
    const initHeading = Math.atan2(initDx, initDz);
    mesh.position.set(initX, initY, initZ);
    mesh.rotation.y = initHeading;

    traffic.push({
      id: `ai_veh_${i}`,
      kind,
      glbModelId: glbSpec.id,
      mesh,
      edgeIndex: safeEdgeIndex,
      direction: initDir,
      t: initT,
      speedMps: maxSpeed * 0.6,
      maxSpeedMps: maxSpeed,
      laneOffset: initLaneOffset,
      x: initX,
      y: initY,
      z: initZ,
      heading: initHeading,
      isBrokenDown: i === 9, // One authentic Lagos roadside breakdown with hazard stance
    });
  }

  // 2. Populate waiting passengers & traders at every Lagos bus stop
  const busStopNodes = LAGOS_ROAD_NODES.filter((n) => n.isBusStop);
  let paxCounter = 0;

  const spawnWaitingCommuterAtNode = (
    node: (typeof busStopNodes)[number],
    slotIndex: number,
  ): WorldPassengerActor => {
    paxCounter += 1;
    const sideSign = node.x >= 80 ? -1 : 1;
    const skinTone = SKIN_TONES[paxCounter % SKIN_TONES.length].hex;
    const shirtColor = SHIRT_COLORS[(paxCounter * 2) % SHIRT_COLORS.length].hex;
    const trouserColor = paxCounter % 2 === 0 ? '#1f2937' : '#3b2f2f';
    const gender = paxCounter % 2 === 0 ? 'female' : 'male';

    const rig = createArticulatedHuman({
      gender,
      skinTone,
      shirtColor,
      trouserColor,
      hairstyle: gender === 'female' ? (paxCounter % 4 === 0 ? 'headwrap' : 'braids') : 'low_cut',
      hasHighVisVest: false,
    });

    const homeX = node.x + sideSign * (11.2 + (slotIndex % 2) * 1.4);
    const homeZ = node.z - 2.6 + (slotIndex % 4) * 2.2;
    rig.root.position.set(homeX, 0, homeZ);
    rig.root.rotation.y = sideSign > 0 ? -Math.PI / 2 : Math.PI / 2;
    scene.add(rig.root);

    const possibleDests = busStopNodes.filter((d) => d.id !== node.id);
    const dest = possibleDests[paxCounter % possibleDests.length];
    const dist = Math.hypot(dest.x - node.x, dest.z - node.z);
    const fare = Math.max(300, Math.round((250 + dist * 1.8) / 50) * 50);
    const id = `pax_${node.id}_${paxCounter}`;
    const idleActions: AnimationActionKey[] = ['standing', 'looking_around', 'talking', 'idle'];

    const actor: WorldPassengerActor = {
      id,
      nodeId: node.id,
      name: getLagosCommuterName(id, gender),
      archetype: getLagosCommuterArchetype(id),
      rig,
      idleAction: idleActions[paxCounter % idleActions.length],
      x: homeX,
      z: homeZ,
      homeX,
      homeZ,
      heading: rig.root.rotation.y,
      state: 'waiting',
      walkPhase: paxCounter * 0.9,
      seatIndex: -1,
      destinationNodeId: dest.id,
      destinationName: dest.name,
      fareNaira: fare,
      tenderedNaira: calculateTenderedDenomination(fare, id),
      patience: 78 + (paxCounter % 4) * 6,
      skinTone,
      shirtColor,
      trouserColor,
      gender,
    };

    if (mixamoLibrary) {
      const mRig = instantiateMixamoCharacter(
        mixamoLibrary.sourceObject,
        mixamoLibrary.sourceReport,
        mixamoLibrary.clips,
        {
          primaryColor: actor.shirtColor,
          accentColor: actor.skinTone,
          gender: actor.gender,
          hasHeadwrap: actor.gender === 'female' && paxCounter % 2 === 0,
          hasCap: actor.gender === 'male' && paxCounter % 3 === 0,
        },
      );
      mRig.root.position.set(actor.x, 0, actor.z);
      mRig.root.rotation.y = actor.heading;
      scene.add(mRig.root);
      actor.mixamoRig = mRig;
      actor.rig.root.visible = false;
      stepMixamoCharacter(mRig, actor.idleAction, 0.016);
    }

    worldPassengers.push(actor);
    dressWithUal(actor);
    return actor;
  };

  const dressWithUal = (actor: WorldPassengerActor) => {
    if (!ualLibrary || actor.ual) return;
    // Cap full skinned UAL pedestrian rigs to keep draw calls & GPU texture memory smooth on Intel HD 620
    const skinnedCount = worldPassengers.filter((p) => Boolean(p.ual)).length;
    if (skinnedCount >= 8) return;
    const ual = createUalCharacter(ualLibrary, {
      shirt: actor.shirtColor,
      skin: actor.skinTone,
      gender: actor.gender,
    });
    ual.root.position.set(actor.x, 0, actor.z);
    ual.root.rotation.y = actor.heading;
    ual.root.visible = false;
    scene.add(ual.root);
    actor.ual = ual;
    if (actor.mixamoRig) actor.mixamoRig.root.visible = false;
  };

  for (const node of busStopNodes) {
    const count = node.id === 'ojota_park' ? 3 : isSoftwareGl ? 2 : 3;
    const sideSign = node.x >= 80 ? -1 : 1;

    for (let k = 0; k < count; k++) {
      spawnWaitingCommuterAtNode(node, k);
    }

    // Add authentic Agbero or LASTMA Checkpoint Officer NPC where appropriate
    if (node.hasAgbero || node.hasEnforcementCheckpoint) {
      const npcX = node.x + sideSign * 9.8;
      const npcZ = node.z + 5.4;
      const npcHeading = sideSign > 0 ? -Math.PI / 2 : Math.PI / 2;
      const npcRig = createArticulatedHuman({
        gender: 'male',
        skinTone: '#5a3520',
        shirtColor: node.hasEnforcementCheckpoint ? '#854d0e' : '#374151',
        trouserColor: '#111827',
        hasCap: true,
        hasHighVisVest: Boolean(node.hasEnforcementCheckpoint),
      });
      npcRig.root.position.set(npcX, 0, npcZ);
      npcRig.root.rotation.y = npcHeading;
      scene.add(npcRig.root);
      roadsideNpcs.push({
        rig: npcRig,
        x: npcX,
        z: npcZ,
        heading: npcHeading,
        isOfficial: Boolean(node.hasEnforcementCheckpoint),
        action: node.hasEnforcementCheckpoint ? 'angry_point' : 'arguing',
      });
    }
  }

  // Helper to pick next connected road edge for traffic continuity
  function pickNextEdge(currEdgeIdx: number, arrivedNodeId: string, kind: TrafficAgent['kind']): {
    edgeIndex: number;
    direction: 1 | -1;
  } {
    const candidates: { edgeIndex: number; direction: 1 | -1 }[] = [];
    for (let i = 0; i < LAGOS_ROAD_EDGES.length; i++) {
      if (i === currEdgeIdx) continue;
      const e = LAGOS_ROAD_EDGES[i];
      if ((kind === 'danfo' || kind === 'keke' || kind === 'bicycle') && e.roadType === 'island_restricted') continue;
      if ((kind === 'keke' || kind === 'bicycle') && e.roadType === 'bridge') continue;
      if (e.from === arrivedNodeId) candidates.push({ edgeIndex: i, direction: 1 });
      else if (e.bidirectional && e.to === arrivedNodeId) candidates.push({ edgeIndex: i, direction: -1 });
    }
    if (candidates.length === 0) {
      return { edgeIndex: currEdgeIdx, direction: 1 };
    }
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  const collectActiveHumanActors = (nearX: number, nearZ: number, radiusM = 28): HumanHazardActor[] => {
    const actors: HumanHazardActor[] = [];
    for (let i = 0; i < worldPassengers.length; i++) {
      const pax = worldPassengers[i];
      if (pax.state === 'seated') continue;
      if (Math.abs(pax.x - nearX) <= radiusM && Math.abs(pax.z - nearZ) <= radiusM) {
        const isWalking = pax.state === 'walking_to_door';
        const walkSpeed = isWalking ? 5.6 : 0;
        actors.push({
          id: pax.id,
          x: pax.x,
          z: pax.z,
          vx: isWalking ? Math.sin(pax.heading) * walkSpeed : 0,
          vz: isWalking ? Math.cos(pax.heading) * walkSpeed : 0,
          kind: 'passenger',
        });
      }
    }
    for (let i = 0; i < transientWalkers.length; i++) {
      const w = transientWalkers[i];
      if (Math.abs(w.x - nearX) <= radiusM && Math.abs(w.z - nearZ) <= radiusM) {
        actors.push({
          id: `alighting_walker_${i}`,
          x: w.x,
          z: w.z,
          vx: w.vx,
          vz: w.vz,
          kind: 'alighting_walker',
        });
      }
    }
    for (let i = 0; i < roadsideNpcs.length; i++) {
      const npc = roadsideNpcs[i];
      if (Math.abs(npc.x - nearX) <= radiusM && Math.abs(npc.z - nearZ) <= radiusM) {
        actors.push({
          id: `roadside_npc_${i}`,
          x: npc.x,
          z: npc.z,
          vx: 0,
          vz: 0,
          kind: 'roadside_npc',
        });
      }
    }
    for (let i = 0; i < streetCrowd.length; i++) {
      const sc = streetCrowd[i];
      if (!sc.isCrossingRoad) continue;
      if (Math.abs(sc.x - nearX) <= radiusM && Math.abs(sc.z - nearZ) <= radiusM) {
        actors.push({
          id: sc.id,
          x: sc.x,
          z: sc.z,
          vx: Math.sin(sc.heading) * sc.speedMps,
          vz: Math.cos(sc.heading) * sc.speedMps,
          kind: 'roadside_npc',
        });
      }
    }
    return actors;
  };

  return {
    traffic,
    worldPassengers,
    getActiveHumanActors: collectActiveHumanActors,
    ensureSpawnClearance(playerX: number, playerZ: number, minClearanceM = MIN_AI_SPAWN_CLEARANCE_M) {
      const spawn = { x: playerX, z: playerZ };
      traffic.forEach((agent, idx) => {
        if (Math.hypot(agent.x - playerX, agent.z - playerZ) >= minClearanceM) return;
        if (laneSegments.length > 0) {
          const assigned = assignAgentToMappedLane({
            refX: agent.x,
            refZ: agent.z,
            kind: agent.kind,
            laneIndex: idx % 2,
            preferredDirection: agent.laneDirection ?? agent.direction,
            segments: laneSegments,
            playerSpawn: spawn,
            minClearanceM,
          });
          if (assigned) {
            agent.laneSegId = assigned.laneSegId;
            agent.lanePointIdx = assigned.lanePointIdx;
            agent.laneT = assigned.laneT;
            agent.laneDirection = assigned.laneDirection;
            agent.laneOffsetM = assigned.laneOffsetM;
            agent.laneSpeedMps = agent.isBrokenDown ? 0 : agent.maxSpeedMps * 0.6;
            agent.speedMps = agent.laneSpeedMps;
            agent.x = assigned.x;
            agent.y = assigned.y;
            agent.z = assigned.z;
            agent.heading = assigned.heading;
            agent.mesh.position.set(agent.x, agent.y, agent.z);
            agent.mesh.rotation.y = agent.heading;
            return;
          }
        }
        // Fallback if called before laneSegments are loaded: move to a clear legacy edge point
        const nextEdgeIdx = (agent.edgeIndex + 3) % LAGOS_ROAD_EDGES.length;
        const edge = LAGOS_ROAD_EDGES[nextEdgeIdx];
        const fromN = NODE_MAP[edge.from];
        const toN = NODE_MAP[edge.to];
        agent.edgeIndex = nextEdgeIdx;
        agent.t = 0.5;
        agent.x = (fromN.x + toN.x) * 0.5;
        agent.z = (fromN.z + toN.z) * 0.5;
        agent.y = getRoadElevationAt(agent.x, agent.z);
        agent.mesh.position.set(agent.x, agent.y, agent.z);
      });
    },
    attachLaneNetwork(
      segments: RealRoadLaneSegment[],
      crossings: RealPedestrianCrossing[] = [],
      playerSpawn: { x: number; z: number } = PLAYER_SPAWN_POSITION,
    ) {
      laneSegments = segments.filter((s) => s.points.length >= 2 && !s.isUnderpass);
      laneSegmentsById = new Map(laneSegments.map((s) => [s.id, s]));
      pedCrossings = crossings;
      if (laneSegments.length === 0) return;

      // Assign each AI vehicle to its nearest valid mapped lane segment, preserving its
      // actual projected (pointIndex, segmentT) along the selected road segment and
      // guaranteeing >= 24m clearance from player spawn measured at the ACTUAL final pose.
      traffic.forEach((agent, idx) => {
        const assigned = assignAgentToMappedLane({
          refX: agent.x,
          refZ: agent.z,
          kind: agent.kind,
          laneIndex: idx % 2,
          preferredDirection: agent.direction,
          segments: laneSegments,
          playerSpawn,
          minClearanceM: MIN_AI_SPAWN_CLEARANCE_M,
        });
        if (!assigned) return;
        agent.laneSegId = assigned.laneSegId;
        agent.lanePointIdx = assigned.lanePointIdx;
        agent.laneT = assigned.laneT;
        agent.laneDirection = assigned.laneDirection;
        agent.laneOffsetM = assigned.laneOffsetM;
        agent.laneSpeedMps = agent.isBrokenDown ? 0 : agent.maxSpeedMps * 0.6;
        agent.speedMps = agent.laneSpeedMps;
        agent.x = assigned.x;
        agent.y = assigned.y;
        agent.z = assigned.z;
        agent.heading = assigned.heading;
        agent.mesh.position.set(agent.x, agent.y, agent.z);
        agent.mesh.rotation.y = agent.heading;
      });

      worldPassengers.forEach((pax) => {
        if (pax.state === 'waiting' && Math.abs(pax.x) <= 340 && Math.abs(pax.z) <= 340) {
          const clamped = clampPedestrianToSidewalk(pax.x, pax.z, laneSegments, pedCrossings);
          pax.x = clamped.x;
          pax.z = clamped.z;
          pax.homeX = clamped.x;
          pax.homeZ = clamped.z;
        }
      });

      // Populate deterministic Oshodi street crowd strictly off drivable tarmac
      // (sidewalk walkers, market traders, bus-stop commuters & zebra crossers)
      streetCrowd = generateLagosStreetCrowd(
        {
          version: 'runtime',
          source: 'runtime_lane_network',
          crs: 'EPSG:32631',
          localOriginUtm: [0, 0],
          segmentCount: laneSegments.length,
          segments: laneSegments,
          junctions: [],
          crossings: pedCrossings,
          busStops: [],
        },
        { maxRadiusM: 420, maxActors: 140 },
      );
      lastProxyRefreshSec = -99;
    },
    attachMixamoLibrary(library: BundledMixamoLibrary) {
      mixamoLibrary = library;
      // Upgrade waiting Lagos bus-stop commuters to cloned modular Mixamo skinned characters
      worldPassengers.forEach((pax, idx) => {
        if (pax.mixamoRig) return;
        const mRig = instantiateMixamoCharacter(
          library.sourceObject,
          library.sourceReport,
          library.clips,
          {
            primaryColor: pax.shirtColor,
            accentColor: pax.skinTone,
            gender: pax.gender,
            build: idx % 3 === 0 ? 'slim' : idx % 3 === 1 ? 'average' : 'broad',
            hasHeadwrap: pax.gender === 'female' && idx % 2 === 0,
            hasCap: pax.gender === 'male' && idx % 3 === 0,
          },
        );
        mRig.root.position.set(pax.x, 0, pax.z);
        mRig.root.rotation.y = pax.heading;
        mRig.root.visible = pax.state !== 'seated';
        scene.add(mRig.root);
        pax.mixamoRig = mRig;
        pax.rig.root.visible = false;
        // Initialize into natural Mixamo pose immediately (never T-pose)
        stepMixamoCharacter(mRig, pax.idleAction, 0.016);
      });

      // Upgrade Agbero & LASTMA Traffic Official NPCs to live Mixamo characters
      for (const npc of roadsideNpcs) {
        if (npc.mixamoRig) continue;
        const mRig = instantiateMixamoCharacter(
          library.sourceObject,
          library.sourceReport,
          library.clips,
          {
            primaryColor: npc.isOfficial ? '#84cc16' : '#374151',
            accentColor: '#5a3520',
            gender: 'male',
            build: 'broad',
            hasCap: true,
            hasHighVisVest: npc.isOfficial,
          },
        );
        mRig.root.position.set(npc.x, 0, npc.z);
        mRig.root.rotation.y = npc.heading;
        scene.add(mRig.root);
        npc.mixamoRig = mRig;
        npc.rig.root.visible = false;
        stepMixamoCharacter(mRig, npc.action, 0.016);
      }
    },
    getSpectatorTarget(sessionIndex: number) {
      const preferredKinds: TrafficAgent['kind'][] = ['danfo', 'korope', 'keke'];
      const targetKind = preferredKinds[sessionIndex % preferredKinds.length];
      return traffic.find((a) => a.kind === targetKind && !a.isBrokenDown) || traffic[0] || null;
    },
    getWaitingAtNode(nodeId: string, allowIslandDestinations: boolean): WaitingCommuterInfo[] {
      const list: WaitingCommuterInfo[] = [];
      for (const pax of worldPassengers) {
        if (pax.nodeId !== nodeId) continue;
        if (pax.groupId) continue;
        if (pax.state !== 'waiting' && pax.state !== 'hailing' && pax.state !== 'walking_to_door') {
          continue;
        }
        const destNode = NODE_MAP[pax.destinationNodeId];
        if (!allowIslandDestinations && destNode?.isIslandRestricted) {
          const mainlandDests = busStopNodes.filter(
            (n) => n.id !== nodeId && !n.isIslandRestricted,
          );
          if (mainlandDests.length > 0) {
            const pick = mainlandDests[paxCounter % mainlandDests.length];
            pax.destinationNodeId = pick.id;
            pax.destinationName = pick.name;
          }
        }
        list.push({
          id: pax.id,
          nodeId: pax.nodeId,
          name: pax.name,
          archetype: pax.archetype,
          gender: pax.gender,
          destinationNodeId: pax.destinationNodeId,
          destinationName: pax.destinationName,
          fareNaira: pax.fareNaira,
          tenderedNaira: pax.tenderedNaira,
          patience: pax.patience,
          state: pax.state,
          skinTone: pax.skinTone,
          shirtColor: pax.shirtColor,
          trouserColor: pax.trouserColor,
        });
      }
      return list;
    },
    boardSpecificPassenger(
      passengerId: string,
      doorWorldX: number,
      doorWorldZ: number,
      allowIslandDestinations: boolean,
    ) {
      const pax = worldPassengers.find((p) => p.id === passengerId);
      if (!pax || pax.groupId || (pax.state !== 'waiting' && pax.state !== 'hailing')) return null;
      const destNode = NODE_MAP[pax.destinationNodeId];
      if (!allowIslandDestinations && destNode?.isIslandRestricted) {
        const mainlandDests = busStopNodes.filter(
          (n) => n.id !== pax.nodeId && !n.isIslandRestricted,
        );
        if (mainlandDests.length > 0) {
          const pick = mainlandDests[Math.floor(Math.random() * mainlandDests.length)];
          pax.destinationNodeId = pick.id;
          pax.destinationName = pick.name;
        }
      }
      pax.state = 'walking_to_door';
      return pax;
    },
    summonCommutersToNode(nodeId: string, maxToAdd = 2) {
      const node = busStopNodes.find((n) => n.id === nodeId);
      if (!node) return 0;
      const currentWaiting = worldPassengers.filter(
        (p) =>
          !p.groupId &&
          p.nodeId === nodeId &&
          (p.state === 'waiting' || p.state === 'hailing' || p.state === 'walking_to_door'),
      );
      const room = Math.max(0, 4 - currentWaiting.length);
      const toSpawn = Math.min(maxToAdd, room);
      for (let i = 0; i < toSpawn; i++) {
        spawnWaitingCommuterAtNode(node, currentWaiting.length + i);
      }
      return toSpawn;
    },
    beginBoardingAtNode(nodeId, doorWorldX, doorWorldZ, freeSeats, allowIslandDestinations) {
      const boarding: WorldPassengerActor[] = [];
      for (const pax of worldPassengers) {
        if (boarding.length >= freeSeats) break;
        if (pax.nodeId !== nodeId) continue;
        if (pax.groupId || (pax.state !== 'waiting' && pax.state !== 'hailing')) continue;
        const destNode = NODE_MAP[pax.destinationNodeId];
        if (!allowIslandDestinations && destNode?.isIslandRestricted) {
          // Reassign a mainland destination so mainland vehicles always have eager commuters
          const mainlandDests = busStopNodes.filter(
            (n) => n.id !== nodeId && !n.isIslandRestricted,
          );
          if (mainlandDests.length > 0) {
            const pick = mainlandDests[Math.floor(Math.random() * mainlandDests.length)];
            pax.destinationNodeId = pick.id;
            pax.destinationName = pick.name;
          }
        }
        pax.state = 'walking_to_door';
        boarding.push(pax);
      }
      return boarding;
    },
    spawnCharterGroup(nodeId, groupId, members) {
      const node = busStopNodes.find((n) => n.id === nodeId);
      if (!node || members.length === 0) return [];
      const sideSign = node.x >= 80 ? -1 : 1;
      const spawned: WorldPassengerActor[] = [];
      members.forEach((member, slotIndex) => {
        paxCounter += 1;
        const gender = member.gender;
        const rig = createArticulatedHuman({
          gender,
          skinTone: member.skinTone,
          shirtColor: member.shirtColor,
          trouserColor: member.trouserColor,
          hairstyle: gender === 'female' ? 'braids' : 'low_cut',
        });
        const homeX = node.x + sideSign * (11.2 + (slotIndex % 2) * 1.5);
        const homeZ = node.z - 1.4 + slotIndex * 1.6;
        rig.root.position.set(homeX, 0, homeZ);
        rig.root.rotation.y = sideSign > 0 ? -Math.PI / 2 : Math.PI / 2;
        scene.add(rig.root);
        const actor: WorldPassengerActor = {
          id: member.id,
          nodeId: node.id,
          name: member.name,
          archetype: getLagosCommuterArchetype(member.id),
          rig,
          idleAction: 'walking',
          x: homeX,
          z: homeZ,
          homeX,
          homeZ,
          heading: rig.root.rotation.y,
          state: 'walking_to_door',
          walkPhase: slotIndex * 0.7,
          seatIndex: -1,
          destinationNodeId: member.destinationNodeId,
          destinationName: member.destinationName,
          fareNaira: member.fareNaira,
          tenderedNaira: member.fareNaira,
          patience: 100,
          skinTone: member.skinTone,
          shirtColor: member.shirtColor,
          trouserColor: member.trouserColor,
          gender,
          groupId,
        };
        if (mixamoLibrary) {
          const mRig = instantiateMixamoCharacter(
            mixamoLibrary.sourceObject,
            mixamoLibrary.sourceReport,
            mixamoLibrary.clips,
            {
              primaryColor: actor.shirtColor,
              accentColor: actor.skinTone,
              gender,
              hasHeadwrap: gender === 'female',
            },
          );
          mRig.root.position.set(actor.x, 0, actor.z);
          mRig.root.rotation.y = actor.heading;
          scene.add(mRig.root);
          actor.mixamoRig = mRig;
          actor.rig.root.visible = false;
          stepMixamoCharacter(mRig, 'walking', 0.016);
        }
        worldPassengers.push(actor);
        dressWithUal(actor);
        spawned.push(actor);
      });
      return spawned;
    },
    countWalkingToDoor() {
      return worldPassengers.filter((pax) => pax.state === 'walking_to_door').length;
    },
    getCharacterLodStats() {
      return { ...lastLodStats };
    },
    attachUniversalLibrary(library) {
      ualLibrary = library;
      for (const pax of worldPassengers) dressWithUal(pax);
      roadsideNpcs.forEach((npc, idx) => {
        if (npc.ual || idx >= 4) return;
        const ual = createUalCharacter(library, {
          shirt: npc.isOfficial ? '#84cc16' : '#374151',
          skin: '#5a3520',
          gender: 'male',
          characterRole: npc.isOfficial ? 'traffic_official' : 'conductor',
          seed: `roadside_${idx}`,
        });
        ual.root.position.set(npc.x, 0, npc.z);
        ual.root.rotation.y = npc.heading;
        ual.play(npc.isOfficial ? 'pointing' : 'arguing');
        ual.root.visible = false;
        scene.add(ual.root);
        npc.ual = ual;
        if (npc.mixamoRig) npc.mixamoRig.root.visible = false;
      });
    },
    spawnAlightingPassenger(doorWorldX, doorWorldZ, appearance) {
      const rig = createArticulatedHuman({
        gender: appearance.gender,
        skinTone: appearance.skinTone,
        shirtColor: appearance.shirtColor,
        trouserColor: appearance.trouserColor,
        hairstyle: appearance.gender === 'female' ? 'braids' : 'low_cut',
      });
      rig.root.position.set(doorWorldX, 0, doorWorldZ);
      let mixamoRig: LoadedMixamoCharacter | undefined;
      let ual: UalCharacter | undefined;
      if (ualLibrary) {
        ual = createUalCharacter(ualLibrary, {
          shirt: appearance.shirtColor,
          skin: appearance.skinTone,
          gender: appearance.gender,
        });
        ual.root.position.set(doorWorldX, 0, doorWorldZ);
        ual.play('walking');
        scene.add(ual.root);
        rig.root.visible = false;
      } else if (mixamoLibrary) {
        mixamoRig = instantiateMixamoCharacter(
          mixamoLibrary.sourceObject,
          mixamoLibrary.sourceReport,
          mixamoLibrary.clips,
          {
            primaryColor: appearance.shirtColor,
            accentColor: appearance.skinTone,
            gender: appearance.gender,
            hasHeadwrap: appearance.gender === 'female',
          },
        );
        mixamoRig.root.position.set(doorWorldX, 0, doorWorldZ);
        scene.add(mixamoRig.root);
        rig.root.visible = false;
        stepMixamoCharacter(mixamoRig, 'walking', 0.016);
      } else {
        scene.add(rig.root);
      }
      const angle = Math.random() * Math.PI * 2;
      transientWalkers.push({
        rig,
        mixamoRig,
        ual,
        x: doorWorldX,
        z: doorWorldZ,
        vx: Math.cos(angle) * 1.45,
        vz: Math.sin(angle) * 1.45,
        life: 6.5,
        phase: 0,
      });
    },
    tick({
      dt,
      elapsedSec,
      playerX,
      playerZ,
      playerSpeedMps,
      doorWorldX,
      doorWorldZ,
      trafficDensity,
      rushHourMultiplier,
      quality = isSoftwareGl ? 'low' : 'medium',
      isGreenAtNode,
      onPassengerReachedDoor,
      onCharterGroupBoarded,
      onCharterGroupAborted,
    }) {
      const activeCount = Math.max(6, Math.round(traffic.length * trafficDensity));
      const useVehicleGlbRadius =
        quality === 'ultra_low' ? 28 : quality === 'low' ? 42 : quality === 'medium' ? 68 : 96;

      for (let i = 0; i < traffic.length; i++) {
        const agent = traffic[i];
        agent.mesh.visible = i < activeCount;
        if (!agent.mesh.visible) continue;

        // Mapped-lane AI path runs FIRST and completely separately from legacy roadGraph.
        // Legacy roadGraph never updates edgeIndex/direction/t or interferes with mapped junctions.
        if (agent.laneSegId && laneSegmentsById.has(agent.laneSegId)) {
          stepMappedLaneTrafficAgent({
            agent,
            laneSegmentsById,
            dt,
            elapsedSec,
            playerX,
            playerZ,
            rushHourMultiplier,
            isGreenAtNode,
            humanActors: collectActiveHumanActors(agent.x, agent.z, 12),
            allTraffic: traffic,
          });
          if (agent.mesh.visible) {
            setTrafficVehicleLod(agent.mesh, Math.hypot(playerX - agent.x, playerZ - agent.z) <= useVehicleGlbRadius);
          }
          continue;
        }

        const edge = LAGOS_ROAD_EDGES[agent.edgeIndex];
        const fromNode = NODE_MAP[agent.direction === 1 ? edge.from : edge.to];
        const toNode = NODE_MAP[agent.direction === 1 ? edge.to : edge.from];
        const dx = toNode.x - fromNode.x;
        const dz = toNode.z - fromNode.z;
        const edgeLen = Math.max(1, Math.hypot(dx, dz));
        const dirX = dx / edgeLen;
        const dirZ = dz / edgeLen;
        // Right-hand side lane offset in Nigeria: right perpendicular of travel direction (-dirZ, dirX)
        const rightX = -dirZ;
        const rightZ = dirX;

        const targetX = fromNode.x + dx * agent.t + rightX * agent.laneOffset;
        const targetZ = fromNode.z + dz * agent.t + rightZ * agent.laneOffset;

        // Check red traffic light near approaching junction
        let targetSpeed = agent.isBrokenDown
          ? 0
          : agent.maxSpeedMps * Math.max(0.45, 1.15 - edge.baseTraffic * rushHourMultiplier * 0.45);

        if (toNode.hasTrafficLight && agent.t > 0.8 && agent.t < 0.94 && !isGreenAtNode(toNode.id, elapsedSec)) {
          targetSpeed = 0;
        }

        // Keep safe distance from player vehicle ahead
        const distToPlayer = Math.hypot(playerX - targetX, playerZ - targetZ);
        if (distToPlayer < 10.5) {
          const dot = ((playerX - targetX) * dirX + (playerZ - targetZ) * dirZ) / Math.max(0.1, distToPlayer);
          if (dot > 0.45) {
            targetSpeed = 0;
          }
        }

        // Keep safe distance from other AI vehicles ahead on same lane
        for (let j = 0; j < activeCount; j++) {
          if (i === j) continue;
          const other = traffic[j];
          const d = Math.hypot(other.x - targetX, other.z - targetZ);
          if (d < 8.5) {
            const dot = ((other.x - targetX) * dirX + (other.z - targetZ) * dirZ) / Math.max(0.1, d);
            if (dot > 0.6) {
              targetSpeed = Math.min(targetSpeed, other.speedMps * 0.85);
              if (d < 6.2) targetSpeed = 0;
            }
          }
        }

        agent.speedMps += (targetSpeed - agent.speedMps) * Math.min(1, dt * 4.5);
        agent.t += (agent.speedMps * dt) / edgeLen;

        if (agent.t >= 1) {
          const next = pickNextEdge(agent.edgeIndex, toNode.id, agent.kind);
          agent.edgeIndex = next.edgeIndex;
          agent.direction = next.direction;
          agent.t = 0.02;
        }

        const currEdge = LAGOS_ROAD_EDGES[agent.edgeIndex];
        const fN = NODE_MAP[agent.direction === 1 ? currEdge.from : currEdge.to];
        const tN = NODE_MAP[agent.direction === 1 ? currEdge.to : currEdge.from];
        const cdx = tN.x - fN.x;
        const cdz = tN.z - fN.z;
        const cLen = Math.max(1, Math.hypot(cdx, cdz));
        const rX = -cdz / cLen;
        const rZ = cdx / cLen;

        agent.x = fN.x + cdx * agent.t + rX * agent.laneOffset;
        agent.z = fN.z + cdz * agent.t + rZ * agent.laneOffset;
        agent.y = getRoadElevationAt(agent.x, agent.z);
        agent.heading = Math.atan2(cdx, cdz);

        agent.mesh.position.set(agent.x, agent.y, agent.z);
        agent.mesh.rotation.y = agent.heading;
        agent.mesh.visible = Math.hypot(playerX - agent.x, playerZ - agent.z) <= 95;
        if (agent.mesh.visible) {
          setTrafficVehicleLod(agent.mesh, Math.hypot(playerX - agent.x, playerZ - agent.z) <= useVehicleGlbRadius);
        }
      }

      // Update waiting & boarding bus-stop passengers with hysteresis distance-based Character LOD
      lodTickCounter += 1;
      const lodCfg = CHARACTER_LOD_CONFIGS[quality] ?? CHARACTER_LOD_CONFIGS.low;
      let skinnedSlotsRemaining = lodCfg.maxActiveSkinnedActors;
      const proxyEntries: CrowdProxyEntry[] = [];
      let activeSkinnedActors = 0;
      let mediumRigActors = 0;
      let culledActors = 0;
      const stepMediumAnim = lodTickCounter % Math.max(1, lodCfg.mediumAnimStride) === 0;

      for (const pax of worldPassengers) {
        if (pax.state === 'seated') {
          pax.rig.root.visible = false;
          if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
          if (pax.ual) {
            pax.ual.root.parent?.remove(pax.ual.root);
            pax.ual.dispose();
            pax.ual = undefined;
          }
          continue;
        }

        // Advance physical boarding movement regardless of visual LOD tier
        if (pax.state === 'walking_to_door') {
          const dx = doorWorldX - pax.x;
          const dz = doorWorldZ - pax.z;
          const dist = Math.hypot(dx, dz);
          const pulledAway = Math.abs(playerSpeedMps) > 4.5;
          if (pax.groupId && pulledAway) {
            // Charter group handles abort below
          } else if (dist < 2.1 || pulledAway) {
            if (dist < 2.1) {
              pax.state = 'seated';
              pax.rig.root.visible = false;
              if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
              if (pax.ual) {
                pax.ual.root.parent?.remove(pax.ual.root);
                pax.ual.dispose();
                pax.ual = undefined;
              }
              if (!pax.groupId) onPassengerReachedDoor(pax);
              continue;
            } else {
              pax.state = 'waiting';
            }
          } else {
            const step = 5.6 * dt;
            pax.x += (dx / dist) * step;
            pax.z += (dz / dist) * step;
            pax.heading = Math.atan2(dx, dz);
            pax.walkPhase += dt * 9.5;
          }
        } else {
          const distToPlayer = Math.hypot(playerX - pax.x, playerZ - pax.z);
          if (distToPlayer < 24) {
            pax.state = 'hailing';
            pax.heading = Math.atan2(playerX - pax.x, playerZ - pax.z);
            pax.walkPhase += dt * 3.5;
          } else {
            pax.state = 'waiting';
            pax.walkPhase += dt * 1.4;
          }
        }

        const distToPlayer = Math.hypot(playerX - pax.x, playerZ - pax.z);
        const tier = resolveCharacterLodTier({
          distanceM: distToPlayer,
          prevTier: pax.lodTier ?? 'culled',
          quality,
          hasSkinnedRig: Boolean(pax.ual || pax.mixamoRig),
          isInteractivePriority: pax.state === 'walking_to_door',
          skinnedSlotsRemaining,
        });
        pax.lodTier = tier;

        if (tier === 'near_skinned') {
          skinnedSlotsRemaining = Math.max(0, skinnedSlotsRemaining - 1);
          activeSkinnedActors += 1;
          const ualRole: UalRole =
            pax.state === 'walking_to_door' ? 'walking' : pax.state === 'hailing' ? 'hailing' : 'idle';
          if (pax.ual) {
            pax.ual.root.visible = true;
            pax.ual.root.position.set(pax.x, 0, pax.z);
            pax.ual.root.rotation.y = pax.heading;
            pax.ual.play(ualRole);
            pax.ual.update(dt);
            pax.rig.root.visible = false;
            if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
          } else if (pax.mixamoRig) {
            pax.mixamoRig.root.visible = true;
            pax.mixamoRig.root.position.set(pax.x, 0, pax.z);
            pax.mixamoRig.root.rotation.y = pax.heading;
            const mAct: AnimationActionKey =
              pax.state === 'walking_to_door' ? 'walking' : pax.state === 'hailing' ? 'waving' : pax.idleAction;
            stepMixamoCharacter(pax.mixamoRig, mAct, dt);
            pax.rig.root.visible = false;
          }
        } else if (tier === 'medium_rig') {
          mediumRigActors += 1;
          if (pax.ual) pax.ual.root.visible = false;
          if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
          pax.rig.root.visible = true;
          pax.rig.root.position.set(pax.x, 0, pax.z);
          pax.rig.root.rotation.y = pax.heading;
          if (stepMediumAnim || pax.state === 'walking_to_door') {
            const pAct =
              pax.state === 'walking_to_door'
                ? 'walking'
                : pax.state === 'hailing'
                  ? 'hailing'
                  : 'standing_idle';
            updateHumanAnimation(pax.rig, pAct, pax.walkPhase);
          }
        } else if (tier === 'far_proxy') {
          pax.rig.root.visible = false;
          if (pax.ual) pax.ual.root.visible = false;
          if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
          proxyEntries.push({
            x: pax.x,
            z: pax.z,
            heading: pax.heading,
            shirtHex: pax.shirtColor,
            skinHex: pax.skinTone,
            scale: pax.gender === 'female' ? 0.96 : 1.0,
          });
        } else {
          culledActors += 1;
          pax.rig.root.visible = false;
          if (pax.ual) pax.ual.root.visible = false;
          if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
        }
      }

      const charterIds = new Set<string>();
      for (const pax of worldPassengers) {
        if (pax.groupId && !settledCharters.has(pax.groupId)) charterIds.add(pax.groupId);
      }
      for (const groupId of charterIds) {
        const members = worldPassengers.filter((p) => p.groupId === groupId);
        const decision = resolveCharterBoarding({
          memberStates: members.map((member) => (member.state === 'seated' ? 'seated' : 'walking')),
          vehicleMovedAway: Math.abs(playerSpeedMps) > 4.5,
        });
        if (decision === 'walking') continue;
        settledCharters.add(groupId);
        if (decision === 'boarded') {
          onCharterGroupBoarded(members);
          continue;
        }
        for (let i = worldPassengers.length - 1; i >= 0; i--) {
          const member = worldPassengers[i];
          if (member.groupId !== groupId) continue;
          const angle = Math.random() * Math.PI * 2;
          if (member.mixamoRig) {
            member.mixamoRig.root.visible = true;
            member.rig.root.visible = false;
          } else {
            member.rig.root.visible = true;
          }
          transientWalkers.push({
            rig: member.rig,
            mixamoRig: member.mixamoRig,
            ual: member.ual,
            x: member.x,
            z: member.z,
            vx: Math.cos(angle) * 1.45,
            vz: Math.sin(angle) * 1.45,
            life: 6.5,
            phase: member.walkPhase,
          });
          worldPassengers.splice(i, 1);
        }
        onCharterGroupAborted(groupId);
      }

      // Step nearby Agbero & LASTMA Traffic Official NPCs with identical hysteresis Character LOD
      for (const npc of roadsideNpcs) {
        const dist = Math.hypot(playerX - npc.x, playerZ - npc.z);
        const tier = resolveCharacterLodTier({
          distanceM: dist,
          prevTier: npc.lodTier ?? 'culled',
          quality,
          hasSkinnedRig: Boolean(npc.ual || npc.mixamoRig),
          skinnedSlotsRemaining,
        });
        npc.lodTier = tier;

        if (tier === 'near_skinned') {
          skinnedSlotsRemaining = Math.max(0, skinnedSlotsRemaining - 1);
          activeSkinnedActors += 1;
          if (npc.ual) {
            npc.ual.root.visible = true;
            npc.ual.update(dt);
            npc.rig.root.visible = false;
            if (npc.mixamoRig) npc.mixamoRig.root.visible = false;
          } else if (npc.mixamoRig) {
            npc.mixamoRig.root.visible = true;
            stepMixamoCharacter(npc.mixamoRig, npc.action, dt);
            npc.rig.root.visible = false;
          }
        } else if (tier === 'medium_rig') {
          mediumRigActors += 1;
          if (npc.ual) npc.ual.root.visible = false;
          if (npc.mixamoRig) npc.mixamoRig.root.visible = false;
          npc.rig.root.visible = true;
        } else if (tier === 'far_proxy') {
          npc.rig.root.visible = false;
          if (npc.ual) npc.ual.root.visible = false;
          if (npc.mixamoRig) npc.mixamoRig.root.visible = false;
          proxyEntries.push({
            x: npc.x,
            z: npc.z,
            heading: npc.heading,
            shirtHex: npc.isOfficial ? '#84cc16' : '#374151',
            skinHex: '#5a3520',
          });
        } else {
          culledActors += 1;
          npc.rig.root.visible = false;
          if (npc.ual) npc.ual.root.visible = false;
          if (npc.mixamoRig) npc.mixamoRig.root.visible = false;
        }
      }

      // Step deterministic street crowd (sidewalk walkers, market traders, commuters, zebra crossers)
      const useLambertCrowd = quality === 'ultra_low' || quality === 'low';
      crowdProxyPool.setUseLambert(useLambertCrowd);
      const mediumCrowdCandidates: Array<{ actor: StreetCrowdActor; dist: number }> = [];
      for (let i = 0; i < streetCrowd.length; i++) {
        const a = streetCrowd[i];
        if (a.speedMps > 0.05) {
          const span = Math.max(0.5, Math.hypot(a.bx - a.ax, a.bz - a.az));
          if (a.role === 'zebra_crosser') {
            const onKerb = a.progress <= 0.04 || a.progress >= 0.96;
            const danger = onKerb && shouldPedestrianWaitAtCrossing(a.x, a.z, traffic, 12.5);
            if (!danger) {
              a.progress += (a.dir * a.speedMps * dt) / span;
              if (a.progress >= 1) { a.progress = 1; a.dir = -1; }
              else if (a.progress <= 0) { a.progress = 0; a.dir = 1; }
              a.walkPhase += dt * 5.2;
            }
            a.isCrossingRoad = a.progress > 0.05 && a.progress < 0.95;
          } else {
            a.progress += (a.dir * a.speedMps * dt) / span;
            if (a.progress >= 1) { a.progress = 1; a.dir = -1; }
            else if (a.progress <= 0) { a.progress = 0; a.dir = 1; }
            a.walkPhase += dt * 5.2;
          }
          a.x = a.ax + (a.bx - a.ax) * a.progress;
          a.z = a.az + (a.bz - a.az) * a.progress;
          a.heading = Math.atan2((a.bx - a.ax) * a.dir, (a.bz - a.az) * a.dir);
        } else {
          a.walkPhase += dt * 1.4;
        }

        const dist = Math.hypot(playerX - a.x, playerZ - a.z);
        const tier = resolveCharacterLodTier({
          distanceM: dist,
          prevTier: a.lodTier,
          quality,
          hasSkinnedRig: false,
          skinnedSlotsRemaining: 0,
        });
        a.lodTier = tier;
        if (tier === 'medium_rig') {
          mediumCrowdCandidates.push({ actor: a, dist });
        } else if (tier === 'far_proxy') {
          proxyEntries.push({
            x: a.x,
            z: a.z,
            heading: a.heading,
            shirtHex: a.shirtHex,
            skinHex: a.skinHex,
            scale: a.gender === 'female' ? 0.96 : 1.0,
          });
        } else {
          culledActors += 1;
        }
      }
      mediumCrowdCandidates.sort((u, v) => u.dist - v.dist);
      const pooledMediumActors: StreetCrowdActor[] = [];
      for (let i = 0; i < mediumCrowdCandidates.length; i++) {
        if (i < 14) {
          pooledMediumActors.push(mediumCrowdCandidates[i].actor);
          mediumRigActors += 1;
        } else {
          const a = mediumCrowdCandidates[i].actor;
          proxyEntries.push({
            x: a.x,
            z: a.z,
            heading: a.heading,
            shirtHex: a.shirtHex,
            skinHex: a.skinHex,
            scale: a.gender === 'female' ? 0.96 : 1.0,
          });
        }
      }
      mediumRigPool.sync(pooledMediumActors, stepMediumAnim);

      if (
        elapsedSec - lastProxyRefreshSec >= lodCfg.proxyRefreshSec ||
        proxyEntries.length !== crowdProxyPool.getActiveCount()
      ) {
        crowdProxyPool.updateEntries(proxyEntries);
        lastProxyRefreshSec = elapsedSec;
      }

      lastLodStats = {
        activeSkinnedActors,
        mediumRigActors,
        instancedCrowdProxies: crowdProxyPool.getActiveCount(),
        culledActors,
        streetCrowdCount: streetCrowd.length,
      };

      // Update alighting passengers walking away naturally
      for (let i = transientWalkers.length - 1; i >= 0; i--) {
        const w = transientWalkers[i];
        w.life -= dt;
        w.x += w.vx * dt;
        w.z += w.vz * dt;
        w.phase += dt * 6.2;
        const heading = Math.atan2(w.vx, w.vz);
        if (w.ual) {
          w.ual.root.visible = true;
          w.ual.root.position.set(w.x, 0, w.z);
          w.ual.root.rotation.y = heading;
          w.ual.play('walking');
          w.ual.update(dt);
          if (w.mixamoRig) w.mixamoRig.root.visible = false;
          w.rig.root.visible = false;
        } else if (w.mixamoRig) {
          w.mixamoRig.root.position.set(w.x, 0, w.z);
          w.mixamoRig.root.rotation.y = heading;
          stepMixamoCharacter(w.mixamoRig, 'walking', dt);
        } else {
          w.rig.root.position.set(w.x, 0, w.z);
          w.rig.root.rotation.y = heading;
          updateHumanAnimation(w.rig, 'walking', w.phase);
        }
        if (w.life <= 0) {
          scene.remove(w.rig.root);
          w.rig.dispose();
          if (w.mixamoRig) {
            scene.remove(w.mixamoRig.root);
            w.mixamoRig.dispose();
          }
          if (w.ual) {
            scene.remove(w.ual.root);
            w.ual.dispose();
          }
          transientWalkers.splice(i, 1);
        }
      }
    },
    dispose() {
      disposed = true;
      scene.remove(crowdProxyPool.group);
      crowdProxyPool.dispose();
      scene.remove(mediumRigPool.group);
      mediumRigPool.dispose();
      worldPassengers.forEach((p) => {
        p.rig.dispose();
        p.ual?.dispose();
        if (p.mixamoRig) {
          scene.remove(p.mixamoRig.root);
          p.mixamoRig.dispose();
        }
      });
      roadsideNpcs.forEach((n) => {
        n.rig.dispose();
        if (n.ual) {
          scene.remove(n.ual.root);
          n.ual.dispose();
        }
        if (n.mixamoRig) {
          scene.remove(n.mixamoRig.root);
          n.mixamoRig.dispose();
        }
      });
      transientWalkers.forEach((w) => {
        w.rig.dispose();
        w.ual?.dispose();
        if (w.mixamoRig) {
          scene.remove(w.mixamoRig.root);
          w.mixamoRig.dispose();
        }
      });
    },
  };
}
