import { describe, expect, it } from 'vitest';
import {
  createRaceRoom,
  joinRaceRoom,
  markParticipantDisconnected,
  startRaceRoom,
  submitRaceProgress,
} from '../game/challenge/multiplayerRaceService';

describe('Phase 9 — Multiplayer Road Challenge Race Room State Machine', () => {
  it('supports create, join, host-only start, authoritative ranking, disconnect & reconnect', () => {
    const t0 = 1_760_000_000_000;
    const room = createRaceRoom({
      presetId: 'ikorodu_yaba',
      hostPlayerId: 'user_a',
      hostDriverName: 'Driver A',
      vehicleClass: 'yellow_danfo',
      includeSimulatedAi: true,
      nowMs: t0,
    })!;
    expect(room.roomCode).toHaveLength(6);
    expect(room.participants.some((p) => p.isSimulatedAi)).toBe(true);
    expect(room.participants.some((p) => !p.isSimulatedAi)).toBe(true);

    let r = joinRaceRoom(
      room,
      { playerId: 'user_b', driverName: 'Driver B', vehicleClass: 'white_korope' },
      t0 + 1000,
    );
    expect(r.participants).toHaveLength(3);

    // Non-host cannot start
    expect(startRaceRoom(r, 'user_b', 3, t0 + 2000).status).toBe('lobby');
    r = startRaceRoom(r, 'user_a', 3, t0 + 2000);
    expect(r.status).toBe('racing');
    expect(r.startsAtIso).toBeTruthy();

    // Driver B leads then disconnects & reconnects cleanly
    r = submitRaceProgress(r, { playerId: 'user_b', distanceRemainingM: 900, etaMinutes: 2, speedKmh: 48 }, t0 + 5000);
    r = submitRaceProgress(r, { playerId: 'user_a', distanceRemainingM: 1800, etaMinutes: 4, speedKmh: 36 }, t0 + 5000);
    expect(r.participants[0].playerId).toBe('user_b');

    r = markParticipantDisconnected(r, 'user_b');
    expect(r.participants.find((p) => p.playerId === 'user_b')?.connected).toBe(false);
    r = joinRaceRoom(r, { playerId: 'user_b', driverName: 'Driver B', vehicleClass: 'white_korope' }, t0 + 7000);
    expect(r.participants.find((p) => p.playerId === 'user_b')?.connected).toBe(true);

    // Complete race when all human players cross finish line
    r = submitRaceProgress(r, { playerId: 'user_b', distanceRemainingM: 0, etaMinutes: 0, speedKmh: 20 }, t0 + 9000);
    expect(r.status).toBe('racing');
    r = submitRaceProgress(r, { playerId: 'user_a', distanceRemainingM: 0, etaMinutes: 0, speedKmh: 22 }, t0 + 12000);
    expect(r.status).toBe('completed');
    expect(r.participants[0].playerId).toBe('user_b');
  });
});
