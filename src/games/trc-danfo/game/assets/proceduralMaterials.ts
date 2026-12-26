/**
 * TRC Danfo — Procedural PBR Textures & Shared Material Library
 * 100% zero-404 procedural CanvasTexture generators with proper SRGBColorSpace & anisotropy.
 */

import * as THREE from 'three';
import { makeLagosUrbanGroundTexture } from '../roads/lagosRoadMaterials';

export interface V5MaterialSet {
  asphalt: THREE.MeshStandardMaterial;
  junctionAsphalt: THREE.MeshStandardMaterial;
  laneMarking: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  drainage: THREE.MeshStandardMaterial;
  lateriteGround: THREE.MeshStandardMaterial;
  landuseUrban: THREE.MeshStandardMaterial;
  landuseGreen: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  flyoverConcrete: THREE.MeshStandardMaterial;
  railBallast: THREE.MeshStandardMaterial;
  railPlatform: THREE.MeshStandardMaterial;
  terminalFacade: THREE.MeshStandardMaterial;
  bldgResWarm: THREE.MeshStandardMaterial;
  bldgResCool: THREE.MeshStandardMaterial;
  bldgIndustrial: THREE.MeshStandardMaterial;
  // Extended V9 shared PBR material palette (zero flat untextured surfaces)
  wallOchre: THREE.MeshStandardMaterial;
  wallTerracotta: THREE.MeshStandardMaterial;
  wallMint: THREE.MeshStandardMaterial;
  wallBlock: THREE.MeshStandardMaterial;
  roofZinc: THREE.MeshStandardMaterial;
  roofRust: THREE.MeshStandardMaterial;
  roofRed: THREE.MeshStandardMaterial;
  roofBlue: THREE.MeshStandardMaterial;
  roofGreen: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  glassTinted: THREE.MeshStandardMaterial;
  shopShutter: THREE.MeshStandardMaterial;
  brtYellow: THREE.MeshStandardMaterial;
  brtBlue: THREE.MeshStandardMaterial;
  danfoOrange: THREE.MeshStandardMaterial;
  tarpRed: THREE.MeshStandardMaterial;
  tarpBlue: THREE.MeshStandardMaterial;
  tarpGreen: THREE.MeshStandardMaterial;
  tarpYellow: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  foliageDeep: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  vehicleSilver: THREE.MeshStandardMaterial;
  vehicleWhite: THREE.MeshStandardMaterial;
  vehicleDark: THREE.MeshStandardMaterial;
  signDark: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  produce: THREE.MeshStandardMaterial;
  tankBlue: THREE.MeshStandardMaterial;
  termTeal: THREE.MeshStandardMaterial;
}

export interface MaterialLibrary {
  asphalt: THREE.MeshStandardMaterial;
  asphaltWet: THREE.MeshStandardMaterial;
  bridgeDeck: THREE.MeshStandardMaterial;
  sidewalk: THREE.MeshStandardMaterial;
  lagoonWater: THREE.MeshStandardMaterial;
  floodWater: THREE.MeshStandardMaterial;
  grassGround: THREE.MeshStandardMaterial;
  danfoYellow: THREE.MeshStandardMaterial;
  danfoBlackStripe: THREE.MeshStandardMaterial;
  koropeWhite: THREE.MeshStandardMaterial;
  koropeTrim: THREE.MeshStandardMaterial;
  kekeYellow: THREE.MeshStandardMaterial;
  kekeGreenCanopy: THREE.MeshStandardMaterial;
  transitBlue: THREE.MeshStandardMaterial;
  rubberTyre: THREE.MeshStandardMaterial;
  alloyRim: THREE.MeshStandardMaterial;
  darkChassis: THREE.MeshStandardMaterial;
  chromeTrim: THREE.MeshStandardMaterial;
  vehicleGlass: THREE.MeshStandardMaterial;
  interiorFabric: THREE.MeshStandardMaterial;
  dashboardPlastic: THREE.MeshStandardMaterial;
  headlightOn: THREE.MeshStandardMaterial;
  headlightOff: THREE.MeshStandardMaterial;
  taillightNormal: THREE.MeshStandardMaterial;
  taillightBrake: THREE.MeshStandardMaterial;
  indicatorAmber: THREE.MeshStandardMaterial;
  concreteBridge: THREE.MeshStandardMaterial;
  carterSteel: THREE.MeshStandardMaterial;
  corrugatedRoof: THREE.MeshStandardMaterial;
  islandGlassTower: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  streetlightBulb: THREE.MeshStandardMaterial;
  buildingFacades: THREE.MeshStandardMaterial[];
  windowEmissive: THREE.MeshStandardMaterial;
  v5Materials: V5MaterialSet;
  dispose: () => void;
}

