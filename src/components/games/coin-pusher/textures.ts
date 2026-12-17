'use client';

import * as THREE from 'three';
import type { CoinMaterialConfig, CoinVisualTier } from '@/lib/games/coin-pusher/types';

export interface ProceduralTextureRegistry {
  brushedMetalBump: THREE.CanvasTexture;
  stageFloorMap: THREE.CanvasTexture;
  marqueeMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  getCoinFaceTexture: (
    tier: CoinVisualTier,
    denominationText: string,
    material?: CoinMaterialConfig,
  ) => { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture };
  dispose: () => void;
}

const DEFAULT_TIER_COLORS: Record<
  CoinVisualTier,
  { bg: string; inner: string; ring: string; text: string }
> = {
  bronze: { bg: '#9A5B28', inner: '#C47E42', ring: '#E5A86B', text: '#3B1E08' },
  silver: { bg: '#94A3B8', inner: '#CBD5E1', ring: '#F8FAFC', text: '#1E293B' },
  gold: { bg: '#B48811', inner: '#E5BE4B', ring: '#FDE68A', text: '#3F2B00' },
  emerald: { bg: '#059669', inner: '#10B981', ring: '#F5D061', text: '#F8FAFC' },
  royal: { bg: '#1D4ED8', inner: '#3B82F6', ring: '#F5D061', text: '#F8FAFC' },
};

