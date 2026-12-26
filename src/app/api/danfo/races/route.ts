import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createRaceRoom,
  joinRaceRoom,
  markParticipantDisconnected,
  startRaceRoom,
  submitRaceProgress,
  type MultiplayerRaceRoom,
} from '@/games/trc-danfo/game/challenge/multiplayerRaceService';
import type { VehicleClassId, WeatherType } from '@/games/trc-danfo/types';

// In-process authoritative room registry (clearly surfaced as `persistenceMode: 'server_memory'`
// until a dedicated durable `trc_danfo_races` Supabase table migration is approved & applied).
const roomsById = new Map<string, MultiplayerRaceRoom>();

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const roomCode = new URL(request.url).searchParams.get('roomCode')?.toUpperCase();
  const all = [...roomsById.values()];
  if (roomCode) {
    const match = all.find((r) => r.roomCode === roomCode) ?? null;
    if (!match) return NextResponse.json({ error: 'Race room not found' }, { status: 404 });
    return NextResponse.json({ room: match });
  }
  return NextResponse.json({
    rooms: all.slice(-25).reverse(),
    persistenceMode: 'server_memory',
  });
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

  if (action === 'create') {
    const room = createRaceRoom({
      presetId: String(body.presetId || 'ikorodu_yaba'),
      hostPlayerId: user.id,
      hostDriverName: String(body.driverName || 'TRC Driver').slice(0, 48),
      vehicleClass: (body.vehicleClass as VehicleClassId) || 'yellow_danfo',
      weather: (body.weather as WeatherType) || 'clear',
      seasonLabel: String(body.seasonLabel || 'Dry Season').slice(0, 32),
      includeSimulatedAi: Boolean(body.includeSimulatedAi),
    });
    if (!room) return NextResponse.json({ error: 'Invalid race preset' }, { status: 400 });
    roomsById.set(room.roomId, room);
    return NextResponse.json({ room });
  }

  const roomId = String(body.roomId || '');
  const roomCode = String(body.roomCode || '').toUpperCase();
  const existing =
    roomsById.get(roomId) ??
    [...roomsById.values()].find((r) => r.roomCode === roomCode);
  if (!existing) return NextResponse.json({ error: 'Race room not found' }, { status: 404 });

  if (action === 'join' || action === 'reconnect') {
    const next = joinRaceRoom(existing, {
      playerId: user.id,
      driverName: String(body.driverName || 'TRC Driver').slice(0, 48),
      vehicleClass: (body.vehicleClass as VehicleClassId) || 'yellow_danfo',
    });
    roomsById.set(next.roomId, next);
    return NextResponse.json({ room: next });
  }

  if (action === 'start') {
    const next = startRaceRoom(existing, user.id, 3);
    roomsById.set(next.roomId, next);
    return NextResponse.json({ room: next });
  }

  if (action === 'progress') {
    const next = submitRaceProgress(existing, {
      playerId: user.id,
      distanceRemainingM: Number(body.distanceRemainingM ?? existing.totalDistanceM),
      etaMinutes: Number(body.etaMinutes ?? 0),
      speedKmh: Number(body.speedKmh ?? 0),
      routeLabel: body.routeLabel ? String(body.routeLabel).slice(0, 64) : undefined,
    });
    roomsById.set(next.roomId, next);
    return NextResponse.json({ room: next });
  }

  if (action === 'leave') {
    const next = markParticipantDisconnected(existing, user.id);
    roomsById.set(next.roomId, next);
    return NextResponse.json({ room: next });
  }

  return NextResponse.json({ error: 'Unsupported race action' }, { status: 400 });
}
