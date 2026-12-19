import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AnswerOutcome, GamePhase } from '../types';
import { StudioFallbackBackdrop } from './StudioFallbackBackdrop';

interface StageCanvasProps {
  phase: GamePhase;
  lastOutcome: AnswerOutcome | null;
  isUrgent: boolean;
  isPlayerChampion: boolean;
  forceFallbackStage?: boolean;
}

interface StageMoodTargets {
  accentHex: number;
  secondaryHex: number;
  beamIntensity: number;
  sweepSpeed: number;
  camX: number;
  camY: number;
  camZ: number;
  lookY: number;
  moteSpeed: number;
}

function getMoodTargets(
  phase: GamePhase,
  lastOutcome: AnswerOutcome | null,
  isUrgent: boolean,
  isPlayerChampion: boolean
): StageMoodTargets {
  if (phase === 'RESULTS' && isPlayerChampion) {
    return {
      accentHex: 0xf5b731,
      secondaryHex: 0x38bdf8,
      beamIntensity: 0.24,
      sweepSpeed: 1.15,
      camX: 0,
      camY: 4.5,
      camZ: 12.6,
      lookY: 2.3,
      moteSpeed: 1.8,
    };
  }
  if (phase === 'RESULTS') {
    return {
      accentHex: 0x38bdf8,
      secondaryHex: 0x7c3aed,
      beamIntensity: 0.18,
      sweepSpeed: 0.7,
      camX: 0,
      camY: 4.6,
      camZ: 13.0,
      lookY: 2.2,
      moteSpeed: 0.9,
    };
  }
  if (phase === 'ANSWER_REVEAL' && lastOutcome === 'correct') {
    return {
      accentHex: 0x10b981,
      secondaryHex: 0xf5b731,
      beamIntensity: 0.22,
      sweepSpeed: 0.95,
      camX: 0,
      camY: 4.3,
      camZ: 12.2,
      lookY: 2.2,
      moteSpeed: 1.45,
    };
  }
  if (phase === 'ANSWER_REVEAL' && lastOutcome && lastOutcome !== 'correct') {
    return {
      accentHex: 0xf97360,
      secondaryHex: 0x4f46e5,
      beamIntensity: 0.15,
      sweepSpeed: 0.45,
      camX: 0,
      camY: 4.4,
      camZ: 12.6,
      lookY: 2.1,
      moteSpeed: 0.4,
    };
  }
  if (phase === 'QUESTION_ACTIVE' && isUrgent) {
    return {
      accentHex: 0xf97360,
      secondaryHex: 0xf5b731,
      beamIntensity: 0.2,
      sweepSpeed: 1.25,
      camX: 0,
      camY: 4.15,
      camZ: 11.8,
      lookY: 2.1,
      moteSpeed: 1.1,
    };
  }
  if (phase === 'COUNTDOWN') {
    return {
      accentHex: 0xf5b731,
      secondaryHex: 0x2563eb,
      beamIntensity: 0.22,
      sweepSpeed: 1.35,
      camX: 0,
      camY: 4.1,
      camZ: 11.6,
      lookY: 2.2,
      moteSpeed: 1.2,
    };
  }
  if (phase === 'QUESTION_ACTIVE' || phase === 'ANSWER_LOCKED') {
    return {
      accentHex: 0x2563eb,
      secondaryHex: 0x38bdf8,
      beamIntensity: 0.16,
      sweepSpeed: 0.55,
      camX: 0,
      camY: 4.25,
      camZ: 12.2,
      lookY: 2.15,
      moteSpeed: 0.6,
    };
  }
  // LOBBY / READY / NEXT_QUESTION
  return {
    accentHex: 0x38bdf8,
    secondaryHex: 0x7c3aed,
    beamIntensity: 0.17,
    sweepSpeed: 0.5,
    camX: 0,
    camY: 4.7,
    camZ: 13.6,
    lookY: 2.35,
    moteSpeed: 0.55,
  };
}

