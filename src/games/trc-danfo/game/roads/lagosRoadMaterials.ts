/**
 * TRC Danfo — Realistic Lagos Asphalt, Kerb, Drainage, Sidewalk & Urban Ground Materials
 *
 * Shared procedural PBR material system with:
 * - Differentiated expressway, urban arterial, residential/patched, and junction asphalt
 * - Weathered aggregate, tyre wheel-track polish, resurfacing patches, cracks & potholes
 * - Lagos alternating black-and-white painted kerbs, open/covered drainage gutters,
 *   concrete paving sidewalks, compacted reddish-brown laterite verges, and concrete barriers
 * - Dynamic rainy-season wet asphalt sheen & standing rainwater puddles
 * - Developed Lagos urban ground fabric (replacing flat beige ground planes)
 */

import * as THREE from 'three';

export interface LagosRoadMaterialSet {
  expresswayAsphalt: THREE.MeshStandardMaterial;
  urbanAsphalt: THREE.MeshStandardMaterial;
  residentialAsphalt: THREE.MeshStandardMaterial;
  junctionAsphalt: THREE.MeshStandardMaterial;
  kerbPainted: THREE.MeshStandardMaterial;
  kerbConcrete: THREE.MeshStandardMaterial;
  drainageGutter: THREE.MeshStandardMaterial;
  drainageCover: THREE.MeshStandardMaterial;
  sidewalkPaver: THREE.MeshStandardMaterial;
  shoulderVerge: THREE.MeshStandardMaterial;
  medianBarrier: THREE.MeshStandardMaterial;
  bridgeConcrete: THREE.MeshStandardMaterial;
  markingWhite: THREE.MeshStandardMaterial;
  markingYellow: THREE.MeshStandardMaterial;
  brtTint: THREE.MeshStandardMaterial;
  potholePatch: THREE.MeshStandardMaterial;
  wetPuddle: THREE.MeshStandardMaterial;
  updateWeather: (isRaining: boolean, isHeavyRain: boolean) => void;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hasCanvas2D(): boolean {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function makeSeededCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (!hasCanvas2D()) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAniso: number,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltCanvasTexture(
  tier: 'expressway' | 'urban' | 'residential' | 'junction',
  maxAniso: number,
): THREE.CanvasTexture | null {
  const size = 512;
  const pair = makeSeededCanvas(size, size);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(
    tier === 'expressway' ? 101 : tier === 'urban' ? 202 : tier === 'residential' ? 303 : 404,
  );

  // 1. Base tarmac tone differentiated by Lagos road class
  const baseColor =
    tier === 'expressway'
      ? '#24282f'
      : tier === 'junction'
        ? '#282c33'
        : tier === 'urban'
          ? '#32363e'
          : '#3e4147';
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  // 2. Large-scale weathered sun-fade & oil blotches
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 28 + rand() * 88;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const dark = rand() > 0.45;
    g.addColorStop(0, dark ? 'rgba(12,14,18,0.16)' : 'rgba(130,126,118,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // 3. Crushed granite aggregate speckle
  const specks = tier === 'expressway' ? 11000 : 14000;
  for (let i = 0; i < specks; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v =
      tier === 'expressway'
        ? 26 + Math.floor(rand() * 34)
        : tier === 'residential'
          ? 42 + Math.floor(rand() * 44)
          : 34 + Math.floor(rand() * 38);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    const s = rand() > 0.7 ? 2 : 1.3;
    ctx.fillRect(x, y, s, s);
  }

  // 4. Longitudinal tyre wheel-track wear ruts (especially visible on expressways & arterials)
  if (tier === 'expressway' || tier === 'urban') {
    const rutAlpha = tier === 'expressway' ? 0.24 : 0.16;
    ctx.fillStyle = `rgba(14,16,20,${rutAlpha})`;
    for (const rx of [68, 152, 312, 396]) {
      ctx.fillRect(rx, 0, 42, size);
    }
    // Subtle tar seam lines along paving joints
    ctx.strokeStyle = 'rgba(10,12,15,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, 0);
    ctx.lineTo(size * 0.5, size);
    ctx.stroke();
  }

  // 5. Resurfacing patches & bitumen repairs (prominent on residential & urban streets)
  const patchCount = tier === 'residential' ? 6 : tier === 'urban' ? 3 : 1;
  for (let p = 0; p < patchCount; p++) {
    const pw = 54 + rand() * 110;
    const ph = 46 + rand() * 120;
    const px = rand() * (size - pw);
    const py = rand() * (size - ph);
    ctx.fillStyle = tier === 'residential' ? 'rgba(24,26,30,0.58)' : 'rgba(20,22,26,0.38)';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(10,11,13,0.65)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(px, py, pw, ph);
  }

  // 6. Alligator / longitudinal tarmac cracks
  const crackCount = tier === 'residential' ? 16 : tier === 'urban' ? 9 : 3;
  ctx.strokeStyle = 'rgba(12,13,16,0.68)';
  for (let c = 0; c < crackCount; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const steps = 6 + Math.floor(rand() * 10);
    for (let s = 0; s < steps; s++) {
      cx += (rand() - 0.5) * 32;
      cy += (rand() - 0.3) * 34;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // 7. Laterite dust & grit along edges of residential & urban roads
  if (tier === 'residential' || tier === 'urban') {
    const dustAlpha = tier === 'residential' ? 0.22 : 0.12;
    const leftDust = ctx.createLinearGradient(0, 0, 56, 0);
    leftDust.addColorStop(0, `rgba(138,94,62,${dustAlpha})`);
    leftDust.addColorStop(1, 'rgba(138,94,62,0)');
    ctx.fillStyle = leftDust;
    ctx.fillRect(0, 0, 56, size);

    const rightDust = ctx.createLinearGradient(size, 0, size - 56, 0);
    rightDust.addColorStop(0, `rgba(138,94,62,${dustAlpha})`);
    rightDust.addColorStop(1, 'rgba(138,94,62,0)');
    ctx.fillStyle = rightDust;
    ctx.fillRect(size - 56, 0, 56, size);
  }

  // 8. Cross-directional tyre scuffs on junctions
  if (tier === 'junction') {
    ctx.strokeStyle = 'rgba(12,14,18,0.22)';
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 5 + rand() * 7;
      ctx.beginPath();
      const sx = rand() * size;
      const sy = rand() * size;
      ctx.arc(sx, sy, 60 + rand() * 90, rand() * Math.PI, rand() * Math.PI + 1.2);
      ctx.stroke();
    }
  }

  return finalizeTexture(canvas, maxAniso, true);
}

function createAsphaltBumpTexture(maxAniso: number): THREE.CanvasTexture | null {
  const size = 256;
  const pair = makeSeededCanvas(size, size);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(909);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 96 + Math.floor(rand() * 115);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, maxAniso, false);
}

function createPaintedKerbTexture(maxAniso: number): THREE.CanvasTexture | null {
  const pair = makeSeededCanvas(512, 128);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(515);

  // Iconic Lagos alternating black-and-white painted concrete kerb blocks
  const blockW = 128;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dbd6ca' : '#1e2126';
    ctx.fillRect(i * blockW, 0, blockW, 128);
    // Block mortar joint
    ctx.fillStyle = 'rgba(15,17,20,0.65)';
    ctx.fillRect(i * blockW, 0, 4, 128);
  }
  // Weathering & reddish Lagos laterite splash near road level
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(92,66,44,0.14)' : 'rgba(25,27,30,0.12)';
    ctx.fillRect(rand() * 512, rand() * 128, 3, 3);
  }
  const grime = ctx.createLinearGradient(0, 88, 0, 128);
  grime.addColorStop(0, 'rgba(72,54,38,0)');
  grime.addColorStop(1, 'rgba(72,54,38,0.45)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, 88, 512, 40);

  return finalizeTexture(canvas, maxAniso, true);
}

function createSidewalkPaverTexture(maxAniso: number): THREE.CanvasTexture | null {
  const pair = makeSeededCanvas(512, 512);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(616);

  ctx.fillStyle = '#92918b';
  ctx.fillRect(0, 0, 512, 512);

  // Concrete paving slabs (4x4 grid)
  const tile = 128;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const shade = 136 + Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${shade},${shade - 1},${shade - 5})`;
      ctx.fillRect(col * tile + 3, row * tile + 3, tile - 6, tile - 6);
      ctx.strokeStyle = 'rgba(52,50,46,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(col * tile + 1.5, row * tile + 1.5, tile - 3, tile - 3);
    }
  }
  // Surface grain & tropical weathering
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(135,95,62,0.08)';
    ctx.fillRect(rand() * 512, rand() * 512, 2.5, 2.5);
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createDrainageGutterTexture(maxAniso: number): THREE.CanvasTexture | null {
  const pair = makeSeededCanvas(256, 256);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(717);

  // Concrete outer lips + dark recessed drainage channel down the center
  ctx.fillStyle = '#5c5d5a';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#24272a';
  ctx.fillRect(36, 0, 184, 256);
  ctx.fillStyle = '#181d1e';
  ctx.fillRect(68, 0, 120, 256);

  // Occasional drainage grate ribs
  ctx.fillStyle = '#363b40';
  for (let y = 16; y < 256; y += 64) {
    ctx.fillRect(40, y, 176, 6);
    ctx.fillRect(40, y + 12, 176, 6);
  }
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(rand() * 256, rand() * 256, 2, 3);
  }
  return finalizeTexture(canvas, maxAniso, true);
}

function createShoulderVergeTexture(maxAniso: number): THREE.CanvasTexture | null {
  const pair = makeSeededCanvas(512, 512);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(818);

  // Compacted reddish-brown Lagos laterite shoulder with gravel & grass tufts
  ctx.fillStyle = '#75533a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 36; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 24 + rand() * 68;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const kind = rand();
    g.addColorStop(
      0,
      kind < 0.35
        ? 'rgba(58,86,44,0.42)' // roadside tropical grass patch
        : kind < 0.7
          ? 'rgba(138,88,52,0.34)' // rich reddish laterite earth
          : 'rgba(84,82,78,0.35)', // gravel/concrete debris
    );
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 7000; i++) {
    const c = rand();
    ctx.fillStyle =
      c < 0.4 ? 'rgba(42,32,24,0.22)' : c < 0.75 ? 'rgba(165,118,80,0.18)' : 'rgba(62,92,46,0.24)';
    ctx.fillRect(rand() * 512, rand() * 512, 2.5, 2.5);
  }
  return finalizeTexture(canvas, maxAniso, true);
}

/**
 * Rich developed Lagos urban ground fabric texture (compound plots, concrete courtyards,
 * dark earth alleys, reddish laterite verges, drainage seams & greenery patches)
 * so the city surrounding the roads never looks like a flat beige plane.
 */
export function makeLagosUrbanGroundTexture(maxAniso: number): THREE.CanvasTexture | null {
  const pair = makeSeededCanvas(512, 512);
  if (!pair) return null;
  const { canvas, ctx } = pair;
  const rand = mulberry32(1337);

  // Compacted urban soil / weathered concrete base (never sterile flat beige)
  ctx.fillStyle = '#48433c';
  ctx.fillRect(0, 0, 512, 512);

  // Urban plot parcels (concrete compounds, laterite yards, dark tarmac forecourts, green tropical lots)
  const plotPalette = ['#68655e', '#5d5347', '#44464b', '#7b5438', '#3c5a34', '#5c5b57', '#6c5a46', '#46613d'];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const px = col * 128 + 6;
      const py = row * 128 + 6;
      const pw = 116;
      const ph = 116;
      ctx.fillStyle = plotPalette[(row * 5 + col * 3 + Math.floor(rand() * plotPalette.length)) % plotPalette.length];
      ctx.fillRect(px, py, pw, ph);
      // Compound perimeter wall / gutter seam
      ctx.strokeStyle = 'rgba(26,25,24,0.72)';
      ctx.lineWidth = 5;
      ctx.strokeRect(px, py, pw, ph);
      // Inner yard concrete pad, parked-lot paving, or tropical greenery patch
      const detailRoll = rand();
      if (detailRoll > 0.55) {
        ctx.fillStyle = 'rgba(138,136,130,0.38)';
        ctx.fillRect(px + 12, py + 12, pw - 24, ph - 24);
      } else if (detailRoll > 0.25) {
        ctx.fillStyle = 'rgba(48,82,40,0.45)';
        ctx.fillRect(px + 16, py + 16, pw - 32, ph - 32);
      } else {
        ctx.fillStyle = 'rgba(120,76,46,0.38)';
        ctx.fillRect(px + 10, py + 10, pw - 20, ph - 20);
      }
    }
  }

  // Inter-block drainage alleys & footpaths
  ctx.fillStyle = 'rgba(30,30,32,0.65)';
  for (let k = 0; k < 512; k += 128) {
    ctx.fillRect(k - 4, 0, 8, 512);
    ctx.fillRect(0, k - 4, 512, 8);
  }

  // Organic reddish-brown laterite & greenery grit so tiling never looks artificial
  for (let i = 0; i < 8000; i++) {
    const r = rand();
    ctx.fillStyle =
      r < 0.35
        ? 'rgba(30,28,26,0.16)'
        : r < 0.7
          ? 'rgba(128,86,56,0.14)'
          : 'rgba(64,92,48,0.16)';
    ctx.fillRect(rand() * 512, rand() * 512, 3, 3);
  }

  return finalizeTexture(canvas, maxAniso, true);
}

export function createLagosRoadMaterialSet(maxAniso = 4): LagosRoadMaterialSet {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t) textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const bumpTex = trackTex(createAsphaltBumpTexture(maxAniso));
  const expTex = trackTex(createAsphaltCanvasTexture('expressway', maxAniso));
  const urbTex = trackTex(createAsphaltCanvasTexture('urban', maxAniso));
  const resTex = trackTex(createAsphaltCanvasTexture('residential', maxAniso));
  const jctTex = trackTex(createAsphaltCanvasTexture('junction', maxAniso));
  const kerbTex = trackTex(createPaintedKerbTexture(maxAniso));
  const sidewalkTex = trackTex(createSidewalkPaverTexture(maxAniso));
  const drainTex = trackTex(createDrainageGutterTexture(maxAniso));
  const vergeTex = trackTex(createShoulderVergeTexture(maxAniso));

  const expresswayAsphalt = trackMat(
    new THREE.MeshStandardMaterial({
      ...(expTex ? { map: expTex } : {}),
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.06,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.035 } : {}),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const urbanAsphalt = trackMat(
    new THREE.MeshStandardMaterial({
      ...(urbTex ? { map: urbTex } : {}),
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.05,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.04 } : {}),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const residentialAsphalt = trackMat(
    new THREE.MeshStandardMaterial({
      ...(resTex ? { map: resTex } : {}),
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.04,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.05 } : {}),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const junctionAsphalt = trackMat(
    new THREE.MeshStandardMaterial({
      ...(jctTex ? { map: jctTex } : {}),
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.06,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.035 } : {}),
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const kerbPainted = trackMat(
    new THREE.MeshStandardMaterial({
      ...(kerbTex ? { map: kerbTex } : {}),
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.03,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.025 } : {}),
    }),
  );

  const kerbConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      ...(sidewalkTex ? { map: sidewalkTex } : {}),
      color: 0xb7b3aa,
      roughness: 0.88,
      metalness: 0.02,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.03 } : {}),
    }),
  );

  const drainageGutter = trackMat(
    new THREE.MeshStandardMaterial({
      ...(drainTex ? { map: drainTex } : {}),
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.08,
    }),
  );

  const drainageCover = trackMat(
    new THREE.MeshStandardMaterial({
      ...(sidewalkTex ? { map: sidewalkTex } : {}),
      color: 0x8e8d87,
      roughness: 0.86,
      metalness: 0.05,
    }),
  );

  const sidewalkPaver = trackMat(
    new THREE.MeshStandardMaterial({
      ...(sidewalkTex ? { map: sidewalkTex } : {}),
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.03,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.025 } : {}),
    }),
  );

  const shoulderVerge = trackMat(
    new THREE.MeshStandardMaterial({
      ...(vergeTex ? { map: vergeTex } : {}),
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.01,
    }),
  );

  const medianBarrier = trackMat(
    new THREE.MeshStandardMaterial({
      ...(kerbTex ? { map: kerbTex } : {}),
      color: 0xd0cec6,
      roughness: 0.8,
      metalness: 0.04,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.03 } : {}),
    }),
  );

  const bridgeConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      ...(sidewalkTex ? { map: sidewalkTex } : {}),
      color: 0xaeb2b8,
      roughness: 0.84,
      metalness: 0.06,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.03 } : {}),
    }),
  );

  const markingWhite = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xebe6d6,
      roughness: 0.62,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );

  const markingYellow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6ad14,
      roughness: 0.58,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );

  const brtTint = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x992c28,
      roughness: 0.78,
      metalness: 0.04,
      transparent: true,
      opacity: 0.34,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  const potholePatch = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x15171b,
      roughness: 0.92,
      metalness: 0.04,
      ...(bumpTex ? { bumpMap: bumpTex, bumpScale: 0.06 } : {}),
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
  );

  const wetPuddle = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7da0c2,
      emissive: 0x2c4a68,
      emissiveIntensity: 0.45,
      roughness: 0.03,
      metalness: 0.62,
      transparent: true,
      opacity: 0.0,
      visible: false,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    }),
  );

  let lastRainState: 'dry' | 'light' | 'heavy' = 'dry';

  return {
    expresswayAsphalt,
    urbanAsphalt,
    residentialAsphalt,
    junctionAsphalt,
    kerbPainted,
    kerbConcrete,
    drainageGutter,
    drainageCover,
    sidewalkPaver,
    shoulderVerge,
    medianBarrier,
    bridgeConcrete,
    markingWhite,
    markingYellow,
    brtTint,
    potholePatch,
    wetPuddle,
    updateWeather(isRaining: boolean, isHeavyRain: boolean) {
      const nextState: 'dry' | 'light' | 'heavy' = isHeavyRain
        ? 'heavy'
        : isRaining
          ? 'light'
          : 'dry';
      if (nextState === lastRainState) return;
      lastRainState = nextState;

      const dry = nextState === 'dry';
      const heavy = nextState === 'heavy';

      // Darken & add cool sky specular sheen to tarmac during rainy season so wet asphalt is unmistakably visible
      const wetTint = heavy ? 0x6c7c8f : isRaining ? 0x9aa8b8 : 0xffffff;
      const wetEmissive = dry ? 0x000000 : 0x192b3f;
      const wetEmissiveInt = heavy ? 0.34 : isRaining ? 0.16 : 0.0;

      expresswayAsphalt.roughness = heavy ? 0.08 : isRaining ? 0.22 : 0.84;
      expresswayAsphalt.metalness = heavy ? 0.44 : isRaining ? 0.24 : 0.06;
      expresswayAsphalt.color.setHex(wetTint);
      expresswayAsphalt.emissive.setHex(wetEmissive);
      expresswayAsphalt.emissiveIntensity = wetEmissiveInt;

      urbanAsphalt.roughness = heavy ? 0.1 : isRaining ? 0.24 : 0.86;
      urbanAsphalt.metalness = heavy ? 0.4 : isRaining ? 0.22 : 0.05;
      urbanAsphalt.color.setHex(wetTint);
      urbanAsphalt.emissive.setHex(wetEmissive);
      urbanAsphalt.emissiveIntensity = wetEmissiveInt;

      residentialAsphalt.roughness = heavy ? 0.16 : isRaining ? 0.3 : 0.9;
      residentialAsphalt.metalness = heavy ? 0.32 : isRaining ? 0.18 : 0.04;
      residentialAsphalt.color.setHex(wetTint);
      residentialAsphalt.emissive.setHex(wetEmissive);
      residentialAsphalt.emissiveIntensity = wetEmissiveInt * 0.8;

      junctionAsphalt.roughness = heavy ? 0.08 : isRaining ? 0.22 : 0.84;
      junctionAsphalt.metalness = heavy ? 0.44 : isRaining ? 0.24 : 0.06;
      junctionAsphalt.color.setHex(wetTint);
      junctionAsphalt.emissive.setHex(wetEmissive);
      junctionAsphalt.emissiveIntensity = wetEmissiveInt;

      sidewalkPaver.roughness = heavy ? 0.24 : isRaining ? 0.42 : 0.86;
      sidewalkPaver.color.setHex(heavy ? 0xa4b0be : isRaining ? 0xc4cdd6 : 0xffffff);

      drainageGutter.roughness = heavy ? 0.08 : isRaining ? 0.2 : 0.88;
      drainageGutter.metalness = heavy ? 0.45 : isRaining ? 0.25 : 0.08;
      drainageGutter.emissive.setHex(dry ? 0x000000 : 0x203b54);
      drainageGutter.emissiveIntensity = heavy ? 0.45 : isRaining ? 0.2 : 0.0;

      wetPuddle.opacity = heavy ? 0.82 : isRaining ? 0.52 : 0.0;
      wetPuddle.emissiveIntensity = heavy ? 0.58 : isRaining ? 0.3 : 0.0;
      wetPuddle.visible = !dry;
    },
    dispose() {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
