import fs from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createDanfoRaceAdminClient, withSupabaseRetry } from '@/lib/danfo/raceStoreAdmin';
import {
  CALIBRATED_RACE_JITTER_MARGIN_M,
  CALIBRATED_RACE_SPEED_MULTIPLIER,
  createRaceRoom,
  isAllowedRaceVehicle,
  joinRaceRoom,
  markParticipantDisconnected,
  rankParticipants,
  startRaceRoom,
  validateAndApplyRaceProgress,
  type MultiplayerRaceRoom,
  type RaceParticipant,
} from '@/games/trc-danfo/game/challenge/multiplayerRaceService';
import { VEHICLE_SPECS } from '@/games/trc-danfo/game/config/gameData';
import type { RealRoadLaneSegment } from '@/games/trc-danfo/game/roads/laneNetwork';
import type { VehicleClassId, WeatherType } from '@/games/trc-danfo/types';

type AdminClient = ReturnType<typeof createDanfoRaceAdminClient>;
type UserClient = Awaited<ReturnType<typeof createClient>>;

let cachedRoadSegments: RealRoadLaneSegment[] | null = null;
function loadMappedRoadSegmentsOnce(): readonly RealRoadLaneSegment[] {
  if (cachedRoadSegments) return cachedRoadSegments;
  const candidates = [
    path.join(process.cwd(), 'public', 'assets', 'world', 'oshodi_v10_expanded', 'oshodi_ikeja_lanes_v2.json'),
    path.join(process.cwd(), 'public', 'assets', 'world', 'oshodi_v9', 'oshodi_v9_lanes.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ p)) {
        const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, 'utf8')) as { segments?: RealRoadLaneSegment[] };
        if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
          cachedRoadSegments = parsed.segments;
          return cachedRoadSegments;
        }
      }
    } catch {
      // Fallback to next candidate
    }
  }
  cachedRoadSegments = [];
  return cachedRoadSegments;
}

interface RaceRow {
  room_id: string;
  room_code: string;
  preset_id: string;
  title: string;
  from_node_id: string;
  to_node_id: string;
  host_player_id: string;
  seed: number;
  weather: string;
  season_label: string;
  status: 'lobby' | 'countdown' | 'racing' | 'completed';
  total_distance_m: number;
  created_at: string;
  starts_at: string | null;
}

interface ParticipantRow {
  room_id: string;
  player_id: string;
  auth_user_id: string | null;
  driver_name: string;
  vehicle_class: string;
  route_label: string;
  distance_remaining_m: number;
  eta_minutes: number;
  speed_kmh: number;
  connected: boolean;
  is_simulated_ai: boolean;
  joined_at: string;
  last_sync_at: string;
  finished_at: string | null;
  rank: number | null;
  pos_x: number | null;
  pos_y: number | null;
  pos_z: number | null;
  heading: number | null;
  last_progress_seq?: number | null;
  last_tx_id?: string | null;
}

function hydrateRoom(row: RaceRow, pRows: ParticipantRow[]): MultiplayerRaceRoom {
  const participants: RaceParticipant[] = pRows.map((p) => ({
    playerId: p.player_id,
    driverName: p.driver_name,
    vehicleClass: isAllowedRaceVehicle(p.vehicle_class) ? p.vehicle_class : 'yellow_danfo',
    routeLabel: p.route_label,
    distanceRemainingM: Number(p.distance_remaining_m) || 0,
    etaMinutes: Number(p.eta_minutes) || 0,
    speedKmh: Number(p.speed_kmh) || 0,
    connected: Boolean(p.connected),
    isSimulatedAi: Boolean(p.is_simulated_ai),
    joinedAtIso: p.joined_at,
    lastSyncAtIso: p.last_sync_at,
    finishedAtIso: p.finished_at,
    rank: p.rank,
    posX: p.pos_x,
    posY: p.pos_y,
    posZ: p.pos_z,
    heading: p.heading,
    lastProgressSeq: Number(p.last_progress_seq ?? 0) || 0,
    lastTxId: p.last_tx_id ?? null,
  }));
  return {
    roomId: row.room_id,
    roomCode: row.room_code,
    presetId: row.preset_id,
    title: row.title,
    fromNodeId: row.from_node_id,
    toNodeId: row.to_node_id,
    hostPlayerId: row.host_player_id,
    seed: Number(row.seed) || 0,
    weather: (row.weather as WeatherType) || 'clear',
    seasonLabel: row.season_label,
    status: row.status,
    totalDistanceM: Number(row.total_distance_m) || 0,
    createdAtIso: row.created_at,
    startsAtIso: row.starts_at,
    participants: rankParticipants(participants),
    persistenceMode: 'supabase_postgres',
  };
}

