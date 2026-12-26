/**
 * TRC Danfo — Unified Turn-by-Turn Navigation, Off-Route Detection & Hazard Alert Engine
 *
 * Shared by BOTH Auto-Drive and Self-Drive over the same Lagos road graph.
 * Distinguishes measured distance from calibrated estimates honestly.
 */

import type {
  RoadConditionDefect,
  RoutePlan,
  RoutePreference,
  TrafficSegmentStatus,
  VehicleClassId,
  WeatherType,
} from '../../types';
import {
  computeRoutePlan,
  findNearestLocation,
  NODE_MAP,
  pointToSegmentDistance,
} from './roadGraph';
import type { RealRoadLaneSegment } from './laneNetwork';

export interface NavStepInstruction {
  stepIndex: number;
  edgeId: string;
  streetName: string;
  maneuver: 'straight' | 'left' | 'right' | 'bridge' | 'arrive';
  instruction: string;
  distanceM: number;
  hasFlood: boolean;
  hasRoadworks: boolean;
  hasPotholes: boolean;
  hasHeavyTraffic: boolean;
  isRestricted: boolean;
}

export interface LiveNavigationState {
  activeStepIndex: number;
  upcomingInstruction: string;
  maneuver: NavStepInstruction['maneuver'];
  distanceToTurnM: number;
  remainingDistanceM: number;
  etaMinutes: number;
  offRoute: boolean;
  offRouteDistanceM: number;
  shouldSuggestReroute: boolean;
  aheadWarnings: string[];
  arrived: boolean;
}

function bearingBetween(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(bx - ax, bz - az);
}

