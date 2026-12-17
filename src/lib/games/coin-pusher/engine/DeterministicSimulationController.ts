import type {
  AuthoritativeSimulationResult,
  BoardState,
  CoinSimulationEvent,
  CoinState,
  CollectedCoinRecord,
  MachineGeometryConfig,
  PusherConfig,
  PusherState,
  SimulationFrame,
  TrajectoryConfig,
} from '../types';
import { BoardStateManager } from './BoardStateManager';
import { CoinCollectionController } from './CoinCollectionController';
import { CoinCollisionController } from './CoinCollisionController';
import { createMulberry32 } from './config';
import { DropTrajectoryController } from './DropTrajectoryController';
import { PusherController } from './PusherController';

export interface SimulateDropInput {
  simulationId: string;
  dropId: string;
  simulationSeed: number;
  dropPosition: number; // -1..1
  playerId: string;
  coinToDrop: CoinState;
  boardState: BoardState;
  pusherState: PusherState;
  pusherConfig: PusherConfig;
  machineConfig: MachineGeometryConfig;
  trajectoryConfig: TrajectoryConfig;
}

/**
 * Authoritative, 100% deterministic fixed-timestep drop simulation.
 * Produces identical results in Node.js backend/tests and in the browser
 * so visual animations never teleport or diverge from official scores.
 */
