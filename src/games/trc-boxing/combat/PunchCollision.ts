export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface PunchContactResult {
  hit: boolean;
  distance: number;
  contactPoint: Vector3Like;
}

/**
 * Strike animation timing is only a prediction. When the animated glove actually
 * overlaps its target after the initial wind-up, resolve on that simulation tick
 * instead of waiting until the fist has passed through and moved away.
 */
export function canResolveStrikeOnAnimatedContact(
  contactHit: boolean,
  elapsedSinceStartSec: number,
  minimumWindupSec = 0.18,
): boolean {
  return (
    contactHit &&
    Number.isFinite(elapsedSinceStartSec) &&
    elapsedSinceStartSec >= Math.max(0, minimumWindupSec)
  );
}

/**
 * Resolves glove-centre contact against one anatomy target sphere.
 * The sphere is intentionally a little forgiving to account for touch controls
 * and animation retargeting, but it is still a physical target check rather than
 * the old fighter-root-distance-only hit rule.
 */
export function resolveGloveContact(
  gloveCenters: readonly Vector3Like[],
  targetCenter: Vector3Like,
  targetRadius: number,
  gloveRadius = 0.13,
): PunchContactResult {
  let closestDistance = Number.POSITIVE_INFINITY;
  let closestPoint: Vector3Like = { x: 0, y: 0, z: 0 };

  for (const glove of gloveCenters) {
    const dx = glove.x - targetCenter.x;
    const dy = glove.y - targetCenter.y;
    const dz = glove.z - targetCenter.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestPoint = { x: glove.x, y: glove.y, z: glove.z };
    }
  }

  return {
    hit: closestDistance <= Math.max(0, targetRadius) + Math.max(0, gloveRadius),
    distance: closestDistance,
    contactPoint: closestPoint,
  };
}


/**
 * Falls back to the closest sampled in-flight glove position when the final
 * simulation tick has already moved the glove past the target. A sampled
 * position is accepted only if it independently overlaps the same target
 * sphere; this does not enlarge the collision radius.
 */
export function resolveContactWithBestSample(
  current: PunchContactResult,
  bestGloveCenter: Vector3Like | null,
  bestTargetCenter: Vector3Like | null,
  targetRadius: number,
  gloveRadius: number,
): PunchContactResult {
  if (current.hit || !bestGloveCenter || !bestTargetCenter) return current;
  const sampled = resolveGloveContact(
    [bestGloveCenter],
    bestTargetCenter,
    targetRadius,
    gloveRadius,
  );
  return sampled.hit ? sampled : current;
}
