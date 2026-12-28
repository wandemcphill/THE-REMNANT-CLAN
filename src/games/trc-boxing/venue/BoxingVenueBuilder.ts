import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { QualityPreset } from "../engine/QualityManager";
import { resolveBoxingRingAsset } from "./BoxingRingCatalog";
import {
  buildInstancedBoxingCrowd,
  type CrowdEventKind,
  type CrowdHandle,
} from "./BoxingCrowdBuilder";
import { buildBoxingVenueAdSystem } from "./BoxingVenueAdSystem";

export type ArenaLightingPhase =
  | "intro"
  | "fighting"
  | "exchange"
  | "knockdown"
  | "round_break"
  | "celebration";

export interface ScoreboardUpdate {
  redName: string;
  blueName: string;
  redHealthPct: number;
  blueHealthPct: number;
  round: number;
  maxRounds: number;
  clockSec: number;
  statusText: string;
}

export interface BoxingVenueHandle {
  group: THREE.Group;
  ringSurfaceY: number;
  crowd: CrowdHandle;
  setLightingPhase: (phase: ArenaLightingPhase, pulse?: number) => void;
  triggerCrowdEvent: (kind: CrowdEventKind, durationSec?: number) => void;
  updateScoreboard: (data: ScoreboardUpdate) => void;
  update: (timeSec: number, excitement: number, isLiveExchange?: boolean) => void;
  dispose: () => void;
}

/**
 * Collapses dozens/hundreds of static Blender GLB sub-meshes sharing the same material
 * into single merged BufferGeometries — slashing WebGL draw calls by ~7x on mobile & desktop.
 */
