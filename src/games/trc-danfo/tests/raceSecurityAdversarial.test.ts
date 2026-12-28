import { describe, expect, it } from 'vitest';
import {
  createRaceRoom,
  isAllowedRaceVehicle,
  joinRaceRoom,
  markParticipantDisconnected,
  startRaceRoom,
  validateAndApplyRaceProgress,
} from '../game/challenge/multiplayerRaceService';

describe('Phase 2 — Adversarial Multiplayer Race Integrity Guards', () => {
  const setupActiveRace = (t0 = 1_760_100_000_000) => {
    const created = createRaceRoom({
      presetId: 'ikorodu_yaba',
      hostPlayerId: 'host-uuid-a',
      hostDriverName: 'Host A',
      vehicleClass: 'yellow_danfo',
      includeSimulatedAi: true,
      nowMs: t0,
    })!;
    const withB = joinRaceRoom(
      created,
      { playerId: 'rival-uuid-b', driverName: 'Rival B', vehicleClass: 'keke_napep' },
      t0 + 500,
    );
    const started = startRaceRoom(withB, 'host-uuid-a', 3, t0 + 1000);
    return { t0, started, aiId: created.participants.find((p) => p.isSimulatedAi)!.playerId };
  };

  it('1. prevents non-host from starting a race', () => {
    const t0 = 1_760_100_000_000;
    const room = createRaceRoom({
      presetId: 'ikorodu_yaba',
      hostPlayerId: 'host-uuid-a',
      hostDriverName: 'Host A',
      vehicleClass: 'yellow_danfo',
      nowMs: t0,
    })!;
    const joined = joinRaceRoom(room, { playerId: 'rival-uuid-b', driverName: 'Rival B', vehicleClass: 'white_korope' }, t0 + 100);
    const attempted = startRaceRoom(joined, 'rival-uuid-b', 3, t0 + 200);
    expect(attempted.status).toBe('lobby');
    expect(attempted.startsAtIso).toBeNull();
  });

  it('2. prevents ownership transfer / host identity spoofing via join or start', () => {
    const { started } = setupActiveRace();
    const afterJoinAttempt = joinRaceRoom(started, {
      playerId: 'host-uuid-a',
      driverName: 'Hijacked',
      vehicleClass: 'yellow_danfo',
    });
    expect(afterJoinAttempt.hostPlayerId).toBe('host-uuid-a');
    expect(afterJoinAttempt.participants.find((p) => p.playerId === 'host-uuid-a')?.driverName).toBe('Host A');
  });

  it('3. prevents a non-participant or disconnected player from updating another player progress', () => {
    const { t0, started } = setupActiveRace();
    const outsiderRes = validateAndApplyRaceProgress(
      started,
      {
        playerId: 'spectator-uuid-c',
        distanceRemainingM: 0,
        speedKmh: 40,
        posX: 0,
        posY: 0,
        posZ: 0,
        heading: 0,
        expectedProgressSeq: 0,
        progressSeq: 1,
        txId: 'tx_outsider_1',
      },
      t0 + 10_000,
    );
    expect(outsiderRes.ok).toBe(false);
    expect(outsiderRes.httpStatus).toBe(403);
  });

  it('4. prevents instant teleport / false winning rank with anti-teleport speed ceiling (422)', () => {
    const { t0, started } = setupActiveRace();
    const cheat = validateAndApplyRaceProgress(
      started,
      {
        playerId: 'rival-uuid-b',
        distanceRemainingM: 0,
        speedKmh: 500,
        posX: 0,
        posY: 0,
        posZ: 0,
        heading: 0,
        expectedProgressSeq: 0,
        progressSeq: 1,
        txId: 'tx_cheat_1',
      },
      t0 + 5_000, // only 1s after countdown ends
    );
    expect(cheat.ok).toBe(false);
    expect(cheat.httpStatus).toBe(422);
    expect(cheat.error).toMatch(/Progress rejected/i);
  });

  it('5. prevents progress submission before countdown finishes or after lobby/completed state', () => {
    const { t0, started } = setupActiveRace();
    const early = validateAndApplyRaceProgress(
      started,
      {
        playerId: 'host-uuid-a',
        distanceRemainingM: started.totalDistanceM - 10,
        speedKmh: 30,
        posX: 0,
        posY: 0,
        posZ: 0,
        heading: 0,
        expectedProgressSeq: 0,
        progressSeq: 1,
        txId: 'tx_early_1',
      },
      t0 + 2_000, // before startsAtIso (t0 + 4000)
    );
    expect(early.ok).toBe(false);
    expect(early.httpStatus).toBe(409);

    const lobbyRoom = createRaceRoom({
      presetId: 'ikorodu_yaba',
      hostPlayerId: 'host-uuid-a',
      hostDriverName: 'Host A',
      vehicleClass: 'yellow_danfo',
      nowMs: t0,
    })!;
    const inLobby = validateAndApplyRaceProgress(
      lobbyRoom,
      {
        playerId: 'host-uuid-a',
        distanceRemainingM: lobbyRoom.totalDistanceM - 10,
        speedKmh: 30,
        posX: 0,
        posY: 0,
        posZ: 0,
        heading: 0,
        expectedProgressSeq: 0,
        progressSeq: 1,
        txId: 'tx_lobby_1',
      },
      t0 + 5_000,
    );
    expect(inLobby.ok).toBe(false);
    expect(inLobby.httpStatus).toBe(409);
  });

  it('6. prevents an AI entry from accepting human progress or being impersonated on join', () => {
    const { t0, started, aiId } = setupActiveRace();
    const aiProg = validateAndApplyRaceProgress(
      started,
      {
        playerId: aiId,
        distanceRemainingM: started.totalDistanceM - 20,
        speedKmh: 40,
        posX: 0,
        posY: 0,
        posZ: 0,
        heading: 0,
        expectedProgressSeq: 0,
        progressSeq: 1,
        txId: 'tx_ai_1',
      },
      t0 + 10_000,
    );
    expect(aiProg.ok).toBe(false);
    expect(aiProg.httpStatus).toBe(403);

    const impersonated = joinRaceRoom(started, {
      playerId: aiId,
      driverName: 'Fake Human',
      vehicleClass: 'yellow_danfo',
    });
    expect(impersonated.participants.find((p) => p.playerId === aiId)?.isSimulatedAi).toBe(true);
    expect(impersonated.participants.find((p) => p.playerId === aiId)?.driverName).toContain('SIMULATED AI');
  });

  it('7. rejects disconnected participant progress (409) and enforces monotonic non-backtracking distance', () => {
    const { t0, started } = setupActiveRace();
    const stepped = validateAndApplyRaceProgress(
      started,
      {
        playerId: 'host-uuid-a',
        distanceRemainingM: started.totalDistanceM - 100,
        speedKmh: 45,
        posX: 12,
        posY: 0,
        posZ: -45,
        heading: 1.5,
        expectedProgressSeq: 0,
        progressSeq: 1,
        txId: 'tx_step_1',
      },
      t0 + 10_000,
    );
    expect(stepped.ok).toBe(true);
    expect(stepped.room!.participants.find((p) => p.playerId === 'host-uuid-a')?.posX).toBe(12);

    // Backtracking attempt is clamped monotonically
    const back = validateAndApplyRaceProgress(
      stepped.room!,
      {
        playerId: 'host-uuid-a',
        distanceRemainingM: started.totalDistanceM,
        speedKmh: 10,
        posX: 14,
        posY: 0,
        posZ: -45,
        heading: 1.5,
        expectedProgressSeq: 1,
        progressSeq: 2,
        txId: 'tx_step_2',
      },
      t0 + 15_000,
    );
    expect(back.ok).toBe(true);
    expect(back.room!.participants.find((p) => p.playerId === 'host-uuid-a')?.distanceRemainingM).toBe(
      started.totalDistanceM - 100,
    );

    const disc = markParticipantDisconnected(back.room!, 'host-uuid-a');
    const whileDisc = validateAndApplyRaceProgress(
      disc,
      {
        playerId: 'host-uuid-a',
        distanceRemainingM: started.totalDistanceM - 120,
        speedKmh: 40,
        posX: 18,
        posY: 0,
        posZ: -45,
        heading: 1.5,
        expectedProgressSeq: 2,
        progressSeq: 3,
        txId: 'tx_step_3',
      },
      t0 + 20_000,
    );
    expect(whileDisc.ok).toBe(false);
    expect(whileDisc.httpStatus).toBe(409);

    expect(isAllowedRaceVehicle('flying_tank')).toBe(false);
    expect(isAllowedRaceVehicle('keke_napep')).toBe(true);
  });
});
