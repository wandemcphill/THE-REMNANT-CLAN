import type {
  BoardState,
  CoinState,
  CoinTypeDefinition,
  MachineGeometryConfig,
} from '../types';
import { createMulberry32, DEMO_COIN_TYPES } from './config';

/**
 * Manages creation, deep cloning, and persistent turn-to-turn evolution
 * of the shared coin bed. Never resets the board between player turns
 * unless explicitly authorized for a new game/round.
 */
export class BoardStateManager {
  public static cloneBoard(board: BoardState): BoardState {
    return {
      boardVersion: board.boardVersion,
      collectedCoinIds: [...board.collectedCoinIds],
      lastUpdatedAt: board.lastUpdatedAt,
      coins: board.coins.map((c) => ({
        ...c,
        dimensions: { ...c.dimensions },
        material: c.material ? { ...c.material } : undefined,
        position: { ...c.position },
        rotation: { ...c.rotation },
        velocity: { ...c.velocity },
        angularVelocity: c.angularVelocity ? { ...c.angularVelocity } : undefined,
      })),
      pitDisplayCoins: board.pitDisplayCoins.map((p) => ({
        ...p,
        position: { ...p.position },
        rotation: { ...p.rotation },
      })),
    };
  }

  public static createCoinFromDefinition(
    coinId: string,
    def: CoinTypeDefinition,
    x: number,
    y: number,
    z: number,
    options?: {
      rotationY?: number;
      rotationX?: number;
      rotationZ?: number;
      physicsState?: CoinState['physicsState'];
      depositedByPlayerId?: string;
      stackLayer?: number;
    },
  ): CoinState {
    return {
      coinId,
      coinType: def.coinType,
      pointValue: def.pointValue,
      visualTier: def.visualTier,
      dimensions: { ...def.dimensions },
      material: { ...def.material },
      denominationText: def.denominationText,
      position: { x, y, z },
      rotation: {
        x: options?.rotationX ?? 0,
        y: options?.rotationY ?? 0,
        z: options?.rotationZ ?? 0,
      },
      velocity: { x: 0, y: 0, z: 0 },
      physicsState: options?.physicsState ?? 'shelf_resting',
      depositedByPlayerId: options?.depositedByPlayerId,
      stackLayer: options?.stackLayer ?? 0,
    };
  }

  /**
   * Generates a realistic, organically packed coin accumulation across the lower shelf,
   * including coins precariously near the front lip, dense mid-field clusters,
   * and occasional slightly overlapped upper-layer coins.
   */
  public static createInitialBoard(
    machine: MachineGeometryConfig,
    seed = 202612,
    coinCatalog: Record<string, CoinTypeDefinition> = DEMO_COIN_TYPES,
  ): BoardState {
    const rand = createMulberry32(seed);
    const coins: CoinState[] = [];
    const shelfY = machine.shelfSurfaceY;

    const pickType = (zPos: number): CoinTypeDefinition => {
      const roll = rand();
      // Place attractive high-value coins organically across the front and center
      if (zPos > 0.7 && roll > 0.88) return coinCatalog.emerald;
      if (roll > 0.76) return coinCatalog.gold;
      if (roll > 0.45) return coinCatalog.silver;
      return coinCatalog.bronze;
    };

    let idx = 1;
    // Build organic jittered rows from back pusher edge (-0.28) to precarious front lip (1.28)
    const rowZs = [-0.22, 0.16, 0.54, 0.90, 1.21];

    rowZs.forEach((baseZ, rowIdx) => {
      const cols = rowIdx === 4 ? 7 : 8;
      const span = machine.shelfHalfWidth * 2 - 0.58;
      for (let c = 0; c < cols; c++) {
        // Leave organic gaps so it looks accumulated, not a sterile grid
        if (rowIdx === 4 && (c === 1 || c === 5) && rand() > 0.4) continue;
        if (rowIdx === 0 && rand() > 0.82) continue;

        const t = c / (cols - 1);
        const jitterX = (rand() - 0.5) * 0.14;
        const jitterZ = (rand() - 0.5) * 0.11;
        const x = Math.max(
          -machine.shelfHalfWidth + 0.28,
          Math.min(machine.shelfHalfWidth - 0.28, -span / 2 + t * span + jitterX),
        );
        const z = Math.min(machine.shelfFrontLipZ - 0.06, baseZ + jitterZ);

        const def = pickType(z);
        const y = shelfY + def.dimensions.thickness * 0.5;
        const overhang = z - machine.shelfFrontLipZ;
        const tiltX = overhang > -def.dimensions.radius * 0.35 ? 0.08 : 0;

        coins.push(
          BoardStateManager.createCoinFromDefinition(`coin-init-${idx++}`, def, x, y, z, {
            rotationY: rand() * Math.PI * 2,
            rotationX: tiltX,
            stackLayer: 0,
          }),
        );
      }
    });

    // Add 7 realistic second-layer overlapping coins resting atop the pile
    const stackSpots = [
      { x: -1.15, z: 0.35, type: 'silver' },
      { x: -0.35, z: 0.72, type: 'gold' },
      { x: 0.12, z: 1.06, type: 'emerald' },
      { x: 0.68, z: 0.42, type: 'bronze' },
      { x: 1.24, z: 0.78, type: 'gold' },
      { x: -0.78, z: 1.02, type: 'silver' },
      { x: 0.05, z: 0.24, type: 'bronze' },
    ];

    for (const spot of stackSpots) {
      const def = coinCatalog[spot.type] ?? coinCatalog.bronze;
      const y = shelfY + def.dimensions.thickness * 1.52;
      coins.push(
        BoardStateManager.createCoinFromDefinition(
          `coin-stack-${idx++}`,
          def,
          spot.x + (rand() - 0.5) * 0.08,
          y,
          spot.z + (rand() - 0.5) * 0.06,
          {
            rotationY: rand() * Math.PI * 2,
            rotationX: (rand() - 0.5) * 0.12,
            rotationZ: (rand() - 0.5) * 0.12,
            stackLayer: 1,
          },
        ),
      );
    }

    return {
      boardVersion: 1,
      coins,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
    };
  }
}
