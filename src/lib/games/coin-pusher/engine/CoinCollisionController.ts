import type {
  CoinSimulationEvent,
  CoinState,
  MachineGeometryConfig,
  PusherConfig,
  PusherState,
  TrajectoryConfig,
} from '../types';

export interface ShelfStepResult {
  events: CoinSimulationEvent[];
}

/**
 * Deterministic 3D lower coin-pusher playfield solver.
 * Handles reciprocating pusher plate contact, dense coin-to-coin radial pushing,
 * natural multi-layer overlapping/tilting, side retaining walls, and front-lip
 * center-of-mass overhang tipping into the collection pit.
 */
export class CoinCollisionController {
  private readonly machine: MachineGeometryConfig;
  private readonly pusherConfig: PusherConfig;
  private readonly trajectory: TrajectoryConfig;
  private eventCounter = 0;
  private lastClashTime = -1;
  private lastPushSoundTime = -1;

  constructor(
    machine: MachineGeometryConfig,
    pusherConfig: PusherConfig,
    trajectory: TrajectoryConfig,
  ) {
    this.machine = machine;
    this.pusherConfig = pusherConfig;
    this.trajectory = trajectory;
  }

  public stepShelfCoins(
    coins: CoinState[],
    pusher: PusherState,
    dt: number,
    simTime: number,
  ): ShelfStepResult {
    const events: CoinSimulationEvent[] = [];
    const shelfY = this.machine.shelfSurfaceY;
    const pusherTopY = shelfY + this.pusherConfig.plateHeight;
    const lipZ = this.machine.shelfFrontLipZ;
    const halfW = this.machine.shelfHalfWidth;

    const activeCoins: CoinState[] = [];
    for (const c of coins) {
      if (
        c.physicsState === 'shelf_resting' ||
        c.physicsState === 'shelf_moving' ||
        c.physicsState === 'tipping' ||
        c.physicsState === 'pit_falling'
      ) {
        activeCoins.push(c);
      }
    }

    // 1. Integrate velocities, gravity for tipping/falling/elevated coins, and pusher plate interaction
    for (const coin of activeCoins) {
      const r = coin.dimensions.radius;
      const halfH = coin.dimensions.thickness * 0.5;

      if (coin.physicsState === 'pit_falling') {
        coin.velocity.y -= this.trajectory.gravity * dt;
        coin.position.x += coin.velocity.x * dt;
        coin.position.y += coin.velocity.y * dt;
        coin.position.z += coin.velocity.z * dt;
        coin.rotation.x += (coin.angularVelocity?.x ?? 4.2) * dt;
        coin.rotation.z += (coin.angularVelocity?.z ?? 1.8) * dt;

        // Keep within pit walls
        const pitMaxX = halfW - r;
        if (coin.position.x < -pitMaxX) {
          coin.position.x = -pitMaxX;
          coin.velocity.x = Math.abs(coin.velocity.x) * 0.3;
        } else if (coin.position.x > pitMaxX) {
          coin.position.x = pitMaxX;
          coin.velocity.x = -Math.abs(coin.velocity.x) * 0.3;
        }
        if (coin.position.z > this.machine.pitFrontZ - r) {
          coin.position.z = this.machine.pitFrontZ - r;
          coin.velocity.z = -Math.abs(coin.velocity.z) * 0.25;
        }
        if (coin.position.z < lipZ + r * 0.3) {
          coin.position.z = lipZ + r * 0.3;
        }
        continue;
      }

      // Check if coin sits on top of the upper pusher deck vs. lower main shelf
      const onPusherDeck =
        coin.position.y >= pusherTopY - 0.03 && coin.position.z < pusher.zPosition - r * 0.2;

      if (onPusherDeck) {
        // Carry gently with pusher or nudge forward so newly dropped coins feed off the step
        if (pusher.velocityZ > 0) {
          coin.velocity.z += pusher.velocityZ * 0.35 * dt * 12;
        } else {
          // As pusher retracts, friction + back lip drags coin forward off the step onto main bed
          coin.velocity.z += 1.35 * dt;
        }
        coin.position.y = pusherTopY + halfH;
      } else if (coin.position.y > shelfY + halfH + 0.004) {
        // Coin is elevated (falling off pusher step or riding atop a stack)
        coin.velocity.y -= this.trajectory.gravity * 0.85 * dt;
        coin.position.y += coin.velocity.y * dt;
        if (coin.position.y <= shelfY + halfH) {
          coin.position.y = shelfY + halfH;
          coin.velocity.y = 0;
        }
      } else {
        coin.position.y = shelfY + halfH;
        coin.velocity.y = 0;
      }

      // Horizontal integration with realistic metal-on-shelf friction
      coin.position.x += coin.velocity.x * dt;
      coin.position.z += coin.velocity.z * dt;

      const frictionDecay = Math.pow(0.06, dt); // Strong realistic sliding friction on metal bed
      coin.velocity.x *= frictionDecay;
      coin.velocity.z *= frictionDecay;

      if (Math.abs(coin.velocity.x) < 0.004) coin.velocity.x = 0;
      if (Math.abs(coin.velocity.z) < 0.004) coin.velocity.z = 0;

      // Pusher front face contact (only for coins at lower shelf elevation)
      const frontEdgeZ = pusher.zPosition;
      const coinBackZ = coin.position.z - r;
      if (coin.position.y < pusherTopY - 0.02 && coinBackZ < frontEdgeZ) {
        // Physically push coin forward flush with pusher front face
        const penetration = frontEdgeZ - coinBackZ;
        coin.position.z += penetration;
        if (pusher.velocityZ > 0) {
          coin.velocity.z = Math.max(coin.velocity.z, pusher.velocityZ * 1.05);
          coin.physicsState = 'shelf_moving';
          if (simTime - this.lastPushSoundTime > 0.28 && penetration > 0.001) {
            this.lastPushSoundTime = simTime;
            this.eventCounter += 1;
            events.push({
              id: `ev-push-${this.eventCounter}`,
              time: simTime,
              type: 'pusher_push',
              coinId: coin.coinId,
              position: { ...coin.position },
              intensity: Math.min(1, pusher.velocityZ * 0.8),
            });
          }
        }
      }

      // Back retaining wall
      if (coin.position.z - r < this.machine.shelfBackZ) {
        coin.position.z = this.machine.shelfBackZ + r;
        coin.velocity.z = Math.max(0, coin.velocity.z);
      }

      // Side retaining walls
      const maxX = halfW - r - 0.02;
      if (coin.position.x < -maxX) {
        coin.position.x = -maxX;
        coin.velocity.x = Math.abs(coin.velocity.x) * 0.2;
      } else if (coin.position.x > maxX) {
        coin.position.x = maxX;
        coin.velocity.x = -Math.abs(coin.velocity.x) * 0.2;
      }
    }

    // 2. Multi-iteration coin-to-coin radial pushing, collective chain transfer & natural overlap stacking
    const solverIterations = 5;
    let frameClashCount = 0;
    let lastClashCoin: CoinState | null = null;

    for (let iter = 0; iter < solverIterations; iter++) {
      for (let i = 0; i < activeCoins.length; i++) {
        const a = activeCoins[i];
        if (a.physicsState === 'pit_falling') continue;

        for (let j = i + 1; j < activeCoins.length; j++) {
          const b = activeCoins[j];
          if (b.physicsState === 'pit_falling') continue;

          // Ignore vertical pairs that are fully stacked on separate layers
          const dy = Math.abs(a.position.y - b.position.y);
          const avgThick = (a.dimensions.thickness + b.dimensions.thickness) * 0.5;
          if (dy > avgThick * 0.88) continue;

          const dx = b.position.x - a.position.x;
          const dz = b.position.z - a.position.z;
          const minDist = (a.dimensions.radius + b.dimensions.radius) * 0.96;
          const distSq = dx * dx + dz * dz;

          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(Math.max(distSq, 1e-6));
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = minDist - dist;

            // Allow slight realistic overlapping when heavily compressed in back
            const weightA = a.dimensions.weight;
            const weightB = b.dimensions.weight;
            const totalW = weightA + weightB;
            const shareA = weightB / totalW;
            const shareB = weightA / totalW;

            // If a coin is pinned directly against the pusher face, push 100% forward into the neighbor!
            const aPinnedBack =
              a.position.y < pusherTopY - 0.02 &&
              a.position.z - a.dimensions.radius <= pusher.zPosition + 0.025;
            const bPinnedBack =
              b.position.y < pusherTopY - 0.02 &&
              b.position.z - b.dimensions.radius <= pusher.zPosition + 0.025;

            let moveA = shareA;
            let moveB = shareB;
            if (aPinnedBack && !bPinnedBack && nz > 0) {
              moveA = 0.05;
              moveB = 0.95;
            } else if (bPinnedBack && !aPinnedBack && nz < 0) {
              moveA = 0.95;
              moveB = 0.05;
            }

            // Positional separation (chain-reaction pushing!)
            const correction = overlap * 0.82;
            a.position.x -= nx * correction * moveA;
            a.position.z -= nz * correction * moveA;
            b.position.x += nx * correction * moveB;
            b.position.z += nz * correction * moveB;

            // Velocity impulse transfer along contact normal
            const rvx = b.velocity.x - a.velocity.x;
            const rvz = b.velocity.z - a.velocity.z;
            const vn = rvx * nx + rvz * nz;

            if (vn < 0) {
              const restitution = 0.14; // Heavy metallic clink without rubber bounce
              const imp = -(1 + restitution) * vn;
              a.velocity.x -= nx * imp * moveA;
              a.velocity.z -= nz * imp * moveA;
              b.velocity.x += nx * imp * moveB;
              b.velocity.z += nz * imp * moveB;

              if (Math.abs(vn) > 0.18) {
                a.physicsState = 'shelf_moving';
                b.physicsState = 'shelf_moving';
                frameClashCount += 1;
                lastClashCoin = b;
              }
            }

            // Re-enforce side walls & pusher face during iteration
            for (const c of [a, b]) {
              const maxX = halfW - c.dimensions.radius - 0.02;
              if (c.position.x < -maxX) c.position.x = -maxX;
              if (c.position.x > maxX) c.position.x = maxX;
              if (
                c.position.y < pusherTopY - 0.02 &&
                c.position.z - c.dimensions.radius < pusher.zPosition
              ) {
                c.position.z = pusher.zPosition + c.dimensions.radius;
              }
            }
          }
        }
      }
    }

