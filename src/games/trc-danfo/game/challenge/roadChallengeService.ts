/**
 * TRC Danfo — Lagos Road Challenge (Point-to-Point Competitive Mode)
 *
 * Uses only journeys supported by the actual connected road graph.
 * Synchronises start seed, traffic feed, and seasonal conditions for player & rival.
 */

import type {
  RoadChallengePreset,
  RoadChallengeSession,
  TrafficSourceKind,
  VehicleClassId,
  WeatherType,
} from '../../types';
import { computeRoutePlan, NODE_MAP } from '../roads/roadGraph';

export const LAGOS_ROAD_CHALLENGE_PRESETS: readonly RoadChallengePreset[] = [
  {
    id: 'ikorodu_yaba',
    title: 'Ikorodu Rd → Yaba / Sabo',
    fromNodeId: 'ikorodu_central',
    toNodeId: 'yaba_sabo',
    description: 'Heavy expressway traffic vs Shomolu backstreet shortcut.',
    allowIslandRestricted: true,
  },
  {
    id: 'ikorodu_oyingbo',
    title: 'Ikorodu Rd → Oyingbo / Oshodi Approach',
    fromNodeId: 'ikorodu_central',
    toNodeId: 'oyingbo_hub',
    description: 'Direct corridor vs Yaba detour under drainage/rain pressure.',
    allowIslandRestricted: true,
  },
  {
    id: 'oyingbo_vi',
    title: 'Oyingbo / Oshodi → Victoria Island',
    fromNodeId: 'oyingbo_hub',
    toNodeId: 'vi_adeola',
    description: 'Third Mainland vs Carter Bridge approach (Island-permitted vehicles only).',
    allowIslandRestricted: false,
  },
  {
    id: 'ojota_anthony',
    title: 'Ojota Motor Park → Anthony Village',
    fromNodeId: 'ojota_park',
    toNodeId: 'anthony_jct',
    description: 'Fast morning sprint through Maryland Junction lights.',
    allowIslandRestricted: true,
  },
] as const;

export function createRoadChallenge(params: {
  presetId: string;
  vehicleClass: VehicleClassId;
  weather: WeatherType;
  rushHourMultiplier: number;
  trafficSource: TrafficSourceKind;
  seasonLabel: string;
  nowSec: number;
  seed?: number;
}): RoadChallengeSession | null {
  const preset = LAGOS_ROAD_CHALLENGE_PRESETS.find((p) => p.id === params.presetId);
  if (!preset) return null;
  const seed = params.seed ?? Math.floor(params.nowSec * 1000) % 99999;

  const playerRoute = computeRoutePlan({
    fromNodeId: preset.fromNodeId,
    toNodeId: preset.toNodeId,
    vehicleClass: params.vehicleClass,
    weather: params.weather,
    rushHourMultiplier: params.rushHourMultiplier,
    avoidCongestion: false,
  });
  const rivalRoute = computeRoutePlan({
    fromNodeId: preset.fromNodeId,
    toNodeId: preset.toNodeId,
    vehicleClass: params.vehicleClass,
    weather: params.weather,
    rushHourMultiplier: params.rushHourMultiplier,
    avoidCongestion: true,
  });

  if (!playerRoute || !rivalRoute) return null;

  return {
    id: `chal_${preset.id}_${seed}`,
    presetId: preset.id,
    title: preset.title,
    fromNodeId: preset.fromNodeId,
    toNodeId: preset.toNodeId,
    status: 'active',
    seed,
    startedAtSec: params.nowSec,
    playerRouteId: playerRoute.id,
    playerDistanceRemainingM: playerRoute.totalDistanceM,
    playerEtaMinutes: playerRoute.estimatedMinutes,
    opponentName: seed % 2 === 0 ? 'Babatunde Express (AI)' : 'Chidi Swift Line (AI)',
    opponentKind: 'simulated_ai',
    opponentRouteLabel: rivalRoute.label,
    opponentDistanceRemainingM: rivalRoute.totalDistanceM,
    opponentEtaMinutes: rivalRoute.estimatedMinutes,
    trafficSource: params.trafficSource,
    seasonLabel: params.seasonLabel,
    winner: null,
  };
}

