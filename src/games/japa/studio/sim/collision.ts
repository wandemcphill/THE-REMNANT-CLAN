import { AABB2D } from '../contracts/types';

export interface CircleResolveResult {
  x: number;
  z: number;
  collided: boolean;
  hitIds: string[];
}

export function clampToBounds(
  x: number,
  z: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  radius: number,
): { x: number; z: number; clamped: boolean } {
  let clamped = false;
  let nx = x;
  let nz = z;
  if (nx < bounds.minX + radius) {
    nx = bounds.minX + radius;
    clamped = true;
  } else if (nx > bounds.maxX - radius) {
    nx = bounds.maxX - radius;
    clamped = true;
  }
  if (nz < bounds.minZ + radius) {
    nz = bounds.minZ + radius;
    clamped = true;
  } else if (nz > bounds.maxZ - radius) {
    nz = bounds.maxZ - radius;
    clamped = true;
  }
  return { x: nx, z: nz, clamped };
}

export function resolveCircleVsAABBs(
  x: number,
  z: number,
  radius: number,
  colliders: readonly AABB2D[],
  ignoreId?: string,
): CircleResolveResult {
  let rx = x;
  let rz = z;
  let collided = false;
  const hitIds: string[] = [];

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (ignoreId && box.id === ignoreId) continue;

      const closestX = Math.max(box.minX, Math.min(rx, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(rz, box.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        if (hitIds.indexOf(box.id) === -1) hitIds.push(box.id);

        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          rx += (dx / dist) * overlap;
          rz += (dz / dist) * overlap;
        } else {
          // Center inside AABB — push along shallowest axis
          const penLeft = Math.abs(rx - box.minX);
          const penRight = Math.abs(box.maxX - rx);
          const penTop = Math.abs(rz - box.minZ);
          const penBottom = Math.abs(box.maxZ - rz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) rx = box.minX - radius;
          else if (minPen === penRight) rx = box.maxX + radius;
          else if (minPen === penTop) rz = box.minZ - radius;
          else rz = box.maxZ + radius;
        }
      }
    }
  }

  return { x: rx, z: rz, collided, hitIds };
}

export function makeBuildingAABB(
  id: string,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  height = 10,
): AABB2D {
  return {
    id,
    minX: cx - width * 0.5,
    maxX: cx + width * 0.5,
    minZ: cz - depth * 0.5,
    maxZ: cz + depth * 0.5,
    height,
  };
}