    if (frameClashCount > 0 && lastClashCoin && simTime - this.lastClashTime > 0.09) {
      this.lastClashTime = simTime;
      this.eventCounter += 1;
      events.push({
        id: `ev-clash-${this.eventCounter}`,
        time: simTime,
        type: 'coin_clash',
        coinId: lastClashCoin.coinId,
        pointValue: lastClashCoin.pointValue,
        visualTier: lastClashCoin.visualTier,
        position: { ...lastClashCoin.position },
        intensity: Math.min(1, 0.25 + frameClashCount * 0.12),
        simultaneousCount: frameClashCount,
      });
    }

    // 3. Natural stacking tilt & Front Collection Lip overhang tipping physics
    for (const coin of activeCoins) {
      if (coin.physicsState === 'pit_falling') continue;

      const r = coin.dimensions.radius;
      const halfH = coin.dimensions.thickness * 0.5;

      // Support natural stacked coins resting on top of lower coins
      let maxSupportY = shelfY;
      let tiltX = 0;
      let tiltZ = 0;
      const isOnPusher =
        coin.position.y >= pusherTopY - 0.03 && coin.position.z < pusher.zPosition - r * 0.2;
      if (isOnPusher) {
        maxSupportY = pusherTopY;
      } else {
        for (const other of activeCoins) {
          if (other === coin || other.physicsState === 'pit_falling') continue;
          if (other.position.y < coin.position.y - halfH * 0.4) {
            const dx = coin.position.x - other.position.x;
            const dz = coin.position.z - other.position.z;
            const d = Math.hypot(dx, dz);
            const sumR = r + other.dimensions.radius;
            if (d < sumR * 0.85) {
              const topOther = other.position.y + other.dimensions.thickness * 0.5;
              if (topOther > maxSupportY) {
                maxSupportY = topOther;
                // Tilt realistically when half-resting on a neighbor's rim
                const overhangRatio = Math.min(1, d / (sumR * 0.85));
                if (d > 0.005) {
                  tiltX = (dz / d) * overhangRatio * 0.19;
                  tiltZ = -(dx / d) * overhangRatio * 0.19;
                }
              }
            }
          }
        }
      }

      if (coin.position.y <= maxSupportY + halfH + 0.005) {
        coin.position.y = maxSupportY + halfH;
        coin.stackLayer = Math.round((maxSupportY - shelfY) / Math.max(0.04, coin.dimensions.thickness));
      }

      // Check front collection lip overhang!
      const overhang = coin.position.z - lipZ;
      if (overhang > -r * 0.35 && overhang <= r * 0.08) {
        // Precariously overhanging the front lip: subtle dramatic forward tilt!
        const ratio = Math.max(0, (overhang + r * 0.35) / (r * 0.43));
        coin.rotation.x = tiltX + ratio * 0.32;
        coin.rotation.z = tiltZ;
        if (overhang > 0) {
          // Center of mass has crossed the lip edge -> gravity torque accelerates it over!
          coin.physicsState = 'tipping';
          coin.velocity.z += (1.15 + overhang * 8.5) * dt;
        }
      } else if (overhang > r * 0.08) {
        // Tipped completely past the front lip! Enter pit_falling state!
        coin.physicsState = 'pit_falling';
        coin.velocity.z = Math.max(0.55, coin.velocity.z + 0.42);
        coin.velocity.y = -0.35;
        coin.angularVelocity = {
          x: 4.5 + (coin.dimensions.weight * 1.4),
          y: 0.6,
          z: (coin.position.x >= 0 ? 1 : -1) * 1.5,
        };
        this.eventCounter += 1;
        events.push({
          id: `ev-tip-${this.eventCounter}`,
          time: simTime,
          type: 'lip_tip',
          coinId: coin.coinId,
          pointValue: coin.pointValue,
          visualTier: coin.visualTier,
          position: { ...coin.position },
          intensity: 0.68,
        });
      } else {
        // Resting or sliding flat on the playfield
        coin.rotation.x += (tiltX - coin.rotation.x) * Math.min(1, dt * 16);
        coin.rotation.z += (tiltZ - coin.rotation.z) * Math.min(1, dt * 16);
        const speed = Math.hypot(coin.velocity.x, coin.velocity.z);
        coin.physicsState = speed > 0.025 ? 'shelf_moving' : 'shelf_resting';
      }
    }

    return { events };
  }
}
