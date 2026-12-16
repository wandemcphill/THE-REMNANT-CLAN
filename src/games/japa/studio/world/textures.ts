import * as THREE from 'three';

export interface ProceduralTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  stuccoMap: THREE.CanvasTexture;
  woodFloorMap: THREE.CanvasTexture;
  cafeTileMap: THREE.CanvasTexture;
  officeSlateMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  towerFacadeMap: THREE.CanvasTexture;
  towerEmissiveMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  // 1. Asphalt diffuse + bump
  const [asphC, asphCtx] = makeCanvas(256, 256);
  const [asphBC, asphBCtx] = makeCanvas(256, 256);
  asphCtx.fillStyle = '#32353c';
  asphCtx.fillRect(0, 0, 256, 256);
  asphBCtx.fillStyle = '#808080';
  asphBCtx.fillRect(0, 0, 256, 256);

  // Deterministic pseudo-random aggregate speckle
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const v = 38 + Math.floor(rand() * 32);
    asphCtx.fillStyle = `rgb(${v},${v + 1},${v + 4})`;
    asphCtx.fillRect(x, y, 2, 2);
    const bv = 96 + Math.floor(rand() * 64);
    asphBCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    asphBCtx.fillRect(x, y, 2, 2);
  }
  // Subtle tire-wear tracks
  asphCtx.fillStyle = 'rgba(18, 20, 24, 0.18)';
  asphCtx.fillRect(46, 0, 32, 256);
  asphCtx.fillRect(178, 0, 32, 256);

  const asphaltMap = configureTexture(asphC, maxAnisotropy, true, 1, 12);
  const asphaltBump = configureTexture(asphBC, maxAnisotropy, false, 1, 12);

  // 2. Sidewalk concrete pavers
  const [swC, swCtx] = makeCanvas(256, 256);
  swCtx.fillStyle = '#b9b4aa';
  swCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const shade = 172 + Math.floor(rand() * 20);
      swCtx.fillStyle = `rgb(${shade},${shade - 3},${shade - 8})`;
      swCtx.fillRect(col * 64 + 2, row * 64 + 2, 60, 60);
    }
  }
  swCtx.strokeStyle = 'rgba(60, 58, 54, 0.45)';
  swCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    swCtx.beginPath();
    swCtx.moveTo(i, 0);
    swCtx.lineTo(i, 256);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.moveTo(0, i);
    swCtx.lineTo(256, i);
    swCtx.stroke();
  }
  const sidewalkMap = configureTexture(swC, maxAnisotropy, true, 2, 16);

  // 3. Architectural brick diffuse + bump
  const [brC, brCtx] = makeCanvas(256, 256);
  const [brBC, brBCtx] = makeCanvas(256, 256);
  brCtx.fillStyle = '#c8c0b4'; // mortar
  brCtx.fillRect(0, 0, 256, 256);
  brBCtx.fillStyle = '#505050';
  brBCtx.fillRect(0, 0, 256, 256);

  const brickH = 24;
  const brickW = 60;
  for (let row = 0; row < 11; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < 6; col++) {
      const bx = col * (brickW + 4) + offset;
      const by = row * (brickH + 4);
      const tone = 165 + Math.floor(rand() * 45);
      brCtx.fillStyle = `rgb(${tone},${Math.floor(tone * 0.86)},${Math.floor(tone * 0.78)})`;
      brCtx.fillRect(bx, by, brickW, brickH);
      brBCtx.fillStyle = `rgb(${190 + Math.floor(rand() * 35)},${190},${190})`;
      brBCtx.fillRect(bx, by, brickW, brickH);
    }
  }
  const brickMap = configureTexture(brC, maxAnisotropy, true, 3, 3);
  const brickBump = configureTexture(brBC, maxAnisotropy, false, 3, 3);

  // 4. Stucco / plaster architectural wall
  const [stC, stCtx] = makeCanvas(256, 256);
  stCtx.fillStyle = '#e2ddd3';
  stCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const v = 212 + Math.floor(rand() * 24);
    stCtx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.45)`;
    stCtx.fillRect(x, y, 3, 3);
  }
  // Subtle horizontal architectural reveal grooves
  stCtx.fillStyle = 'rgba(80, 75, 68, 0.14)';
  stCtx.fillRect(0, 62, 256, 2);
  stCtx.fillRect(0, 126, 256, 2);
  stCtx.fillRect(0, 190, 256, 2);
  const stuccoMap = configureTexture(stC, maxAnisotropy, true, 2, 2);

  // 5. Interior hardwood planks
  const [wdC, wdCtx] = makeCanvas(256, 256);
  wdCtx.fillStyle = '#8b613d';
  wdCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const baseR = 128 + Math.floor(rand() * 24);
    const baseG = Math.floor(baseR * 0.68);
    const baseB = Math.floor(baseR * 0.42);
    wdCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    wdCtx.fillRect(0, y + 1, 256, 30);
    // Grain streaks
    wdCtx.fillStyle = 'rgba(48, 28, 14, 0.15)';
    for (let g = 0; g < 6; g++) {
      wdCtx.fillRect(0, y + 4 + g * 4, 256, 1);
    }
    // Plank joint
    const joint = ((row * 91) % 200) + 24;
    wdCtx.fillStyle = 'rgba(35, 22, 12, 0.55)';
    wdCtx.fillRect(joint, y, 2, 32);
    wdCtx.fillRect(0, y, 256, 1.5);
  }
  const woodFloorMap = configureTexture(wdC, maxAnisotropy, true, 4, 4);

  // 6. Café warm terrazzo / checkerboard tile
  const [cfC, cfCtx] = makeCanvas(256, 256);
  const sq = 64;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const dark = (r + c) % 2 === 0;
      cfCtx.fillStyle = dark ? '#3c3b38' : '#e5dfd2';
      cfCtx.fillRect(c * sq, r * sq, sq, sq);
      cfCtx.strokeStyle = 'rgba(90, 86, 78, 0.35)';
      cfCtx.strokeRect(c * sq, r * sq, sq, sq);
    }
  }
  const cafeTileMap = configureTexture(cfC, maxAnisotropy, true, 4, 4);

  // 7. Office polished stone slate grid
  const [ofC, ofCtx] = makeCanvas(256, 256);
  ofCtx.fillStyle = '#5c636b';
  ofCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = 88 + Math.floor(rand() * 14);
      ofCtx.fillStyle = `rgb(${v},${v + 5},${v + 11})`;
      ofCtx.fillRect(c * 64 + 2, r * 64 + 2, 60, 60);
    }
  }
  const officeSlateMap = configureTexture(ofC, maxAnisotropy, true, 4, 4);

  // 8. Soft radial contact shadow
  const [csC, csCtx] = makeCanvas(128, 128);
  const grad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(csC);
  contactShadowMap.needsUpdate = true;

  // 9. Multi-story architectural curtain-wall tower facade + night-lit window emissive map
  const [twC, twCtx] = makeCanvas(256, 256);
  const [twEC, twECtx] = makeCanvas(256, 256);
  twCtx.fillStyle = '#c8c3ba';
  twCtx.fillRect(0, 0, 256, 256);
  twECtx.fillStyle = '#000000';
  twECtx.fillRect(0, 0, 256, 256);

  const floorRows = 8;
  const winCols = 4;
  const rowH = 256 / floorRows;
  const colW = 256 / winCols;
  for (let r = 0; r < floorRows; r++) {
    const ry = r * rowH;
    // Spandrel concrete band
    twCtx.fillStyle = '#b6b0a6';
    twCtx.fillRect(0, ry, 256, 7);
    for (let c = 0; c < winCols; c++) {
      const cx = c * colW + 8;
      const cw = colW - 16;
      const ch = rowH - 12;
      // Dark architectural window frame
      twCtx.fillStyle = '#2d3742';
      twCtx.fillRect(cx - 2, ry + 8, cw + 4, ch + 2);
      // Reflective glass pane with subtle tint variation
      const litRoll = rand();
      twCtx.fillStyle = litRoll > 0.55 ? '#5b7894' : '#3d556b';
      twCtx.fillRect(cx, ry + 10, cw, ch - 2);
      // Center vertical mullion
      twCtx.fillStyle = '#252e38';
      twCtx.fillRect(cx + cw * 0.48, ry + 10, 2, ch - 2);

      // Nighttime lit office / apartment panes (warm amber or cool interior light)
      if (litRoll > 0.42) {
        twECtx.fillStyle = litRoll > 0.78 ? '#ffd694' : '#c8def5';
        twECtx.fillRect(cx + 1, ry + 11, cw - 2, ch - 4);
      }
    }
  }
  const towerFacadeMap = configureTexture(twC, maxAnisotropy, true, 2, 3);
  const towerEmissiveMap = configureTexture(twEC, maxAnisotropy, true, 2, 3);

  const allTextures = [
    asphaltMap,
    asphaltBump,
    sidewalkMap,
    brickMap,
    brickBump,
    stuccoMap,
    woodFloorMap,
    cafeTileMap,
    officeSlateMap,
    contactShadowMap,
    towerFacadeMap,
    towerEmissiveMap,
  ];

  return {
    asphaltMap,
    asphaltBump,
    sidewalkMap,
    brickMap,
    brickBump,
    stuccoMap,
    woodFloorMap,
    cafeTileMap,
    officeSlateMap,
    contactShadowMap,
    towerFacadeMap,
    towerEmissiveMap,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}

export function createStorefrontSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  textHex: string,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = textHex;
  ctx.font = '700 34px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase().slice(0, 26), 256, 52);

  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '500 18px "DM Sans", system-ui, sans-serif';
  ctx.fillText(subtitle.slice(0, 38), 256, 92);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