export class DeterministicSimulationController {
  public static simulateDrop(input: SimulateDropInput): AuthoritativeSimulationResult {
    const {
      simulationId,
      dropId,
      simulationSeed,
      dropPosition,
      playerId,
      coinToDrop,
      boardState,
      pusherState,
      pusherConfig,
      machineConfig,
      trajectoryConfig,
    } = input;

    const initialBoardState = BoardStateManager.cloneBoard(boardState);
    const workingBoard = BoardStateManager.cloneBoard(boardState);

    const rand = createMulberry32(simulationSeed);
    const pusherCtrl = new PusherController(pusherConfig);
    const dropCtrl = new DropTrajectoryController(machineConfig, trajectoryConfig);
    const collisionCtrl = new CoinCollisionController(
      machineConfig,
      pusherConfig,
      trajectoryConfig,
    );
    const collectionCtrl = new CoinCollectionController(
      machineConfig,
      workingBoard.collectedCoinIds,
    );

    // Prepare the newly released coin at the top drop rail
    const releasePos = dropCtrl.createDroppedCoinPosition(dropPosition);
    const droppedCoin: CoinState = {
      ...coinToDrop,
      dimensions: { ...coinToDrop.dimensions },
      material: coinToDrop.material ? { ...coinToDrop.material } : undefined,
      position: releasePos,
      rotation: { x: Math.PI / 2, y: 0, z: 0 },
      velocity: {
        x: (rand() - 0.5) * 0.14,
        y: -0.35,
        z: 0,
      },
      angularVelocity: { x: 0, y: 0, z: (rand() - 0.5) * 1.4 },
      physicsState: 'upper_drop',
      depositedByPlayerId: playerId,
      stackLayer: 0,
    };

    workingBoard.coins.push(droppedCoin);

    const allEvents: CoinSimulationEvent[] = [
      {
        id: `ev-release-${dropId}`,
        time: 0,
        type: 'coin_released',
        coinId: droppedCoin.coinId,
        pointValue: droppedCoin.pointValue,
        visualTier: droppedCoin.visualTier,
        position: { ...droppedCoin.position },
        intensity: 0.7,
      },
    ];

    const collectedCoins: CollectedCoinRecord[] = [];
    const frames: SimulationFrame[] = [];

    const dt = trajectoryConfig.fixedStepSeconds;
    const totalDuration = trajectoryConfig.durationSeconds;
    const totalSteps = Math.ceil(totalDuration / dt);
    const sampleStride = Math.max(1, Math.round(1 / (60 * dt))); // 60Hz frame snapshots

    let currentPusher: PusherState = { ...pusherState };
    const pusherTopY = machineConfig.shelfSurfaceY + pusherConfig.plateHeight;

    const pushFrame = (time: number) => {
      frames.push({
        time,
        pusherZ: currentPusher.zPosition,
        pusherPhase: currentPusher.phase,
        pusherDirection: currentPusher.direction,
        coins: workingBoard.coins.map((c) => ({
          coinId: c.coinId,
          x: c.position.x,
          y: c.position.y,
          z: c.position.z,
          rx: c.rotation.x,
          ry: c.rotation.y,
          rz: c.rotation.z,
          state: c.physicsState,
        })),
      });
    };

    pushFrame(0);

    for (let step = 1; step <= totalSteps; step++) {
      const simTime = step * dt;

      // 1. Advance reciprocating mechanical pusher
      currentPusher = pusherCtrl.step(currentPusher, dt);

      // 2. Advance upper-board coin if still descending
      if (droppedCoin.physicsState === 'upper_drop') {
        const upperRes = dropCtrl.stepUpperCoin(
          droppedCoin,
          dt,
          simTime,
          rand,
          currentPusher.zPosition,
          pusherTopY,
        );
        if (upperRes.events.length > 0) {
          allEvents.push(...upperRes.events);
        }
      }

      // 3. Step all lower playfield coins (pusher contact, cluster pushing, stacking, lip overhang)
      const shelfRes = collisionCtrl.stepShelfCoins(
        workingBoard.coins,
        currentPusher,
        dt,
        simTime,
      );
      if (shelfRes.events.length > 0) {
        allEvents.push(...shelfRes.events);
      }

      // 4. Detect collection pit boundary crossings with unique coinId enforcement
      const colRes = collectionCtrl.detectCollections(workingBoard.coins, simTime);
      if (colRes.newlyCollected.length > 0) {
        collectedCoins.push(...colRes.newlyCollected);
        allEvents.push(...colRes.events);
      }

      if (step % sampleStride === 0 || step === totalSteps) {
        pushFrame(simTime);
      }
    }

    // Build final persistent board state:
    // - Permanently remove collected coins from the active shelf
    // - Preserve every remaining coin (including newly dropped coin if it stayed on shelf!)
    const remainingCoins = workingBoard.coins
      .filter((c) => c.physicsState !== 'collected')
      .map((c) => ({
        ...c,
        velocity: { x: 0, y: 0, z: 0 },
        physicsState:
          c.physicsState === 'upper_drop' ? ('shelf_resting' as const) : ('shelf_resting' as const),
      }));

    const pitDisplayCoins = [
      ...workingBoard.pitDisplayCoins,
      ...collectedCoins.map((rec) => ({
        coinId: rec.coinId,
        coinType: rec.coinType,
        pointValue: rec.pointValue,
        visualTier: rec.visualTier,
        position: { ...rec.pitPosition },
        rotation: { x: 0, y: (rec.pitPosition.x * 3.1) % (Math.PI * 2), z: 0 },
      })),
    ].slice(-28);

    const finalBoardState: BoardState = {
      boardVersion: workingBoard.boardVersion + 1,
      coins: remainingCoins,
      collectedCoinIds: collectionCtrl.getCollectedIdList(),
      lastUpdatedAt: workingBoard.lastUpdatedAt + 1,
      pitDisplayCoins,
    };

    const collectedCoinIds = collectedCoins.map((c) => c.coinId);
    const pointsEarned = CoinCollectionController.sumPoints(collectedCoins);

    return {
      simulationId,
      simulationSeed,
      dropId,
      dropPosition,
      droppedCoinId: droppedCoin.coinId,
      initialBoardState,
      finalBoardState,
      finalPusherState: currentPusher,
      collectedCoinIds,
      collectedCoins,
      pointsEarned,
      coinEvents: allEvents,
      frames,
      durationSeconds: totalDuration,
    };
  }
}