function batchStaticGroupByMaterial(
  root: THREE.Object3D,
  options: {
    skipPredicate?: (obj: THREE.Object3D) => boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
  } = {},
): { group: THREE.Group; mergedGeos: THREE.BufferGeometry[] } {
  root.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const kept: THREE.Object3D[] = [];
  const toRemove: THREE.Object3D[] = [];

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (options.skipPredicate?.(obj)) {
      kept.push(obj);
      return;
    }
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (!mat) return;

    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(mesh.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== "position" && key !== "normal" && key !== "uv") {
        g.deleteAttribute(key);
      }
    }
    const list = buckets.get(mat) ?? [];
    list.push(g);
    buckets.set(mat, list);
    toRemove.push(obj);
  });

  const outGroup = new THREE.Group();
  const mergedGeos: THREE.BufferGeometry[] = [];
  for (const [mat, geos] of buckets.entries()) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    mergedGeos.push(merged);
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = Boolean(options.castShadow);
    m.receiveShadow = Boolean(options.receiveShadow);
    outGroup.add(m);
  }

  for (const k of kept) {
    outGroup.attach(k);
  }
  for (const r of toRemove) {
    r.removeFromParent();
  }

  return { group: outGroup, mergedGeos };
}
function createRingCanvasEmblemTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    // Rich woven light slate-ivory championship canvas (calibrated for ACES TV broadcast contrast)
    ctx.fillStyle = "#b8c4d6";
    ctx.fillRect(0, 0, size, size);

    // Subtle canvas weave & stitched panel seams
    ctx.fillStyle = "rgba(15, 23, 42, 0.032)";
    for (let i = 0; i < size; i += 6) {
      ctx.fillRect(i, 0, 1, size);
      ctx.fillRect(0, i, size, 1);
    }
    ctx.strokeStyle = "rgba(15, 23, 42, 0.075)";
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, size - 52, size - 52);

    // Outer championship border accent
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 10;
    ctx.strokeRect(64, 64, size - 128, size - 128);
    ctx.strokeStyle = "#ca8a04";
    ctx.lineWidth = 4;
    ctx.strokeRect(78, 78, size - 156, size - 156);

    // Center championship ring crest (original TRC branding)
    ctx.fillStyle = "rgba(15, 23, 42, 0.05)";
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 206, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 194, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 172, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 84px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TRC", size / 2, size / 2 - 26);

    ctx.font = "800 26px system-ui, sans-serif";
    ctx.fillStyle = "#b45309";
    ctx.fillText("BOXING CHAMPIONSHIP", size / 2, size / 2 + 34);

    ctx.font = "700 18px system-ui, sans-serif";
    ctx.fillStyle = "#334155";
    ctx.fillText("THE REMNANT CLAN ARENA", size / 2, size / 2 + 68);

    // Subtle red & blue corner floor wedges
    ctx.fillStyle = "rgba(185, 28, 28, 0.24)";
    ctx.fillRect(86, size - 236, 150, 150);
    ctx.fillStyle = "rgba(29, 78, 216, 0.24)";
    ctx.fillRect(size - 236, 86, 150, 150);

    // Corner markings text
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillStyle = "rgba(185, 28, 28, 0.72)";
    ctx.fillText("RED", 161, size - 160);
    ctx.fillStyle = "rgba(29, 78, 216, 0.72)";
    ctx.fillText("BLUE", size - 161, 161);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createApronBannerTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, c.width, 0);
    grad.addColorStop(0, "#090f1d");
    grad.addColorStop(0.5, "#111b33");
    grad.addColorStop(1, "#090f1d");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.fillStyle = "#eab308";
    ctx.fillRect(0, 0, c.width, 10);
    ctx.fillRect(0, c.height - 10, c.width, 10);

    ctx.fillStyle = "#facc15";
    ctx.font = "900 26px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("OFFICIAL CHAMPIONSHIP RING", c.width / 2, 46);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "900 54px system-ui, sans-serif";
    ctx.fillText("THE REMNANT CLAN  ·  TRC BOXING", c.width / 2, 118);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createVolumetricBeamAlphaMap(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    // V=1 at narrow top apex -> bright, fades smoothly to 0 at wide bottom base (V=0)
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.32, "rgba(255,255,255,0.42)");
    grad.addColorStop(0.75, "rgba(255,255,255,0.12)");
    grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export async function buildBoxingVenue(
  preset: QualityPreset,
  renderer: THREE.WebGLRenderer,
  ringId: import("../integration/TrcBoxingBridge").BoxingRingId = "trc_championship",
): Promise<BoxingVenueHandle> {
  const group = new THREE.Group();
  group.name = "trc_boxing_venue";

  const ktx2Loader = new KTX2Loader();
  ktx2Loader.setTranscoderPath("/assets/three/basis/");
  ktx2Loader.detectSupport(renderer);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.setKTX2Loader(ktx2Loader);

  let ringSurfaceY = 1.05;
  let spectatorGroundY = 0;

  const disposableTextures: THREE.Texture[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];

  const selectedRing = resolveBoxingRingAsset(ringId);

  // 1. Load Selected Competition Ring, Full Blender Indoor Arena Shell, Corner Crew & Lively Audience in parallel!
  const [ringGltf, arenaGltf, crewGltf, crowd] = await Promise.all([
    loader.loadAsync(selectedRing.url),
    loader.loadAsync("/assets/boxing/venue/boxing_arena_shell.glb"),
    loader.loadAsync("/assets/boxing/venue/corner_crew.glb").catch(() => null),
    buildInstancedBoxingCrowd(preset.crowdCount, preset.cameraFlashes, spectatorGroundY),
  ]);

  // Configure Ring shadows & calibrate deep broadcast corner/rope tones before material batching
  const ringScene = ringGltf.scene;
  const ringColorTune: Record<string, string> = {
    corner_red: "#8b1111",
    corner_blue: "#173a99",
    rope_red: "#b91c1c",
    rope_gold: "#c89614",
  };
  ringScene.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.material) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      const hex = ringColorTune[mat.name];
      if (hex && "color" in mat && (mat as THREE.MeshStandardMaterial).color) {
        (mat as THREE.MeshStandardMaterial).color.set(hex);
        (mat as THREE.MeshStandardMaterial).roughness = mat.name.startsWith("rope_") ? 0.52 : 0.62;
      }
    }
  });
  ringScene.updateMatrixWorld(true);
  const ringDeckNode = ringScene.getObjectByName(selectedRing.deckNodeName);
  if (ringDeckNode) {
    const ringBounds = new THREE.Box3().setFromObject(ringDeckNode);
    if (Number.isFinite(ringBounds.max.y)) {
      ringSurfaceY = ringBounds.max.y;
    }
  }
  const batchedRing = batchStaticGroupByMaterial(ringScene, {
    skipPredicate: (obj) =>
      obj.name === selectedRing.deckNodeName || obj.name.startsWith("corner_post_"),
    castShadow: false,
    receiveShadow: false,
  });
  disposableGeos.push(...batchedRing.mergedGeos);
  batchedRing.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if (obj.name === selectedRing.deckNodeName) mesh.receiveShadow = preset.shadows;
      if (obj.name.startsWith("corner_post_")) mesh.castShadow = preset.shadows;
    }
  });
  group.add(batchedRing.group);

  // Configure Full Indoor Arena Shell + batch static stadium sub-meshes (206 -> ~16 draw calls!)
  const beamAlphaTex = createVolumetricBeamAlphaMap();
  disposableTextures.push(beamAlphaTex);

  const beamMat = new THREE.MeshBasicMaterial({
    color: "#c8dcff",
    alphaMap: beamAlphaTex,
    transparent: true,
    opacity: preset.volumetricBeams ? 0.018 : 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposableMats.push(beamMat);

  const beamMeshes: THREE.Mesh[] = [];

  const arenaScene = arenaGltf.scene;
  const batchedArena = batchStaticGroupByMaterial(arenaScene, {
    skipPredicate: (obj) =>
      obj.name.startsWith("spotlight_cone_") ||
      obj.name === "arena_concourse_floor" ||
      obj.name === "ringside_carpet_mat",
    castShadow: false,
    receiveShadow: false,
  });
  disposableGeos.push(...batchedArena.mergedGeos);
  batchedArena.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (obj.name.startsWith("spotlight_cone_")) {
      const idxNum = Number(obj.name.replace("spotlight_cone_", "")) || 0;
      mesh.visible = preset.volumetricBeams && idxNum % 2 === 0;
      mesh.material = beamMat;
      mesh.renderOrder = 3;
      if (mesh.visible) beamMeshes.push(mesh);
    } else if (obj.name === "arena_concourse_floor" || obj.name === "ringside_carpet_mat") {
      mesh.receiveShadow = preset.shadows;
    }
  });
  group.add(batchedArena.group);

  // Corner coaches standing outside red & blue corners (deepened tracksuits for ACES contrast)
  if (crewGltf) {
    const coachColorTune: Record<string, string> = {
      coach_red: "#7f1d1d",
      coach_blue: "#1e3a8a",
    };
    crewGltf.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = false;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          const hex = coachColorTune[mat.name];
          if (hex && "color" in mat && (mat as THREE.MeshStandardMaterial).color) {
            (mat as THREE.MeshStandardMaterial).color.set(hex);
            (mat as THREE.MeshStandardMaterial).roughness = 0.78;
          }
        }
      }
    });
    group.add(crewGltf.scene);
  }

  // 2. Crisp TRC Championship Canvas Decal & Ring Apron Banners
  const centerTex = createRingCanvasEmblemTexture();
  disposableTextures.push(centerTex);
  const decalGeo = new THREE.PlaneGeometry(6.08, 6.08);
  const decalMat = new THREE.MeshStandardMaterial({
    map: centerTex,
    roughness: 0.86,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const decal = new THREE.Mesh(decalGeo, decalMat);
  decal.rotation.x = -Math.PI / 2;
  decal.position.y = ringSurfaceY + 0.005;
  decal.receiveShadow = preset.shadows;
  group.add(decal);
  disposableGeos.push(decalGeo);
  disposableMats.push(decalMat);

  const apronTex = createApronBannerTexture();
  disposableTextures.push(apronTex);
  const apronGeo = new THREE.PlaneGeometry(7.05, 0.68);
  const apronMat = new THREE.MeshBasicMaterial({ map: apronTex });
  disposableGeos.push(apronGeo);
  disposableMats.push(apronMat);
  for (const [px, pz, ry] of [
    [0, 3.66, 0],
    [0, -3.66, Math.PI],
    [3.66, 0, Math.PI / 2],
    [-3.66, 0, -Math.PI / 2],
  ] as const) {
    const b = new THREE.Mesh(apronGeo, apronMat);
    b.position.set(px, ringSurfaceY - 0.51, pz);
    b.rotation.y = ry;
    group.add(b);
  }

  // 3. Overhead 4-Panel Live Arena Jumbotron Scoreboard (mounted flush on Blender jumbotron housing!)
  const sbCanvas = document.createElement("canvas");
  sbCanvas.width = 512;
  sbCanvas.height = 192;
  const sbTex = new THREE.CanvasTexture(sbCanvas);
  sbTex.colorSpace = THREE.SRGBColorSpace;
  disposableTextures.push(sbTex);

  const sbGeo = new THREE.PlaneGeometry(3.32, 1.16);
  const sbMat = new THREE.MeshBasicMaterial({ map: sbTex });
  disposableGeos.push(sbGeo);
  disposableMats.push(sbMat);

  for (const [x, z, ry] of [
    [0, 1.79, 0],
    [0, -1.79, Math.PI],
    [1.79, 0, Math.PI / 2],
    [-1.79, 0, -Math.PI / 2],
  ] as const) {
    const scr = new THREE.Mesh(sbGeo, sbMat);
    scr.position.set(x, 6.20, z);
    scr.rotation.y = ry;
    group.add(scr);
  }

  function updateScoreboard(data: ScoreboardUpdate): void {
    const ctx = sbCanvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#070b14";
    ctx.fillRect(0, 0, sbCanvas.width, sbCanvas.height);
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, sbCanvas.width - 8, sbCanvas.height - 8);

    const mins = Math.floor(data.clockSec / 60);
    const secs = String(Math.max(0, Math.floor(data.clockSec % 60))).padStart(2, "0");

    ctx.fillStyle = "#facc15";
    ctx.font = "900 22px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`ROUND ${data.round}/${data.maxRounds}  ·  ${mins}:${secs}`, 256, 34);

    ctx.fillStyle = "#ef4444";
    ctx.textAlign = "left";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillText(data.redName.slice(0, 14).toUpperCase(), 22, 82);

    ctx.fillStyle = "#3b82f6";
    ctx.textAlign = "right";
    ctx.fillText(data.blueName.slice(0, 14).toUpperCase(), 490, 82);

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(22, 98, 200, 16);
    ctx.fillRect(290, 98, 200, 16);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(22, 98, 2 * Math.max(0, Math.min(100, data.redHealthPct)), 16);
    ctx.fillStyle = "#3b82f6";
    const blueW = 2 * Math.max(0, Math.min(100, data.blueHealthPct));
    ctx.fillRect(490 - blueW, 98, blueW, 16);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "700 18px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(data.statusText.slice(0, 34), 256, 156);
    sbTex.needsUpdate = true;
  }

  // 4. Dramatic Televised Broadcast Event Lighting (moody stadium bowl + crisp ring spotlight)
  const hemi = new THREE.HemisphereLight("#9bb8e8", "#161114", preset.tier === "low" ? 0.72 : 0.48);
  group.add(hemi);

  const keyLight = new THREE.DirectionalLight("#fff8eb", preset.tier === "low" ? 1.45 : 1.62);
  keyLight.position.set(1.8, 8.2, 3.0);
  if (preset.shadows && preset.shadowMapSize > 0) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.bias = -0.001;
  }
  group.add(keyLight);

  const rimWarm = new THREE.DirectionalLight("#f59e0b", 0.65);
  rimWarm.position.set(-5.2, 4.8, -3.6);
  group.add(rimWarm);

  let rimCool: THREE.DirectionalLight | null = null;
  if (preset.maxLights >= 4) {
    rimCool = new THREE.DirectionalLight("#60a5fa", 0.58);
    rimCool.position.set(5.2, 4.4, 3.8);
    group.add(rimCool);
  }

  let stadiumFill: THREE.PointLight | null = null;
  if (preset.maxLights >= 5) {
    stadiumFill = new THREE.PointLight("#fbbf24", 5.5, 22, 1.6);
    stadiumFill.position.set(0, 4.8, -9.5);
    group.add(stadiumFill);
  }

  // 5. Add Lively Instanced Crowd + Venue Ad System
  group.add(crowd.group);
  const adSystem = buildBoxingVenueAdSystem();
  group.add(adSystem.group);
  adSystem.loadApprovedCampaigns().catch(() => {});

  // Dynamic lighting state interpolation targets
  let lightPhase: ArenaLightingPhase = "intro";
  let impactPulse = 0;

  const targetBeamColor = new THREE.Color("#e8f0ff");
  const curBeamColor = new THREE.Color("#e8f0ff");

  return {
    group,
    ringSurfaceY,
    crowd,
    setLightingPhase(phase: ArenaLightingPhase, pulse = 0) {
      lightPhase = phase;
      if (pulse > impactPulse) impactPulse = Math.min(1, pulse);
    },
    triggerCrowdEvent(kind: CrowdEventKind, durationSec = 2.6) {
      crowd.triggerEvent(kind, durationSec);
    },
    updateScoreboard,
    update(timeSec, excitement, isLiveExchange = false) {
      crowd.update(timeSec, excitement);
      adSystem.update(timeSec, isLiveExchange);

      impactPulse = Math.max(0, impactPulse - 0.045);

      let targetHemi = preset.tier === "low" ? 0.72 : 0.48;
      let targetKey = preset.tier === "low" ? 1.45 : 1.62;
      let targetWarm = 0.65;
      let targetBeamOpacity = preset.volumetricBeams ? 0.018 : 0.0;

      if (lightPhase === "intro") {
        targetHemi = 0.36;
        targetKey = 1.45;
        targetWarm = 0.95;
        targetBeamOpacity = preset.volumetricBeams ? 0.028 : 0.0;
        targetBeamColor.set("#fde68a");
      } else if (lightPhase === "knockdown") {
        targetHemi = 0.28;
        targetKey = 1.95;
        targetWarm = 0.95;
        targetBeamOpacity = preset.volumetricBeams ? 0.032 : 0.0;
        targetBeamColor.set("#fca5a5");
      } else if (lightPhase === "celebration") {
        targetHemi = 0.56;
        targetKey = 1.75 + Math.sin(timeSec * 5.0) * 0.16;
        targetWarm = 1.1;
        targetBeamOpacity = preset.volumetricBeams ? 0.030 : 0.0;
        targetBeamColor.set("#fde047");
      } else if (lightPhase === "round_break") {
        targetHemi = 0.42;
        targetKey = 1.35;
        targetWarm = 0.55;
        targetBeamOpacity = preset.volumetricBeams ? 0.015 : 0.0;
        targetBeamColor.set("#94a3b8");
      } else {
        // Live fighting + dynamic exchange pulse
        targetKey += impactPulse * 0.35;
        targetWarm += impactPulse * 0.32;
        targetBeamOpacity = preset.volumetricBeams ? 0.016 + impactPulse * 0.014 : 0.0;
        targetBeamColor.set(impactPulse > 0.35 ? "#fef3c7" : "#c8dcff");
      }

      hemi.intensity += (targetHemi - hemi.intensity) * 0.12;
      keyLight.intensity += (targetKey - keyLight.intensity) * 0.15;
      rimWarm.intensity += (targetWarm - rimWarm.intensity) * 0.14;
      if (rimCool) {
        const targetCool = lightPhase === "knockdown" ? 0.35 : 0.58 + impactPulse * 0.22;
        rimCool.intensity += (targetCool - rimCool.intensity) * 0.14;
      }
      if (stadiumFill) {
        stadiumFill.intensity =
          lightPhase === "intro"
            ? 8.5 + Math.sin(timeSec * 2.4) * 2.0
            : lightPhase === "celebration"
              ? 10.0 + Math.sin(timeSec * 6.5) * 3.0
              : 4.5 + excitement * 2.5;
      }

      if (preset.volumetricBeams) {
        curBeamColor.lerp(targetBeamColor, 0.1);
        beamMat.color.copy(curBeamColor);
        beamMat.opacity += (targetBeamOpacity - beamMat.opacity) * 0.14;
        // Subtle theatrical sweep during intro & victory
        if (lightPhase === "intro" || lightPhase === "celebration") {
          for (let i = 0; i < beamMeshes.length; i++) {
            beamMeshes[i].rotation.z = Math.sin(timeSec * 0.85 + i * 0.9) * 0.07;
          }
        }
      }
    },
    dispose() {
      crowd.dispose();
      adSystem.dispose();
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTextures) t.dispose();
      ktx2Loader.dispose();
    },
  };
}