function detectSoftwareGl(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl =
      /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

function createFloorTextures(): {
  albedo: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const grad = aCtx.createRadialGradient(256, 256, 18, 256, 256, 256);
  grad.addColorStop(0, '#162350');
  grad.addColorStop(0.45, '#0e1738');
  grad.addColorStop(0.85, '#090f27');
  grad.addColorStop(1, '#060a1c');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  // Subtle broadcast floor geometric radial seams
  aCtx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  aCtx.lineWidth = 2;
  for (let r = 64; r <= 240; r += 44) {
    aCtx.beginPath();
    aCtx.arc(256, 256, r, 0, Math.PI * 2);
    aCtx.stroke();
  }
  aCtx.strokeStyle = 'rgba(245, 183, 49, 0.12)';
  for (let i = 0; i < 16; i += 1) {
    const angle = (i / 16) * Math.PI * 2;
    aCtx.beginPath();
    aCtx.moveTo(256 + Math.cos(angle) * 40, 256 + Math.sin(angle) * 40);
    aCtx.lineTo(256 + Math.cos(angle) * 252, 256 + Math.sin(angle) * 252);
    aCtx.stroke();
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#484848';
  rCtx.fillRect(0, 0, size, size);
  rCtx.strokeStyle = '#999999';
  rCtx.lineWidth = 3;
  for (let r = 64; r <= 240; r += 44) {
    rCtx.beginPath();
    rCtx.arc(256, 256, r, 0, Math.PI * 2);
    rCtx.stroke();
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;

  const roughness = new THREE.CanvasTexture(roughCanvas);
  return { albedo, roughness };
}

function createLedWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#132152');
  bg.addColorStop(0.5, '#0b1436');
  bg.addColorStop(1, '#070c22');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 512);

  // Architectural vertical LED light columns & broadcast chevrons
  for (let x = 24; x < 240; x += 32) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(x, 28, 6, 456);
  }
  ctx.strokeStyle = 'rgba(245, 183, 49, 0.35)';
  ctx.lineWidth = 3;
  for (let y = 72; y < 440; y += 64) {
    ctx.beginPath();
    ctx.moveTo(28, y + 18);
    ctx.lineTo(128, y - 8);
    ctx.lineTo(228, y + 18);
    ctx.stroke();
  }

  // Subtle horizontal scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let y = 0; y < 512; y += 8) {
    ctx.fillRect(0, y, 256, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/**
 * Composite 5-part contestant podium plinth grounded at bottom-center (y = 0).
 */
function buildStudioPodium(
  bodyMat: THREE.MeshStandardMaterial,
  goldMat: THREE.MeshStandardMaterial,
  ledMat: THREE.MeshStandardMaterial,
  shadowMat: THREE.MeshBasicMaterial
): THREE.Group {
  const group = new THREE.Group();

  // Contact shadow disc
  const shadowDisc = new THREE.Mesh(new THREE.CircleGeometry(0.92, 24), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.02;
  group.add(shadowDisc);

  // 1. Stepped metallic base
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.66, 0.78, 0.16, 12),
    bodyMat
  );
  base.position.y = 0.08;
  group.add(base);

  // 2. Brushed gold base collar
  const lowerTrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.67, 0.06, 12),
    goldMat
  );
  lowerTrim.position.y = 0.19;
  group.add(lowerTrim);

  // 3. Sculpted tapered column
  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.56, 1.05, 8),
    bodyMat
  );
  column.position.y = 0.74;
  group.add(column);

  // 4. Illuminated front LED strip
  const ledPanel = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.78, 0.08), ledMat);
  ledPanel.position.set(0, 0.74, 0.48);
  group.add(ledPanel);

  // 5. Angled desk top + gold lip
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.72), bodyMat);
  desk.position.set(0, 1.32, 0.04);
  group.add(desk);

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.04, 0.08), goldMat);
  topTrim.position.set(0, 1.36, 0.39);
  group.add(topTrim);

  return group;
}

/**
 * Composite 4-part overhead spotlight fixture + volumetric beam cone.
 */
function buildSpotlightRig(
  housingMat: THREE.MeshStandardMaterial,
  goldMat: THREE.MeshStandardMaterial,
  beamMat: THREE.MeshBasicMaterial
): { pivot: THREE.Group; beam: THREE.Mesh } {
  const pivot = new THREE.Group();

  // 1. Clamp mount
  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.24), goldMat);
  clamp.position.y = 0.12;
  pivot.add(clamp);

  // 2. Yoke arm
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.12), housingMat);
  yoke.position.y = -0.05;
  pivot.add(yoke);

  // 3. Lamp barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.24, 0.55, 14),
    housingMat
  );
  barrel.position.y = -0.32;
  pivot.add(barrel);

  // 4. Volumetric light beam cone extending downward from fixture
  const beamGeo = new THREE.ConeGeometry(2.35, 12.5, 18, 1, true);
  beamGeo.translate(0, -6.25, 0);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = -0.56;
  beam.renderOrder = 3;
  pivot.add(beam);

  return { pivot, beam };
}

