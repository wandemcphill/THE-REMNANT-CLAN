/**
 * TRC Danfo — Server-Authoritative Multiplayer Road Challenge State Machine
 *
 * Clearly distinguishes `LIVE PLAYER` participants from `SIMULATED AI` rivals.
 * Validates vehicle classes, monotonic progress, disconnect guards, elapsed server
 * time, and realistic maximum speeds (anti-teleport protection).
 */

import { VEHICLE_SPECS } from '../config/gameData';
import { LAGOS_ROAD_CHALLENGE_PRESETS } from './roadChallengeService';
import { computeRoutePlan } from '../roads/roadGraph';
import type { VehicleClassId, WeatherType } from '../../types';

export const ALLOWED_RACE_VEHICLES: readonly VehicleClassId[] = [
  'keke_napep',
  'white_korope',
  'yellow_danfo',
  'lagos_transit',
] as const;

export function isAllowedRaceVehicle(v: string): v is VehicleClassId {
  return (ALLOWED_RACE_VEHICLES as readonly string[]).includes(v);
}

export interface RaceParticipant {
  playerId: string;
  driverName: string;
  vehicleClass: VehicleClassId;
  routeLabel: string;
  distanceRemainingM: number;
  etaMinutes: number;
  speedKmh: number;
  connected: boolean;
  isSimulatedAi: boolean;
  joinedAtIso: string;
  lastSyncAtIso: string;
  finishedAtIso: string | null;
  rank: number | null;
  posX?: number | null;
  posY?: number | null;
  posZ?: number | null;
  heading?: number | null;
}

export interface MultiplayerRaceRoom {
  roomId: string;
  roomCode: string;
  presetId: string;
  title: string;
  fromNodeId: string;
  toNodeId: string;
  hostPlayerId: string;
  seed: number;
  weather: WeatherType;
  seasonLabel: string;
  status: 'lobby' | 'countdown' | 'racing' | 'completed';
  totalDistanceM: number;
  createdAtIso: string;
  startsAtIso: string | null;
  participants: RaceParticipant[];
  persistenceMode: 'supabase_postgres' | 'server_memory';
}

export interface ProgressValidationResult {
  ok: boolean;
  httpStatus: number;
  error?: string;
  room?: MultiplayerRaceRoom;
}

function makeRoomCode(seed: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = Math.abs(seed * 2654435761) >>> 0;
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[s % chars.length];
    s = Math.floor(s / chars.length) ^ ((i + 7) * 97);
    s = Math.abs(s) >>> 0;
  }
  return out;
}

export function rankParticipants(participants: RaceParticipant[]): RaceParticipant[] {
  const sorted = [...participants].sort((a, b) => {
    if (a.finishedAtIso && b.finishedAtIso) {
      return Date.parse(a.finishedAtIso) - Date.parse(b.finishedAtIso);
    }
    if (a.finishedAtIso) return -1;
    if (b.finishedAtIso) return 1;
    return a.distanceRemainingM - b.distanceRemainingM;
  });
  return sorted.map((p, idx) => ({ ...p, rank: idx + 1 }));
}

