import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

export type CrowdEventKind = "idle" | "heavy_hit" | "exchange" | "knockdown" | "victory";

export interface CrowdHandle {
  group: THREE.Group;
  spectatorCount: number;
  triggerEvent: (kind: CrowdEventKind, durationSec?: number) => void;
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

const LEGACY_SPECTATOR_ARCHETYPES = [
  "seated",
  "seated_lean",
  "standing",
  "arms_crossed",
  "hands_pockets",
  "waving",
] as const;

type SpectatorId = (typeof LEGACY_SPECTATOR_ARCHETYPES)[number];

function pickLegacyArchetype(row: number, slot: number): SpectatorId {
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
 * Deterministic 5-row layout helper retained for layout tests & alternate stage rigs.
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

        const archetype = pickLegacyArchetype(row, sequence);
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

interface ArchetypeGeos {
  name: string;
  shoulderW: number;
  torsoH: number;
  bodyGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  armLGeo: THREE.BufferGeometry;
  armRGeo: THREE.BufferGeometry;
}

interface SpectatorSlot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scaleX: number;
  scaleY: number;
  phase: number;
  /** 0 = seated clapper, 1 = seated watcher, 2 = standing waver, 3 = hype cheerer */
  behavior: number;
  standBias: number;
  sectionWaveDelay: number;
}

const ARCHETYPE_SPECS = [
  { name: "spec_athletic", shoulderW: 0.24, torsoH: 0.50 },
  { name: "spec_vip", shoulderW: 0.22, torsoH: 0.48 },
  { name: "spec_hype", shoulderW: 0.20, torsoH: 0.46 },
  { name: "spec_fan_b", shoulderW: 0.19, torsoH: 0.45 },
] as const;

const WARDROBE_PALETTE = [
  "#111827", "#1e293b", "#7f1d1d", "#1e3a8a", "#78350f", "#134e4a",
  "#3b0764", "#27272a", "#881337", "#172554", "#854d0e", "#064e3b",
  "#431407", "#334155", "#64748b", "#4a044e",
].map((c) => new THREE.Color(c));

const SKIN_PALETTE = [
  "#3d2216", "#593422", "#754830", "#946142", "#b38060", "#cfa389",
].map((c) => new THREE.Color(c));

const crowdLoader = new GLTFLoader();
let cachedCrowdGltf: Promise<GLTF> | null = null;

function loadCrowdGlb(): Promise<GLTF> {
  if (!cachedCrowdGltf) {
    cachedCrowdGltf = crowdLoader
      .loadAsync("/assets/boxing/venue/crowd_spectators.glb")
      .catch((err) => {
        cachedCrowdGltf = null;
        throw err;
      });
  }
  return cachedCrowdGltf;
}

function buildFallbackArchetypes(): ArchetypeGeos[] {
  const bodyGeo = new THREE.CapsuleGeometry(0.18, 0.34, 4, 8);
  bodyGeo.translate(0, 0.26, 0);
  const headGeo = new THREE.SphereGeometry(0.115, 8, 6);
  headGeo.translate(0, 0.14, 0);
  const armLGeo = new THREE.CapsuleGeometry(0.042, 0.24, 3, 6);
  armLGeo.translate(0, -0.14, 0.08);
  const armRGeo = armLGeo.clone();
  return [
    {
      name: "fallback",
      shoulderW: 0.21,
      torsoH: 0.48,
      bodyGeo,
      headGeo,
      armLGeo,
      armRGeo,
    },
  ];
}

function extractArchetypes(gltf: GLTF): ArchetypeGeos[] {
  const result: ArchetypeGeos[] = [];
  for (const spec of ARCHETYPE_SPECS) {
    const body = gltf.scene.getObjectByName(`${spec.name}_body`) as THREE.Mesh | undefined;
    const head = gltf.scene.getObjectByName(`${spec.name}_head`) as THREE.Mesh | undefined;
    const armL = gltf.scene.getObjectByName(`${spec.name}_arm_l`) as THREE.Mesh | undefined;
    const armR = gltf.scene.getObjectByName(`${spec.name}_arm_r`) as THREE.Mesh | undefined;
    if (body?.geometry && head?.geometry && armL?.geometry && armR?.geometry) {
      result.push({
        name: spec.name,
        shoulderW: spec.shoulderW,
        torsoH: spec.torsoH,
        bodyGeo: body.geometry.clone(),
        headGeo: head.geometry.clone(),
        armLGeo: armL.geometry.clone(),
        armRGeo: armR.geometry.clone(),
      });
    }
  }
  return result.length > 0 ? result : buildFallbackArchetypes();
}

/** Deterministic PRNG so crowd layout & wardrobe variety look rich and never jitter across reloads. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a GPU-instanced, multi-archetype, lively arena audience distributed across
 * ringside floor VIP, 7 mid-tier stadium rows, and upper mezzanine decks.
 *
 * Uses articulated torso/head/left-arm/right-arm InstancedMeshes (<= 16 draw calls total)
 * for organic clapping, cheering, waving, knockdown standing-ovations, and victory celebrations.
 */
export async function buildInstancedBoxingCrowd(
  count: number,
  cameraFlashCount = 24,
  groundY = 0,
): Promise<CrowdHandle> {
  const group = new THREE.Group();
  group.name = "boxing_instanced_crowd";

  let archetypes: ArchetypeGeos[];
  try {
    const gltf = await loadCrowdGlb();
    archetypes = extractArchetypes(gltf);
  } catch {
    archetypes = buildFallbackArchetypes();
  }

  const rand = mulberry32(20261226);

  // Stadium tiers matching Blender `trc_boxing_arena.blend` exact seat elevations!
  // Blender +Y = Three.js -Z (walkout ramp opening at |x| < 2.55 on Z < 0!)
  const tierDefs = [
    // Ringside VIP floor & 7 mid-tier stadium rows + 2 upper mezzanine rows
    { dist: 6.75, y: 0.42 + groundY, weight: 0.10 },
    { dist: 7.90, y: 0.85 + groundY, weight: 0.12 },
    { dist: 9.05, y: 1.38 + groundY, weight: 0.12 },
    { dist: 10.25, y: 1.98 + groundY, weight: 0.13 },
    { dist: 11.48, y: 2.64 + groundY, weight: 0.13 },
    { dist: 12.75, y: 3.36 + groundY, weight: 0.12 },
    { dist: 14.05, y: 4.12 + groundY, weight: 0.10 },
    // Upper balcony deck
    { dist: 16.95, y: 6.88 + groundY, weight: 0.09 },
    { dist: 18.45, y: 7.72 + groundY, weight: 0.09 },
  ];

  // Partition spectator slots across the loaded archetypes
  const buckets: SpectatorSlot[][] = archetypes.map(() => []);
  let totalPlaced = 0;

  for (let tIdx = 0; tIdx < tierDefs.length && totalPlaced < count; tIdx++) {
    const tier = tierDefs[tIdx];
    const rowTarget = Math.max(
      12,
      Math.min(count - totalPlaced, Math.round(count * tier.weight)),
    );
    const perSide = Math.max(3, Math.ceil(rowTarget / 4));

    for (let side = 0; side < 4 && totalPlaced < count; side++) {
      const spanHalf = tier.dist * 0.94;
      for (let k = 0; k < perSide && totalPlaced < count; k++) {
        const u = perSide <= 1 ? 0 : (k / (perSide - 1)) * 2 - 1;
        const along = u * spanHalf + (rand() - 0.5) * 0.28;
        const jitterR = (rand() - 0.5) * 0.22;
        let px = 0;
        let pz = 0;

        if (side === 0) {
          // South (+Z in Three.js)
          px = along;
          pz = tier.dist + jitterR;
        } else if (side === 1) {
          // East (+X)
          px = tier.dist + jitterR;
          pz = along;
        } else if (side === 2) {
          // North (-Z in Three.js) — preserve walkout carpet aisle |x| < 2.6 on lower/mid tiers!
          if (tIdx < 7 && Math.abs(along) < 2.65) {
            continue;
          }
          px = along;
          pz = -(tier.dist + jitterR);
        } else {
          // West (-X)
          px = -(tier.dist + jitterR);
          pz = along;
        }

        // Face ring center with natural slight head/body angle diversity
        const yaw = Math.atan2(-px, -pz) + (rand() - 0.5) * 0.18;
        const archIdx =
          tIdx === 0 && rand() < 0.55
            ? Math.min(1, archetypes.length - 1) // VIPs concentrated ringside
            : Math.floor(rand() * archetypes.length);

        const behaviorRoll = rand();
        const behavior =
          behaviorRoll < 0.34 ? 0 : behaviorRoll < 0.62 ? 1 : behaviorRoll < 0.84 ? 2 : 3;

        buckets[archIdx].push({
          x: px,
          y: tier.y,
          z: pz,
          yaw,
          scaleX: 0.88 + rand() * 0.26,
          scaleY: 0.90 + rand() * 0.22,
          phase: rand() * Math.PI * 2,
          behavior,
          standBias: behavior >= 2 ? 0.45 + rand() * 0.35 : rand() * 0.25,
          sectionWaveDelay: (Math.atan2(pz, px) + Math.PI) * 0.35 + tIdx * 0.08,
        });
        totalPlaced++;
      }
    }
  }

  // Shared lightweight Lambert materials calibrated for moody indoor arena lighting
  const outfitMat = new THREE.MeshLambertMaterial({ color: "#b0b8c6" });
  const skinMat = new THREE.MeshLambertMaterial({ color: "#c8bfb8" });
  const armMat = new THREE.MeshLambertMaterial({ color: "#aeb6c4" });

  interface BatchRef {
    arch: ArchetypeGeos;
    slots: SpectatorSlot[];
    bodyMesh: THREE.InstancedMesh;
    headMesh: THREE.InstancedMesh;
    armLMesh: THREE.InstancedMesh;
    armRMesh: THREE.InstancedMesh;
  }

  const batches: BatchRef[] = [];
  for (let a = 0; a < archetypes.length; a++) {
    const slots = buckets[a];
    if (slots.length === 0) continue;
    const arch = archetypes[a];
    const n = slots.length;

    const bodyMesh = new THREE.InstancedMesh(arch.bodyGeo, outfitMat, n);
    const headMesh = new THREE.InstancedMesh(arch.headGeo, skinMat, n);
    const armLMesh = new THREE.InstancedMesh(arch.armLGeo, armMat, n);
    const armRMesh = new THREE.InstancedMesh(arch.armRGeo, armMat, n);

    for (const im of [bodyMesh, headMesh, armLMesh, armRMesh]) {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
    }

    for (let i = 0; i < n; i++) {
      const outfitCol = WARDROBE_PALETTE[Math.floor(rand() * WARDROBE_PALETTE.length)];
      const skinCol = SKIN_PALETTE[Math.floor(rand() * SKIN_PALETTE.length)];
      // Slight subtle darkening/lightening per spectator for natural non-uniform fabric look
      const shade = 0.84 + rand() * 0.26;
      const bodyTint = outfitCol.clone().multiplyScalar(shade);
      const sleeveTint = rand() < 0.35 ? skinCol : bodyTint;

      bodyMesh.setColorAt(i, bodyTint);
      headMesh.setColorAt(i, skinCol);
      armLMesh.setColorAt(i, sleeveTint);
      armRMesh.setColorAt(i, sleeveTint);
    }

    for (const im of [bodyMesh, headMesh, armLMesh, armRMesh]) {
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }

    group.add(bodyMesh, headMesh, armLMesh, armRMesh);
    batches.push({ arch, slots, bodyMesh, headMesh, armLMesh, armRMesh });
  }

  // Optional Instanced Camera Flash Sprites twinkling in the stands on big moments!
  let flashMesh: THREE.InstancedMesh | null = null;
  let flashGeo: THREE.PlaneGeometry | null = null;
  let flashMat: THREE.MeshBasicMaterial | null = null;
  let flashTex: THREE.CanvasTexture | null = null;
  const flashPositions: { x: number; y: number; z: number; yaw: number; phase: number }[] = [];

  if (cameraFlashCount > 0) {
    const fc = document.createElement("canvas");
    fc.width = 64;
    fc.height = 64;
    const fctx = fc.getContext("2d");
    if (fctx) {
      const fg = fctx.createRadialGradient(32, 32, 1, 32, 32, 32);
      fg.addColorStop(0.0, "rgba(255,255,245,1.0)");
      fg.addColorStop(0.28, "rgba(255,248,215,0.75)");
      fg.addColorStop(0.65, "rgba(255,244,200,0.18)");
      fg.addColorStop(1.0, "rgba(255,244,200,0.0)");
      fctx.fillStyle = fg;
      fctx.fillRect(0, 0, 64, 64);
    }
    flashTex = new THREE.CanvasTexture(fc);
    flashGeo = new THREE.PlaneGeometry(0.42, 0.42);
    flashMat = new THREE.MeshBasicMaterial({
      color: "#fffbeb",
      map: flashTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, cameraFlashCount);
    flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    flashMesh.frustumCulled = false;

    for (let f = 0; f < cameraFlashCount; f++) {
      const ang = rand() * Math.PI * 2;
      const dist = 8.2 + rand() * 10.5;
      const fx = Math.cos(ang) * dist;
      const fz = Math.sin(ang) * dist;
      const fy = 1.6 + groundY + (dist - 8.2) * 0.55;
      flashPositions.push({
        x: fx,
        y: fy,
        z: fz,
        yaw: Math.atan2(-fx, -fz),
        phase: rand() * 100,
      });
    }
    group.add(flashMesh);
  }

  // Reusable scratch objects (zero per-frame GC allocation!)
  const dummy = new THREE.Object3D();
  const baseMat = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();

  let activeEvent: CrowdEventKind = "idle";
  let eventUntilSec = 0;
  let lastUpdateSec = -10;
  let currentTimeSec = 0;

  function updateCrowd(timeSec: number, excitement: number) {
    currentTimeSec = timeSec;
    if (activeEvent !== "idle" && timeSec > eventUntilSec) {
      activeEvent = "idle";
    }

    const isBigEvent =
      activeEvent === "knockdown" || activeEvent === "victory" || activeEvent === "heavy_hit";
    const step = isBigEvent ? 0.033 : excitement > 0.45 ? 0.048 : 0.085;
    if (timeSec - lastUpdateSec < step) return;
    lastUpdateSec = timeSec;

    const effExcitement = Math.min(
      1.0,
      excitement +
        (activeEvent === "victory"
          ? 0.85
          : activeEvent === "knockdown"
            ? 0.78
            : activeEvent === "heavy_hit"
              ? 0.52
              : activeEvent === "exchange"
                ? 0.35
                : 0),
    );

    for (const batch of batches) {
      const { arch, slots, bodyMesh, headMesh, armLMesh, armRMesh } = batch;
      const shW = arch.shoulderW;
      const tH = arch.torsoH;

      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const ph = s.phase;

        let standAmount = 0;
        if (activeEvent === "victory") {
          standAmount = 0.92;
        } else if (activeEvent === "knockdown") {
          standAmount = s.behavior >= 1 ? 0.88 : 0.45;
        } else if (activeEvent === "heavy_hit" || activeEvent === "exchange") {
          const wave = Math.sin(timeSec * 4.5 - s.sectionWaveDelay);
          standAmount = Math.max(0, Math.min(1, s.standBias + effExcitement * 0.55 + wave * 0.15));
        } else {
          standAmount = s.behavior === 3 ? 0.18 : 0;
        }

        const jumpFreq =
          activeEvent === "victory"
            ? 6.4
            : activeEvent === "knockdown"
              ? 5.2
              : 2.2 + effExcitement * 3.6;
        const jumpAmp =
          activeEvent === "victory"
            ? 0.13
            : activeEvent === "knockdown"
              ? 0.085
              : 0.014 + effExcitement * 0.055;
        const bounce = Math.max(0, Math.sin(timeSec * jumpFreq + ph)) * jumpAmp * (0.45 + standAmount * 0.75);

        const bodyY = s.y + standAmount * 0.24 + bounce;
        const torsoLeanX =
          activeEvent === "knockdown"
            ? 0.16
            : Math.sin(timeSec * 1.9 + ph) * 0.05 + effExcitement * 0.07;
        const torsoSwayZ = Math.sin(timeSec * (1.7 + effExcitement * 1.8) + ph * 1.3) * (0.04 + effExcitement * 0.06);

        pos.set(s.x, bodyY, s.z);
        euler.set(torsoLeanX, s.yaw, torsoSwayZ, "YXZ");
        quat.setFromEuler(euler);
        scl.set(s.scaleX, s.scaleY, s.scaleX);
        baseMat.compose(pos, quat, scl);
        bodyMesh.setMatrixAt(i, baseMat);

        const headNod = Math.sin(timeSec * (2.6 + effExcitement * 2.5) + ph) * 0.09;
        const headTurn = Math.sin(timeSec * 1.1 + ph * 2.1) * 0.14;
        pos.set(0, tH + 0.05, 0);
        euler.set(headNod, headTurn, 0, "YXZ");
        quat.setFromEuler(euler);
        scl.set(1, 1, 1);
        localMat.compose(pos, quat, scl);
        finalMat.multiplyMatrices(baseMat, localMat);
        headMesh.setMatrixAt(i, finalMat);

        let lPitch = -0.15;
        let lYaw = 0.08;
        let lRoll = 0.08;
        let rPitch = -0.15;
        let rYaw = -0.08;
        let rRoll = -0.08;

        if (activeEvent === "victory" || (activeEvent === "knockdown" && s.behavior >= 2)) {
          const pump = Math.sin(timeSec * 8.2 + ph) * 0.32;
          lPitch = -2.45 + pump;
          rPitch = -2.45 - pump * 0.8;
          lRoll = 0.34;
          rRoll = -0.34;
        } else if (activeEvent === "knockdown" || (activeEvent === "heavy_hit" && s.behavior === 3)) {
          const shake = Math.sin(timeSec * 9.5 + ph) * 0.22;
          lPitch = -2.05 + shake;
          rPitch = -2.15 - shake;
          lRoll = 0.22;
          rRoll = -0.22;
        } else if (s.behavior === 0 || (effExcitement > 0.42 && s.behavior === 1)) {
          const clap = Math.sin(timeSec * (7.2 + effExcitement * 3.0) + ph);
          lPitch = -0.92;
          rPitch = -0.92;
          lYaw = 0.35 + clap * 0.26;
          rYaw = -0.35 - clap * 0.26;
        } else if (s.behavior === 2) {
          const wave = Math.sin(timeSec * (5.2 + effExcitement * 2.5) + ph);
          rPitch = -2.35 + wave * 0.22;
          rRoll = -0.28 + wave * 0.28;
          lPitch = -0.35;
        } else if (s.behavior === 3) {
          const hype = Math.sin(timeSec * (5.8 + effExcitement * 3.2) + ph);
          lPitch = -1.65 + hype * 0.38;
          rPitch = -1.65 - hype * 0.38;
          lRoll = 0.22;
          rRoll = -0.22;
        } else {
          const idleSway = Math.sin(timeSec * 1.6 + ph) * 0.08;
          lPitch = -0.22 + idleSway;
          rPitch = -0.22 - idleSway;
        }

        pos.set(-shW, tH - 0.02, 0);
        euler.set(lPitch, lYaw, lRoll, "YXZ");
        quat.setFromEuler(euler);
        localMat.compose(pos, quat, scl);
        finalMat.multiplyMatrices(baseMat, localMat);
        armLMesh.setMatrixAt(i, finalMat);

        pos.set(shW, tH - 0.02, 0);
        euler.set(rPitch, rYaw, rRoll, "YXZ");
        quat.setFromEuler(euler);
        localMat.compose(pos, quat, scl);
        finalMat.multiplyMatrices(baseMat, localMat);
        armRMesh.setMatrixAt(i, finalMat);
      }

      bodyMesh.instanceMatrix.needsUpdate = true;
      headMesh.instanceMatrix.needsUpdate = true;
      armLMesh.instanceMatrix.needsUpdate = true;
      armRMesh.instanceMatrix.needsUpdate = true;
    }

    if (flashMesh) {
      const flashRate =
        activeEvent === "victory" || activeEvent === "knockdown"
          ? 0.22
          : effExcitement > 0.55
            ? 0.09
            : 0.025;
      for (let f = 0; f < flashPositions.length; f++) {
        const fp = flashPositions[f];
        const pulse = Math.sin(timeSec * 14.5 + fp.phase) * Math.sin(timeSec * 3.7 + fp.phase * 1.9);
        const visible = pulse > 1.0 - flashRate;
        const sc = visible ? 0.65 + (pulse - (1.0 - flashRate)) * 4.5 : 0.0001;
        dummy.position.set(fp.x, fp.y, fp.z);
        dummy.rotation.set(0, fp.yaw, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        flashMesh.setMatrixAt(f, dummy.matrix);
      }
      flashMesh.instanceMatrix.needsUpdate = true;
    }
  }

  updateCrowd(0, 0.25);

  return {
    group,
    spectatorCount: totalPlaced,
    triggerEvent(kind: CrowdEventKind, durationSec = 2.6) {
      activeEvent = kind;
      eventUntilSec = currentTimeSec + durationSec;
    },
    update: updateCrowd,
    dispose() {
      for (const b of batches) {
        b.arch.bodyGeo.dispose();
        b.arch.headGeo.dispose();
        b.arch.armLGeo.dispose();
        b.arch.armRGeo.dispose();
      }
      outfitMat.dispose();
      skinMat.dispose();
      armMat.dispose();
      flashGeo?.dispose();
      flashMat?.dispose();
      flashTex?.dispose();
    },
  };
}