export function stepRoadChallenge(params: {
  session: RoadChallengeSession;
  playerX: number;
  playerZ: number;
  playerSpeedMps: number;
  dt: number;
}): RoadChallengeSession {
  const { session, playerX, playerZ, playerSpeedMps, dt } = params;
  if (session.status !== 'active') return session;

  const dest = NODE_MAP[session.toNodeId];
  const worldDist = dest ? Math.hypot(dest.x - playerX, dest.z - playerZ) : 999;
  const scaledRemaining = Math.max(0, Math.round(worldDist * 24));
  const playerEtaMinutes =
    scaledRemaining <= 120
      ? 0
      : Math.max(1, Math.round(scaledRemaining / Math.max(180, Math.abs(playerSpeedMps) * 38)));

  // Only advance simulated AI rival locally; live players update via syncLiveOpponentProgress()
  let opponentDistanceRemainingM = session.opponentDistanceRemainingM;
  let opponentEtaMinutes = session.opponentEtaMinutes;
  if (session.opponentKind === 'simulated_ai') {
    const rivalSpeedMps = 13.5 + ((session.seed % 5) * 0.6);
    opponentDistanceRemainingM = Math.max(
      0,
      Math.round(session.opponentDistanceRemainingM - rivalSpeedMps * dt * 2.2),
    );
    opponentEtaMinutes =
      opponentDistanceRemainingM <= 120
        ? 0
        : Math.max(1, Math.round(opponentDistanceRemainingM / (rivalSpeedMps * 38)));
  }

  if (worldDist <= 24) {
    return {
      ...session,
      status: 'won',
      winner: 'player',
      playerDistanceRemainingM: 0,
      playerEtaMinutes: 0,
      opponentDistanceRemainingM,
      opponentEtaMinutes,
    };
  }
  if (opponentDistanceRemainingM <= 0) {
    return {
      ...session,
      status: 'lost',
      winner: 'opponent',
      playerDistanceRemainingM: scaledRemaining,
      playerEtaMinutes,
      opponentDistanceRemainingM: 0,
      opponentEtaMinutes: 0,
    };
  }

  return {
    ...session,
    playerDistanceRemainingM: scaledRemaining,
    playerEtaMinutes,
    opponentDistanceRemainingM,
    opponentEtaMinutes,
  };
}

/**
 * FUTURE HOOK — NOT YET CONNECTED TO A LIVE MULTIPLAYER RACE SERVER.
 * Do not present this as implemented multiplayer until wired to a
 * server-authoritative WebSocket / Supabase Realtime race room.
 * All active Road Challenge races currently use `opponentKind: 'simulated_ai'`
 * and display the explicit `SIMULATED AI` badge in the UI.
 */
export function syncLiveOpponentProgress(
  session: RoadChallengeSession,
  live: {
    opponentName: string;
    routeLabel: string;
    distanceRemainingM: number;
    etaMinutes: number;
    updatedAtIso: string;
  },
): RoadChallengeSession {
  if (session.status !== 'active') return session;
  const wonByOpponent = live.distanceRemainingM <= 0;
  return {
    ...session,
    opponentName: live.opponentName,
    opponentKind: 'live_player',
    opponentLastSyncIso: live.updatedAtIso,
    opponentRouteLabel: live.routeLabel,
    opponentDistanceRemainingM: Math.max(0, Math.round(live.distanceRemainingM)),
    opponentEtaMinutes: Math.max(0, Math.round(live.etaMinutes)),
    status: wonByOpponent ? 'lost' : session.status,
    winner: wonByOpponent ? 'opponent' : session.winner,
  };
}
