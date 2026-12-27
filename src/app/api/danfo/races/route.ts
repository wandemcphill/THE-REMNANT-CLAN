import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createRaceRoom,
  joinRaceRoom,
  markParticipantDisconnected,
  rankParticipants,
  startRaceRoom,
  submitRaceProgress,
  type MultiplayerRaceRoom,
  type RaceParticipant,
} from '@/games/trc-danfo/game/challenge/multiplayerRaceService';
import type { VehicleClassId, WeatherType } from '@/games/trc-danfo/types';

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
}

function hydrateRoom(row: RaceRow, pRows: ParticipantRow[]): MultiplayerRaceRoom {
  const participants: RaceParticipant[] = pRows.map((p) => ({
    playerId: p.player_id,
    driverName: p.driver_name,
    vehicleClass: (p.vehicle_class as VehicleClassId) || 'yellow_danfo',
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
  supabase: Awaited<ReturnType<typeof createClient>>,
  roomId: string,
  roomCode: string,
): Promise<MultiplayerRaceRoom | null> {
  const q = supabase
    .from('trc_danfo_races')
    .select('*');
  const { data: row, error } = roomId
    ? await q.eq('room_id', roomId).maybeSingle()
    : await q.eq('room_code', roomCode).maybeSingle();
  if (error || !row) return null;

  const { data: pRows } = await supabase
    .from('trc_danfo_race_participants')
    .select('*')
    .eq('room_id', row.room_id);
  return hydrateRoom(row as RaceRow, (pRows ?? []) as ParticipantRow[]);
}

async function persistRoomState(
  supabase: Awaited<ReturnType<typeof createClient>>,
  room: MultiplayerRaceRoom,
  targetPlayerId?: string,
  isNewRoom = false,
): Promise<void> {
  const racePayload = {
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
    updated_at: new Date().toISOString(),
  };

  if (isNewRoom) {
    const { error } = await supabase.from('trc_danfo_races').insert(racePayload);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from('trc_danfo_races')
      .update({
        status: room.status,
        starts_at: room.startsAtIso,
        updated_at: racePayload.updated_at,
      })
      .eq('room_id', room.roomId);
    if (error) throw new Error(error.message);
  }

  const rowsToWrite = targetPlayerId
    ? room.participants.filter((p) => p.playerId === targetPlayerId)
    : room.participants;

  for (const p of rowsToWrite) {
    const pPayload = {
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
    };
    const { error } = await supabase
      .from('trc_danfo_race_participants')
      .upsert(pPayload, { onConflict: 'room_id,player_id' });
    if (error) throw new Error(error.message);
  }

  // Update ranks cleanly via UPDATE (never cross-user INSERT/UPSERT under RLS)
  if (!isNewRoom) {
    for (const p of room.participants) {
      if (p.rank === null) continue;
      if (!targetPlayerId || p.playerId === targetPlayerId || room.hostPlayerId === targetPlayerId) {
        await supabase
          .from('trc_danfo_race_participants')
          .update({ rank: p.rank })
          .eq('room_id', room.roomId)
          .eq('player_id', p.playerId);
      }
    }
  }
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const roomCode = new URL(request.url).searchParams.get('roomCode')?.toUpperCase() || '';
  if (roomCode) {
    const match = await fetchRoomByIdOrCode(supabase, '', roomCode);
    if (!match) return NextResponse.json({ error: 'Race room not found' }, { status: 404 });
    return NextResponse.json({ room: match, persistenceMode: 'supabase_postgres' });
  }

  const { data: raceRows, error } = await supabase
    .from('trc_danfo_races')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const ids = (raceRows ?? []).map((r) => r.room_id);
  const { data: pRows } =
    ids.length > 0
      ? await supabase.from('trc_danfo_race_participants').select('*').in('room_id', ids)
      : { data: [] };

  const byRoom = new Map<string, ParticipantRow[]>();
  for (const p of (pRows ?? []) as ParticipantRow[]) {
    const arr = byRoom.get(p.room_id) ?? [];
    arr.push(p);
    byRoom.set(p.room_id, arr);
  }

  const rooms = ((raceRows ?? []) as RaceRow[]).map((r) =>
    hydrateRoom(r, byRoom.get(r.room_id) ?? []),
  );
  return NextResponse.json({ rooms, persistenceMode: 'supabase_postgres' });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  const action = String(body.action || '');

  try {
    if (action === 'create') {
      const created = createRaceRoom({
        presetId: String(body.presetId || 'ikorodu_yaba'),
        hostPlayerId: user.id,
        hostDriverName: String(body.driverName || 'TRC Driver').slice(0, 48),
        vehicleClass: (body.vehicleClass as VehicleClassId) || 'yellow_danfo',
        weather: (body.weather as WeatherType) || 'clear',
        seasonLabel: String(body.seasonLabel || 'Dry Season').slice(0, 32),
        includeSimulatedAi: Boolean(body.includeSimulatedAi),
      });
      if (!created) return NextResponse.json({ error: 'Invalid race preset' }, { status: 400 });
      const room: MultiplayerRaceRoom = { ...created, persistenceMode: 'supabase_postgres' };
      await persistRoomState(supabase, room, undefined, true);
      const fresh = await fetchRoomByIdOrCode(supabase, room.roomId, '');
      return NextResponse.json({ room: fresh ?? room });
    }

    const roomId = String(body.roomId || '');
    const roomCode = String(body.roomCode || '').toUpperCase();
    const existing = await fetchRoomByIdOrCode(supabase, roomId, roomCode);
    if (!existing) return NextResponse.json({ error: 'Race room not found' }, { status: 404 });

    if (action === 'join' || action === 'reconnect') {
      const next = joinRaceRoom(existing, {
        playerId: user.id,
        driverName: String(body.driverName || 'TRC Driver').slice(0, 48),
        vehicleClass: (body.vehicleClass as VehicleClassId) || 'yellow_danfo',
      });
      await persistRoomState(supabase, next, user.id, false);
      const fresh = await fetchRoomByIdOrCode(supabase, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    if (action === 'start') {
      if (existing.hostPlayerId !== user.id) {
        return NextResponse.json({ error: 'Only host can start race' }, { status: 403 });
      }
      const next = startRaceRoom(existing, user.id, 3);
      await persistRoomState(supabase, next, existing.hostPlayerId, false);
      const fresh = await fetchRoomByIdOrCode(supabase, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    if (action === 'progress') {
      const next = submitRaceProgress(existing, {
        playerId: user.id,
        distanceRemainingM: Number(body.distanceRemainingM ?? existing.totalDistanceM),
        etaMinutes: Number(body.etaMinutes ?? 0),
        speedKmh: Number(body.speedKmh ?? 0),
        routeLabel: body.routeLabel ? String(body.routeLabel).slice(0, 64) : undefined,
      });
      await persistRoomState(supabase, next, user.id, false);
      const fresh = await fetchRoomByIdOrCode(supabase, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    if (action === 'leave') {
      const next = markParticipantDisconnected(existing, user.id);
      await persistRoomState(supabase, next, user.id, false);
      const fresh = await fetchRoomByIdOrCode(supabase, existing.roomId, '');
      return NextResponse.json({ room: fresh ?? next });
    }

    return NextResponse.json({ error: 'Unsupported race action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
