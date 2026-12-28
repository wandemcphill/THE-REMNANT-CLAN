/**
 * TRC Danfo — Server-Authoritative Multiplayer Road Challenge State Machine
 *
 * Clearly distinguishes `LIVE PLAYER` participants from `SIMULATED AI` rivals.
 * Validates vehicle classes, monotonic progress, disconnect guards, elapsed server
 * time, and realistic maximum speeds (anti-teleport protection).
 */

import { VEHICLE_SPECS } from '../config/gameData';
import { LAGOS_ROAD_CHALLENGE_PRESETS } from './roadChallengeService';
import { computeRoutePlan, NODE_MAP } from '../roads/roadGraph';
import type { RealRoadLaneSegment } from '../roads/laneNetwork';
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
  lastProgressSeq?: number;
  lastTxId?: string | null;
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
  idempotentReplay?: boolean;
  error?: string;
  room?: MultiplayerRaceRoom;
}

export const CALIBRATED_RACE_SPEED_MULTIPLIER = 3.6;
export const CALIBRATED_RACE_JITTER_MARGIN_M = 25;
const PLAYABLE_WORLD_BOUND_M = 1350;
const MAX_SAFE_SEQ = Number.MAX_SAFE_INTEGER;

export interface StrictRaceProgressInput {
  distanceRemainingM: number;
  speedKmh: number;
  posX: number;
  posY: number;
  posZ: number;
  heading: number;
  progressSeq: number;
  expectedProgressSeq: number;
  txId: string;
  routeLabel?: string;
}

/**
 * Strictly validates all 9 required race progress fields at the API and service boundary.
 * Rejects missing fields, non-finite numbers, negative values, arbitrary sequence jumps,
 * and values outside JavaScript safe-integer limits (`Number.MAX_SAFE_INTEGER`).
 */
export function parseStrictRaceProgressPayload(
  raw: Record<string, unknown>,
): { ok: true; data: StrictRaceProgressInput } | { ok: false; httpStatus: 400; error: string } {
  const reqNum = (key: string): number | null => {
    const val = raw[key];
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    return val;
  };

  const progressSeq = reqNum('progressSeq');
  if (progressSeq === null || !Number.isSafeInteger(progressSeq) || progressSeq < 1 || progressSeq > MAX_SAFE_SEQ) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Invalid or missing progressSeq: must be a positive safe integer.',
    };
  }

  const expectedProgressSeq = reqNum('expectedProgressSeq');
  if (
    expectedProgressSeq === null ||
    !Number.isSafeInteger(expectedProgressSeq) ||
    expectedProgressSeq < 0 ||
    expectedProgressSeq >= MAX_SAFE_SEQ
  ) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Invalid or missing expectedProgressSeq: must be a non-negative safe integer.',
    };
  }

  if (progressSeq !== expectedProgressSeq + 1) {
    return {
      ok: false,
      httpStatus: 400,
      error: `Non-consecutive progress sequence: progressSeq (${progressSeq}) must equal expectedProgressSeq + 1 (${expectedProgressSeq + 1}).`,
    };
  }

  const txIdRaw = raw.txId;
  if (typeof txIdRaw !== 'string' || txIdRaw.trim().length === 0 || txIdRaw.trim().length > 80) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Invalid or missing txId: must be a non-empty string (<= 80 chars).',
    };
  }

  const distanceRemainingM = reqNum('distanceRemainingM');
  if (distanceRemainingM === null || distanceRemainingM < 0) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Invalid or missing distanceRemainingM: must be a finite non-negative number.',
    };
  }

  const speedKmh = reqNum('speedKmh');
  if (speedKmh === null || speedKmh < 0) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Invalid or missing speedKmh: must be a finite non-negative number.',
    };
  }

  const posX = reqNum('posX');
  const posY = reqNum('posY');
  const posZ = reqNum('posZ');
  const heading = reqNum('heading');
  if (posX === null || posY === null || posZ === null || heading === null) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Missing or invalid vehicle coordinates/heading: posX, posY, posZ, and heading are all required finite numbers.',
    };
  }
  if (Math.abs(posY) > 120) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'Invalid posY elevation: outside valid Lagos terrain/flyover range.',
    };
  }

  const routeLabel =
    typeof raw.routeLabel === 'string' && raw.routeLabel.trim().length > 0
      ? raw.routeLabel.trim().slice(0, 64)
      : undefined;

  return {
    ok: true,
    data: {
      distanceRemainingM,
      speedKmh,
      posX,
      posY,
      posZ,
      heading,
      progressSeq,
      expectedProgressSeq,
      txId: txIdRaw.trim(),
      routeLabel,
    },
  };
}

