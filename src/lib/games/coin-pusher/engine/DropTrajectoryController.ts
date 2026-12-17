import type {
  CoinSimulationEvent,
  CoinState,
  MachineGeometryConfig,
  TrajectoryConfig,
} from '../types';

export interface UpperStepResult {
  landedOnShelf: boolean;
  events: CoinSimulationEvent[];
}

/**
 * Deterministic 3D upper drop-board physics controller.
 * Simulates gravity, metallic peg collisions, angled side deflectors,
 * natural tumbling rotation, and the curved chute transition to the lower shelf.
 */
export class DropTrajectoryController {
  private readonly machine: MachineGeometryConfig;
  private readonly trajectory: TrajectoryConfig;
  private eventCounter = 0;

  constructor(machine: MachineGeometryConfig, trajectory: TrajectoryConfig) {
    this.machine = machine;
    this.trajectory = trajectory;
  }

  public createDroppedCoinPosition(dropPosition: number): { x: number; y: number; z: number } {
    const clamped = Math.max(-1, Math.min(1, dropPosition));
    return {
      x: clamped * this.machine.dropRailHalfWidth,
      y: this.machine.dropOriginY,
      z: this.machine.upperBoardZ,
    };
  }

  public stepUpperCoin(
    coin: CoinState,
    dt: number,
    simTime: number,
    rand: () => number,
    pusherZ: number,
    pusherTopY: number,
  ): UpperStepResult {
    const events: CoinSimulationEvent[] = [];
    const r = coin.dimensions.radius;

    // Gravity along Y, slight air drag
    coin.velocity.y -= this.trajectory.gravity * dt;
    coin.velocity.x *= Math.pow(0.985, dt * 60);

    // Advance position
    coin.position.x += coin.velocity.x * dt;
    coin.position.y += coin.velocity.y * dt;

    // Subtle spin while standing on edge facing viewer (rotation.x = Math.PI/2)
    coin.rotation.y += (coin.angularVelocity?.y ?? coin.velocity.x * 1.8) * dt;
    coin.rotation.z += (coin.angularVelocity?.z ?? -coin.velocity.x * 2.4) * dt;

    // Keep Z aligned inside the upper glass plane until the lower curved exit chute
    const chuteStartY = this.machine.upperBoardBottomY + 0.58;
    const chuteEndY = this.machine.shelfSurfaceY + coin.dimensions.thickness * 0.55;

    if (coin.position.y > chuteStartY) {
      // Inside vertical pegboard enclosure
      coin.position.z = this.machine.upperBoardZ;
      // Keep coin vertical facing camera with slight natural wobble
      coin.rotation.x = Math.PI / 2 + Math.sin(simTime * 8) * 0.08;

      // Collide with individual 3D metallic pegs
      for (const peg of this.machine.pegs) {
        const dx = coin.position.x - peg.x;
        const dy = coin.position.y - peg.y;
        const minDist = r + peg.radius;
        const distSq = dx * dx + dy * dy;

        if (distSq < minDist * minDist && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          let nx = dx / dist;
          let ny = dy / dist;

          // Break top-of-peg symmetry deterministically so a round coin never balances on a round peg
          if (Math.abs(nx) < 0.24 && ny > 0.65) {
            const sign = coin.velocity.x !== 0 ? Math.sign(coin.velocity.x) : rand() < 0.5 ? -1 : 1;
            nx = sign * (0.34 + rand() * 0.12);
            const len = Math.hypot(nx, ny);
            nx /= len;
            ny /= len;
          }

          // Separate overlap
          const overlap = minDist - dist;
          coin.position.x += nx * (overlap + 0.003);
          coin.position.y += ny * (overlap + 0.003);

          const vn = coin.velocity.x * nx + coin.velocity.y * ny;
          if (vn < 0) {
            const restitution = this.trajectory.pegRestitution;
            const impulse = -(1 + restitution) * vn;
            coin.velocity.x += nx * impulse;
            coin.velocity.y += ny * impulse;

            // Ensure realistic roll-off off the top of a peg
            if (ny > 0.65 && Math.abs(coin.velocity.x) < 0.55) {
              const rollSign = nx >= 0 ? 1 : -1;
              coin.velocity.x = rollSign * (0.62 + rand() * 0.24);
            }

            // Metallic tangential friction & subtle spin kick
            const tx = -ny;
            const ty = nx;
            const vt = coin.velocity.x * tx + coin.velocity.y * ty;
            coin.velocity.x -= tx * vt * 0.16;
            coin.velocity.y -= ty * vt * 0.16;
            // Clamp extreme horizontal speed to prevent unrealistic pinball flinging
            coin.velocity.x = Math.max(-2.15, Math.min(2.15, coin.velocity.x));

            if (!coin.angularVelocity) {
              coin.angularVelocity = { x: 0, y: 0, z: 0 };
            }
            coin.angularVelocity.z = -coin.velocity.x * 3.1;

            const impactSpeed = Math.abs(vn);
            if (impactSpeed > 0.35) {
              this.eventCounter += 1;
              events.push({
                id: `ev-peg-${this.eventCounter}`,
                time: simTime,
                type: 'peg_hit',
                coinId: coin.coinId,
                pointValue: coin.pointValue,
                visualTier: coin.visualTier,
                position: { ...coin.position },
                intensity: Math.min(1, impactSpeed / 4.5),
              });
            }
          }
        }
      }

      // Collide with angled side deflectors (deflect inward and downward, never stall)
      for (const def of this.machine.deflectors) {
        const dx = coin.position.x - def.x;
        const dy = coin.position.y - def.y;
        const hitX = r + def.width * 0.45;
        const hitY = r + def.height * 0.5;
        if (Math.abs(dx) < hitX && Math.abs(dy) < hitY) {
          const pushSign = def.x < 0 ? 1 : -1;
          coin.position.x = def.x + pushSign * (hitX + 0.01);
          coin.velocity.x = pushSign * Math.max(0.85, Math.abs(coin.velocity.x) * 0.55);
          coin.velocity.y = Math.min(coin.velocity.y, -0.75);
          this.eventCounter += 1;
          events.push({
            id: `ev-def-${this.eventCounter}`,
            time: simTime,
            type: 'deflector_hit',
            coinId: coin.coinId,
            pointValue: coin.pointValue,
            visualTier: coin.visualTier,
            position: { ...coin.position },
            intensity: 0.55,
          });
        }
      }
    } else {
      // Curved exit chute guiding the coin forward from upperBoardZ (-1.08) to lower pusher zone (-0.40)
      const progress = Math.max(
        0,
        Math.min(1, (chuteStartY - coin.position.y) / Math.max(0.05, chuteStartY - chuteEndY)),
      );
      const targetExitZ = Math.max(-0.46, Math.min(-0.26, pusherZ + r * 0.55));
      const smooth = progress * progress * (3 - 2 * progress);
      coin.position.z =
        this.machine.upperBoardZ + (targetExitZ - this.machine.upperBoardZ) * smooth;
      // Rotate smoothly from vertical (PI/2) to flat (0) as it exits chute onto shelf
      coin.rotation.x = (Math.PI / 2) * (1 - smooth);
      coin.rotation.z *= 1 - smooth * 0.15;
      coin.velocity.x *= 0.94;
      coin.velocity.z = 0.75;
    }

    // Inner enclosure side walls
    const maxWallX = this.machine.shelfHalfWidth - r - 0.04;
    if (coin.position.x < -maxWallX) {
      coin.position.x = -maxWallX;
      coin.velocity.x = Math.abs(coin.velocity.x) * 0.45;
    } else if (coin.position.x > maxWallX) {
      coin.position.x = maxWallX;
      coin.velocity.x = -Math.abs(coin.velocity.x) * 0.45;
    }

    // Check landing onto either the moving pusher deck or the lower main coin shelf
    const isOverPusherDeck = coin.position.z < pusherZ - r * 0.15;
    const landingY = isOverPusherDeck
      ? pusherTopY + coin.dimensions.thickness * 0.5
      : this.machine.shelfSurfaceY + coin.dimensions.thickness * 0.5;

    if (coin.position.y <= landingY) {
      coin.position.y = landingY;
      coin.rotation.x = 0;
      coin.rotation.z = 0;
      coin.velocity.y = 0;
      coin.velocity.x *= 0.35;
      coin.velocity.z = Math.max(0.45, coin.velocity.z * 0.5);
      coin.physicsState = 'shelf_moving';

      this.eventCounter += 1;
      events.push({
        id: `ev-land-${this.eventCounter}`,
        time: simTime,
        type: 'shelf_land',
        coinId: coin.coinId,
        pointValue: coin.pointValue,
        visualTier: coin.visualTier,
        position: { ...coin.position },
        intensity: 0.72,
      });
      return { landedOnShelf: true, events };
    }

    return { landedOnShelf: false, events };
  }
}
