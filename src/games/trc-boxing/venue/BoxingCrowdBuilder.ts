import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface CrowdHandle {
  group: THREE.Group;
  update: (timeSec: number, excitement: number) => void;
  dispose: () => void;
}

export interface CrowdPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  phase: number;
  archetype: string;
  seated: boolean;
}

const SPECTATOR_ASSETS = [
  { id: "seated", url: "/assets/boxing/spectators/seated.glb" },
  { id: "seated_lean", url: "/assets/boxing/spectators/seated-leaning-back.glb" },
  { id: "standing", url: "/assets/boxing/spectators/standing-idle.glb" },
  { id: "arms_crossed", url: "/assets/boxing/spectators/standing-arms-crossed.glb" },
  { id: "hands_pockets", url: "/assets/boxing/spectators/standing-hands-in-pockets.glb" },
  { id: "waving", url: "/assets/boxing/spectators/waving.glb" },
] as const;

type SpectatorId = (typeof SPECTATOR_ASSETS)[number]["id"];

const loader = new GLTFLoader();
const modelCache = new Map<string, Promise<GLTF>>();

function loadSpectator(url: string): Promise<GLTF> {
  let pending = modelCache.get(url);
  if (!pending) {
    pending = loader.loadAsync(url).catch((error) => {
      modelCache.delete(url);
      throw error;
    });
    modelCache.set(url, pending);
  }
  return pending;
}

function pickArchetype(row: number, slot: number): SpectatorId {
  const seated: SpectatorId[] = ["seated", "seated", "seated_lean", "seated", "waving"];
  const standing: SpectatorId[] = [
    "standing",
    "arms_crossed",
    "hands_pockets",
    "standing",
    "waving",
    "standing",
  ];
  return row === 0 ? seated[slot % seated.length] : standing[(slot + row * 3) % standing.length];
}

/**
 * Places real CC0 spectator models around all four sides of the ring.
 * Each pose is rendered through InstancedMesh: no per-person animation mixers,
 * and only a small number of draw calls regardless of audience size.
 */
export function buildCrowdLayout(count: number, groundY = 0): CrowdPlacement[] {
  const target = Math.max(0, Math.min(420, Math.floor(count)));
  if (target === 0) return [];

  const rows = 5;
  const perRow = Math.ceil(target / rows);
  const perSide = Math.ceil(perRow / 4);
  const layout: CrowdPlacement[] = [];
  let sequence = 0;

  for (let row = 0; row < rows && layout.length < target; row++) {
    const distance = 5.15 + row * 1.25;
    const rowHeight = 0.35 + row * 0.62;
    const halfSpan = 8.9 - row * 0.12;

    for (let side = 0; side < 4 && layout.length < target; side++) {
      for (let slot = 0; slot < perSide && layout.length < target; slot++) {
        const t = (slot - (perSide - 1) / 2) * ((halfSpan * 2) / Math.max(1, perSide));
        let x = t;
        let z = -distance;
        let yaw = 0;

        if (side === 1) {
          x = distance;
          z = t;
          yaw = -Math.PI / 2;
        } else if (side === 2) {
          x = t;
          z = distance;
          yaw = Math.PI;
        } else if (side === 3) {
          x = -distance;
          z = t;
          yaw = Math.PI / 2;
        }

        const archetype = pickArchetype(row, sequence);
        layout.push({
          x: x + Math.sin(sequence * 1.73) * 0.08,
          y: groundY + rowHeight,
          z: z + Math.cos(sequence * 1.31) * 0.07,
          yaw: yaw + Math.sin(sequence * 2.1) * 0.035,
          scale: 0.78 + ((sequence * 7) % 5) * 0.045,
          phase: (sequence * 1.61803398875) % (Math.PI * 2),
          archetype,
          seated: archetype === "seated" || archetype === "seated_lean",
        });
        sequence++;
      }
    }
  }
  return layout;
}

interface CrowdInstanceBatch {
  mesh: THREE.InstancedMesh;
  placements: CrowdPlacement[];
}

function softenMaterial(material: THREE.Material): THREE.Material {
  const copy = material.clone();
  copy.fog = true;
  const standard = copy as THREE.MeshStandardMaterial;
  if (standard.color) {
    standard.color.multiplyScalar(0.82);
    standard.roughness = 0.96;
  }
  return copy;
}

