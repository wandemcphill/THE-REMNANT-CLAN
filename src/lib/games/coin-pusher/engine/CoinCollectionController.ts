import type {
  CoinSimulationEvent,
  CoinState,
  CollectedCoinRecord,
  MachineGeometryConfig,
} from '../types';

/**
 * Authoritative collection-pit boundary detector and unique coinId ledger.
 * Guarantees no coin can ever be scored twice and only coins that physically
 * cross the front edge and descend into the pit are recorded.
 */
export class CoinCollectionController {
  private readonly machine: MachineGeometryConfig;
  private readonly alreadyCollectedIds: Set<string>;
  private eventCounter = 0;

  constructor(machine: MachineGeometryConfig, existingCollectedIds: string[] = []) {
    this.machine = machine;
    this.alreadyCollectedIds = new Set(existingCollectedIds);
  }

  public hasCollected(coinId: string): boolean {
    return this.alreadyCollectedIds.has(coinId);
  }

  public getCollectedIdList(): string[] {
    return Array.from(this.alreadyCollectedIds);
  }

  public detectCollections(
    coins: CoinState[],
    simTime: number,
  ): { newlyCollected: CollectedCoinRecord[]; events: CoinSimulationEvent[] } {
    const newlyCollected: CollectedCoinRecord[] = [];
    const events: CoinSimulationEvent[] = [];

    const pitTriggerZ = this.machine.shelfFrontLipZ + 0.08;
    const pitTriggerY = this.machine.shelfSurfaceY - 0.16;

    for (const coin of coins) {
      if (coin.physicsState === 'collected') continue;

      const crossedBoundary =
        coin.position.z >= pitTriggerZ && coin.position.y <= pitTriggerY;

      if (crossedBoundary) {
        // Unique coinId accounting guard
        if (this.alreadyCollectedIds.has(coin.coinId)) {
          coin.physicsState = 'collected';
          continue;
        }

        this.alreadyCollectedIds.add(coin.coinId);
        coin.physicsState = 'collected';

        // Settle visual landing position inside the recessed collection pit
        const pitY =
          this.machine.pitFloorY +
          coin.dimensions.thickness * 0.5 +
          Math.min(0.18, newlyCollected.length * 0.018);
        const clampedX = Math.max(
          -this.machine.shelfHalfWidth + 0.35,
          Math.min(this.machine.shelfHalfWidth - 0.35, coin.position.x),
        );
        const pitZ = Math.max(
          this.machine.shelfFrontLipZ + 0.28,
          Math.min(this.machine.pitFrontZ - 0.28, coin.position.z + 0.18),
        );

        coin.position = { x: clampedX, y: pitY, z: pitZ };
        coin.rotation = { x: 0, y: coin.rotation.y, z: 0 };
        coin.velocity = { x: 0, y: 0, z: 0 };

        const record: CollectedCoinRecord = {
          coinId: coin.coinId,
          coinType: coin.coinType,
          pointValue: coin.pointValue,
          visualTier: coin.visualTier,
          depositedByPlayerId: coin.depositedByPlayerId,
          collectedAtTime: simTime,
          pitPosition: { ...coin.position },
        };
        newlyCollected.push(record);
      }
    }

    if (newlyCollected.length > 0) {
      newlyCollected.forEach((rec) => {
        this.eventCounter += 1;
        events.push({
          id: `ev-collect-${this.eventCounter}`,
          time: simTime,
          type: 'pit_collect',
          coinId: rec.coinId,
          pointValue: rec.pointValue,
          visualTier: rec.visualTier,
          position: { ...rec.pitPosition },
          intensity: Math.min(1, 0.55 + newlyCollected.length * 0.14),
          simultaneousCount: newlyCollected.length,
        });
      });
    }

    return { newlyCollected, events };
  }

  public static sumPoints(collected: CollectedCoinRecord[]): number {
    return collected.reduce((acc, c) => acc + c.pointValue, 0);
  }
}