function makeAsphaltTexture(maxAniso: number, withBrtStripe = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Base weathered Nigerian asphalt
  ctx.fillStyle = '#2d3035';
  ctx.fillRect(0, 0, 512, 512);

  // Aggregate mineral noise
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 35 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tyre wear tracks
  ctx.fillStyle = 'rgba(18, 20, 24, 0.25)';
  ctx.fillRect(92, 0, 48, 512);
  ctx.fillRect(172, 0, 48, 512);
  ctx.fillRect(292, 0, 48, 512);
  ctx.fillRect(372, 0, 48, 512);

  // Outer white shoulder lines
  ctx.fillStyle = 'rgba(236, 236, 228, 0.85)';
  ctx.fillRect(14, 0, 8, 512);
  ctx.fillRect(490, 0, 8, 512);

  // Center double yellow median divider
  ctx.fillStyle = '#d9a416';
  ctx.fillRect(248, 0, 6, 512);
  ctx.fillRect(258, 0, 6, 512);

  // Dashed lane lines
  ctx.fillStyle = 'rgba(235, 235, 225, 0.78)';
  for (let y = 16; y < 512; y += 96) {
    ctx.fillRect(132, y, 6, 48);
    ctx.fillRect(374, y, 6, 48);
  }

  if (withBrtStripe) {
    ctx.fillStyle = 'rgba(185, 38, 38, 0.38)';
    ctx.fillRect(28, 0, 96, 512);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeBumpNoiseTexture(size = 256): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 90 + Math.floor(Math.random() * 120);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeBuildingFacadeTexture(
  baseHex: string,
  accentHex: string,
  maxAniso: number,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Stucco/plaster base
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 512);

  // Weathering rain streaks & subtle horizontal floor bands
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = 'rgba(0,0,0,0.04)';
    ctx.fillRect(Math.random() * 256, Math.random() * 512, 3, 18);
  }

  ctx.fillStyle = accentHex;
  for (let y = 0; y < 512; y += 102) {
    ctx.fillRect(0, y, 256, 12);
  }

  // Ground floor Nigerian commercial shopfront shutters
  ctx.fillStyle = '#272c35';
  ctx.fillRect(14, 412, 104, 92);
  ctx.fillRect(138, 412, 104, 92);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  for (let sy = 420; sy < 502; sy += 10) {
    ctx.beginPath();
    ctx.moveTo(16, sy);
    ctx.lineTo(116, sy);
    ctx.moveTo(140, sy);
    ctx.lineTo(240, sy);
    ctx.stroke();
  }

  // Upper floor windows with concrete frames
  for (let row = 0; row < 4; row++) {
    const wy = 24 + row * 98;
    for (let col = 0; col < 3; col++) {
      const wx = 18 + col * 80;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(wx - 4, wy - 4, 62, 54);
      ctx.fillStyle = '#263445';
      ctx.fillRect(wx, wy, 54, 46);
      // Window mullions
      ctx.fillStyle = '#9aa3ad';
      ctx.fillRect(wx + 25, wy, 4, 46);
      ctx.fillRect(wx, wy + 22, 54, 3);
      // Balcony ledge
      ctx.fillStyle = accentHex;
      ctx.fillRect(wx - 6, wy + 46, 66, 7);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeLagoonWaterTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#183c4c';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(62, 126, 148, 0.25)' : 'rgba(14, 36, 48, 0.25)';
    ctx.fillRect(0, y, 256, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 14);
  tex.anisotropy = maxAniso;
  return tex;
}

function makeTarmacTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#25282e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const v = 28 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeEarthTexture(baseHex: string, speckMin: number, speckMax: number, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const alpha = speckMin + Math.random() * (speckMax - speckMin);
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,235,210,${alpha * 0.7})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeTerminalFacadeTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  // Architectural precast concrete & dark steel cladding
  ctx.fillStyle = '#bfc5cc';
  ctx.fillRect(0, 0, 512, 512);
  // Roof parapet & iconic Lagos BRT yellow/charcoal fascia band
  ctx.fillStyle = '#1b1f26';
  ctx.fillRect(0, 0, 512, 42);
  ctx.fillStyle = '#f4b806';
  ctx.fillRect(0, 42, 512, 22);
  ctx.fillStyle = '#242a34';
  ctx.fillRect(0, 64, 512, 14);
  // Tinted glass curtain-wall bays across concourse levels
  for (let row = 0; row < 2; row++) {
    const ry = 104 + row * 184;
    for (let col = 0; col < 4; col++) {
      const rx = 20 + col * 122;
      ctx.fillStyle = '#1c2c3d';
      ctx.fillRect(rx, ry, 100, 146);
      // Sky reflection gradient band inside glass
      ctx.fillStyle = 'rgba(130, 185, 225, 0.22)';
      ctx.fillRect(rx + 6, ry + 8, 88, 34);
      // Vertical steel mullions
      ctx.fillStyle = '#4f5866';
      ctx.fillRect(rx + 32, ry, 4, 146);
      ctx.fillRect(rx + 66, ry, 4, 146);
      ctx.fillRect(rx, ry + 72, 100, 4);
    }
  }
  // Ground-level concrete plinth
  ctx.fillStyle = '#5a6069';
  ctx.fillRect(0, 472, 512, 40);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function makeIndustrialFacadeTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6f7782';
  ctx.fillRect(0, 0, 256, 256);
  // Vertical corrugated metal ribs
  for (let x = 0; x < 256; x += 12) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, 0, 4, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + 4, 0, 3, 256);
  }
  // High clerestory warehouse windows
  ctx.fillStyle = '#243140';
  for (let col = 0; col < 4; col++) {
    ctx.fillRect(14 + col * 60, 28, 44, 30);
  }
  // Loading bay shutter
  ctx.fillStyle = '#2e343d';
  ctx.fillRect(36, 150, 184, 104);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const asphaltTex = trackTex(makeAsphaltTexture(maxAniso, false));
  const bumpNoise = trackTex(makeBumpNoiseTexture(256));
  const lagoonTex = trackTex(makeLagoonWaterTexture(maxAniso));
  const contactTex = trackTex(makeContactShadowTexture());

  const buildingPalettes: [string, string][] = [
    ['#d7c5a5', '#a68c64'], // Lagos sandy cream & ochre
    ['#c99c74', '#8f5f3c'], // Terracotta plaster
    ['#c9d0d6', '#7a8a99'], // Commercial grey-blue
    ['#d9c08a', '#355c47'], // Yellow-cream with green trim
    ['#b8aea0', '#70685c'], // Weathered concrete plaza
    ['#d3b4a4', '#8c4b3b'], // Warm coral commercial block
  ];

  const buildingFacades = buildingPalettes.map(([base, accent]) => {
    const tex = trackTex(makeBuildingFacadeTexture(base, accent, maxAniso));
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: 0xffffff,
        roughness: 0.86,
        metalness: 0.04,
        bumpMap: bumpNoise,
        bumpScale: 0.03,
      }),
    );
  });

  const v5TarmacTex = trackTex(makeTarmacTexture(maxAniso));
  const v5LateriteTex = trackTex(
    makeLagosUrbanGroundTexture(maxAniso) ?? makeEarthTexture('#6b5848', 0.08, 0.2, maxAniso),
  );
  const v5UrbanTex = v5LateriteTex;
  const v5GreenTex = trackTex(makeEarthTexture('#2f5d34', 0.06, 0.16, maxAniso));
  const v5SidewalkTex = trackTex(makeEarthTexture('#8c9198', 0.04, 0.1, maxAniso));
  const v5TerminalTex = trackTex(makeTerminalFacadeTexture(maxAniso));
  const v5BldgWarmTex = trackTex(makeBuildingFacadeTexture('#cdb593', '#8c6943', maxAniso));
  const v5BldgCoolTex = trackTex(makeBuildingFacadeTexture('#bcc5ce', '#6b7b8c', maxAniso));
  const v5IndustrialTex = trackTex(makeIndustrialFacadeTexture(maxAniso));

  const v5Materials: V5MaterialSet = {
    asphalt: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5TarmacTex,
        roughness: 0.88,
        metalness: 0.04,
        bumpMap: bumpNoise,
        bumpScale: 0.025,
      }),
    ),
    junctionAsphalt: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5TarmacTex,
        color: 0xd8dce2,
        roughness: 0.86,
        metalness: 0.04,
        bumpMap: bumpNoise,
        bumpScale: 0.025,
      }),
    ),
    laneMarking: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf2ede0,
        roughness: 0.62,
        metalness: 0.02,
      }),
    ),
    sidewalk: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5SidewalkTex,
        roughness: 0.86,
        metalness: 0.03,
        bumpMap: bumpNoise,
        bumpScale: 0.02,
      }),
    ),
    drainage: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b3f47,
        roughness: 0.9,
        metalness: 0.05,
      }),
    ),
    lateriteGround: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5LateriteTex,
        roughness: 0.94,
        metalness: 0.0,
      }),
    ),
    landuseUrban: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5UrbanTex,
        roughness: 0.92,
        metalness: 0.02,
      }),
    ),
    landuseGreen: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5GreenTex,
        roughness: 0.9,
        metalness: 0.0,
      }),
    ),
    water: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a4454,
        roughness: 0.24,
        metalness: 0.22,
      }),
    ),
    flyoverConcrete: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5SidewalkTex,
        color: 0xc2c6cc,
        roughness: 0.82,
        metalness: 0.05,
        bumpMap: bumpNoise,
        bumpScale: 0.03,
      }),
    ),
    railBallast: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5UrbanTex,
        color: 0x7a6c5d,
        roughness: 0.95,
        metalness: 0.02,
      }),
    ),
    railPlatform: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5SidewalkTex,
        color: 0xb8b2a6,
        roughness: 0.82,
        metalness: 0.04,
      }),
    ),
    terminalFacade: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5TerminalTex,
        roughness: 0.45,
        metalness: 0.22,
        bumpMap: bumpNoise,
        bumpScale: 0.015,
      }),
    ),
    bldgResWarm: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5BldgWarmTex,
        roughness: 0.8,
        metalness: 0.03,
        bumpMap: bumpNoise,
        bumpScale: 0.02,
      }),
    ),
    bldgResCool: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5BldgCoolTex,
        roughness: 0.78,
        metalness: 0.05,
        bumpMap: bumpNoise,
        bumpScale: 0.02,
      }),
    ),
    bldgIndustrial: trackMat(
      new THREE.MeshStandardMaterial({
        map: v5IndustrialTex,
        roughness: 0.68,
        metalness: 0.24,
        bumpMap: bumpNoise,
        bumpScale: 0.025,
      }),
    ),
    wallOchre: trackMat(new THREE.MeshStandardMaterial({ map: trackTex(makeBuildingFacadeTexture('#cfa052', '#8f692f', maxAniso)), roughness: 0.82, metalness: 0.02, bumpMap: bumpNoise, bumpScale: 0.02 })),
    wallTerracotta: trackMat(new THREE.MeshStandardMaterial({ map: trackTex(makeBuildingFacadeTexture('#b85c42', '#7a3828', maxAniso)), roughness: 0.84, metalness: 0.02, bumpMap: bumpNoise, bumpScale: 0.02 })),
    wallMint: trackMat(new THREE.MeshStandardMaterial({ map: trackTex(makeBuildingFacadeTexture('#a4bfa9', '#67826c', maxAniso)), roughness: 0.82, metalness: 0.02, bumpMap: bumpNoise, bumpScale: 0.02 })),
    wallBlock: trackMat(new THREE.MeshStandardMaterial({ map: v5SidewalkTex, color: 0x8b8984, roughness: 0.92, metalness: 0.02, bumpMap: bumpNoise, bumpScale: 0.03 })),
    roofZinc: trackMat(new THREE.MeshStandardMaterial({ map: v5IndustrialTex, color: 0x9aa0a8, roughness: 0.52, metalness: 0.52 })),
    roofRust: trackMat(new THREE.MeshStandardMaterial({ map: v5IndustrialTex, color: 0x8a4d36, roughness: 0.78, metalness: 0.25 })),
    roofRed: trackMat(new THREE.MeshStandardMaterial({ map: v5IndustrialTex, color: 0x942f26, roughness: 0.58, metalness: 0.16 })),
    roofBlue: trackMat(new THREE.MeshStandardMaterial({ map: v5IndustrialTex, color: 0x264c80, roughness: 0.52, metalness: 0.24 })),
    roofGreen: trackMat(new THREE.MeshStandardMaterial({ map: v5IndustrialTex, color: 0x24603a, roughness: 0.54, metalness: 0.2 })),
    steelDark: trackMat(new THREE.MeshStandardMaterial({ color: 0x2b3038, roughness: 0.48, metalness: 0.62 })),
    glassTinted: trackMat(new THREE.MeshStandardMaterial({ color: 0x2b485e, roughness: 0.15, metalness: 0.38 })),
    shopShutter: trackMat(new THREE.MeshStandardMaterial({ map: v5IndustrialTex, color: 0x565d66, roughness: 0.5, metalness: 0.55 })),
    brtYellow: trackMat(new THREE.MeshStandardMaterial({ color: 0xf2b70d, roughness: 0.38, metalness: 0.12 })),
    brtBlue: trackMat(new THREE.MeshStandardMaterial({ color: 0x1652a3, roughness: 0.4, metalness: 0.12 })),
    danfoOrange: trackMat(new THREE.MeshStandardMaterial({ color: 0xeb6c10, roughness: 0.42, metalness: 0.1 })),
    tarpRed: trackMat(new THREE.MeshStandardMaterial({ color: 0xc22a2a, roughness: 0.8, metalness: 0.02 })),
    tarpBlue: trackMat(new THREE.MeshStandardMaterial({ color: 0x2457b8, roughness: 0.8, metalness: 0.02 })),
    tarpGreen: trackMat(new THREE.MeshStandardMaterial({ color: 0x248542, roughness: 0.8, metalness: 0.02 })),
    tarpYellow: trackMat(new THREE.MeshStandardMaterial({ color: 0xebbd1a, roughness: 0.8, metalness: 0.02 })),
    wood: trackMat(new THREE.MeshStandardMaterial({ map: v5LateriteTex, color: 0x7c5434, roughness: 0.9, metalness: 0.0 })),
    foliage: trackMat(new THREE.MeshStandardMaterial({ map: v5GreenTex, color: 0x458038, roughness: 0.86, metalness: 0.0 })),
    foliageDeep: trackMat(new THREE.MeshStandardMaterial({ map: v5GreenTex, color: 0x2a5724, roughness: 0.88, metalness: 0.0 })),
    lampGlow: trackMat(new THREE.MeshStandardMaterial({ color: 0xffe8a8, emissive: 0xffc855, emissiveIntensity: 1.4, roughness: 0.25 })),
    tyre: trackMat(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0.04 })),
    vehicleSilver: trackMat(new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.32, metalness: 0.55 })),
    vehicleWhite: trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e6e0, roughness: 0.36, metalness: 0.18 })),
    vehicleDark: trackMat(new THREE.MeshStandardMaterial({ color: 0x232830, roughness: 0.38, metalness: 0.45 })),
    signDark: trackMat(new THREE.MeshStandardMaterial({ color: 0x171c26, roughness: 0.45, metalness: 0.2 })),
    skin: trackMat(new THREE.MeshStandardMaterial({ color: 0x523120, roughness: 0.72, metalness: 0.0 })),
    produce: trackMat(new THREE.MeshStandardMaterial({ color: 0xc76220, roughness: 0.82, metalness: 0.0 })),
    tankBlue: trackMat(new THREE.MeshStandardMaterial({ color: 0x1757ad, roughness: 0.42, metalness: 0.08 })),
    termTeal: trackMat(new THREE.MeshStandardMaterial({ color: 0x1b6c7a, roughness: 0.46, metalness: 0.22 })),
  };

  const lib: MaterialLibrary = {
    asphalt: trackMat(
      new THREE.MeshStandardMaterial({
        map: asphaltTex,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.05,
        bumpMap: bumpNoise,
        bumpScale: 0.04,
      }),
    ),
    asphaltWet: trackMat(
      new THREE.MeshStandardMaterial({
        map: asphaltTex,
        color: 0xdddddd,
        roughness: 0.2,
        metalness: 0.18,
        bumpMap: bumpNoise,
        bumpScale: 0.02,
      }),
    ),
    bridgeDeck: trackMat(
      new THREE.MeshStandardMaterial({
        map: asphaltTex,
        color: 0xf4f4f4,
        roughness: 0.82,
        metalness: 0.06,
      }),
    ),
    sidewalk: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x99958d,
        roughness: 0.92,
        metalness: 0.02,
        bumpMap: bumpNoise,
        bumpScale: 0.025,
      }),
    ),
    lagoonWater: trackMat(
      new THREE.MeshStandardMaterial({
        map: lagoonTex,
        color: 0xffffff,
        roughness: 0.18,
        metalness: 0.28,
      }),
    ),
    floodWater: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4b4333,
        roughness: 0.12,
        metalness: 0.22,
        transparent: true,
        opacity: 0.72,
      }),
    ),
    grassGround: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4c5838,
        roughness: 0.95,
        metalness: 0.0,
        bumpMap: bumpNoise,
        bumpScale: 0.05,
      }),
    ),
    danfoYellow: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf0b20c,
        roughness: 0.42,
        metalness: 0.18,
      }),
    ),
    danfoBlackStripe: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16181c,
        roughness: 0.68,
        metalness: 0.08,
      }),
    ),
    koropeWhite: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xebeef2,
        roughness: 0.34,
        metalness: 0.16,
      }),
    ),
    koropeTrim: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x185c8a,
        roughness: 0.48,
        metalness: 0.12,
      }),
    ),
    kekeYellow: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.38,
        metalness: 0.22,
      }),
    ),
    kekeGreenCanopy: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x155e36,
        roughness: 0.85,
        metalness: 0.02,
      }),
    ),
    transitBlue: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e5aa8,
        roughness: 0.36,
        metalness: 0.22,
      }),
    ),
    rubberTyre: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a1c20,
        roughness: 0.92,
        metalness: 0.03,
      }),
    ),
    alloyRim: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc8ced6,
        roughness: 0.28,
        metalness: 0.82,
      }),
    ),
    darkChassis: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x202328,
        roughness: 0.78,
        metalness: 0.28,
      }),
    ),
    chromeTrim: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xdce2e8,
        roughness: 0.18,
        metalness: 0.9,
      }),
    ),
    vehicleGlass: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7ea5b8,
        roughness: 0.12,
        metalness: 0.15,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    ),
    interiorFabric: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4c3728,
        roughness: 0.9,
        metalness: 0.0,
      }),
    ),
    dashboardPlastic: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262930,
        roughness: 0.75,
        metalness: 0.06,
      }),
    ),
    headlightOn: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: 0xffe49e,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      }),
    ),
    headlightOff: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd4dce0,
        roughness: 0.2,
        metalness: 0.3,
      }),
    ),
    taillightNormal: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0x660b0b,
        emissiveIntensity: 0.65,
        roughness: 0.25,
      }),
    ),
    taillightBrake: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff2222,
        emissive: 0xff1111,
        emissiveIntensity: 2.5,
        roughness: 0.2,
      }),
    ),
    indicatorAmber: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.15,
        roughness: 0.25,
      }),
    ),
    concreteBridge: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9d9990,
        roughness: 0.88,
        metalness: 0.04,
        bumpMap: bumpNoise,
        bumpScale: 0.03,
      }),
    ),
    carterSteel: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x52616b,
        roughness: 0.55,
        metalness: 0.62,
      }),
    ),
    corrugatedRoof: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7c4632,
        roughness: 0.72,
        metalness: 0.35,
        bumpMap: bumpNoise,
        bumpScale: 0.04,
      }),
    ),
    islandGlassTower: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b637c,
        roughness: 0.16,
        metalness: 0.72,
      }),
    ),
    contactShadow: trackMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.48,
      }),
    ),
    streetlightBulb: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe4a0,
        emissive: 0xffbe55,
        emissiveIntensity: 0.2,
        roughness: 0.2,
      }),
    ),
    buildingFacades,
    windowEmissive: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff0c2,
        emissive: 0xffcf70,
        emissiveIntensity: 0.05,
        roughness: 0.3,
      }),
    ),
    v5Materials,
    dispose() {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };

  return lib;
}