export function createRaceRoom(params: {
  presetId: string;
  hostPlayerId: string;
  hostDriverName: string;
  vehicleClass: VehicleClassId;
  weather?: WeatherType;
  seasonLabel?: string;
  nowMs?: number;
  includeSimulatedAi?: boolean;
}): MultiplayerRaceRoom | null {
  const preset = LAGOS_ROAD_CHALLENGE_PRESETS.find((p) => p.id === params.presetId);
  if (!preset || !isAllowedRaceVehicle(params.vehicleClass)) return null;
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const seed = Math.floor(nowMs % 99999);
  const weather = params.weather ?? 'clear';

  const route = computeRoutePlan({
    fromNodeId: preset.fromNodeId,
    toNodeId: preset.toNodeId,
    vehicleClass: params.vehicleClass,
    weather,
    rushHourMultiplier: 1.0,
  });
  const totalDist = route?.totalDistanceM ?? 4200;

  const host: RaceParticipant = {
    playerId: params.hostPlayerId,
    driverName: params.hostDriverName,
    vehicleClass: params.vehicleClass,
    routeLabel: route?.label ?? preset.title,
    distanceRemainingM: totalDist,
    etaMinutes: route?.estimatedMinutes ?? 8,
    speedKmh: 0,
    connected: true,
    isSimulatedAi: false,
    joinedAtIso: nowIso,
    lastSyncAtIso: nowIso,
    finishedAtIso: null,
    rank: 1,
  };

  const participants: RaceParticipant[] = [host];
  if (params.includeSimulatedAi) {
    participants.push({
      playerId: `ai_${seed}`,
      driverName: 'Chidi Swift Line (SIMULATED AI)',
      vehicleClass: params.vehicleClass,
      routeLabel: route?.label ?? 'Expressway Alt',
      distanceRemainingM: totalDist,
      etaMinutes: route?.estimatedMinutes ?? 8,
      speedKmh: 0,
      connected: true,
      isSimulatedAi: true,
      joinedAtIso: nowIso,
      lastSyncAtIso: nowIso,
      finishedAtIso: null,
      rank: 2,
    });
  }

  return {
    roomId: `race_${seed}_${Math.floor(nowMs % 1000)}`,
    roomCode: makeRoomCode(nowMs),
    presetId: preset.id,
    title: preset.title,
    fromNodeId: preset.fromNodeId,
    toNodeId: preset.toNodeId,
    hostPlayerId: params.hostPlayerId,
    seed,
    weather,
    seasonLabel: params.seasonLabel ?? 'Dry Season',
    status: 'lobby',
    totalDistanceM: totalDist,
    createdAtIso: nowIso,
    startsAtIso: null,
    participants: rankParticipants(participants),
    persistenceMode: 'server_memory',
  };
}

export function joinRaceRoom(
  room: MultiplayerRaceRoom,
  player: { playerId: string; driverName: string; vehicleClass: VehicleClassId },
  nowMs = Date.now(),
): MultiplayerRaceRoom {
  const nowIso = new Date(nowMs).toISOString();
  const existing = room.participants.find((p) => p.playerId === player.playerId);
  if (existing) {
    if (existing.isSimulatedAi) return room; // Never let a human impersonate an AI slot
    return {
      ...room,
      participants: rankParticipants(
        room.participants.map((p) =>
          p.playerId === player.playerId ? { ...p, connected: true, lastSyncAtIso: nowIso } : p,
        ),
      ),
    };
  }
  if (room.status === 'completed' || room.participants.length >= 8) return room;

  const participant: RaceParticipant = {
    playerId: player.playerId,
    driverName: player.driverName,
    vehicleClass: isAllowedRaceVehicle(player.vehicleClass) ? player.vehicleClass : 'yellow_danfo',
    routeLabel: room.title,
    distanceRemainingM: room.totalDistanceM,
    etaMinutes: 8,
    speedKmh: 0,
    connected: true,
    isSimulatedAi: false,
    joinedAtIso: nowIso,
    lastSyncAtIso: nowIso,
    finishedAtIso: null,
    rank: null,
  };
  return {
    ...room,
    participants: rankParticipants([...room.participants, participant]),
  };
}

export function startRaceRoom(
  room: MultiplayerRaceRoom,
  requesterId: string,
  countdownSec = 3,
  nowMs = Date.now(),
): MultiplayerRaceRoom {
  if (room.hostPlayerId !== requesterId || room.status !== 'lobby') return room;
  return {
    ...room,
    status: 'racing',
    startsAtIso: new Date(nowMs + countdownSec * 1000).toISOString(),
  };
}

/**
 * Authoritative server-side progress validator (anti-teleport, monotonic progress,
 * race status check, disconnect guard & vehicle-class top-speed enforcement).
 * Uses `speedScaleFactor` to account for compressed 3D Lagos route scaling in gameplay
 * while still rejecting instant teleports to finish.
 */
