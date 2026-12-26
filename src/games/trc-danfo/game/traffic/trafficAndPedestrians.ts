/**
 * TRC Danfo — Lagos Right-Hand Traffic AI & Bus-Stop Passenger / Pedestrian AI
 *
 * - Right-hand Nigerian driving convention across connected road graph edges
 * - Stops at red traffic lights, keeps safe distance behind player & lead traffic
 * - Bus-stop waiting passengers hail vehicles, physically walk to the vehicle door to board,
 *   sit inside visible seats, and physically walk away upon alighting!
 */

import * as THREE from 'three';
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
  findNextConnectedLaneSegment,
  getRightHandLaneOffset,
  projectOntoLaneNetwork,
  type RealPedestrianCrossing,
  type RealRoadLaneSegment,
} from '../roads/laneNetwork';
import { createTrafficVehicleMesh } from '../vehicles/vehicleFactory';
import {
  upgradeTrafficMeshWithGlb,
  VEHICLE_GLB_CATALOG,
  type TrafficVehicleKind,
} from '../vehicles/vehicleModelLibrary';

export interface TrafficAgent {
  id: string;
  kind: TrafficVehicleKind;
  glbModelId: string;
  mesh: THREE.Group;
  edgeIndex: number;
  direction: 1 | -1;
  t: number; // 0..1 along edge
  speedMps: number;
  maxSpeedMps: number;
  laneOffset: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  isBrokenDown: boolean;
  laneSegId?: string;
  lanePointIdx?: number;
  laneT?: number;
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
}

export interface TrafficAndPedestrianSystem {
  traffic: TrafficAgent[];
  worldPassengers: WorldPassengerActor[];
  attachLaneNetwork: (segments: RealRoadLaneSegment[], crossings?: RealPedestrianCrossing[]) => void;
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