export async function buildInstancedBoxingCrowd(
  count: number,
  groundY = 0,
): Promise<CrowdHandle> {
  const group = new THREE.Group();
  group.name = "boxing_cc0_instanced_spectators";

  const placements = buildCrowdLayout(count, groundY);
  const byArchetype = new Map<SpectatorId, CrowdPlacement[]>();
  for (const placement of placements) {
    const id = placement.archetype as SpectatorId;
    const list = byArchetype.get(id) ?? [];
    list.push(placement);
    byArchetype.set(id, list);
  }

  const assets = await Promise.all(
    SPECTATOR_ASSETS
      .filter((asset) => byArchetype.has(asset.id))
      .map(async (asset) => ({ id: asset.id, gltf: await loadSpectator(asset.url) })),
  );

  const batches: CrowdInstanceBatch[] = [];
  const ownedGeometries = new Set<THREE.BufferGeometry>();
  const ownedMaterials = new Set<THREE.Material>();
  const dummy = new THREE.Object3D();

  for (const { id, gltf } of assets) {
    const audience = byArchetype.get(id);
    if (!audience?.length) continue;

    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((object) => {
      const source = object as THREE.Mesh;
      if (!source.isMesh || (source as THREE.SkinnedMesh).isSkinnedMesh) return;

      const geometry = source.geometry.clone();
      geometry.applyMatrix4(source.matrixWorld);
      geometry.computeBoundingSphere();
      ownedGeometries.add(geometry);

      const sourceMaterials = Array.isArray(source.material) ? source.material : [source.material];
      const materials = sourceMaterials.map((material) => {
        const softened = softenMaterial(material);
        ownedMaterials.add(softened);
        return softened;
      });
      const instance = new THREE.InstancedMesh(
        geometry,
        Array.isArray(source.material) ? materials : materials[0],
        audience.length,
      );
      instance.name = `spectators_${id}_${source.name || "mesh"}`;
      instance.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instance.frustumCulled = false;
      instance.castShadow = false;
      instance.receiveShadow = false;

      audience.forEach((placement, index) => {
        dummy.position.set(placement.x, placement.y, placement.z);
        dummy.rotation.set(0, placement.yaw, 0);
        dummy.scale.setScalar(placement.scale);
        dummy.updateMatrix();
        instance.setMatrixAt(index, dummy.matrix);
      });
      instance.instanceMatrix.needsUpdate = true;
      group.add(instance);
      batches.push({ mesh: instance, placements: audience });
    });
  }

  // Continuous low benches under the first seated row. The geometry is shared
  // across all four sides; the figures remain the visual focus.
  const benchGeometry = new THREE.BoxGeometry(17.6, 0.16, 0.42);
  const benchMaterial = new THREE.MeshStandardMaterial({
    color: "#182333",
    roughness: 0.88,
    metalness: 0.08,
  });
  ownedGeometries.add(benchGeometry);
  ownedMaterials.add(benchMaterial);
  const benchY = groundY + 0.35 - 0.14;
  for (const [x, z, yaw] of [
    [0, -5.15, 0],
    [5.15, 0, Math.PI / 2],
    [0, 5.15, 0],
    [-5.15, 0, Math.PI / 2],
  ] as const) {
    const bench = new THREE.Mesh(benchGeometry, benchMaterial);
    bench.position.set(x, benchY, z);
    bench.rotation.y = yaw;
    bench.castShadow = false;
    bench.receiveShadow = true;
    group.add(bench);
  }

  let lastUpdate = -1;
  return {
    group,
    update(timeSec, excitement) {
      const interval = excitement > 0.45 ? 0.055 : 0.12;
      if (timeSec - lastUpdate < interval) return;
      lastUpdate = timeSec;
      const intensity = Math.min(1, Math.max(0, excitement));
      for (const batch of batches) {
        batch.placements.forEach((placement, index) => {
          const amount = placement.seated ? 0.008 : 0.018 + intensity * 0.035;
          const bob = Math.max(0, Math.sin(timeSec * (2.1 + intensity * 2.8) + placement.phase)) * amount;
          dummy.position.set(placement.x, placement.y + bob, placement.z);
          dummy.rotation.set(0, placement.yaw, 0);
          dummy.scale.setScalar(placement.scale);
          dummy.updateMatrix();
          batch.mesh.setMatrixAt(index, dummy.matrix);
        });
        batch.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const geometry of ownedGeometries) geometry.dispose();
      for (const material of ownedMaterials) material.dispose();
    },
  };
}
