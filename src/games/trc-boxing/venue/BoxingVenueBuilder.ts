import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { QualityPreset } from "../engine/QualityManager";
import { resolveBoxingRingAsset } from "./BoxingRingCatalog";
import { buildInstancedBoxingCrowd, type CrowdHandle } from "./BoxingCrowdBuilder";
import { buildBoxingVenueAdSystem } from "./BoxingVenueAdSystem";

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
  updateScoreboard: (data: ScoreboardUpdate) => void;
  update: (timeSec: number, excitement: number, isLiveExchange?: boolean) => void;
  dispose: () => void;
}

function createRingCanvasEmblemTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#dce6f2";
    ctx.fillRect(0, 0, size, size);

    // Subtle canvas grain
    ctx.fillStyle = "rgba(15, 23, 42, 0.035)";
    for (let i = 0; i < size; i += 8) {
      ctx.fillRect(i, 0, 1, size);
      ctx.fillRect(0, i, size, 1);
    }

    // Center championship ring crest (neutral TRC branding, zero unlicensed trademarks)
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 185, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#ca8a04";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 165, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = "900 72px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("TRC", size / 2, size / 2 - 22);
    ctx.font = "700 26px system-ui, sans-serif";
    ctx.fillStyle = "#b45309";
    ctx.fillText("BOXING CHAMPIONSHIP", size / 2, size / 2 + 34);

    // Corner floor markers (Red & Blue corners)
    ctx.fillStyle = "rgba(185, 28, 28, 0.2)";
    ctx.fillRect(60, size - 220, 160, 160);
    ctx.fillStyle = "rgba(29, 78, 216, 0.2)";
    ctx.fillRect(size - 220, 60, 160, 160);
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
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#d97706";
    ctx.fillRect(0, 0, c.width, 10);
    ctx.fillRect(0, c.height - 10, c.width, 10);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "900 54px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("THE REMNANT CLAN  ·  TRC ARENA", c.width / 2, c.height / 2 + 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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

  // 1. Arena concrete floor + tiered dark riser bowl surrounding ring
  const floorGeo = new THREE.CircleGeometry(28, 36);
  const floorMat = new THREE.MeshStandardMaterial({
    color: "#090d16",
    roughness: 0.9,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = preset.shadows;
  group.add(floor);
  disposableGeos.push(floorGeo);
  disposableMats.push(floorMat);

  // Audience riser steps
  const riserMat = new THREE.MeshStandardMaterial({
    color: "#111827",
    roughness: 0.85,
  });
  disposableMats.push(riserMat);
  const riserMeshes: THREE.Mesh[] = [];
  for (let tier = 0; tier < 5; tier++) {
    const inner = 4.6 + tier * 1.25;
    const h = 0.35 + tier * 0.62;
    const rGeo = new THREE.BoxGeometry(inner * 2 + 1.8, h, 0.9);
    disposableGeos.push(rGeo);
    for (const s of [
      [0, h / 2, inner + 0.5, 0],
      [0, h / 2, -inner - 0.5, 0],
      [inner + 0.5, h / 2, 0, Math.PI / 2],
      [-inner - 0.5, h / 2, 0, Math.PI / 2],
    ] as const) {
      const m = new THREE.Mesh(rGeo, riserMat);
      m.name = "boxing_audience_riser";
      m.position.set(s[0], s[1], s[2]);
      m.rotation.y = s[3];
      riserMeshes.push(m);
      group.add(m);
    }
  }

  // 2. Load the uploaded Fight Night stage and Tevy CC0 ring.
  // The stage supplies the entrance ramp, platform, lights, camera crane,
  // card stand, podium and medical props. Its duplicate ring/crowd blocks
  // are hidden so the dedicated ring and real spectator models are used.
  const selectedRing = resolveBoxingRingAsset(ringId);
  const [stageGltf, ringGltf] = await Promise.all([
    loader.loadAsync("/assets/boxing/venue/fight-night-stage.glb"),
    loader.loadAsync(selectedRing.url),
  ]);

  const stageScene = stageGltf.scene;
  const hiddenStagePrefixes = [
    "001-boxing-ring",
    "003-apron-skirt",
    "004-apron-skirt",
    "005-corner-stool",
    "006-corner-stool",
    "007-crowd-block",
    "008-crowd-block",
    "009-arena-stand-block",
    "012-scoreboard",
    "013-commentary-desk",
  ];
  stageScene.traverse((object) => {
    if (hiddenStagePrefixes.some((prefix) => object.name.startsWith(prefix))) {
      object.visible = false;
    }
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = preset.shadows;
      mesh.receiveShadow = preset.shadows;
    }
  });
  stageScene.updateMatrixWorld(true);
  group.add(stageScene);

  const stageBase = stageScene.getObjectByName("000-platform-stage");
  if (stageBase) {
    const stageBounds = new THREE.Box3().setFromObject(stageBase);
    if (Number.isFinite(stageBounds.max.y)) spectatorGroundY = stageBounds.max.y;
  }
  for (const riser of riserMeshes) riser.position.y += spectatorGroundY;

  const ringScene = ringGltf.scene;
  ringScene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = preset.shadows;
      mesh.receiveShadow = preset.shadows;
    }
  });
  ringScene.updateMatrixWorld(true);
  group.add(ringScene);

  const ringDeck = ringScene.getObjectByName(selectedRing.deckNodeName);
  const ringBounds = new THREE.Box3().setFromObject(ringDeck ?? ringScene);
  if (ringDeck && Number.isFinite(ringBounds.max.y)) {
    ringSurfaceY = ringBounds.max.y;
  } else {
    // A missing deck anchor should not lift fighters onto the lighting gantry.
    ringSurfaceY = 1.05;
  }

  // Apply crisp TRC neutral branding decal atop canvas & apron skirts
  const centerTex = createRingCanvasEmblemTexture();
  disposableTextures.push(centerTex);
  const decalGeo = new THREE.PlaneGeometry(6.05, 6.05);
  const decalMat = new THREE.MeshStandardMaterial({
    map: centerTex,
    roughness: 0.88,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const decal = new THREE.Mesh(decalGeo, decalMat);
  decal.rotation.x = -Math.PI / 2;
  decal.position.y = ringSurfaceY + 0.004;
  decal.receiveShadow = preset.shadows;
  group.add(decal);
  disposableGeos.push(decalGeo);
  disposableMats.push(decalMat);

  const apronTex = createApronBannerTexture();
  disposableTextures.push(apronTex);
  const apronGeo = new THREE.PlaneGeometry(6.9, 0.72);
  const apronMat = new THREE.MeshBasicMaterial({ map: apronTex });
  disposableGeos.push(apronGeo);
  disposableMats.push(apronMat);
  for (const [px, pz, ry] of [
    [0, 3.63, 0],
    [0, -3.63, Math.PI],
    [3.63, 0, Math.PI / 2],
    [-3.63, 0, -Math.PI / 2],
  ] as const) {
    const b = new THREE.Mesh(apronGeo, apronMat);
    b.position.set(px, ringSurfaceY - 0.5, pz);
    b.rotation.y = ry;
    group.add(b);
  }

  // 3. Corner stools & referee stand-by area
  const stoolGeo = new THREE.CylinderGeometry(0.22, 0.24, 0.44, 12);
  const stoolMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.5 });
  const redStool = new THREE.Mesh(stoolGeo, stoolMat);
  redStool.position.set(-3.35, ringSurfaceY + 0.22, 3.35);
  const blueStool = new THREE.Mesh(stoolGeo, stoolMat);
  blueStool.position.set(3.35, ringSurfaceY + 0.22, -3.35);
  group.add(redStool, blueStool);

  const deskGeo = new THREE.BoxGeometry(2.4, 0.85, 0.65);
  const deskMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.6 });
  const judgesTable = new THREE.Mesh(deskGeo, deskMat);
  judgesTable.position.set(0, spectatorGroundY + 0.425, 4.18);
  group.add(judgesTable);

  disposableGeos.push(stoolGeo, deskGeo);
  disposableMats.push(stoolMat, deskMat);

  // 4. Overhead 4-panel Live Arena Jumbotron Scoreboard
  const sbCanvas = document.createElement("canvas");
  sbCanvas.width = 512;
  sbCanvas.height = 192;
  const sbTex = new THREE.CanvasTexture(sbCanvas);
  sbTex.colorSpace = THREE.SRGBColorSpace;
  disposableTextures.push(sbTex);

  const sbGeo = new THREE.PlaneGeometry(3.1, 1.05);
  const sbMat = new THREE.MeshBasicMaterial({ map: sbTex });
  disposableGeos.push(sbGeo);
  disposableMats.push(sbMat);

  for (const [x, z, ry] of [
    [0, 1.72, 0],
    [0, -1.72, Math.PI],
    [1.72, 0, Math.PI / 2],
    [-1.72, 0, -Math.PI / 2],
  ] as const) {
    const scr = new THREE.Mesh(sbGeo, sbMat);
    scr.position.set(x, ringSurfaceY + 5.1, z);
    scr.rotation.y = ry;
    group.add(scr);
  }

  function updateScoreboard(data: ScoreboardUpdate): void {
    const ctx = sbCanvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#090d16";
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

    // Health bars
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

  // 5. Strict light budget (<= preset.maxLights lights total!)
  const hemi = new THREE.HemisphereLight("#dbeafe", "#1e1b18", preset.tier === "low" ? 1.15 : 0.92);
  group.add(hemi);

  const keySpot = new THREE.DirectionalLight("#fff7ed", preset.tier === "low" ? 1.55 : 2.1);
  keySpot.position.set(1.8, 7.6, 2.2);
  if (preset.shadows && preset.shadowMapSize > 0) {
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    keySpot.shadow.camera.near = 2;
    keySpot.shadow.camera.far = 14;
    keySpot.shadow.camera.left = -4;
    keySpot.shadow.camera.right = 4;
    keySpot.shadow.camera.top = 4;
    keySpot.shadow.camera.bottom = -4;
    keySpot.shadow.bias = -0.0012;
  }
  group.add(keySpot);

  const rimWarm = new THREE.DirectionalLight("#fbbf24", 0.72);
  rimWarm.position.set(-4.5, 4.2, -3.5);
  group.add(rimWarm);

  if (preset.maxLights >= 4) {
    const rimCool = new THREE.PointLight("#60a5fa", 12, 16);
    rimCool.position.set(4.5, 4.2, -3.2);
    group.add(rimCool);
  }

  // 6. Instanced mobile-optimized Arena Crowd & Clean Venue Advertising Surfaces
  const crowd = await buildInstancedBoxingCrowd(preset.crowdCount, spectatorGroundY);
  group.add(crowd.group);

  const adSystem = buildBoxingVenueAdSystem();
  group.add(adSystem.group);
  adSystem.loadApprovedCampaigns().catch(() => {});

  return {
    group,
    ringSurfaceY,
    crowd,
    updateScoreboard,
    update(timeSec, excitement, isLiveExchange = false) {
      crowd.update(timeSec, excitement);
      adSystem.update(timeSec, isLiveExchange);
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