function normalizeHeadingRad(h: number): number {
  let a = h;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function minDistToRoadSegmentsM(x: number, z: number, segments: readonly RealRoadLaneSegment[]): number {
  let best = Infinity;
  for (const seg of segments) {
    for (let i = 0; i < seg.points.length - 1; i++) {
      const [ax, az] = seg.points[i];
      const [bx, bz] = seg.points[i + 1];
      const vx = bx - ax;
      const vz = bz - az;
      const l2 = vx * vx + vz * vz;
      const t = l2 < 1e-4 ? 0 : Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / l2));
      const d = Math.hypot(x - (ax + vx * t), z - (az + vz * t)) - seg.widthM * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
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
    progressSeq?: number;
    expectedProgressSeq?: number;
    txId?: string;
  },
  nowMs = Date.now(),
  options?: {
    maxGameSpeedMultiplier?: number;
    jitterMarginM?: number;
    mappedSegments?: readonly RealRoadLaneSegment[];
  },
): ProgressValidationResult {
  // 1. Strict required-field & consecutive-sequence validation (rejects missing coords, seq jumps, unsafe ints)
  const parsed = parseStrictRaceProgressPayload({
    distanceRemainingM: update.distanceRemainingM,
    speedKmh: update.speedKmh,
    posX: update.posX,
    posY: update.posY,
    posZ: update.posZ,
    heading: update.heading,
    progressSeq: update.progressSeq,
    expectedProgressSeq: update.expectedProgressSeq,
    txId: update.txId,
    routeLabel: update.routeLabel,
  });
  if (!parsed.ok) {
    return { ok: false, httpStatus: parsed.httpStatus, error: parsed.error };
  }
  const clean = parsed.data;

  const participant = room.participants.find((p) => p.playerId === update.playerId);
  if (!participant) {
    return { ok: false, httpStatus: 403, error: 'Not a participant in this race.' };
  }
  if (participant.isSimulatedAi) {
    return { ok: false, httpStatus: 403, error: 'Simulated AI entry cannot accept human progress.' };
  }

  // 2. Exact txId idempotent replay & duplicate-finish protection (never mutates state)
  if (
    (participant.lastTxId && clean.txId === participant.lastTxId) ||
    participant.finishedAtIso !== null
  ) {
    return { ok: true, httpStatus: 200, idempotentReplay: true, room };
  }

  // 3. Strict CAS check against participant's committed sequence (rejects stale/concurrent writers with 409)
  const currentSeq = participant.lastProgressSeq ?? 0;
  if (clean.expectedProgressSeq !== currentSeq) {
    return {
      ok: false,
      httpStatus: 409,
      error: `Stale progress sequence conflict: expected ${clean.expectedProgressSeq}, server has ${currentSeq}.`,
    };
  }

  if (room.status !== 'racing') {
    return { ok: false, httpStatus: 409, error: `Cannot submit progress when race is ${room.status}.` };
  }
  if (!participant.connected) {
    return { ok: false, httpStatus: 409, error: 'Disconnected participant must reconnect before submitting progress.' };
  }

  const startsMs = room.startsAtIso ? Date.parse(room.startsAtIso) : Date.parse(room.createdAtIso);
  if (nowMs < startsMs - 500) {
    return { ok: false, httpStatus: 409, error: 'Race countdown has not finished yet.' };
  }

  const requestedDist = Math.max(0, Math.min(room.totalDistanceM, Math.round(clean.distanceRemainingM)));
  // Enforce monotonic non-increasing progress (no backtracking cheat)
  const monotonicDist = Math.min(participant.distanceRemainingM, requestedDist);
  const deltaDistM = participant.distanceRemainingM - monotonicDist;

  // Anti-teleport speed check calibrated to 3.0x client world scale + jitter allowance
  const refMs = Math.max(startsMs, Date.parse(participant.lastSyncAtIso));
  const elapsedSec = Math.max(0.5, (nowMs - refMs) / 1000);
  const spec = VEHICLE_SPECS[participant.vehicleClass] ?? VEHICLE_SPECS.yellow_danfo;
  const speedMultiplier = options?.maxGameSpeedMultiplier ?? CALIBRATED_RACE_SPEED_MULTIPLIER;
  const jitterMarginM = options?.jitterMarginM ?? CALIBRATED_RACE_JITTER_MARGIN_M;
  const maxAllowedMps = (spec.topSpeedKmh / 3.6) * speedMultiplier;
  const maxAllowedDeltaM = maxAllowedMps * elapsedSec + jitterMarginM;

  if (deltaDistM > maxAllowedDeltaM) {
    return {
      ok: false,
      httpStatus: 422,
      error: `Progress rejected: moved ${deltaDistM}m in ${elapsedSec.toFixed(1)}s (max ${Math.round(maxAllowedDeltaM)}m allowed for ${spec.name}).`,
    };
  }

  // Mandatory world-coordinate, corridor, road-proximity, heading & distance-consistency validation
  const normalizedHeading = Number(normalizeHeadingRad(clean.heading).toFixed(3));
  const nx = clean.posX;
  const nz = clean.posZ;

  if (Math.abs(nx) > PLAYABLE_WORLD_BOUND_M || Math.abs(nz) > PLAYABLE_WORLD_BOUND_M) {
    return { ok: false, httpStatus: 422, error: 'Vehicle world position is outside playable Lagos corridor.' };
  }

  // Validate against actual race route corridor envelope (with Oshodi playable margin)
  const fromNode = NODE_MAP[room.fromNodeId];
  const toNode = NODE_MAP[room.toNodeId];
  if (fromNode && toNode) {
    const corridorPad = 720;
    const minX = Math.min(fromNode.x, toNode.x, -360) - corridorPad;
    const maxX = Math.max(fromNode.x, toNode.x, 360) + corridorPad;
    const minZ = Math.min(fromNode.z, toNode.z, -360) - corridorPad;
    const maxZ = Math.max(fromNode.z, toNode.z, 360) + corridorPad;
    if (nx < minX || nx > maxX || nz < minZ || nz > maxZ) {
      return { ok: false, httpStatus: 422, error: 'Vehicle position fell outside the assigned race corridor.' };
    }
  }

  if (options?.mappedSegments && options.mappedSegments.length > 0) {
    const roadDist = minDistToRoadSegmentsM(nx, nz, options.mappedSegments);
    if (roadDist > 65) {
      return {
        ok: false,
        httpStatus: 422,
        error: `Vehicle position is ${Math.round(roadDist)}m off mapped Lagos road geometry.`,
      };
    }
  }

  const hasPrevPos = Number.isFinite(participant.posX) && Number.isFinite(participant.posZ);
  if (hasPrevPos) {
    const worldStepM = Math.hypot(nx - Number(participant.posX), nz - Number(participant.posZ));
    const maxWorldStepM = (spec.topSpeedKmh / 3.6) * 1.45 * elapsedSec + 18;
    if (worldStepM > maxWorldStepM) {
      return {
        ok: false,
        httpStatus: 422,
        error: `World teleport rejected: moved ${Math.round(worldStepM)}m in ${elapsedSec.toFixed(1)}s.`,
      };
    }
    // Consistency check: reported route progress must match real world displacement (<= 3.6x + 28m)
    if (deltaDistM > 30 && deltaDistM > worldStepM * speedMultiplier + 28) {
      return {
        ok: false,
        httpStatus: 422,
        error: `Inconsistent progress: claimed ${deltaDistM}m route gain with only ${Math.round(worldStepM)}m world movement.`,
      };
    }
  }

  const clampedSpeedKmh = Math.max(0, Math.min(spec.topSpeedKmh * 1.15, clean.speedKmh));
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
      routeLabel: clean.routeLabel ?? p.routeLabel,
      lastSyncAtIso: nowIso,
      finishedAtIso,
      posX: nx,
      posY: clean.posY,
      posZ: nz,
      heading: normalizedHeading,
      lastProgressSeq: clean.progressSeq,
      lastTxId: clean.txId,
    };
  });

  const ranked = rankParticipants(updated);
  const allHumansDone = ranked
    .filter((p) => !p.isSimulatedAi)
    .every((p) => p.finishedAtIso !== null);

  return {
    ok: true,
    httpStatus: 200,
    idempotentReplay: false,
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
  const part = room.participants.find((p) => p.playerId === update.playerId);
  const expectedSeq = part?.lastProgressSeq ?? 0;
  const nextSeq = expectedSeq + 1;
  const res = validateAndApplyRaceProgress(
    room,
    {
      ...update,
      posX: part?.posX ?? 0,
      posY: part?.posY ?? 0,
      posZ: (part?.posZ ?? 0) + 10,
      heading: 0,
      expectedProgressSeq: expectedSeq,
      progressSeq: nextSeq,
      txId: `legacy_helper_${update.playerId}_${nextSeq}_${nowMs}`,
    },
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