export const StageCanvas: React.FC<StageCanvasProps> = ({
  phase,
  lastOutcome,
  isUrgent,
  isPlayerChampion,
  forceFallbackStage = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState<boolean>(forceFallbackStage);

  const moodRef = useRef<StageMoodTargets>(
    getMoodTargets(phase, lastOutcome, isUrgent, isPlayerChampion)
  );
  const phaseChangedCallbackRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    moodRef.current = getMoodTargets(
      phase,
      lastOutcome,
      isUrgent,
      isPlayerChampion
    );
    phaseChangedCallbackRef.current?.();
  }, [phase, lastOutcome, isUrgent, isPlayerChampion]);

  useEffect(() => {
    if (forceFallbackStage) {
      setWebglFailed(true);
      return;
    }

    const mountEl = containerRef.current;
    if (!mountEl) return;

    const { supported, isSoftwareGl } = detectSoftwareGl();
    if (!supported) {
      setWebglFailed(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = mountEl.clientWidth || window.innerWidth || 1280;
    const height = mountEl.clientHeight || window.innerHeight || 720;
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mountEl.innerHTML = '';
    mountEl.appendChild(renderer.domElement);

    // Scene & Studio Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060b1c);
    scene.fog = new THREE.FogExp2(0x060b1c, 0.032);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 80);
    camera.position.set(0, 4.7, 13.6);
    camera.lookAt(0, 2.35, 0);

    // Warm/Cool Studio 3-Point Rig
    const hemiLight = new THREE.HemisphereLight(0x6ea8ff, 0x0c1330, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe1a8, 1.65);
    keyLight.position.set(5, 11, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const accentPointLeft = new THREE.PointLight(0x38bdf8, 8, 22, 1.6);
    accentPointLeft.position.set(-6.5, 5.2, 2.5);
    scene.add(accentPointLeft);

    const accentPointRight = new THREE.PointLight(0x7c3aed, 8, 22, 1.6);
    accentPointRight.position.set(6.5, 5.2, 2.5);
    scene.add(accentPointRight);

    // Shared procedural textures & PBR materials
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const { albedo: floorAlbedo, roughness: floorRough } = createFloorTextures();
    floorAlbedo.anisotropy = maxAniso;
    floorRough.anisotropy = maxAniso;

    const ledWallTex = createLedWallTexture();
    ledWallTex.anisotropy = maxAniso;
    const contactShadowTex = createContactShadowTexture();

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorAlbedo,
      roughnessMap: floorRough,
      roughness: 0.32,
      metalness: 0.45,
    });

    const stageTrimNavyMat = new THREE.MeshStandardMaterial({
      color: 0x101a3e,
      roughness: 0.48,
      metalness: 0.55,
    });

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf5b731,
      roughness: 0.24,
      metalness: 0.88,
      emissive: 0x3a2400,
      emissiveIntensity: 0.35,
    });

    const dynamicAccentMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.78,
      roughness: 0.28,
      metalness: 0.25,
    });

    const ledScreenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ledWallTex,
      emissive: 0x1e40af,
      emissiveMap: ledWallTex,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.15,
    });

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });

    // 1. Multi-tier circular main studio floor (grounded at y=0, no Z-fighting)
    const studioGroup = new THREE.Group();
    scene.add(studioGroup);

    const outerFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 14.5, 0.3, 48),
      floorMat
    );
    outerFloor.position.y = -0.15;
    outerFloor.receiveShadow = !isSoftwareGl;
    studioGroup.add(outerFloor);

    const raisedDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.22, 48),
      stageTrimNavyMat
    );
    raisedDeck.position.y = 0.11;
    raisedDeck.receiveShadow = !isSoftwareGl;
    studioGroup.add(raisedDeck);

    const outerGoldRing = new THREE.Mesh(
      new THREE.TorusGeometry(7.32, 0.06, 12, 64),
      goldMat
    );
    outerGoldRing.rotation.x = Math.PI / 2;
    outerGoldRing.position.y = 0.23;
    studioGroup.add(outerGoldRing);

    const innerLedRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.4, 0.055, 12, 48),
      dynamicAccentMat
    );
    innerLedRing.rotation.x = Math.PI / 2;
    innerLedRing.position.y = 0.24;
    studioGroup.add(innerLedRing);

    // 2. Curved Architectural LED Cyclorama Wall (5 framed panels)
    const ledWallGroup = new THREE.Group();
    const panelAngles = [-0.62, -0.31, 0, 0.31, 0.62];
    const wallRadius = 9.4;
    panelAngles.forEach((angle, idx) => {
      const panelGroup = new THREE.Group();
      const px = Math.sin(angle) * wallRadius;
      const pz = -Math.cos(angle) * wallRadius + 1.2;
      panelGroup.position.set(px, 0, pz);
      panelGroup.lookAt(0, 0, 2);

      const heightScale = idx === 2 ? 6.4 : idx === 1 || idx === 3 ? 5.9 : 5.3;
      const widthScale = idx === 2 ? 3.2 : 2.35;

      // Metallic outer frame
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(widthScale + 0.22, heightScale + 0.22, 0.24),
        stageTrimNavyMat
      );
      frame.position.y = heightScale / 2 + 0.2;
      panelGroup.add(frame);

      // LED display surface
      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(widthScale, heightScale),
        ledScreenMat
      );
      screen.position.set(0, heightScale / 2 + 0.2, 0.13);
      panelGroup.add(screen);

      // Top gold accent crown bar
      const topBar = new THREE.Mesh(
        new THREE.BoxGeometry(widthScale + 0.26, 0.1, 0.3),
        goldMat
      );
      topBar.position.set(0, heightScale + 0.32, 0.04);
      panelGroup.add(topBar);

      ledWallGroup.add(panelGroup);
    });
    studioGroup.add(ledWallGroup);

    // 3. Four Composite Contestant Podium Plinths along the studio arc
    const podiumAngles = [-0.46, -0.16, 0.16, 0.46];
    const podiumRadius = 5.4;
    podiumAngles.forEach((angle) => {
      const podium = buildStudioPodium(
        stageTrimNavyMat,
        goldMat,
        dynamicAccentMat,
        contactShadowMat
      );
      podium.position.set(
        Math.sin(angle) * podiumRadius,
        0.22,
        -Math.cos(angle) * podiumRadius + 2.4
      );
      podium.lookAt(0, 0.22, 10);
      studioGroup.add(podium);
    });

    // 4. Overhead Curved Lighting Truss & 6 Animated Volumetric Spotlights
    const truss = new THREE.Mesh(
      new THREE.TorusGeometry(8.2, 0.12, 10, 48, Math.PI * 0.72),
      stageTrimNavyMat
    );
    truss.rotation.x = Math.PI / 2;
    truss.rotation.z = Math.PI + Math.PI * 0.14;
    truss.position.set(0, 8.1, 0.2);
    studioGroup.add(truss);

    const beamMatLeft = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const beamMatRight = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const spotlights: Array<{
      pivot: THREE.Group;
      baseZRot: number;
      phaseOffset: number;
    }> = [];

    const spotPositions = [-6.2, -3.7, -1.3, 1.3, 3.7, 6.2];
    spotPositions.forEach((sx, idx) => {
      const isLeft = idx % 2 === 0;
      const rig = buildSpotlightRig(
        stageTrimNavyMat,
        goldMat,
        isLeft ? beamMatLeft : beamMatRight
      );
      rig.pivot.position.set(sx, 8.0, -3.2 + Math.abs(sx) * 0.35);
      const baseZRot = -sx * 0.055;
      rig.pivot.rotation.set(0.18, 0, baseZRot);
      studioGroup.add(rig.pivot);
      spotlights.push({
        pivot: rig.pivot,
        baseZRot,
        phaseOffset: idx * 1.15,
      });
    });

    // 5. Pooled InstancedMesh Studio Light Motes (Zero GC in render loop)
    const MOTE_COUNT = 44;
    const moteGeo = new THREE.OctahedronGeometry(0.06, 0);
    const moteMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const moteMesh = new THREE.InstancedMesh(moteGeo, moteMat, MOTE_COUNT);
    moteMesh.frustumCulled = false;
    scene.add(moteMesh);

    const moteData = Array.from({ length: MOTE_COUNT }, (_, i) => {
      const angle = (i / MOTE_COUNT) * Math.PI * 2;
      const radius = 2.4 + ((i * 37) % 100) / 14;
      return {
        x: Math.cos(angle) * radius,
        y: ((i * 53) % 100) / 14 + 0.5,
        z: Math.sin(angle) * radius - 1.5,
        speed: 0.22 + ((i * 19) % 10) * 0.035,
        scale: 0.6 + ((i * 13) % 10) * 0.08,
        driftPhase: i * 0.7,
      };
    });

    // Pre-allocated scratch helpers (zero GC in animation loop)
    const _dummyMat = new THREE.Matrix4();
    const _pos = new THREE.Vector3();
    const _quat = new THREE.Quaternion();
    const _scale = new THREE.Vector3();
    const _targetColorA = new THREE.Color();
    const _targetColorB = new THREE.Color();
    const _lookTarget = new THREE.Vector3(0, 2.35, 0);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastNow = performance.now();
    let elapsed = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 8);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 85);
          }
        };
        frameId = window.setTimeout(poll, 8);
      } else {
        frameId = window.setTimeout(cb, 95);
      }
    };

    const stepScene = (dt: number) => {
      const target = moodRef.current;
      elapsed += dt;
      const dampFactor = 1 - Math.exp(-3.4 * dt);

      _targetColorA.setHex(target.accentHex);
      _targetColorB.setHex(target.secondaryHex);

      dynamicAccentMat.color.lerp(_targetColorA, dampFactor);
      dynamicAccentMat.emissive.lerp(_targetColorA, dampFactor);
      accentPointLeft.color.lerp(_targetColorA, dampFactor);
      accentPointRight.color.lerp(_targetColorB, dampFactor);
      beamMatLeft.color.lerp(_targetColorA, dampFactor);
      beamMatRight.color.lerp(_targetColorB, dampFactor);
      ledScreenMat.emissive.lerp(_targetColorA, dampFactor * 0.6);

      beamMatLeft.opacity = THREE.MathUtils.lerp(
        beamMatLeft.opacity,
        target.beamIntensity,
        dampFactor
      );
      beamMatRight.opacity = THREE.MathUtils.lerp(
        beamMatRight.opacity,
        target.beamIntensity * 0.9,
        dampFactor
      );

      // Gentle camera dolly pan with exponential damping
      const panX = reducedMotion ? 0 : Math.sin(elapsed * 0.24) * 0.65;
      camera.position.x = THREE.MathUtils.lerp(
        camera.position.x,
        target.camX + panX,
        dampFactor
      );
      camera.position.y = THREE.MathUtils.lerp(
        camera.position.y,
        target.camY,
        dampFactor
      );
      camera.position.z = THREE.MathUtils.lerp(
        camera.position.z,
        target.camZ,
        dampFactor
      );
      _lookTarget.y = THREE.MathUtils.lerp(
        _lookTarget.y,
        target.lookY,
        dampFactor
      );
      camera.lookAt(_lookTarget);

      // Sweep overhead spotlights
      for (let i = 0; i < spotlights.length; i += 1) {
        const s = spotlights[i];
        const swing = reducedMotion
          ? 0
          : Math.sin(elapsed * target.sweepSpeed + s.phaseOffset) * 0.26;
        s.pivot.rotation.z = s.baseZRot + swing;
      }

      // Advance floating light motes
      for (let i = 0; i < MOTE_COUNT; i += 1) {
        const m = moteData[i];
        if (!reducedMotion) {
          m.y += dt * m.speed * target.moteSpeed;
          if (m.y > 7.8) m.y = 0.4;
        }
        const wobble = reducedMotion
          ? 0
          : Math.sin(elapsed * 0.9 + m.driftPhase) * 0.25;
        _pos.set(m.x + wobble, m.y, m.z);
        _scale.setScalar(m.scale);
        _dummyMat.compose(_pos, _quat, _scale);
        moteMesh.setMatrixAt(i, _dummyMat);
      }
      moteMesh.instanceMatrix.needsUpdate = true;
    };

    const renderOnce = () => {
      if (disposed) return;
      stepScene(0.05);
      renderer.render(scene, camera);
    };

    phaseChangedCallbackRef.current = () => {
      if (reducedMotion) {
        renderOnce();
      }
    };

    const tick = () => {
      if (disposed) return;
      if (document.hidden) {
        frameId = window.setTimeout(tick, 300);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      stepScene(dt);
      renderer.render(scene, camera);

      if (reducedMotion) return;
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (reducedMotion) {
      renderOnce();
    } else {
      tick();
    }

    const handleResize = () => {
      if (disposed || !mountEl) return;
      const w = mountEl.clientWidth || window.innerWidth || 1280;
      const h = mountEl.clientHeight || window.innerHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (reducedMotion) renderOnce();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(mountEl);

    const handleVisibility = () => {
      if (!document.hidden && !reducedMotion && !disposed) {
        lastNow = performance.now();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      phaseChangedCallbackRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      floorAlbedo.dispose();
      floorRough.dispose();
      ledWallTex.dispose();
      contactShadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    };
  }, [forceFallbackStage]);

  if (webglFailed || forceFallbackStage) {
    return (
      <StudioFallbackBackdrop
        phase={phase}
        lastOutcome={lastOutcome}
        isUrgent={isUrgent}
        isPlayerChampion={isPlayerChampion}
      />
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="studio-webgl-stage"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 h-full w-full overflow-hidden"
    />
  );
};
