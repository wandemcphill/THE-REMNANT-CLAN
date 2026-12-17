/**
 * Real 3D Nigerian Whot Card Geometry & High-Resolution Procedural Texture Renderer.
 * - Authentic Traditional Nigerian Whot face layout & maroon-on-ivory palette as DEFAULT.
 * - Supports all 4 selectable themes without altering game logic.
 * - Real 3D rounded-corner beveled card geometry (front, reverse, physical edge thickness).
 */

import { fontFamily } from '@/games/trc-whot-arena/game/fonts';
import * as THREE from 'three';
import {
  getCardTheme,
  type CardThemeId,
  type CardThemeSpec,
  type WhotCard,
  type WhotShape,
} from '@/lib/games/whot/cards/catalogue';

export const CARD_WIDTH = 0.56;
export const CARD_HEIGHT = 0.84;
export const CARD_THICKNESS = 0.014;
export const CARD_CORNER_RADIUS = 0.048;

function drawShapePath(
  ctx: CanvasRenderingContext2D,
  shape: WhotShape,
  cx: number,
  cy: number,
  size: number,
  fill: string,
  innerNumber?: number,
  faceBg?: string
): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;

  switch (shape) {
    case 'ball': {
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.86, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'angle': {
      const r = size * 0.96;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.92, cy + r * 0.78);
      ctx.lineTo(cx - r * 0.92, cy + r * 0.78);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'cross': {
      const armW = size * 0.56;
      const armL = size * 0.92;
      ctx.beginPath();
      ctx.rect(cx - armW / 2, cy - armL, armW, armL * 2);
      ctx.rect(cx - armL, cy - armW / 2, armL * 2, armW);
      ctx.fill();
      break;
    }
    case 'carpet': {
      const s = size * 0.84;
      ctx.beginPath();
      ctx.rect(cx - s, cy - s, s * 2, s * 2);
      ctx.fill();
      break;
    }
    case 'star': {
      const outerR = size * 1.02;
      const innerR = size * 0.44;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const radius = i % 2 === 0 ? outerR : innerR;
        const x = cx + Math.cos(angle) * radius;
        const y = cy + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();

      // Traditional Nigerian Whot Star cards show the number cleanly inside the star center
      if (innerNumber !== undefined && faceBg) {
        ctx.fillStyle = faceBg;
        ctx.font = `700 ${Math.round(size * 0.64)}px ${fontFamily('display')}, Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(innerNumber), cx, cy + size * 0.06);
      }
      break;
    }
    case 'whot': {
      // Classic ornate Whot italic typography centerpiece
      ctx.fillStyle = fill;
      ctx.font = `italic 800 ${Math.round(size * 0.78)}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Whot', cx, cy - size * 0.16);
      ctx.save();
      ctx.translate(cx, cy + size * 0.34);
      ctx.rotate(Math.PI);
      ctx.fillText('Whot', 0, 0);
      ctx.restore();
      break;
    }
  }
  ctx.restore();
}

function paintCardFaceCanvas(card: WhotCard, theme: CardThemeSpec): HTMLCanvasElement {
  const w = 512;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Card face base stock
  ctx.fillStyle = theme.faceBackground;
  ctx.fillRect(0, 0, w, h);

  // Subtle paper/linen fiber micro-grain
  ctx.fillStyle = 'rgba(0,0,0,0.018)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1);
  }

  // Theme-specific restrained framing (Classic keeps clean traditional layout)
  if (theme.id === 'classic_nigerian') {
    ctx.strokeStyle = 'rgba(91, 17, 28, 0.14)';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, w - 40, h - 40);
  } else if (theme.id === 'trc_royal') {
    ctx.strokeStyle = theme.borderAccent;
    ctx.lineWidth = 6;
    ctx.strokeRect(22, 22, w - 44, h - 44);
    ctx.strokeStyle = 'rgba(212, 165, 43, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(34, 34, w - 68, h - 68);
  } else if (theme.id === 'lagos_festival') {
    ctx.strokeStyle = theme.borderAccent;
    ctx.lineWidth = 5;
    ctx.strokeRect(22, 22, w - 44, h - 44);
    // Restrained festival geometric corner triangles
    ctx.fillStyle = theme.backAccent;
    const tri = 28;
    const corners = [
      [22, 22, 1, 1],
      [w - 22, 22, -1, 1],
      [22, h - 22, 1, -1],
      [w - 22, h - 22, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + dx * tri, cy);
      ctx.lineTo(cx, cy + dy * tri);
      ctx.closePath();
      ctx.fill();
    }
  } else if (theme.id === 'heritage_textile') {
    // Subtle woven Aso-oke top & bottom runner strips
    ctx.fillStyle = 'rgba(30, 45, 82, 0.1)';
    ctx.fillRect(20, 20, w - 40, 14);
    ctx.fillRect(20, h - 34, w - 40, 14);
    ctx.strokeStyle = theme.borderAccent;
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, w - 40, h - 40);
  }

  const ink = card.isWhot ? theme.whotInk : theme.faceInkPrimary;

  // Corner markings: Top-Left and inverted Bottom-Right (traditional Whot layout)
  const drawCorner = () => {
    ctx.fillStyle = ink;
    ctx.font = `800 68px ${fontFamily('display')}, Georgia, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(card.number), 74, 42);

    if (!card.isWhot) {
      drawShapePath(ctx, card.shape, 74, 144, 27, ink, card.shape === 'star' ? card.number : undefined, theme.faceBackground);
    } else {
      ctx.font = 'italic 700 28px Georgia, serif';
      ctx.fillText('W', 74, 118);
    }
  };

  drawCorner();
  ctx.save();
  ctx.translate(w, h);
  ctx.rotate(Math.PI);
  drawCorner();
  ctx.restore();

  // Prominent Center Shape or WHOT Emblem
  if (card.isWhot) {
    // Decorative ring around WHOT emblem
    ctx.strokeStyle = theme.id === 'classic_nigerian' ? theme.faceInkPrimary : theme.borderAccent;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, 148, 208, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(91, 17, 28, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, 134, 194, 0, 0, Math.PI * 2);
    ctx.stroke();

    drawShapePath(ctx, 'whot', w / 2, h / 2, 118, ink);
  } else {
    drawShapePath(
      ctx,
      card.shape,
      w / 2,
      h / 2,
      142,
      ink,
      card.shape === 'star' ? card.number : undefined,
      theme.faceBackground
    );
  }

  return canvas;
}

function paintCardBackCanvas(theme: CardThemeSpec): HTMLCanvasElement {
  const w = 512;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // White/cream outer margin just like real physical Nigerian Whot cards
  ctx.fillStyle = theme.faceBackground;
  ctx.fillRect(0, 0, w, h);

  // Inner back panel
  ctx.fillStyle = theme.backPrimary;
  ctx.fillRect(24, 24, w - 48, h - 48);

  // Subtle geometric lattice
  ctx.strokeStyle = theme.backAccent;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 2;
  for (let i = -h; i < w + h; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 24);
    ctx.lineTo(i + h, h - 24);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + h, 24);
    ctx.lineTo(i, h - 24);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Inner ornate border
  ctx.strokeStyle = theme.backAccent;
  ctx.lineWidth = 6;
  ctx.strokeRect(40, 40, w - 80, h - 80);
  ctx.lineWidth = 2;
  ctx.strokeRect(52, 52, w - 104, h - 104);

  // Center medallion
  ctx.fillStyle = theme.backPrimary;
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, 138, 198, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme.backAccent;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Branded WHOT typography on card back
  ctx.fillStyle = theme.backAccent;
  ctx.font = 'italic 800 84px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Whot', w / 2, h / 2 - 28);

  ctx.font = `700 22px ${fontFamily('display')}, sans-serif`;
  ctx.letterSpacing = '4px';
  const subtitle =
    theme.id === 'classic_nigerian'
      ? 'NAIJA CLASSIC'
      : theme.id === 'trc_royal'
      ? 'TRC ROYAL ARENA'
      : theme.id === 'lagos_festival'
      ? 'LAGOS FESTIVAL'
      : 'HERITAGE WEAVE';
  ctx.fillText(subtitle, w / 2, h / 2 + 52);

  return canvas;
}

function createRoundedCardShape(width: number, height: number, radius: number): THREE.Shape {
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

function createRoundedCardPlaneGeometry(width: number, height: number, radius: number): THREE.ShapeGeometry {
  const shape = createRoundedCardShape(width, height, radius);
  const geom = new THREE.ShapeGeometry(shape, 8);
  // Normalize UVs strictly to [0, 1] across width & height so canvas texture maps cleanly
  const pos = geom.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = (pos.getX(i) + width / 2) / width;
    uv[i * 2 + 1] = (pos.getY(i) + height / 2) / height;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geom;
}

/**
 * Shared resource factory & cache for real 3D physical Whot cards.
 * Each card is a 3-part composite THREE.Group:
 *   1. Beveled extruded physical card stock body (thickness + rounded corners)
 *   2. Front artwork face (offset +0.008 on Z with SRGB texture)
 *   3. Reverse artwork face (offset -0.008 on Z rotated PI around Y)
 */
export class WhotCard3DFactory {
  private bodyGeometry: THREE.ExtrudeGeometry;
  private faceGeometry: THREE.ShapeGeometry;
  private faceTextureCache = new Map<string, THREE.CanvasTexture>();
  private backTextureCache = new Map<CardThemeId, THREE.CanvasTexture>();
  private edgeMaterialCache = new Map<CardThemeId, THREE.MeshStandardMaterial>();
  private backMaterialCache = new Map<CardThemeId, THREE.MeshStandardMaterial>();
  private faceMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
  private maxAnisotropy: number;

  constructor(maxAnisotropy = 4) {
    this.maxAnisotropy = maxAnisotropy;
    const shape = createRoundedCardShape(CARD_WIDTH, CARD_HEIGHT, CARD_CORNER_RADIUS);
    this.bodyGeometry = new THREE.ExtrudeGeometry(shape, {
      depth: CARD_THICKNESS,
      bevelEnabled: true,
      bevelThickness: 0.0025,
      bevelSize: 0.0025,
      bevelSegments: 2,
      curveSegments: 8,
    });
    this.bodyGeometry.center();
    this.faceGeometry = createRoundedCardPlaneGeometry(
      CARD_WIDTH - 0.006,
      CARD_HEIGHT - 0.006,
      CARD_CORNER_RADIUS * 0.9
    );
  }

  private getBackMaterial(themeId: CardThemeId): THREE.MeshStandardMaterial {
    const cached = this.backMaterialCache.get(themeId);
    if (cached) return cached;
    const theme = getCardTheme(themeId);
    const canvas = paintCardBackCanvas(theme);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.backTextureCache.set(themeId, tex);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      roughness: Math.max(0.68, theme.finishRoughness),
      metalness: 0.04,
      envMapIntensity: 0.28,
    });
    this.backMaterialCache.set(themeId, mat);
    return mat;
  }

  private getEdgeMaterial(themeId: CardThemeId): THREE.MeshStandardMaterial {
    const cached = this.edgeMaterialCache.get(themeId);
    if (cached) return cached;
    const theme = getCardTheme(themeId);
    const mat = new THREE.MeshStandardMaterial({
      color: theme.id === 'trc_royal' ? '#D4A52B' : '#E7DEC8',
      roughness: theme.id === 'trc_royal' ? 0.3 : 0.65,
      metalness: theme.id === 'trc_royal' ? 0.72 : 0.05,
    });
    this.edgeMaterialCache.set(themeId, mat);
    return mat;
  }

  private getFaceMaterial(card: WhotCard, themeId: CardThemeId): THREE.MeshStandardMaterial {
    const key = `${themeId}::${card.shape}_${card.number}`;
    const cached = this.faceMaterialCache.get(key);
    if (cached) return cached;

    const theme = getCardTheme(themeId);
    const canvas = paintCardFaceCanvas(card, theme);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    this.faceTextureCache.set(key, tex);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      roughness: Math.max(0.72, theme.finishRoughness),
      metalness: 0.02,
      envMapIntensity: 0.22,
    });
    this.faceMaterialCache.set(key, mat);
    return mat;
  }

  /**
   * Creates a real 3D physical card group with optional face-down mode (for opponent/market privacy).
   */
  createCardMesh(
    card: WhotCard | null,
    themeId: CardThemeId,
    options?: { faceDown?: boolean; highlightLegal?: boolean }
  ): THREE.Group {
    const group = new THREE.Group();
    group.name = card ? `card_${card.id}` : 'card_hidden';

    const edgeMat = this.getEdgeMaterial(themeId);
    const backMat = this.getBackMaterial(themeId);
    const body = new THREE.Mesh(this.bodyGeometry, edgeMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const zOffset = CARD_THICKNESS / 2 + 0.0032;

    // Back face (-Z)
    const backMesh = new THREE.Mesh(this.faceGeometry, backMat);
    backMesh.position.z = -zOffset;
    backMesh.rotation.y = Math.PI;
    group.add(backMesh);

    // Front face (+Z): if faceDown or null card, also render backMat so private face is NEVER textured
    const frontMat =
      options?.faceDown || !card ? backMat : this.getFaceMaterial(card, themeId);
    const frontMesh = new THREE.Mesh(this.faceGeometry, frontMat);
    frontMesh.position.z = zOffset;
    group.add(frontMesh);

    if (options?.highlightLegal) {
      const glowRing = new THREE.Mesh(
        this.faceGeometry,
        new THREE.MeshBasicMaterial({
          color: 0x2ceaa3,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      glowRing.scale.set(1.06, 1.05, 1);
      glowRing.position.z = zOffset - 0.001;
      glowRing.name = 'legal_highlight';
      group.add(glowRing);
    }

    return group;
  }

  /** Helper producing a 2D data URL preview of a card for HUD/gallery overlays. */
  renderCardDataUrl(card: WhotCard, themeId: CardThemeId, side: 'front' | 'back' = 'front'): string {
    const theme = getCardTheme(themeId);
    const canvas = side === 'front' ? paintCardFaceCanvas(card, theme) : paintCardBackCanvas(theme);
    return canvas.toDataURL('image/png');
  }

  dispose(): void {
    this.bodyGeometry.dispose();
    this.faceGeometry.dispose();
    this.faceTextureCache.forEach((t) => t.dispose());
    this.backTextureCache.forEach((t) => t.dispose());
    this.edgeMaterialCache.forEach((m) => m.dispose());
    this.backMaterialCache.forEach((m) => m.dispose());
    this.faceMaterialCache.forEach((m) => m.dispose());
    this.faceTextureCache.clear();
    this.backTextureCache.clear();
    this.edgeMaterialCache.clear();
    this.backMaterialCache.clear();
    this.faceMaterialCache.clear();
  }
}