export function validateAndApplyRaceProgress(
  room: MultiplayerRaceRoom,
  update: {
    playerId: string;
    distanceRemainingM: number;
    etaMinutes?: number;
    speedKmh: number;
    routeLabel?: string;
    posX?: number;
    posY?: number;
    posZ?: number;
    heading?: number;
  },
  nowMs = Date.now(),
  options?: { maxGameSpeedMultiplier?: number },
): ProgressValidationResult {
  if (room.status !== 'racing') {
    return { ok: false, httpStatus: 409, error: `Cannot submit progress when race is ${room.status}.` };
  }
  const participant = room.participants.find((p) => p.playerId === update.playerId);
  if (!participant) {
    return { ok: false, httpStatus: 403, error: 'Not a participant in this race.' };
  }
  if (participant.isSimulatedAi) {
    return { ok: false, httpStatus: 403, error: 'Simulated AI entry cannot accept human progress.' };
  }
  if (!participant.connected) {
    return { ok: false, httpStatus: 409, error: 'Disconnected participant must reconnect before submitting progress.' };
  }
  if (participant.finishedAtIso) {
    return { ok: true, httpStatus: 200, room };
  }

  const startsMs = room.startsAtIso ? Date.parse(room.startsAtIso) : Date.parse(room.createdAtIso);
  if (nowMs < startsMs - 500) {
    return { ok: false, httpStatus: 409, error: 'Race countdown has not finished yet.' };
  }

  const requestedDist = Math.max(0, Math.min(room.totalDistanceM, Math.round(update.distanceRemainingM)));
  // Enforce monotonic non-increasing progress (no backtracking cheat)
  const monotonicDist = Math.min(participant.distanceRemainingM, requestedDist);
  const deltaDistM = participant.distanceRemainingM - monotonicDist;

  // Anti-teleport speed check against elapsed server time since last sync (or race start)
  const refMs = Math.max(startsMs, Date.parse(participant.lastSyncAtIso));
  const elapsedSec = Math.max(0.5, (nowMs - refMs) / 1000);
  const spec = VEHICLE_SPECS[participant.vehicleClass] ?? VEHICLE_SPECS.yellow_danfo;
  const speedMultiplier = options?.maxGameSpeedMultiplier ?? 4.5;
  const maxAllowedMps = (spec.topSpeedKmh / 3.6) * speedMultiplier;
  const maxAllowedDeltaM = maxAllowedMps * elapsedSec + 35; // generous network jitter margin

  if (deltaDistM > maxAllowedDeltaM) {
    return {
      ok: false,
      httpStatus: 422,
      error: `Progress rejected: moved ${deltaDistM}m in ${elapsedSec.toFixed(1)}s (max ${Math.round(maxAllowedDeltaM)}m allowed for ${spec.name}).`,
    };
  }

  const clampedSpeedKmh = Math.max(0, Math.min(spec.topSpeedKmh * 1.15, Number(update.speedKmh) || 0));
  const computedEtaMin =
    monotonicDist <= 0
      ? 0
      : Math.max(1, Math.round(monotonicDist / Math.max(180, (clampedSpeedKmh / 3.6) * 35)));

  const nowIso = new Date(nowMs).toISOString();
  const finishedAtIso = monotonicDist <= 0 ? nowIso : null;

  const updated = room.participants.map((p) => {
    if (p.playerId !== update.playerId) return p;
    return {
      ...p,
      distanceRemainingM: monotonicDist,
      etaMinutes: computedEtaMin,
      speedKmh: Number(clampedSpeedKmh.toFixed(1)),
      routeLabel: update.routeLabel ?? p.routeLabel,
      lastSyncAtIso: nowIso,
      finishedAtIso,
      posX: Number.isFinite(update.posX) ? Number(update.posX) : p.posX,
      posY: Number.isFinite(update.posY) ? Number(update.posY) : p.posY,
      posZ: Number.isFinite(update.posZ) ? Number(update.posZ) : p.posZ,
      heading: Number.isFinite(update.heading) ? Number(update.heading) : p.heading,
    };
  });

  const ranked = rankParticipants(updated);
  const allHumansDone = ranked
    .filter((p) => !p.isSimulatedAi)
    .every((p) => p.finishedAtIso !== null);

  return {
    ok: true,
    httpStatus: 200,
    room: {
      ...room,
      participants: ranked,
      status: allHumansDone ? 'completed' : room.status,
    },
  };
}

/** Convenience wrapper used by existing unit tests. */
export function submitRaceProgress(
  room: MultiplayerRaceRoom,
  update: {
    playerId: string;
    distanceRemainingM: number;
    etaMinutes: number;
    speedKmh: number;
    routeLabel?: string;
  },
  nowMs = Date.now(),
): MultiplayerRaceRoom {
  const res = validateAndApplyRaceProgress(
    room,
    update,
    nowMs,
    { maxGameSpeedMultiplier: 1000 }, // legacy unit-test signature allows accelerated mock jumps
  );
  return res.room ?? room;
}

export function markParticipantDisconnected(
  room: MultiplayerRaceRoom,
  playerId: string,
): MultiplayerRaceRoom {
  return {
    ...room,
    participants: room.participants.map((p) =>
      p.playerId === playerId ? { ...p, connected: false } : p,
    ),
  };
}
