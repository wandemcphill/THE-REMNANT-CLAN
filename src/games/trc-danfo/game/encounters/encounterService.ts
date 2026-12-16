/**
 * TRC Danfo — Passenger Demand, Group Pickups, Contextual Robbery, Agbero & Enforcement Logic
 * Pure, deterministic simulation rules decoupled from Three.js rendering for unit testing.
 */

import type {
  ActiveEncounter,
  ConductorProfile,
  PassengerGroupOffer,
  RoadNode,
  TimePhase,
  VehicleClassId,
  WeatherType,
} from '../../types';
import { VEHICLE_SPECS } from '../config/gameData';

/**
 * Computes passenger demand multiplier (0.15 - 2.0) based on location, time, weather, and traffic.
 */
export function calculatePassengerDemand(params: {
  node: RoadNode;
  timePhase: TimePhase;
  hour24: number;
  weather: WeatherType;
  trafficDensity: number;
  conductorPullBonus?: number;
}): number {
  const { node, timePhase, hour24, weather, trafficDensity, conductorPullBonus = 0 } = params;
  let score = node.baseDemand;

  // Morning & evening rush hours in Lagos (7-10 AM, 4:30-8 PM)
  const isMorningRush = hour24 >= 7 && hour24 <= 10;
  const isEveningRush = hour24 >= 16.5 && hour24 <= 20;
  if (isMorningRush || isEveningRush) {
    score *= 1.38;
  } else if (timePhase === 'night' && (hour24 >= 22 || hour24 < 5)) {
    // Late night: commercial hubs drop sharply
    score *= node.isPark ? 0.55 : 0.3;
  } else if (timePhase === 'twilight') {
    score *= 1.25;
  }

  // Rain increases people desperately hailing vehicles
  if (weather === 'light_rain') score *= 1.18;
  if (weather === 'heavy_rain') score *= 1.32;

  // High traffic slightly suppresses boarding turnover
  score *= 1 - trafficDensity * 0.12;

  // Conductor calling destinations boosts pull
  score *= 1 + conductorPullBonus;

  return Math.max(0.15, Math.min(2.0, Number(score.toFixed(2))));
}

/**
 * Evaluates whether a passenger group can board (strict all-or-nothing rule).
 */
export function evaluateGroupPickupEligibility(params: {
  groupSize: number;
  vehicleClass: VehicleClassId;
  currentOccupancy: number;
  destinationIsIslandRestricted: boolean;
  conductorHired?: boolean;
}): { eligible: boolean; reason?: string } {
  const { groupSize, vehicleClass, currentOccupancy, destinationIsIslandRestricted } = params;
  const spec = VEHICLE_SPECS[vehicleClass];
  if (spec.requiresConductor && !params.conductorHired) {
    return {
      eligible: false,
      reason: `${spec.name} needs a hired conductor before a charter can board.`,
    };
  }
  const freeSeats = spec.capacity - currentOccupancy;

  if (freeSeats < groupSize) {
    return {
      eligible: false,
      reason: `All-or-nothing group of ${groupSize} requires ${groupSize} free seats (only ${freeSeats} available).`,
    };
  }

  if (destinationIsIslandRestricted && spec.prohibitedOnIslandRestricted) {
    return {
      eligible: false,
      reason: `${spec.name} is restricted from entering Lagos Island / VI routes.`,
    };
  }

  return { eligible: true };
}

/**
 * A charter is all-or-nothing on the road as well as on the seat count.
 * The fare is taken only after every member has reached the door.
 * If the vehicle pulls away while anyone is still walking, the whole group leaves and nothing is paid.
 */
export function resolveCharterBoarding(params: {
  memberStates: Array<'walking' | 'seated'>;
  vehicleMovedAway: boolean;
}): 'walking' | 'boarded' | 'aborted' {
  if (params.memberStates.length === 0) return 'aborted';
  const anyoneStillWalking = params.memberStates.some((state) => state !== 'seated');
  if (params.vehicleMovedAway && anyoneStillWalking) return 'aborted';
  if (!anyoneStillWalking) return 'boarded';
  return 'walking';
}

/**
 * Contextual encounter risk score (0 - 1).
 * Generous fares create suspicion, but high fares do NOT automatically mean robbery.
 */
export function computeContextualRobberyRisk(params: {
  offeredFareNaira: number;
  standardFareNaira: number;
  groupSize: number;
  timePhase: TimePhase;
  weather: WeatherType;
  isParkWellLit: boolean;
}): number {
  const { offeredFareNaira, standardFareNaira, groupSize, timePhase, weather, isParkWellLit } =
    params;

  let risk = 0.06;
  const fareRatio = offeredFareNaira / Math.max(1, standardFareNaira);

  // Unusually generous fare raises risk, but never guarantees robbery
  if (fareRatio >= 1.8) risk += 0.26;
  else if (fareRatio >= 1.45) risk += 0.14;

  // Time & lighting
  if (timePhase === 'night') risk += isParkWellLit ? 0.18 : 0.32;
  else if (timePhase === 'twilight') risk += 0.11;

  // Poor visibility in heavy rain
  if (weather === 'heavy_rain') risk += 0.1;

  // Larger all-male/tight groups away from busy parks
  if (groupSize >= 4) risk += 0.12;
  if (!isParkWellLit) risk += 0.08;

  return Math.max(0.02, Math.min(0.82, Number(risk.toFixed(2))));
}

/**
 * Generates a contextual group pickup offer at a bus stop.
 */
