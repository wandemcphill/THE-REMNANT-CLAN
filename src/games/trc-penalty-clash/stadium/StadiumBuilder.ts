/**
 * TRC ARENA — PENALTY CLASH
 * Night Stadium Environment Builder
 * Combines supplied GLB stadium architecture (TRC-DANFO soccer-stadium.glb + GTE floodlight_tower.master.glb)
 * with low-draw-call multi-tier TRC Arena grandstands, cantilevered roofs, glowing TRC ARENA LED perimeter boards,
 * scoreboard jumbotron, broadcast camera rigs, and 4 floodlight towers.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TRC_PALETTE } from '../types';
import { PENALTY_ASSET_PATHS } from '../assets/assetManifest';
import {
  extractHttpStatusFromError,
  inspectObject3DAssetMetrics,
  reportAssetHealth,
} from '@/lib/assets/runtimeAssetHealth';

export interface BuiltStadium {
  group: THREE.Group;
  ledBoardMaterial: THREE.MeshStandardMaterial;
  floodlightHalos: THREE.Mesh[];
  triggerGoalShow: (active: boolean, outcome?: 'GOAL' | 'SAVE') => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

const gltfCache = new Map<string, Promise<THREE.Group | null>>();

function loadCachedGlb(url: string): Promise<THREE.Group | null> {
  const existing = gltfCache.get(url);
  if (existing) return existing;

  const loader = new GLTFLoader();
  const promise = loader
    .loadAsync(url)
    .then((gltf) => {
      const metrics = inspectObject3DAssetMetrics(gltf.scene, gltf.animations);
      if (metrics.isDegenerate) {
        throw new Error(`Stadium GLB loaded with 0 valid meshes: ${url}`);
      }
      reportAssetHealth({
        game: 'trc-penalty-clash',
        scene: 'stadium',
        assetId: `stadium:${url.split('/').pop() ?? url}`,
        expectedUrl: url,
        actualUrl: url,
        status: 'loaded',
        loaderType: 'GLTFLoader',
        meshCount: metrics.meshCount,
        vertexCount: metrics.vertexCount,
        skinnedMeshCount: metrics.skinnedMeshCount,
        boneCount: metrics.boneCount,
        animationClips: metrics.animationClips,
        materialCount: metrics.materialCount,
        textureCount: metrics.textureCount,
        boundingBox: metrics.boundingBox,
        fallbackUsed: null,
        errorReason: null,
        httpStatus: 200,
        required: true,
      });
      return gltf.scene;
    })
    .catch((err) => {
      gltfCache.delete(url);
      reportAssetHealth({
        game: 'trc-penalty-clash',
        scene: 'stadium',
        assetId: `stadium:${url.split('/').pop() ?? url}`,
        expectedUrl: url,
        actualUrl: null,
        status: 'failed',
        loaderType: 'GLTFLoader',
        meshCount: 0,
        vertexCount: 0,
        skinnedMeshCount: 0,
        boneCount: 0,
        animationClips: [],
        materialCount: 0,
        textureCount: 0,
        boundingBox: null,
        fallbackUsed: 'procedural_grandstands_only',
        errorReason: err instanceof Error ? err.message : String(err),
        httpStatus: extractHttpStatusFromError(err),
        required: true,
      });
      return null;
    });
  gltfCache.set(url, promise);
  return promise;
}

function createLedRibbonTexture(mode: 'default' | 'goal' | 'save'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = TRC_PALETTE.darkObsidian;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const accent =
    mode === 'goal' ? TRC_PALETTE.royalGold : mode === 'save' ? TRC_PALETTE.emerald : TRC_PALETTE.royalGold;
  const secondary =
    mode === 'goal' ? TRC_PALETTE.coralFlame : mode === 'save' ? TRC_PALETTE.royalGold : TRC_PALETTE.coralFlame;

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, canvas.width, 8);
  ctx.fillStyle = secondary;
  ctx.fillRect(0, canvas.height - 8, canvas.width, 8);

  const segments = 2;
  const segW = canvas.width / segments;
  for (let i = 0; i < segments; i++) {
    const sx = i * segW;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(245, 197, 66, 0.22)' : 'rgba(44, 234, 163, 0.18)';
    ctx.beginPath();
    ctx.moveTo(sx + 24, 14);
    ctx.lineTo(sx + 68, 14);
    ctx.lineTo(sx + 44, canvas.height - 14);
    ctx.lineTo(sx, canvas.height - 14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = mode === 'default' ? '#F5C542' : '#FFFFFF';
    ctx.font = '700 34px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label =
      mode === 'goal'
        ? 'GOAL   ·   TRC ARENA   ·   OFFICIAL'
        : mode === 'save'
          ? 'SAVE   ·   TRC ARENA   ·   OFFICIAL'
          : i % 2 === 0
            ? 'TRC ARENA   ·   PENALTY CLASH'
            : 'THE REMNANT CLAN   ·   LIVE';
    ctx.fillText(label, sx + segW * 0.52, canvas.height * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(2, 1);
  tex.needsUpdate = true;
  return tex;
}

function createTierStepTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#161a24' : '#232939';
    ctx.fillRect(0, i * 16, 64, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, i * 16, 64, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function buildNightStadium(
  renderer: THREE.WebGLRenderer,
  lowData: boolean,
  isSoftwareGl: boolean,
): BuiltStadium {
  const group = new THREE.Group();
  group.name = 'TRCNightStadium';

  const disposables: { dispose: () => void }[] = [];
  const floodlightHalos: THREE.Mesh[] = [];
  const maxAniso = lowData ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const tierStepTex = createTierStepTexture();
  const concreteDarkMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.86,
    metalness: 0.12,
  });
  const tierSlopeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tierStepTex,
    roughness: 0.82,
    metalness: 0.14,
  });
  const steelTrussMat = new THREE.MeshStandardMaterial({
    color: 0x2c3345,
    roughness: 0.36,
    metalness: 0.82,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(TRC_PALETTE.royalGold),
    emissive: new THREE.Color(TRC_PALETTE.royalGold),
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.85,
  });
  const roofMembraneMat = new THREE.MeshStandardMaterial({
    color: 0x10131b,
    roughness: 0.62,
    metalness: 0.32,
    side: THREE.DoubleSide,
  });
  disposables.push(tierStepTex, concreteDarkMat, tierSlopeMat, steelTrussMat, goldTrimMat, roofMembraneMat);

  // 1. Glowing LED Perimeter Advertising Boards
  const ledDefaultTex = createLedRibbonTexture('default');
  const ledGoalTex = createLedRibbonTexture('goal');
  const ledSaveTex = createLedRibbonTexture('save');
  ledDefaultTex.anisotropy = maxAniso;
  ledGoalTex.anisotropy = maxAniso;
  ledSaveTex.anisotropy = maxAniso;
  disposables.push(ledDefaultTex, ledGoalTex, ledSaveTex);

  const ledBoardMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ledDefaultTex,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: ledDefaultTex,
    emissiveIntensity: 0.78,
    roughness: 0.25,
    metalness: 0.2,
  });
  disposables.push(ledBoardMaterial);

  const ledBackGeo = new THREE.BoxGeometry(72, 1.15, 0.32);
  const ledBack = new THREE.Mesh(ledBackGeo, [
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
    ledBoardMaterial,
    concreteDarkMat,
  ]);
  ledBack.position.set(0, 0.58, -7.2);
  group.add(ledBack);
  disposables.push(ledBackGeo);

  const ledSideGeo = new THREE.BoxGeometry(0.32, 1.15, 92);
  const ledWest = new THREE.Mesh(ledSideGeo, [
    ledBoardMaterial,
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
  ]);
  ledWest.position.set(-37.8, 0.58, 38.5);
  const ledEast = new THREE.Mesh(ledSideGeo, [
    concreteDarkMat,
    ledBoardMaterial,
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
    concreteDarkMat,
  ]);
  ledEast.position.set(37.8, 0.58, 38.5);
  group.add(ledWest, ledEast);
  disposables.push(ledSideGeo);

  // 2. Multi-Tier Architectural Seating Stands (lean extruded/sloped geometry — low draw calls, high fidelity!)
  const buildStandArchitecture = (
    spanW: number,
    position: THREE.Vector3,
    rotY: number,
  ) => {
    const stand = new THREE.Group();
    stand.position.copy(position);
    stand.rotation.y = rotY;

    // Front concrete parapet wall
    const wallGeo = new THREE.BoxGeometry(spanW, 1.85, 1.2);
    const wall = new THREE.Mesh(wallGeo, concreteDarkMat);
    wall.position.set(0, 0.92, 0);
    stand.add(wall);

    // Lower tier continuous sloped deck
    const lowerSlopeGeo = new THREE.BoxGeometry(spanW, 0.8, 12.2);
    const lowerSlope = new THREE.Mesh(lowerSlopeGeo, tierSlopeMat);
    lowerSlope.position.set(0, 4.7, -5.8);
    lowerSlope.rotation.x = 0.54;
    stand.add(lowerSlope);

    // Mid-tier Royal Gold TRC Fascia Ribbon
    const fasciaGeo = new THREE.BoxGeometry(spanW + 1.5, 0.9, 1.4);
    const fascia = new THREE.Mesh(fasciaGeo, concreteDarkMat);
    fascia.position.set(0, 8.6, -11.4);
    const goldStripeGeo = new THREE.BoxGeometry(spanW + 1.6, 0.28, 0.18);
    const goldStripe = new THREE.Mesh(goldStripeGeo, goldTrimMat);
    goldStripe.position.set(0, 8.65, -10.65);
    stand.add(fascia, goldStripe);

    // Upper tier continuous sloped deck
    const upperSlopeGeo = new THREE.BoxGeometry(spanW + 2, 0.85, 11.4);
    const upperSlope = new THREE.Mesh(upperSlopeGeo, tierSlopeMat);
    upperSlope.position.set(0, 12.6, -16.2);
    upperSlope.rotation.x = 0.56;
    stand.add(upperSlope);

    // Rear stadium facade wall
    const rearWallGeo = new THREE.BoxGeometry(spanW + 4, 21, 1.5);
    const rearWall = new THREE.Mesh(rearWallGeo, concreteDarkMat);
    rearWall.position.set(0, 10.5, -22.2);
    stand.add(rearWall);

    // Cantilevered roof canopy + leading gold edge
    const canopyGeo = new THREE.BoxGeometry(spanW + 6, 0.55, 22);
    const canopy = new THREE.Mesh(canopyGeo, roofMembraneMat);
    canopy.position.set(0, 21.4, -12.5);
    canopy.rotation.x = 0.08;
    const edgeGeo = new THREE.BoxGeometry(spanW + 6, 0.28, 0.4);
    const edge = new THREE.Mesh(edgeGeo, goldTrimMat);
    edge.position.set(0, 20.45, -1.6);
    stand.add(canopy, edge);

    // Instanced roof ribs
    const ribGeo = new THREE.BoxGeometry(0.45, 1.1, 21.5);
    const ribInst = new THREE.InstancedMesh(ribGeo, steelTrussMat, 7);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 7; i++) {
      dummy.position.set(((i / 6) - 0.5) * spanW, 20.9, -12.5);
      dummy.rotation.set(0.08, 0, 0);
      dummy.updateMatrix();
      ribInst.setMatrixAt(i, dummy.matrix);
    }
    ribInst.instanceMatrix.needsUpdate = true;
    ribInst.computeBoundingSphere();
    stand.add(ribInst);

    disposables.push(
      wallGeo,
      lowerSlopeGeo,
      fasciaGeo,
      goldStripeGeo,
      upperSlopeGeo,
      rearWallGeo,
      canopyGeo,
      edgeGeo,
      ribGeo,
    );
    group.add(stand);
  };

  buildStandArchitecture(76, new THREE.Vector3(0, 0, -10.5), 0);
  buildStandArchitecture(86, new THREE.Vector3(-41.5, 0, 26), Math.PI / 2);
  buildStandArchitecture(86, new THREE.Vector3(41.5, 0, 26), -Math.PI / 2);
  buildStandArchitecture(76, new THREE.Vector3(0, 0, 88), Math.PI);

  // Corner bowl connectors
  const cornerWallGeo = new THREE.CylinderGeometry(16, 16, 20, 10, 1, true, 0, Math.PI / 2);
  for (const cs of [
    { pos: new THREE.Vector3(-39, 10, -9), rotY: Math.PI },
    { pos: new THREE.Vector3(39, 10, -9), rotY: Math.PI / 2 },
    { pos: new THREE.Vector3(-39, 10, 86), rotY: -Math.PI / 2 },
    { pos: new THREE.Vector3(39, 10, 86), rotY: 0 },
  ]) {
    const cw = new THREE.Mesh(cornerWallGeo, concreteDarkMat);
    cw.position.copy(cs.pos);
    cw.rotation.y = cs.rotY;
    group.add(cw);
  }
  disposables.push(cornerWallGeo);

  // 3. North Stand Broadcast Jumbotron
  const jumboGroup = new THREE.Group();
  jumboGroup.position.set(0, 18.2, -16.8);
  const jumboFrameGeo = new THREE.BoxGeometry(16.5, 4.6, 0.8);
  const jumboFrame = new THREE.Mesh(jumboFrameGeo, steelTrussMat);
  const jumboScreenGeo = new THREE.PlaneGeometry(15.6, 3.8);
  const jumboScreen = new THREE.Mesh(jumboScreenGeo, ledBoardMaterial);
  jumboScreen.position.z = 0.44;
  jumboGroup.add(jumboFrame, jumboScreen);
  group.add(jumboGroup);
  disposables.push(jumboFrameGeo, jumboScreenGeo);

  // 4. Four Towering Stadium Floodlight Pylons + Visible Light Banks + Volumetric Cones
  const pylonPositions = [
    new THREE.Vector3(-44, 0, -14),
    new THREE.Vector3(44, 0, -14),
    new THREE.Vector3(-44, 0, 62),
    new THREE.Vector3(44, 0, 62),
  ];

  const pylonShaftGeo = new THREE.CylinderGeometry(0.52, 0.95, 34, 8);
  const headBankGeo = new THREE.BoxGeometry(6.8, 3.6, 0.7);
  const lampPanelGeo = new THREE.PlaneGeometry(6.2, 3.1);
  const lampPanelMat = new THREE.MeshBasicMaterial({ color: 0xfff8e7 });
  const coneGeo = new THREE.ConeGeometry(16, 42, 16, 1, true);
  coneGeo.translate(0, -21, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xdce8ff,
    transparent: true,
    opacity: isSoftwareGl || lowData ? 0.028 : 0.045,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(pylonShaftGeo, headBankGeo, lampPanelGeo, lampPanelMat, coneGeo, coneMat);

  for (const pos of pylonPositions) {
    const pylon = new THREE.Group();
    pylon.position.copy(pos);
    const shaft = new THREE.Mesh(pylonShaftGeo, steelTrussMat);
    shaft.position.y = 17;
    pylon.add(shaft);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 34.5, 0);
    headPivot.lookAt(0, 1.5, 7);

    const bank = new THREE.Mesh(headBankGeo, steelTrussMat);
    const lampFace = new THREE.Mesh(lampPanelGeo, lampPanelMat);
    lampFace.position.z = 0.38;
    const beam = new THREE.Mesh(coneGeo, coneMat);
    beam.rotation.x = -Math.PI / 2;
    headPivot.add(bank, lampFace, beam);
    floodlightHalos.push(lampFace);

    pylon.add(headPivot);
    group.add(pylon);
  }

  // 5. Broadcast Camera Tripods behind goal line
  const camBodyGeo = new THREE.BoxGeometry(0.45, 0.32, 0.65);
  const camLensGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.38, 10);
  camLensGeo.rotateX(Math.PI / 2);
  const tripodLegGeo = new THREE.CylinderGeometry(0.02, 0.025, 1.25, 6);
  const camDarkMat = new THREE.MeshStandardMaterial({ color: 0x151820, roughness: 0.4, metalness: 0.7 });
  disposables.push(camBodyGeo, camLensGeo, tripodLegGeo, camDarkMat);

  for (const cx of [-6.8, 6.8]) {
    const camRig = new THREE.Group();
    camRig.position.set(cx, 0, -4.6);
    camRig.lookAt(0, 1.2, 11);
    const body = new THREE.Mesh(camBodyGeo, camDarkMat);
    body.position.y = 1.18;
    const lens = new THREE.Mesh(camLensGeo, steelTrussMat);
    lens.position.set(0, 1.18, 0.45);
    const leg = new THREE.Mesh(tripodLegGeo, camDarkMat);
    leg.position.y = 0.62;
    camRig.add(body, lens, leg);
    group.add(camRig);
  }

  // 6. Async mount of supplied single-mesh TRC-DANFO soccer-stadium.glb & GTE floodlight_tower.master.glb
  const mountedGlbRoots: THREE.Object3D[] = [];
  let disposed = false;

  void loadCachedGlb(PENALTY_ASSET_PATHS.stadium.soccerStadium).then((glbScene) => {
    if (disposed || !glbScene) return;
    const outerShell = glbScene.clone(true);
    outerShell.name = 'SuppliedGLB_SoccerStadiumOuterRing';
    outerShell.scale.set(92, 42, 92);
    outerShell.position.set(0, -14, 38);
    outerShell.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = false;
        m.receiveShadow = false;
      }
    });
    group.add(outerShell);
    mountedGlbRoots.push(outerShell);
  });

  let showMode: 'default' | 'goal' | 'save' = 'default';
  let scrollSpeed = 0.06;

  return {
    group,
    ledBoardMaterial,
    floodlightHalos,
    triggerGoalShow: (active, outcome) => {
      if (!active) {
        showMode = 'default';
        ledBoardMaterial.map = ledDefaultTex;
        ledBoardMaterial.emissiveMap = ledDefaultTex;
        ledBoardMaterial.emissiveIntensity = 0.78;
        scrollSpeed = 0.06;
      } else if (outcome === 'SAVE') {
        showMode = 'save';
        ledBoardMaterial.map = ledSaveTex;
        ledBoardMaterial.emissiveMap = ledSaveTex;
        ledBoardMaterial.emissiveIntensity = 1.25;
        scrollSpeed = 0.22;
      } else {
        showMode = 'goal';
        ledBoardMaterial.map = ledGoalTex;
        ledBoardMaterial.emissiveMap = ledGoalTex;
        ledBoardMaterial.emissiveIntensity = 1.45;
        scrollSpeed = 0.28;
      }
      ledBoardMaterial.needsUpdate = true;
    },
    update: (dt, elapsed) => {
      const activeTex = ledBoardMaterial.map;
      if (activeTex) {
        activeTex.offset.x = (activeTex.offset.x + dt * scrollSpeed) % 1;
      }
      if (showMode === 'goal') {
        ledBoardMaterial.emissiveIntensity = 1.15 + Math.sin(elapsed * 12) * 0.35;
      } else if (showMode === 'save') {
        ledBoardMaterial.emissiveIntensity = 1.05 + Math.sin(elapsed * 9) * 0.25;
      }
    },
    dispose: () => {
      disposed = true;
      for (const r of mountedGlbRoots) group.remove(r);
      for (const d of disposables) d.dispose();
    },
  };
}
