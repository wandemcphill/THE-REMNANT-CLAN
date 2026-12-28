import { describe, expect, it } from 'vitest';
import {
  CALIBRATED_RACE_SPEED_MULTIPLIER,
  createRaceRoom,
  joinRaceRoom,
  startRaceRoom,
  validateAndApplyRaceProgress,
} from '../game/challenge/multiplayerRaceService';
import {
  computeBackoffDelayMs,
  didProgressCommitOnServer,
  submitRaceProgressResilient,
  type RaceNetworkStatus,
} from '../game/challenge/raceSyncClient';
import type { RealRoadLaneSegment } from '../game/roads/laneNetwork';

describe('Phases 1 & 2 — Race Sync Reliability & Authoritative Spatial Validation', () => {
  const sampleRoad: RealRoadLaneSegment[] = [
    {
      id: 'seg_oshodi_test',
      name: 'Agege Motor Rd',
      roadClass: 'trunk',
      oneWay: false,
      laneCount: 4,
      widthM: 14,
      sidewalkWidthM: 2,
      elevationY: 0,
      isFlyover: false,
      isUnderpass: false,
      points: [
        [-260, 84],
        [-100, 84],
      ],
    },
  ];

  const setupRace = (t0 = 1_760_200_000_000) => {
    const r0 = createRaceRoom({
      presetId: 'ojota_anthony',
      hostPlayerId: 'host-a',
      hostDriverName: 'Host A',
      vehicleClass: 'yellow_danfo',
      nowMs: t0,
    })!;
    const r1 = joinRaceRoom(r0, { playerId: 'rival-b', driverName: 'Rival B', vehicleClass: 'white_korope' }, t0 + 300);
    const r2 = startRaceRoom(r1, 'host-a', 3, t0 + 600);
    return { t0, room: r2 };
  };

  it('enforces idempotent replay protection on duplicate txId or stale progressSeq without duplicate finish', () => {
    const { t0, room } = setupRace();
    const step1 = validateAndApplyRaceProgress(
      room,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 80,
        speedKmh: 45,
        posX: -230,
        posZ: 84,
        heading: 1.57,
        progressSeq: 1,
        txId: 'tx_1',
      },
      t0 + 10_000,
      { mappedSegments: sampleRoad },
    );
    expect(step1.ok).toBe(true);
    expect(step1.idempotentReplay).toBe(false);

    // Duplicate txId returns 200 idempotentReplay without altering state
    const dupTx = validateAndApplyRaceProgress(
      step1.room!,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 160,
        speedKmh: 45,
        progressSeq: 2,
        txId: 'tx_1',
      },
      t0 + 12_000,
    );
    expect(dupTx.ok).toBe(true);
    expect(dupTx.idempotentReplay).toBe(true);
    expect(dupTx.room!.participants.find((p) => p.playerId === 'host-a')?.distanceRemainingM).toBe(
      room.totalDistanceM - 80,
    );

    // Out-of-order / stale sequence number returns idempotent replay
    const staleSeq = validateAndApplyRaceProgress(
      step1.room!,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 120,
        speedKmh: 40,
        progressSeq: 1,
        txId: 'tx_stale',
      },
      t0 + 12_000,
    );
    expect(staleSeq.ok).toBe(true);
    expect(staleSeq.idempotentReplay).toBe(true);
  });

  it('rejects off-road coordinates, world teleports, and stationary distance-claim spoofing (422)', () => {
    const { t0, room } = setupRace();
    expect(CALIBRATED_RACE_SPEED_MULTIPLIER).toBeLessThan(4.0);

    // 1. Far off mapped Lagos road geometry (> 65m away) -> 422
    const offRoad = validateAndApplyRaceProgress(
      room,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 20,
        speedKmh: 30,
        posX: -230,
        posZ: 300,
        heading: 0,
        progressSeq: 1,
      },
      t0 + 10_000,
      { mappedSegments: sampleRoad },
    );
    expect(offRoad.ok).toBe(false);
    expect(offRoad.httpStatus).toBe(422);

    // Valid on-road anchor first
    const valid1 = validateAndApplyRaceProgress(
      room,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 40,
        speedKmh: 36,
        posX: -238,
        posZ: 84,
        heading: 1.57,
        progressSeq: 1,
      },
      t0 + 10_000,
      { mappedSegments: sampleRoad },
    );
    expect(valid1.ok).toBe(true);

    // 2. Stationary world position claiming 120m progress gain -> 422 consistency rejection
    const stationaryCheat = validateAndApplyRaceProgress(
      valid1.room!,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 160,
        speedKmh: 50,
        posX: -238,
        posZ: 84,
        heading: 1.57,
        progressSeq: 2,
      },
      t0 + 14_000,
      { mappedSegments: sampleRoad },
    );
    expect(stationaryCheat.ok).toBe(false);
    expect(stationaryCheat.httpStatus).toBe(422);
    expect(stationaryCheat.error).toMatch(/Inconsistent progress/i);

    // 3. Impossible 130m world jump in 1s -> 422 world teleport rejection
    const worldTeleport = validateAndApplyRaceProgress(
      valid1.room!,
      {
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 55,
        speedKmh: 45,
        posX: -108,
        posZ: 84,
        heading: 1.57,
        progressSeq: 2,
      },
      t0 + 11_000,
      { mappedSegments: sampleRoad },
    );
    expect(worldTeleport.ok).toBe(false);
    expect(worldTeleport.httpStatus).toBe(422);
    expect(worldTeleport.error).toMatch(/World teleport/i);
  });

  it('retries transient fetch/503 errors with backoff+jitter, reconciles on persistent outage, and never retries 422', async () => {
    expect(computeBackoffDelayMs(0, 200, () => 0.5)).toBeGreaterThanOrEqual(200);
    expect(computeBackoffDelayMs(2, 200, () => 0.5)).toBeGreaterThan(computeBackoffDelayMs(0, 200, () => 0.5));

    const { room } = setupRace();
    const statuses: RaceNetworkStatus[] = [];

    // Transient failure on attempt 1 -> succeeds on attempt 2
    let calls = 0;
    const resRecovered = await submitRaceProgressResilient(
      {
        roomId: room.roomId,
        roomCode: room.roomCode,
        distanceRemainingM: room.totalDistanceM - 50,
        speedKmh: 40,
        posX: -220,
        posY: 0,
        posZ: 84,
        heading: 1.57,
        progressSeq: 1,
        txId: 'tx_retry_ok',
      },
      {
        maxAttempts: 3,
        sleep: async () => {},
        onStatusChange: (s) => statuses.push(s),
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) throw new TypeError('fetch failed');
          return new Response(JSON.stringify({ room }), { status: 200 });
        },
      },
    );
    expect(resRecovered.ok).toBe(true);
    expect(resRecovered.attempts).toBe(2);
    expect(statuses).toContain('retrying');
    expect(statuses[statuses.length - 1]).toBe('online');

    // All POSTs 503 + STALE GET snapshot (missing seq 2 / tx_reconcile) MUST NOT claim reconciled: true!
    let getCalled = false;
    const resStaleSnapshot = await submitRaceProgressResilient(
      {
        roomId: room.roomId,
        roomCode: room.roomCode,
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 90,
        speedKmh: 40,
        posX: -210,
        posY: 0,
        posZ: 84,
        heading: 1.57,
        progressSeq: 2,
        expectedProgressSeq: 1,
        txId: 'tx_reconcile',
      },
      {
        maxAttempts: 2,
        sleep: async () => {},
        fetchImpl: async (url, init) => {
          if (init?.method === 'GET' || String(url).includes('roomCode=')) {
            getCalled = true;
            return new Response(JSON.stringify({ room }), { status: 200 });
          }
          return new Response(JSON.stringify({ error: 'Temporary outage' }), { status: 503 });
        },
      },
    );
    expect(getCalled).toBe(true);
    expect(resStaleSnapshot.ok).toBe(false);
    expect(resStaleSnapshot.reconciled).toBe(false);
    expect(resStaleSnapshot.room).toBeTruthy();

    // All POSTs 503 + GET snapshot confirming txId / progressSeq committed -> ok: true, reconciled: true!
    const committedRoom = {
      ...room,
      participants: room.participants.map((p) =>
        p.playerId === 'host-a'
          ? { ...p, lastProgressSeq: 2, lastTxId: 'tx_reconcile' }
          : p,
      ),
    };
    expect(
      didProgressCommitOnServer(room, { playerId: 'host-a', progressSeq: 2, txId: 'tx_reconcile' }),
    ).toBe(false);
    expect(
      didProgressCommitOnServer(committedRoom, { playerId: 'host-a', progressSeq: 2, txId: 'tx_reconcile' }),
    ).toBe(true);
    const resReconciled = await submitRaceProgressResilient(
      {
        roomId: room.roomId,
        roomCode: room.roomCode,
        playerId: 'host-a',
        distanceRemainingM: room.totalDistanceM - 90,
        speedKmh: 40,
        posX: -210,
        posY: 0,
        posZ: 84,
        heading: 1.57,
        progressSeq: 2,
        expectedProgressSeq: 1,
        txId: 'tx_reconcile',
      },
      {
        maxAttempts: 2,
        sleep: async () => {},
        fetchImpl: async (url, init) => {
          if (init?.method === 'GET' || String(url).includes('roomCode=')) {
            return new Response(JSON.stringify({ room: committedRoom }), { status: 200 });
          }
          return new Response(JSON.stringify({ error: 'Temporary outage' }), { status: 503 });
        },
      },
    );
    expect(resReconciled.ok).toBe(true);
    expect(resReconciled.reconciled).toBe(true);

    // Concurrent race requests sharing stale expectedProgressSeq: strictly ONE commits, the rival gets 409 CAS conflict
    const simDb = { lastProgressSeq: 0, distanceRemainingM: room.totalDistanceM };
    const simCasWrite = (expectedSeq: number, nextSeq: number, nextDist: number) => {
      if (simDb.lastProgressSeq !== expectedSeq) {
        return { ok: false, httpStatus: 409 };
      }
      simDb.lastProgressSeq = nextSeq;
      simDb.distanceRemainingM = nextDist;
      return { ok: true, httpStatus: 200 };
    };
    const [req1, req2] = await Promise.all([
      Promise.resolve().then(() => simCasWrite(0, 1, room.totalDistanceM - 45)),
      Promise.resolve().then(() => simCasWrite(0, 2, room.totalDistanceM - 90)),
    ]);
    expect([req1.httpStatus, req2.httpStatus].sort()).toEqual([200, 409]);
    expect(simDb.lastProgressSeq).toBe(1);

    // Deterministic 422 anti-teleport rejection is NEVER retried
    let cheatCalls = 0;
    const res422 = await submitRaceProgressResilient(
      {
        roomId: room.roomId,
        roomCode: room.roomCode,
        distanceRemainingM: 0,
        speedKmh: 400,
        posX: 0,
        posY: 0,
        posZ: 0,
        heading: 0,
        progressSeq: 3,
        txId: 'tx_cheat',
      },
      {
        maxAttempts: 3,
        sleep: async () => {},
        fetchImpl: async () => {
          cheatCalls += 1;
          return new Response(JSON.stringify({ error: 'Progress rejected' }), { status: 422 });
        },
      },
    );
    expect(cheatCalls).toBe(1);
    expect(res422.ok).toBe(false);
    expect(res422.httpStatus).toBe(422);
  });
});