export function createGroupOffer(params: {
  originNode: RoadNode;
  destNode: RoadNode;
  vehicleClass: VehicleClassId;
  timePhase: TimePhase;
  weather: WeatherType;
  conductor: ConductorProfile | null;
  currentSimSec: number;
  freeSeats?: number;
  rng?: () => number;
}): PassengerGroupOffer {
  const {
    originNode,
    destNode,
    vehicleClass,
    timePhase,
    weather,
    conductor,
    currentSimSec,
    freeSeats,
    rng = Math.random,
  } = params;

  const spec = VEHICLE_SPECS[vehicleClass];
  const seatCap = Math.min(spec.capacity, freeSeats ?? spec.capacity);
  const groupSize = Math.min(seatCap, Math.max(3, Math.min(5, Math.floor(3 + rng() * 3))));
  const distanceApprox = Math.hypot(destNode.x - originNode.x, destNode.z - originNode.z);
  const perHeadBase = Math.max(400, Math.round((350 + distanceApprox * 2.1) / 50) * 50);
  const standardFareNaira = perHeadBase * groupSize;

  // ~35% of group offers offer a noticeably generous fare (could be urgent travelers OR risky)
  const generousOffer = rng() < 0.38;
  const multiplier = generousOffer ? 1.55 + rng() * 0.55 : 1.0 + rng() * 0.2;
  const offeredTotalFareNaira = Math.round((standardFareNaira * multiplier) / 100) * 100;

  const riskScore = computeContextualRobberyRisk({
    offeredFareNaira: offeredTotalFareNaira,
    standardFareNaira,
    groupSize,
    timePhase,
    weather,
    isParkWellLit: Boolean(originNode.isPark),
  });

  // Not every suspicious group results in robbery — probabilistic draw bounded by riskScore
  const willAttemptRobbery = rng() < riskScore * 0.72;

  let conductorWarning: string | null = null;
  if (conductor && riskScore >= 0.38 && rng() < conductor.riskSense + 0.15) {
    conductorWarning =
      riskScore >= 0.55
        ? `${conductor.nickname}: "Oga, shine your eye o — these ${groupSize} guys dey offer too much cash for this hour."`
        : `${conductor.nickname}: "Oga, these passengers hurry well-well. Might be legit, might be wahala."`;
  }

  return {
    id: `grp_${Date.now().toString(36)}_${Math.floor(rng() * 9999)}`,
    groupSize,
    originNodeId: originNode.id,
    destinationNodeId: destNode.id,
    destinationName: destNode.name,
    offeredTotalFareNaira,
    standardFareNaira,
    description: `${groupSize} passengers travelling together to ${destNode.name}. All-or-nothing charter.`,
    riskScore,
    willAttemptRobbery,
    conductorWarning,
    expiresAtSimSec: currentSimSec + 28,
  };
}

/**
 * Creates a contextual Agbero levy encounter at major parks/junctions.
 */
export function createAgberoEncounter(params: {
  locationName: string;
  vehicleClass: VehicleClassId;
  conductor: ConductorProfile | null;
}): Extract<ActiveEncounter, { kind: 'agbero' }> {
  const { locationName, vehicleClass, conductor } = params;
  const baseLevy =
    vehicleClass === 'keke_napep'
      ? 600
      : vehicleClass === 'white_korope'
        ? 1_200
        : vehicleClass === 'yellow_danfo'
          ? 2_000
          : 3_500;

  const names = ['Chairman Baba T', 'Omo Oloja', 'Akeem Agbero', 'Wasiu Park Boss'];
  const agberoName = names[Math.floor(Math.random() * names.length)];
  const skill = conductor ? conductor.negotiationSkill : 0.2;
  const negotiatedNaira = Math.max(300, Math.round((baseLevy * (1 - skill * 0.45)) / 100) * 100);

  return {
    kind: 'agbero',
    id: `agb_${Date.now().toString(36)}`,
    locationName,
    agberoName,
    demandedNaira: baseLevy,
    negotiatedNaira,
    canNegotiate: true,
    negotiated: false,
    message: `${agberoName} steps beside your window at ${locationName}: "Oga driver! Drop ₦${baseLevy.toLocaleString()} loading ticket before you commot!"`,
  };
}

/**
 * Escape cannot waive a park levy, a robbery, or a LASTMA stop.
 * Fuel, repair, and charter dialogs can close. With nothing open, Escape pauses.
 */
export function pauseKeyOnEncounter(
  kind: ActiveEncounter['kind'] | null,
): 'hold' | 'dismiss' | 'toggle_pause' {
  if (kind === 'agbero') return 'hold';
  if (kind === 'robbery' || kind === 'enforcement') return 'toggle_pause';
  if (kind) return 'dismiss';
  return 'toggle_pause';
}

/**
 * Evaluates LASTMA / Police Yellow Danfo Island restriction enforcement.
 */
export function checkIslandRestrictionViolation(params: {
  vehicleClass: VehicleClassId;
  inIslandRestrictedZone: boolean;
}): Extract<ActiveEncounter, { kind: 'enforcement' }> | null {
  const { vehicleClass, inIslandRestrictedZone } = params;
  const spec = VEHICLE_SPECS[vehicleClass];

  if (!inIslandRestrictedZone || !spec.prohibitedOnIslandRestricted) {
    return null;
  }

  return {
    kind: 'enforcement',
    id: `enf_${Date.now().toString(36)}`,
    agency: 'LASTMA',
    offense: `Prohibited ${spec.name} entry into Lagos Island / Marina Restricted Corridor`,
    fineNaira: vehicleClass === 'yellow_danfo' ? 25_000 : 12_000,
    impoundRisk: true,
    message: `LASTMA Enforcement Officer flags you down: "${spec.name} is strictly prohibited on Marina / Victoria Island restricted routes! Pay the statutory fine and turn back toward Mainland immediately, or face vehicle impoundment."`,
  };
}