    traffic.push({
      id: `ai_veh_${i}`,
      kind,
      glbModelId: glbSpec.id,
      mesh,
      edgeIndex: safeEdgeIndex,
      direction: i % 2 === 0 ? 1 : -1,
      t: (i * 0.17) % 1,
      speedMps: maxSpeed * 0.6,
      maxSpeedMps: maxSpeed,
      laneOffset: kind === 'bicycle' ? 4.3 : 2.8 + (i % 2) * 1.3,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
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
    scene.add(ual.root);
    actor.ual = ual;
    actor.rig.root.visible = false;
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

  return {
    traffic,
    worldPassengers,
    attachLaneNetwork(segments: RealRoadLaneSegment[], crossings: RealPedestrianCrossing[] = []) {
      laneSegments = segments.filter((s) => s.points.length >= 2 && !s.isUnderpass);
      laneSegmentsById = new Map(laneSegments.map((s) => [s.id, s]));
      pedCrossings = crossings;
      if (laneSegments.length === 0) return;

      // Assign each AI vehicle to the NEAREST valid mapped lane segment to its current position
      // (respecting vehicle-class restrictions, avoiding underpasses, and keeping >= 24m clear of player spawn)
      traffic.forEach((agent, idx) => {
        const edge = LAGOS_ROAD_EDGES[agent.edgeIndex];
        const fromNode = edge ? NODE_MAP[edge.from] : null;
        let refX = agent.x || fromNode?.x || 0;
        let refZ = agent.z || fromNode?.z || 0;
        if (Math.hypot(refX - 2, refZ - 172) < 28) {
          refZ = 120 - (idx % 4) * 28;
        }
        const validSegments = laneSegments.filter((s) => {
          if (agent.kind === 'keke' && s.roadClass === 'motorway') return false;
          const p0 = s.points[0];
          return Math.hypot(p0[0] - 2, p0[1] - 172) >= 24;
        });
        const pool = validSegments.length > 0 ? validSegments : laneSegments;
        const proj = projectOntoLaneNetwork(refX, refZ, pool, 1.0);
        const chosen = proj ? proj.segment : pool[idx % pool.length];
        agent.laneSegId = chosen.id;
        agent.lanePointIdx = 0;
        agent.laneT = (idx * 0.19) % 0.75;
        agent.direction = chosen.oneWay ? 1 : (idx % 2 === 0 ? 1 : -1);
        agent.laneOffset = getRightHandLaneOffset(chosen, agent.direction, idx % 2);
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
    attachUniversalLibrary(library) {
      ualLibrary = library;
      for (const pax of worldPassengers) dressWithUal(pax);
      // Upgrade Agbero & LASTMA roadside NPCs to rigged PBR Nigerian characters too (zero primitive figures left)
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
        scene.add(ual.root);
        npc.ual = ual;
        npc.rig.root.visible = false;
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
      isGreenAtNode,
      onPassengerReachedDoor,
      onCharterGroupBoarded,
      onCharterGroupAborted,
    }) {
      const activeCount = Math.max(6, Math.round(traffic.length * trafficDensity));

      for (let i = 0; i < traffic.length; i++) {
        const agent = traffic[i];
        agent.mesh.visible = i < activeCount;
        if (!agent.mesh.visible) continue;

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

        // If this AI vehicle is bound to a real Oshodi mapped lane segment, follow it & turn at junctions
        if (agent.laneSegId && laneSegmentsById.has(agent.laneSegId)) {
          let seg = laneSegmentsById.get(agent.laneSegId)!;
          let ptIdx = agent.lanePointIdx ?? 0;
          let ptT = agent.laneT ?? 0;
          const pA = seg.points[Math.min(ptIdx, seg.points.length - 2)];
          const pB = seg.points[Math.min(ptIdx + 1, seg.points.length - 1)];
          const sdx = pB[0] - pA[0];
          const sdz = pB[1] - pA[1];
          const sLen = Math.max(0.5, Math.hypot(sdx, sdz));

          let targetSpeed = agent.maxSpeedMps * (0.72 + (1 - rushHourMultiplier) * 0.25);
          // 1. Traffic-light obedience on mapped lane segments
          for (const node of LAGOS_ROAD_NODES) {
            if (!node.hasTrafficLight) continue;
            const dLight = Math.hypot(node.x - agent.x, node.z - agent.z);
            if (dLight < 18 && !isGreenAtNode(node.id, elapsedSec)) {
              const lFwd = Math.sin(agent.heading) * (node.x - agent.x) + Math.cos(agent.heading) * (node.z - agent.z);
              if (lFwd > 0) {
                targetSpeed = 0;
                break;
              }
            }
          }
          // 2. Pedestrian yielding
          if (targetSpeed > 0) {
            for (const pax of worldPassengers) {
              if (pax.state === 'seated') continue;
              if (Math.hypot(pax.x - agent.x, pax.z - agent.z) < 8.5) {
                targetSpeed = 0;
                break;
              }
            }
          }
          // 3. AI-to-AI safe following distance
          if (targetSpeed > 0) {
            for (const other of traffic) {
              if (other.id === agent.id) continue;
              const od = Math.hypot(other.x - agent.x, other.z - agent.z);
              if (od < 9.5) {
                const oFwd = Math.sin(agent.heading) * (other.x - agent.x) + Math.cos(agent.heading) * (other.z - agent.z);
                if (oFwd > 2.2) {
                  targetSpeed = Math.min(targetSpeed, other.speedMps * 0.85);
                  break;
                }
              }
            }
          }
          // 4. Safe following distance behind player
          if (targetSpeed > 0) {
            const playerDist = Math.hypot(playerX - agent.x, playerZ - agent.z);
            if (playerDist < 10.5) {
              const pFwd = Math.sin(agent.heading) * (playerX - agent.x) + Math.cos(agent.heading) * (playerZ - agent.z);
              if (pFwd > 2.0) targetSpeed = 0;
            }
          }
          agent.speedMps += (targetSpeed - agent.speedMps) * Math.min(1, 3.2 * dt);
          ptT += (agent.speedMps * dt) / sLen;
          if (ptT >= 1) {
            ptT = 0;
            ptIdx += 1;
            if (ptIdx >= seg.points.length - 1) {
              const nextSeg = findNextConnectedLaneSegment(seg, laneSegmentsById, agent.direction);
              if (nextSeg) {
                seg = nextSeg;
                agent.laneSegId = nextSeg.id;
                agent.laneOffset = getRightHandLaneOffset(nextSeg, nextSeg.oneWay ? 1 : agent.direction, 0);
              }
              ptIdx = 0;
            }
          }
          agent.lanePointIdx = ptIdx;
          agent.laneT = ptT;
          const nA = seg.points[Math.min(ptIdx, seg.points.length - 2)];
          const nB = seg.points[Math.min(ptIdx + 1, seg.points.length - 1)];
          const ndx = nB[0] - nA[0];
          const ndz = nB[1] - nA[1];
          const nLen = Math.max(0.5, Math.hypot(ndx, ndz));
          const rX = -ndz / nLen;
          const rZ = ndx / nLen;
          agent.x = nA[0] + ndx * ptT + rX * agent.laneOffset;
          agent.z = nA[1] + ndz * ptT + rZ * agent.laneOffset;
          agent.y = seg.elevationY || getRoadElevationAt(agent.x, agent.z);
          agent.heading = Math.atan2(ndx, ndz);
          agent.mesh.position.set(agent.x, agent.y, agent.z);
          agent.mesh.rotation.y = agent.heading;
          agent.mesh.visible = Math.hypot(playerX - agent.x, playerZ - agent.z) <= 95;
          continue;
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
      }

      // Update waiting & boarding bus-stop passengers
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
        if (pax.state === 'waiting' && Math.hypot(playerX - pax.x, playerZ - pax.z) > 55) {
          pax.rig.root.visible = false;
          if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
          if (pax.ual) pax.ual.root.visible = false;
          continue;
        }
        if (pax.mixamoRig) {
          pax.mixamoRig.root.visible = true;
          pax.rig.root.visible = false;
        } else {
          pax.rig.root.visible = true;
        }

        const poseUal = (role: UalRole) => {
          if (!pax.ual || pax.state === 'seated') return false;
          pax.ual.root.visible = true;
          pax.ual.root.position.set(pax.x, 0, pax.z);
          pax.ual.root.rotation.y = pax.heading;
          pax.ual.play(role);
          pax.ual.update(dt);
          pax.rig.root.visible = false;
          if (pax.mixamoRig) pax.mixamoRig.root.visible = false;
          return true;
        };

        if (pax.state === 'walking_to_door') {
          const dx = doorWorldX - pax.x;
          const dz = doorWorldZ - pax.z;
          const dist = Math.hypot(dx, dz);
          const pulledAway = Math.abs(playerSpeedMps) > 4.5;
          if (pax.groupId && pulledAway) {
            continue;
          }
          if (dist < 2.1 || pulledAway) {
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
            } else {
              // Player drove away while passenger was walking -> return to stop
              pax.state = 'waiting';
            }
          } else {
            const step = 5.6 * dt;
            pax.x += (dx / dist) * step;
            pax.z += (dz / dist) * step;
            pax.heading = Math.atan2(dx, dz);
            pax.walkPhase += dt * 9.5;
            if (poseUal('walking')) {
              continue;
            }
            if (pax.mixamoRig) {
              pax.mixamoRig.root.position.set(pax.x, 0, pax.z);
              pax.mixamoRig.root.rotation.y = pax.heading;
              stepMixamoCharacter(pax.mixamoRig, 'walking', dt);
            } else {
              pax.rig.root.position.set(pax.x, 0, pax.z);
              pax.rig.root.rotation.y = pax.heading;
              updateHumanAnimation(pax.rig, 'walking', pax.walkPhase);
            }
          }
          continue;
        }

        // Hail passing player vehicle when nearby!
        const distToPlayer = Math.hypot(playerX - pax.x, playerZ - pax.z);
        if (distToPlayer < 24) {
          pax.state = 'hailing';
          pax.heading = Math.atan2(playerX - pax.x, playerZ - pax.z);
          pax.walkPhase += dt * 3.5;
          if (poseUal('hailing')) {
            continue;
          }
          if (pax.mixamoRig) {
            pax.mixamoRig.root.position.set(pax.x, 0, pax.z);
            pax.mixamoRig.root.rotation.y = pax.heading;
            stepMixamoCharacter(pax.mixamoRig, 'waving', dt);
          } else {
            pax.rig.root.rotation.y = pax.heading;
            updateHumanAnimation(pax.rig, 'hailing', pax.walkPhase);
          }
        } else {
          pax.state = 'waiting';
          pax.walkPhase += dt * 1.4;
          if (poseUal('idle')) {
            continue;
          }
          if (pax.mixamoRig) {
            if (distToPlayer < 90) {
              stepMixamoCharacter(pax.mixamoRig, pax.idleAction, dt);
            }
          } else {
            updateHumanAnimation(pax.rig, 'standing_idle', pax.walkPhase);
          }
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

      // Step nearby Agbero & LASTMA Traffic Official character animations
      for (const npc of roadsideNpcs) {
        const dist = Math.hypot(playerX - npc.x, playerZ - npc.z);
        if (npc.ual) {
          const inRange = dist < 65;
          npc.ual.root.visible = inRange;
          npc.rig.root.visible = false;
          if (npc.mixamoRig) npc.mixamoRig.root.visible = false;
          if (inRange) {
            npc.ual.update(dt);
          }
          continue;
        }
        npc.rig.root.visible = dist < 65;
        if (!npc.mixamoRig) continue;
        if (dist < 85) {
          stepMixamoCharacter(npc.mixamoRig, npc.action, dt);
        }
      }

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
