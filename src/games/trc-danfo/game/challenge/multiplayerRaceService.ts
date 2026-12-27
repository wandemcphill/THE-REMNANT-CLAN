/**
 * TRC Danfo — Multiplayer Road Challenge Race Room State Machine
 *
 * Server-authoritative logic shared by `/api/danfo/races` and unit tests.
 * Clearly distinguishes `LIVE PLAYER` participants from `SIMULATED AI` rivals.
 */

import { LAGOS_ROAD_CHALLENGE_PRESETS } from './roadChallengeService';
import { computeRoutePlan } from '../roads/roadGraph';
import type { VehicleClassId, WeatherType } from '../../types';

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
  if (!preset) return null;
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
    roomId: `race_${seed}_${Math.floor((nowMs % 1000))}`,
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
    vehicleClass: player.vehicleClass,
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
  const nowIso = new Date(nowMs).toISOString();
  const clampedDist = Math.max(0, Math.round(update.distanceRemainingM));
  const updated = room.participants.map((p) => {
    if (p.playerId !== update.playerId) return p;
    const finishedAtIso = p.finishedAtIso ?? (clampedDist <= 0 ? nowIso : null);
    return {
      ...p,
      distanceRemainingM: clampedDist,
      etaMinutes: Math.max(0, Math.round(update.etaMinutes)),
      speedKmh: Math.max(0, Number(update.speedKmh.toFixed(1))),
      routeLabel: update.routeLabel ?? p.routeLabel,
      connected: true,
      lastSyncAtIso: nowIso,
      finishedAtIso,
    };
  });
  const ranked = rankParticipants(updated);
  const allHumansDone = ranked
    .filter((p) => !p.isSimulatedAi)
    .every((p) => p.finishedAtIso !== null);
  return {
    ...room,
    participants: ranked,
    status: allHumansDone && room.status === 'racing' ? 'completed' : room.status,
  };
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