function normalizeAngleDiff(rad: number): number {
  let d = rad;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function buildNavigationSteps(
  route: RoutePlan,
  defects: readonly RoadConditionDefect[] = [],
  trafficSegments: Record<string, TrafficSegmentStatus> = {},
): NavStepInstruction[] {
  const steps: NavStepInstruction[] = [];
  for (let i = 0; i < route.steps.length; i++) {
    const step = route.steps[i];
    const fromNode = NODE_MAP[step.fromNodeId];
    const toNode = NODE_MAP[step.toNodeId];
    let maneuver: NavStepInstruction['maneuver'] = 'straight';

    if (step.streetName.toLowerCase().includes('bridge')) {
      maneuver = 'bridge';
    } else if (i > 0 && fromNode && toNode) {
      const prevStep = route.steps[i - 1];
      const prevNode = NODE_MAP[prevStep.fromNodeId];
      if (prevNode) {
        const bPrev = bearingBetween(prevNode.x, prevNode.z, fromNode.x, fromNode.z);
        const bCur = bearingBetween(fromNode.x, fromNode.z, toNode.x, toNode.z);
        const turn = normalizeAngleDiff(bCur - bPrev);
        if (turn > 0.35) maneuver = 'left';
        else if (turn < -0.35) maneuver = 'right';
      }
    }

    const edgeDefects = defects.filter((d) => d.edgeId === step.edgeId);
    const hasFlood =
      step.isFlooded ||
      edgeDefects.some((d) => d.kind === 'flooded_road' || d.kind === 'temp_closure');
    const hasRoadworks = edgeDefects.some((d) => d.kind === 'roadworks');
    const hasPotholes = edgeDefects.some(
      (d) => d.kind === 'pothole' || d.kind === 'damaged_surface',
    );
    const cong = trafficSegments[step.edgeId]?.congestion ?? step.congestionLevel;
    const hasHeavyTraffic = cong >= 0.7;

    const verb =
      maneuver === 'left'
        ? 'Turn left onto'
        : maneuver === 'right'
          ? 'Turn right onto'
          : maneuver === 'bridge'
            ? 'Take'
            : 'Continue on';

    steps.push({
      stepIndex: i,
      edgeId: step.edgeId,
      streetName: step.streetName,
      maneuver,
      instruction: `${verb} ${step.streetName}`,
      distanceM: step.distanceM,
      hasFlood,
      hasRoadworks,
      hasPotholes,
      hasHeavyTraffic,
      isRestricted: step.isRestrictedForVehicle,
    });
  }

  steps.push({
    stepIndex: route.steps.length,
    edgeId: 'arrive',
    streetName: route.destinationName,
    maneuver: 'arrive',
    instruction: `Arrive at ${route.destinationName}`,
    distanceM: 0,
    hasFlood: false,
    hasRoadworks: false,
    hasPotholes: false,
    hasHeavyTraffic: false,
    isRestricted: false,
  });

  return steps;
}

export function evaluateLiveNavigation(params: {
  playerX: number;
  playerZ: number;
  speedMps: number;
  route: RoutePlan;
  defects?: readonly RoadConditionDefect[];
  trafficSegments?: Record<string, TrafficSegmentStatus>;
  offRouteThresholdM?: number;
}): LiveNavigationState {
  const {
    playerX,
    playerZ,
    speedMps,
    route,
    defects = [],
    trafficSegments = {},
    offRouteThresholdM = 34,
  } = params;

  const dest = NODE_MAP[route.destinationNodeId];
  const distToDestWorld = dest ? Math.hypot(dest.x - playerX, dest.z - playerZ) : Infinity;
  if (distToDestWorld <= 22) {
    return {
      activeStepIndex: route.steps.length,
      upcomingInstruction: `Arrived at ${route.destinationName}`,
      maneuver: 'arrive',
      distanceToTurnM: 0,
      remainingDistanceM: 0,
      etaMinutes: 0,
      offRoute: false,
      offRouteDistanceM: 0,
      shouldSuggestReroute: false,
      aheadWarnings: [],
      arrived: true,
    };
  }

  const navSteps = buildNavigationSteps(route, defects, trafficSegments);
  let bestIdx = 0;
  let bestDist = Infinity;

  for (let i = 0; i < route.steps.length; i++) {
    const s = route.steps[i];
    const a = NODE_MAP[s.fromNodeId];
    const b = NODE_MAP[s.toNodeId];
    if (!a || !b) continue;
    const d = pointToSegmentDistance(playerX, playerZ, a.x, a.z, b.x, b.z);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  const curStep = route.steps[bestIdx];
  const endNode = curStep ? NODE_MAP[curStep.toNodeId] : undefined;
  const distToEndWorld = endNode ? Math.hypot(endNode.x - playerX, endNode.z - playerZ) : 0;
  const distanceToTurnM = Math.max(0, Math.round(distToEndWorld * 12));

  let remainingDistanceM = distanceToTurnM;
  for (let i = bestIdx + 1; i < route.steps.length; i++) {
    remainingDistanceM += route.steps[i].distanceM;
  }

  const effectiveSpeedMps = Math.max(4.5, Math.abs(speedMps));
  const etaMinutes = Math.max(1, Math.round(remainingDistanceM / (effectiveSpeedMps * 32)));
  const offRoute = bestDist > offRouteThresholdM;

  // Gather crisp ahead warnings for current + next step
  const aheadWarnings: string[] = [];
  for (let i = bestIdx; i <= Math.min(route.steps.length - 1, bestIdx + 1); i++) {
    const ns = navSteps[i];
    if (!ns) continue;
    if (ns.hasFlood) aheadWarnings.push(`Flood warning: ${ns.streetName}`);
    if (ns.hasRoadworks) aheadWarnings.push(`Roadworks ahead: ${ns.streetName}`);
    if (ns.hasPotholes) aheadWarnings.push(`Potholes: ${ns.streetName}`);
    if (ns.hasHeavyTraffic) aheadWarnings.push(`Heavy go-slow: ${ns.streetName}`);
    if (ns.isRestricted) aheadWarnings.push(`Vehicle restricted: ${ns.streetName}`);
  }

  const nextNav = navSteps[bestIdx + 1] ?? navSteps[bestIdx];
  const upcomingInstruction = offRoute
    ? `Off route — reroute to ${route.destinationName}`
    : distanceToTurnM <= 180 && nextNav
      ? nextNav.instruction
      : navSteps[bestIdx]?.instruction || `Continue to ${route.destinationName}`;

  const maneuver = offRoute
    ? 'straight'
    : distanceToTurnM <= 180 && nextNav
      ? nextNav.maneuver
      : navSteps[bestIdx]?.maneuver || 'straight';

  const hasClosureAhead = defects.some(
    (d) => d.kind === 'temp_closure' && route.steps.slice(bestIdx).some((s) => s.edgeId === d.edgeId),
  );

  return {
    activeStepIndex: bestIdx,
    upcomingInstruction,
    maneuver,
    distanceToTurnM,
    remainingDistanceM,
    etaMinutes,
    offRoute,
    offRouteDistanceM: Number(bestDist.toFixed(1)),
    shouldSuggestReroute: offRoute || hasClosureAhead,
    aheadWarnings: [...new Set(aheadWarnings)].slice(0, 3),
    arrived: false,
  };
}

export function rerouteFromPosition(params: {
  fromX: number;
  fromZ: number;
  destinationNodeId: string;
  preference?: RoutePreference;
  vehicleClass: VehicleClassId;
  weather: WeatherType;
  rushHourMultiplier: number;
  trafficSegments?: Record<string, TrafficSegmentStatus>;
  defects?: RoadConditionDefect[];
}): RoutePlan | null {
  const nearest = findNearestLocation(params.fromX, params.fromZ);
  return computeRoutePlan({
    fromNodeId: nearest.nearestNode.id,
    toNodeId: params.destinationNodeId,
    vehicleClass: params.vehicleClass,
    weather: params.weather,
    rushHourMultiplier: params.rushHourMultiplier,
    preference: params.preference ?? 'fastest',
    avoidCongestion: params.preference === 'low_traffic',
    trafficSegments: params.trafficSegments,
    roadConditions: params.defects,
  });
}

/** Right-hand kerbside pull-over target for Auto-Drive when stopping for events or pickups. */
export function computeSafePullOverOffset(
  segment: RealRoadLaneSegment,
  direction: 1 | -1,
  vehicleHalfWidthM = 1.0,
): number {
  const edgeOffset = Math.max(1.2, segment.widthM * 0.5 - vehicleHalfWidthM - 0.35);
  return direction === 1 ? edgeOffset : -edgeOffset;
}
