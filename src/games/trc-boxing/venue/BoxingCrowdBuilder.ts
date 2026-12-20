import * as THREE from "three";

export interface CrowdHandle {
  group: THREE.Group;
  update: (timeSec: number, excitement: number) => void;
  dispose: () => void;
}

/**
 * Generates an instanced bowl of boxing spectators (zero individual AnimationMixers)
 * keeping mobile draw calls to 2 total InstancedMeshes across Low/Medium/High tiers.
 */
export function buildInstancedBoxingCrowd(count: number): CrowdHandle {
  const group = new THREE.Group();
  group.name = "boxing_instanced_crowd";

  const bodyGeo = new THREE.CapsuleGeometry(0.19, 0.36, 4, 6);
  const headGeo = new THREE.SphereGeometry(0.125, 8, 6);

  const bodyMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  const headMat = new THREE.MeshLambertMaterial({ color: "#d6a382" });

  const bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, count);
  bodyMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodyMesh.frustumCulled = false;
  headMesh.frustumCulled = false;

  const palette = [
    new THREE.Color("#1e293b"),
    new THREE.Color("#334155"),
    new THREE.Color("#7f1d1d"),
    new THREE.Color("#1e3a8a"),
    new THREE.Color("#0f172a"),
    new THREE.Color("#713f12"),
    new THREE.Color("#3f3f46"),
  ];
  const skinPalette = [
    new THREE.Color("#6b402a"),
    new THREE.Color("#935e40"),
    new THREE.Color("#bd8763"),
    new THREE.Color("#dfb497"),
  ];

  const basePositions = new Float32Array(count * 3);
  const baseYaws = new Float32Array(count);
  const phases = new Float32Array(count);

  const dummy = new THREE.Object3D();
  const rings = [
    { dist: 5.2, y: 0.48 },
    { dist: 6.35, y: 1.05 },
    { dist: 7.55, y: 1.68 },
    { dist: 8.8, y: 2.38 },
    { dist: 10.1, y: 3.12 },
  ];

  let placed = 0;
  for (let tier = 0; tier < rings.length && placed < count; tier++) {
    const { dist, y } = rings[tier];
    const perRing = Math.ceil(count / rings.length);
    for (let k = 0; k < perRing && placed < count; k++) {
      const side = k % 4;
      const t = (((k / 4) / Math.max(1, perRing / 4)) - 0.5) * (dist * 1.85);
      // Leave an entrance aisle on negative Z/X corridor cleanly open
      if (side === 2 && Math.abs(t) < 1.35) {
        // Shift slightly outward around tunnel
        basePositions[placed * 3] = t > 0 ? 1.7 : -1.7;
        basePositions[placed * 3 + 1] = y;
        basePositions[placed * 3 + 2] = -dist;
      } else if (side === 0) {
        basePositions[placed * 3] = t;
        basePositions[placed * 3 + 1] = y;
        basePositions[placed * 3 + 2] = dist;
      } else if (side === 1) {
        basePositions[placed * 3] = dist;
        basePositions[placed * 3 + 1] = y;
        basePositions[placed * 3 + 2] = t;
      } else if (side === 2) {
        basePositions[placed * 3] = t;
        basePositions[placed * 3 + 1] = y;
        basePositions[placed * 3 + 2] = -dist;
      } else {
        basePositions[placed * 3] = -dist;
        basePositions[placed * 3 + 1] = y;
        basePositions[placed * 3 + 2] = t;
      }

      const px = basePositions[placed * 3];
      const pz = basePositions[placed * 3 + 2];
      baseYaws[placed] = Math.atan2(-px, -pz);
      phases[placed] = (placed * 1.37) % (Math.PI * 2);

      dummy.position.set(px, y, pz);
      dummy.rotation.set(0, baseYaws[placed], 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(px, y + 0.43, pz);
      dummy.updateMatrix();
      headMesh.setMatrixAt(placed, dummy.matrix);

      bodyMesh.setColorAt(placed, palette[placed % palette.length]);
      headMesh.setColorAt(placed, skinPalette[(placed * 3) % skinPalette.length]);
      placed++;
    }
  }

  bodyMesh.instanceMatrix.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  if (bodyMesh.instanceColor) bodyMesh.instanceColor.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;

  group.add(bodyMesh, headMesh);

  let lastUpdate = -1;
  return {
    group,
    update(timeSec: number, excitement: number) {
      // Throttle crowd idle bounce updates to ~15Hz on idle or faster on excitement
      const step = excitement > 0.45 ? 0.045 : 0.1;
      if (timeSec - lastUpdate < step) return;
      lastUpdate = timeSec;
      const amp = 0.025 + Math.min(1, excitement) * 0.12;
      const freq = 2.4 + excitement * 4.5;
      for (let i = 0; i < placed; i++) {
        const x = basePositions[i * 3];
        const y = basePositions[i * 3 + 1];
        const z = basePositions[i * 3 + 2];
        const bounce = Math.max(0, Math.sin(timeSec * freq + phases[i])) * amp;
        dummy.position.set(x, y + bounce, z);
        dummy.rotation.set(0, baseYaws[i], 0);
        dummy.updateMatrix();
        bodyMesh.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y + 0.43 + bounce, z);
        dummy.updateMatrix();
        headMesh.setMatrixAt(i, dummy.matrix);
      }
      bodyMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      bodyGeo.dispose();
      headGeo.dispose();
      bodyMat.dispose();
      headMat.dispose();
    },
  };
}