async function fetchRoomByIdOrCode(
  client: UserClient | AdminClient,
  roomId: string,
  roomCode: string,
): Promise<MultiplayerRaceRoom | null> {
  return withSupabaseRetry(async () => {
    const q = client.from('trc_danfo_races').select('*');
    const { data: row, error } = roomId
      ? await q.eq('room_id', roomId).maybeSingle()
      : await q.eq('room_code', roomCode).maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;

    const { data: pRows, error: pErr } = await client
      .from('trc_danfo_race_participants')
      .select('*')
      .eq('room_id', row.room_id);
    if (pErr) throw new Error(pErr.message);
    return hydrateRoom(row as RaceRow, (pRows ?? []) as ParticipantRow[]);
  });
}

async function persistRoomState(
  admin: AdminClient,
  room: MultiplayerRaceRoom,
  targetPlayerId?: string,
  isNewRoom = false,
): Promise<void> {
  const nowIso = new Date().toISOString();

  await withSupabaseRetry(async () => {
    if (isNewRoom) {
      const { error } = await admin.from('trc_danfo_races').insert({
        room_id: room.roomId,
        room_code: room.roomCode,
        preset_id: room.presetId,
        title: room.title,
        from_node_id: room.fromNodeId,
        to_node_id: room.toNodeId,
        host_player_id: room.hostPlayerId,
        seed: room.seed,
        weather: room.weather,
        season_label: room.seasonLabel,
        status: room.status,
        total_distance_m: room.totalDistanceM,
        starts_at: room.startsAtIso,
        updated_at: nowIso,
      });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await admin
        .from('trc_danfo_races')
        .update({
          status: room.status,
          starts_at: room.startsAtIso,
          updated_at: nowIso,
        })
        .eq('room_id', room.roomId);
      if (error) throw new Error(error.message);
    }
  });

  const rowsToWrite = targetPlayerId
    ? room.participants.filter((p) => p.playerId === targetPlayerId)
    : room.participants;

  for (const p of rowsToWrite) {
    await withSupabaseRetry(async () => {
      const { error } = await admin
        .from('trc_danfo_race_participants')
        .upsert(
          {
            room_id: room.roomId,
            player_id: p.playerId,
            auth_user_id: p.isSimulatedAi ? null : p.playerId,
            driver_name: p.driverName,
            vehicle_class: p.vehicleClass,
            route_label: p.routeLabel,
            distance_remaining_m: p.distanceRemainingM,
            eta_minutes: p.etaMinutes,
            speed_kmh: p.speedKmh,
            connected: p.connected,
            is_simulated_ai: p.isSimulatedAi,
            joined_at: p.joinedAtIso,
            last_sync_at: p.lastSyncAtIso,
            finished_at: p.finishedAtIso,
            rank: p.rank,
            pos_x: Number.isFinite(p.posX) ? Number(p.posX) : null,
            pos_y: Number.isFinite(p.posY) ? Number(p.posY) : null,
            pos_z: Number.isFinite(p.posZ) ? Number(p.posZ) : null,
            heading: Number.isFinite(p.heading) ? Number(p.heading) : null,
            last_progress_seq: p.lastProgressSeq ?? 0,
            last_tx_id: p.lastTxId ?? null,
          },
          { onConflict: 'room_id,player_id' },
        );
      if (error) throw new Error(error.message);
    });
  }

  for (const p of room.participants) {
    if (p.rank === null) continue;
    await withSupabaseRetry(async () => {
      const { error } = await admin
        .from('trc_danfo_race_participants')
        .update({ rank: p.rank })
        .eq('room_id', room.roomId)
        .eq('player_id', p.playerId);
      if (error) throw new Error(error.message);
    });
  }
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await withSupabaseRetry(() => supabase.auth.getUser());
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  try {
    const roomCode = new URL(request.url).searchParams.get('roomCode')?.toUpperCase() || '';
    if (roomCode) {
      const match = await fetchRoomByIdOrCode(supabase, '', roomCode);
      if (!match) return NextResponse.json({ error: 'Race room not found' }, { status: 404 });
      return NextResponse.json({ room: match, persistenceMode: 'supabase_postgres' });
    }

    const rooms = await withSupabaseRetry(async () => {
      const { data: raceRows, error } = await supabase
        .from('trc_danfo_races')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);

      const ids = (raceRows ?? []).map((r) => r.room_id);
      const { data: pRows, error: pErr } =
        ids.length > 0
          ? await supabase.from('trc_danfo_race_participants').select('*').in('room_id', ids)
          : { data: [], error: null };
      if (pErr) throw new Error(pErr.message);

      const byRoom = new Map<string, ParticipantRow[]>();
      for (const p of (pRows ?? []) as ParticipantRow[]) {
        const arr = byRoom.get(p.room_id) ?? [];
        arr.push(p);
        byRoom.set(p.room_id, arr);
      }

      return ((raceRows ?? []) as RaceRow[]).map((r) =>
        hydrateRoom(r, byRoom.get(r.room_id) ?? []),
      );
    });

    return NextResponse.json({ rooms, persistenceMode: 'supabase_postgres' });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await withSupabaseRetry(() => supabase.auth.getUser());
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  const action = String(body.action || '');

  let admin: AdminClient;
  try {
    admin = createDanfoRaceAdminClient();
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Race store unavailable' },
      { status: 503 },
    );
  }

  try {
    if (action === 'create') {
      const vehicleRaw = String(body.vehicleClass || 'yellow_danfo');
      if (!isAllowedRaceVehicle(vehicleRaw)) {
        return NextResponse.json({ error: `Unsupported vehicle class: ${vehicleRaw}` }, { status: 400 });
      }
      let created: MultiplayerRaceRoom | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        const candidate = createRaceRoom({
          presetId: String(body.presetId || 'ikorodu_yaba'),
          hostPlayerId: user.id,
          hostDriverName: String(body.driverName || user.email?.split('@')[0] || 'TRC Driver').slice(0, 48),
          vehicleClass: vehicleRaw as VehicleClassId,
          weather: (body.weather as WeatherType) || 'clear',
          seasonLabel: String(body.seasonLabel || 'Dry Season').slice(0, 32),
          includeSimulatedAi: Boolean(body.includeSimulatedAi),
          nowMs: Date.now() + attempt * 17,
        });
        if (!candidate) {
          return NextResponse.json({ error: 'Invalid race preset or vehicle class' }, { status: 400 });
        }
        try {
          const room: MultiplayerRaceRoom = { ...candidate, persistenceMode: 'supabase_postgres' };
          await persistRoomState(admin, room, undefined, true);
          created = room;
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes('duplicate key') && attempt === 0) throw err;
          if (attempt === 2) throw err;
        }
      }
      if (!created) return NextResponse.json({ error: 'Could not allocate unique room code' }, { status: 500 });
      const fresh = await fetchRoomByIdOrCode(admin, created.roomId, '');
      return NextResponse.json({ room: fresh ?? created });
    }

    const roomId = String(body.roomId || '');
    const roomCode = String(body.roomCode || '').toUpperCase();
    const existing = await fetchRoomByIdOrCode(admin, roomId, roomCode);
    if (!existing) return NextResponse.json({ error: 'Race room not found' }, { status: 404 });

    if (action === 'join' || action === 'reconnect') {
      const vehicleRaw = body.vehicleClass !== undefined ? String(body.vehicleClass) : 'yellow_danfo';
      if (!isAllowedRaceVehicle(vehicleRaw)) {
        return NextResponse.json({ error: `Unsupported vehicle class: ${vehicleRaw}` }, { status: 400 });
      }
      const existingPart = existing.participants.find((p) => p.playerId === user.id);
      if (existingPart?.isSimulatedAi) {
        return NextResponse.json({ error: 'Cannot impersonate a simulated AI participant' }, { status: 403 });
      }
      if (!existingPart && existing.status === 'completed') {
        return NextResponse.json({ error: 'Cannot join a completed race room' }, { status: 409 });
      }
      if (!existingPart && existing.participants.length >= 8) {
        return NextResponse.json({ error: 'Race room is full (max 8 participants)' }, { status: 409 });
      }
      const next = joinRaceRoom(existing, {
        playerId: user.id,
        driverName: String(body.driverName || user.email?.split('@')[0] || 'TRC Driver').slice(0, 48),
        vehicleClass: vehicleRaw as VehicleClassId,
      });
      await persistRoomState(admin, next, user.id, false);
      const fresh = await fetchRoomByIdOrCode(admin, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    if (action === 'start') {
      if (existing.hostPlayerId !== user.id) {
        return NextResponse.json({ error: 'Only host can start race' }, { status: 403 });
      }
      if (existing.status !== 'lobby') {
        return NextResponse.json({ error: `Race cannot start from status ${existing.status}` }, { status: 409 });
      }
      const next = startRaceRoom(existing, user.id, 3);
      await persistRoomState(admin, next, existing.hostPlayerId, false);
      const fresh = await fetchRoomByIdOrCode(admin, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    if (action === 'progress') {
      const distNum = Number(body.distanceRemainingM);
      const speedNum = Number(body.speedKmh ?? 0);
      if (!Number.isFinite(distNum) || !Number.isFinite(speedNum)) {
        return NextResponse.json({ error: 'Invalid numeric progress values' }, { status: 400 });
      }
      const progressSeq =
        body.progressSeq !== undefined && Number.isFinite(Number(body.progressSeq))
          ? Math.max(0, Math.floor(Number(body.progressSeq)))
          : 0;
      const txId = body.txId ? String(body.txId).slice(0, 80) : undefined;
      const mappedSegments = loadMappedRoadSegmentsOnce();

      const result = validateAndApplyRaceProgress(
        existing,
        {
          playerId: user.id,
          distanceRemainingM: distNum,
          speedKmh: speedNum,
          routeLabel: body.routeLabel ? String(body.routeLabel).slice(0, 64) : undefined,
          posX: body.posX !== undefined && Number.isFinite(Number(body.posX)) ? Number(body.posX) : undefined,
          posY: body.posY !== undefined && Number.isFinite(Number(body.posY)) ? Number(body.posY) : undefined,
          posZ: body.posZ !== undefined && Number.isFinite(Number(body.posZ)) ? Number(body.posZ) : undefined,
          heading: body.heading !== undefined && Number.isFinite(Number(body.heading)) ? Number(body.heading) : undefined,
          progressSeq,
          txId,
        },
        Date.now(),
        { mappedSegments },
      );

      if (!result.ok || !result.room) {
        return NextResponse.json({ error: result.error ?? 'Progress rejected' }, { status: result.httpStatus });
      }
      if (result.idempotentReplay) {
        return NextResponse.json({ room: existing, idempotentReplay: true });
      }

      const validatedPart = result.room.participants.find((p) => p.playerId === user.id)!;
      const vehSpec = VEHICLE_SPECS[validatedPart.vehicleClass] ?? VEHICLE_SPECS.yellow_danfo;
      const expectedProgressSeq =
        body.expectedProgressSeq !== undefined && Number.isFinite(Number(body.expectedProgressSeq))
          ? Math.max(0, Math.floor(Number(body.expectedProgressSeq)))
          : null;

      // Persist atomically inside row-locked CAS Postgres transaction RPC (checks speed,
      // elapsed time, world displacement, distance consistency & expected sequence under FOR UPDATE)
      const rpcRes = await withSupabaseRetry(async () => {
        const { data, error } = await admin.rpc('trc_danfo_apply_race_progress_cas', {
          p_room_id: existing.roomId,
          p_player_id: user.id,
          p_distance_remaining_m: validatedPart.distanceRemainingM,
          p_eta_minutes: validatedPart.etaMinutes,
          p_speed_kmh: validatedPart.speedKmh,
          p_route_label: validatedPart.routeLabel,
          p_pos_x: Number.isFinite(validatedPart.posX) ? Number(validatedPart.posX) : null,
          p_pos_y: Number.isFinite(validatedPart.posY) ? Number(validatedPart.posY) : null,
          p_pos_z: Number.isFinite(validatedPart.posZ) ? Number(validatedPart.posZ) : null,
          p_heading: Number.isFinite(validatedPart.heading) ? Number(validatedPart.heading) : null,
          p_progress_seq: progressSeq,
          p_tx_id: txId ?? null,
          p_expected_progress_seq: expectedProgressSeq,
          p_top_speed_kmh: vehSpec.topSpeedKmh,
          p_speed_multiplier: CALIBRATED_RACE_SPEED_MULTIPLIER,
          p_jitter_margin_m: CALIBRATED_RACE_JITTER_MARGIN_M,
        });
        if (error) throw new Error(error.message);
        return data as { ok: boolean; http_status?: number; error?: string; idempotent_replay?: boolean };
      });

      if (!rpcRes?.ok) {
        return NextResponse.json(
          { error: rpcRes?.error || 'Atomic progress update rejected' },
          { status: rpcRes?.http_status || 409 },
        );
      }

      const fresh = await fetchRoomByIdOrCode(admin, existing.roomId, '');
      return NextResponse.json({
        room: fresh ?? result.room,
        idempotentReplay: Boolean(rpcRes.idempotent_replay),
      });
    }

    if (action === 'leave') {
      const part = existing.participants.find((p) => p.playerId === user.id);
      if (!part) {
        return NextResponse.json({ error: 'Not a participant in this race' }, { status: 403 });
      }
      const next = markParticipantDisconnected(existing, user.id);
      await persistRoomState(admin, next, user.id, false);
      const fresh = await fetchRoomByIdOrCode(admin, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    if (action === 'delete') {
      if (existing.hostPlayerId !== user.id) {
        return NextResponse.json({ error: 'Only host can remove this race room' }, { status: 403 });
      }
      if (existing.status === 'racing') {
        return NextResponse.json({ error: 'Cannot delete an active racing room' }, { status: 409 });
      }
      await withSupabaseRetry(async () => {
        const { error } = await admin.from('trc_danfo_races').delete().eq('room_id', existing.roomId);
        if (error) throw new Error(error.message);
      });
      return NextResponse.json({ deleted: true, roomId: existing.roomId });
    }

    return NextResponse.json({ error: 'Unsupported race action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 503 },
    );
  }
}