export function createProceduralTextureRegistry(
  maxAnisotropy: number,
  lowData: boolean,
): ProceduralTextureRegistry {
  const disposables: THREE.Texture[] = [];
  const coinCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
  const aniso = lowData ? 1 : Math.min(8, Math.max(1, maxAnisotropy));

  const register = (tex: THREE.CanvasTexture, isSRGB: boolean): THREE.CanvasTexture => {
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    disposables.push(tex);
    return tex;
  };

  // 1. Brushed metal procedural grayscale bump map
  const brushedMetalBump = (() => {
    const size = lowData ? 128 : 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const v = 112 + Math.floor(Math.sin(y * 1.7) * 14 + ((y * 37) % 19) - 9);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, size, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return register(tex, false);
  })();

  // 2. Broadcast TV studio circular stage floor texture
  const stageFloorMap = (() => {
    const size = lowData ? 256 : 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;

    const grad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.5);
    grad.addColorStop(0, '#141B29');
    grad.addColorStop(0.45, '#0C1018');
    grad.addColorStop(1, '#07090E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric studio floor rings
    const rings = [0.16, 0.27, 0.38, 0.46];
    rings.forEach((r, i) => {
      ctx.beginPath();
      ctx.arc(cx, cy, size * r, 0, Math.PI * 2);
      ctx.strokeStyle =
        i === 1 ? 'rgba(212, 175, 55, 0.36)' : 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = i === 1 ? size * 0.006 : size * 0.003;
      ctx.stroke();
    });

    // Radial architectural spokes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * size * 0.16, cy + Math.sin(a) * size * 0.16);
      ctx.lineTo(cx + Math.cos(a) * size * 0.48, cy + Math.sin(a) * size * 0.48);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    return register(tex, true);
  })();

  // 3. Cabinet Top Marquee Header ("TRC ARENA — DROP ZONE")
  const marqueeMap = (() => {
    const w = lowData ? 512 : 1024;
    const h = lowData ? 128 : 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // Deep obsidian brushed header
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0D1320');
    bgGrad.addColorStop(0.5, '#090D16');
    bgGrad.addColorStop(1, '#121826');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle geometric electric blue side chevrons
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = Math.max(2, h * 0.02);
    for (let i = 0; i < 3; i++) {
      const offset = w * 0.05 + i * w * 0.032;
      ctx.beginPath();
      ctx.moveTo(offset, h * 0.22);
      ctx.lineTo(offset + w * 0.02, h * 0.5);
      ctx.lineTo(offset, h * 0.78);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(w - offset, h * 0.22);
      ctx.lineTo(w - offset - w * 0.02, h * 0.5);
      ctx.lineTo(w - offset, h * 0.78);
      ctx.stroke();
    }

    // Gold border trim
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = Math.max(3, h * 0.028);
    ctx.strokeRect(w * 0.012, h * 0.07, w * 0.976, h * 0.86);

    // Top kicker
    ctx.fillStyle = '#38BDF8';
    ctx.font = `700 ${Math.round(h * 0.16)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('THE REMNANT CLAN ARENA', w / 2, h * 0.28);

    // Primary Drop Zone title in brushed royal gold
    const goldGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.84);
    goldGrad.addColorStop(0, '#FDE68A');
    goldGrad.addColorStop(0.5, '#D4AF37');
    goldGrad.addColorStop(1, '#9A7415');
    ctx.fillStyle = goldGrad;
    ctx.font = `700 ${Math.round(h * 0.36)}px "Chakra Petch", sans-serif`;
    ctx.fillText('DROP ZONE', w / 2, h * 0.64);

    const tex = new THREE.CanvasTexture(canvas);
    return register(tex, true);
  })();

  // 4. Soft radial contact shadow plane texture
  const contactShadowMap = (() => {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.5,
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    return register(tex, true);
  })();

  // 5. Embossed metallic coin face albedo + bump generator
  const getCoinFaceTexture = (
    tier: CoinVisualTier,
    denominationText: string,
    material?: CoinMaterialConfig,
  ) => {
    const key = `${tier}:${denominationText}:${material?.primaryColor ?? ''}`;
    const existing = coinCache.get(key);
    if (existing) return existing;

    const size = lowData ? 128 : 256;
    const palette = DEFAULT_TIER_COLORS[tier] ?? DEFAULT_TIER_COLORS.bronze;
    const primary = material?.primaryColor ?? palette.inner;
    const ringCol = material?.rimColor ?? palette.ring;

    // Color texture
    const cCanvas = document.createElement('canvas');
    cCanvas.width = size;
    cCanvas.height = size;
    const ctx = cCanvas.getContext('2d')!;
    const cx = size / 2;
    const cy = size / 2;
    const rad = size * 0.48;

    // Radial metallic sheen base
    const grad = ctx.createRadialGradient(cx - rad * 0.2, cy - rad * 0.2, rad * 0.06, cx, cy, rad);
    grad.addColorStop(0, palette.ring);
    grad.addColorStop(0.55, primary);
    grad.addColorStop(1, palette.bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Outer milled bezel ring
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.92, 0, Math.PI * 2);
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = size * 0.045;
    ctx.stroke();

    // Inner decorative ring
    ctx.beginPath();
    ctx.arc(cx, cy, rad * 0.76, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = size * 0.016;
    ctx.stroke();

    // Notched rim pips around circumference
    const pips = 24;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let i = 0; i < pips; i++) {
      const a = (i / pips) * Math.PI * 2;
      const px = cx + Math.cos(a) * rad * 0.84;
      const py = cy + Math.sin(a) * rad * 0.84;
      ctx.beginPath();
      ctx.arc(px, py, size * 0.011, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle TRC diamond crest above denomination
    ctx.fillStyle = palette.text;
    ctx.globalAlpha = 0.75;
    ctx.font = `700 ${Math.round(size * 0.095)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TRC', cx, cy - size * 0.23);

    // Bold embossed denomination numeral
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.text;
    const fontSize = denominationText.length > 2 ? size * 0.28 : size * 0.36;
    ctx.font = `700 ${Math.round(fontSize)}px "JetBrains Mono", monospace`;
    ctx.fillText(denominationText, cx, cy + size * 0.04);

    // Subtle "PTS" footer
    ctx.globalAlpha = 0.72;
    ctx.font = `600 ${Math.round(size * 0.085)}px "Chakra Petch", sans-serif`;
    ctx.fillText('PTS', cx, cy + size * 0.26);
    ctx.globalAlpha = 1;

    // Matching grayscale bump map for real specular embossing!
    const bCanvas = document.createElement('canvas');
    bCanvas.width = size;
    bCanvas.height = size;
    const bctx = bCanvas.getContext('2d')!;
    bctx.fillStyle = '#707070';
    bctx.fillRect(0, 0, size, size);
    bctx.beginPath();
    bctx.arc(cx, cy, rad * 0.92, 0, Math.PI * 2);
    bctx.strokeStyle = '#ffffff';
    bctx.lineWidth = size * 0.045;
    bctx.stroke();
    bctx.beginPath();
    bctx.arc(cx, cy, rad * 0.76, 0, Math.PI * 2);
    bctx.strokeStyle = '#dcdcdc';
    bctx.lineWidth = size * 0.018;
    bctx.stroke();
    bctx.fillStyle = '#ffffff';
    bctx.font = `700 ${Math.round(fontSize)}px "JetBrains Mono", monospace`;
    bctx.textAlign = 'center';
    bctx.textBaseline = 'middle';
    bctx.fillText(denominationText, cx, cy + size * 0.04);

    const entry = {
      map: register(new THREE.CanvasTexture(cCanvas), true),
      bumpMap: register(new THREE.CanvasTexture(bCanvas), false),
    };
    coinCache.set(key, entry);
    return entry;
  };

  return {
    brushedMetalBump,
    stageFloorMap,
    marqueeMap,
    contactShadowMap,
    getCoinFaceTexture,
    dispose: () => {
      for (const tex of disposables) {
        tex.dispose();
      }
      disposables.length = 0;
      coinCache.clear();
    },
  };
}
