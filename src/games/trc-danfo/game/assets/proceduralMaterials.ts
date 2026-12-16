/**
 * TRC Danfo — Procedural PBR Textures & Shared Material Library
 * 100% zero-404 procedural CanvasTexture generators with proper SRGBColorSpace & anisotropy.
 */

import * as THREE from 'three';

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
    dispose() {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };

  return lib;
}
