import { NUM_SLICES, POINTER_ANGLE, SLICE_ANGLE, WHEEL_SLICES } from '../config';
import { BroadcastSettings, WheelState } from '../types';
import { LEDBulbState } from './LEDAnimator';

export interface WheelRenderParams {
  angle: number;
  angularVelocity: number;
  pointerDeflection: number;
  pointerImpactFlash: number;
  ledBulbs: readonly LEDBulbState[];
  state: WheelState;
  winningIndex: number | null;
  time: number;
  settings: BroadcastSettings;
}

/**
 * High-DPI HTML5 Canvas broadcast renderer for the TRC Studio Spin Wheel.
 * Separates studio lighting, massive royal-gold beveled bezel, 24 jewel-toned segments,
 * 24 chrome divider pegs, 24 chasing LED bulbs, rotating TRC crest medallion, and
 * 12 o'clock mechanical flapper pointer.
 */
export class WheelRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private studioBg: HTMLImageElement | null = null;
  private crestImg: HTMLImageElement | null = null;
  private width = 1280;
  private height = 720;
  private dpr = 1;
  private labels: string[] | null = null;
  private reserve: { top: number; bottom: number } | null = null;

  // Cached layout geometry
  private cx = 640;
  private cy = 360;
  private outerBezelRadius = 260;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Failed to acquire 2D rendering context for wheel canvas.');
    }
    this.ctx = context;
  }

  /** Optional per-slice display text (length 24). Presentation only; never affects the winner. */
  public setLabels(labels: string[] | null): void {
    this.labels = labels;
  }

  /** Embedded layouts without the studio HUD reserve far less vertical space. */
  public setLayoutReserve(reserve: { top: number; bottom: number } | null): void {
    this.reserve = reserve;
  }

  public setAssets(studioBg: HTMLImageElement | null, crestImg: HTMLImageElement | null): void {
    this.studioBg = studioBg;
    this.crestImg = crestImg;
  }

  public resize(lowData: boolean): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(300, Math.round(rect.width || window.innerWidth));
    this.height = Math.max(240, Math.round(rect.height || window.innerHeight));

    const maxDpr = lowData ? 1 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);

    // Reserve breathing room for top broadcast header & bottom control dock
    const isShortLandscape = this.height < 460;
    const isPortrait = this.height > this.width * 1.05;
    const topReserve = this.reserve ? this.reserve.top : isShortLandscape ? 58 : isPortrait ? 104 : 84;
    const bottomReserve = this.reserve ? this.reserve.bottom : isShortLandscape ? 66 : isPortrait ? 112 : 94;
    const sideReserve = isPortrait ? 18 : 36;

    const availW = Math.max(180, this.width - sideReserve * 2);
    const availH = Math.max(180, this.height - topReserve - bottomReserve);

    this.cx = this.width * 0.5;
    this.cy = topReserve + availH * 0.52;
    // Slight headroom at top for the 12 o'clock mechanical flapper bracket
    this.outerBezelRadius = Math.min(availW * 0.48, availH * 0.47);
  }

  private sliceText(index: number, fallback: string): string {
    const custom = this.labels?.[index];
    if (!custom) return fallback;
    return custom.length > 13 ? `…` : custom;
  }

  public render(params: WheelRenderParams): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Broadcast Studio Stage Backdrop
    this.drawStudioBackdrop(ctx, params);

    // 2. Stage Pedestal / Floor Reflection under wheel
    if (!params.settings.lowData) {
      this.drawFloorReflection(ctx, params);
    }

    // 3. Wheel Drop Shadow & Ambient Studio Rim Glow
    this.drawWheelBaseShadow(ctx, params);

    // 4. Massive Metallic Royal-Gold Beveled Outer Bezel
    this.drawRoyalGoldBezel(ctx, params);

    // 5. 24 Jewel-Toned Contrasting Wheel Segments
    this.drawWheelSegments(ctx, params);

    // 6. 24 Chrome Divider Pegs
    this.drawChromePegs(ctx, params);

    // 7. 24 Circumferential Chasing LED Bulbs
    this.drawLEDBulbs(ctx, params);

    // 8. Rotating TRC Central Crest Medallion
    this.drawCentralMedallion(ctx, params);

    // 9. Golden Winner Spotlight Overlay (during celebration)
    if (params.state === 'celebrating' && params.winningIndex !== null) {
      this.drawWinnerSpotlight(ctx, params);
    }

    // 10. Top-Mounted 12 O'Clock Mechanical Flapper Pointer
    this.drawMechanicalPointer(ctx, params);

    ctx.restore();
  }

  private drawStudioBackdrop(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const w = this.width;
    const h = this.height;

    if (this.studioBg && this.studioBg.complete && this.studioBg.naturalWidth > 0 && !params.settings.lowData) {
      // Cover-fit studio background
      const imgW = this.studioBg.naturalWidth;
      const imgH = this.studioBg.naturalHeight;
      const scale = Math.max(w / imgW, h / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const drawX = (w - drawW) * 0.5;
      const drawY = (h - drawH) * 0.5;
      ctx.drawImage(this.studioBg, drawX, drawY, drawW, drawH);

      // Subtle cinematic vignette to frame the wheel
      const vignette = ctx.createRadialGradient(
        this.cx,
        this.cy,
        this.outerBezelRadius * 0.6,
        this.cx,
        this.cy,
        Math.max(w, h) * 0.78
      );
      vignette.addColorStop(0, 'rgba(6, 10, 20, 0.10)');
      vignette.addColorStop(0.65, 'rgba(5, 8, 16, 0.42)');
      vignette.addColorStop(1, 'rgba(3, 5, 11, 0.80)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    } else {
      // Clean Low-Data / fallback broadcast studio gradient
      const bg = ctx.createRadialGradient(
        this.cx,
        this.cy * 0.9,
        this.outerBezelRadius * 0.25,
        this.cx,
        this.cy,
        Math.max(w, h) * 0.85
      );
      bg.addColorStop(0, '#162447');
      bg.addColorStop(0.55, '#0b1224');
      bg.addColorStop(1, '#04070f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle animated overhead studio light cones (skipped in low-data or reduced-motion)
    if (!params.settings.lowData && !params.settings.reducedMotion) {
      const sway = Math.sin(params.time * 0.55) * 0.06;
      const intensity = params.state === 'celebrating' ? 0.16 : 0.08;
      this.drawLightBeam(ctx, w * 0.18, -20, this.cx + sway * w, this.cy, w * 0.26, `rgba(255, 224, 140, ${intensity})`);
      this.drawLightBeam(ctx, w * 0.82, -20, this.cx - sway * w, this.cy, w * 0.26, `rgba(110, 185, 255, ${intensity * 0.85})`);
    }
  }

  private drawLightBeam(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    spread: number,
    color: string
  ): void {
    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, x1, y1 + spread * 0.4);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x0 - 18, y0);
    ctx.lineTo(x0 + 18, y0);
    ctx.lineTo(x1 + spread, y1 + spread * 0.35);
    ctx.lineTo(x1 - spread, y1 + spread * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawFloorReflection(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const r = this.outerBezelRadius;
    const reflY = this.cy + r * 1.02;
    const glowAlpha = params.state === 'celebrating' ? 0.36 : 0.2;

    ctx.save();
    const grad = ctx.createRadialGradient(this.cx, reflY, r * 0.06, this.cx, reflY, r * 0.92);
    grad.addColorStop(0, `rgba(255, 212, 108, ${glowAlpha})`);
    grad.addColorStop(0.5, `rgba(217, 152, 42, ${glowAlpha * 0.35})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.translate(this.cx, reflY);
    ctx.scale(1.15, 0.22);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawWheelBaseShadow(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const r = this.outerBezelRadius;
    ctx.save();
    // Deep ambient shadow
    const shadowGrad = ctx.createRadialGradient(
      this.cx,
      this.cy + r * 0.06,
      r * 0.86,
      this.cx,
      this.cy + r * 0.06,
      r * 1.18
    );
    shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    shadowGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
    shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy + r * 0.06, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Subtle warm golden aura behind the bezel
    if (!params.settings.lowData) {
      const auraAlpha = params.state === 'celebrating' ? 0.35 : 0.16;
      const auraGrad = ctx.createRadialGradient(this.cx, this.cy, r * 0.92, this.cx, this.cy, r * 1.16);
      auraGrad.addColorStop(0, `rgba(255, 215, 110, ${auraAlpha})`);
      auraGrad.addColorStop(1, 'rgba(255, 215, 110, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, r * 1.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRoyalGoldBezel(ctx: CanvasRenderingContext2D, _params: WheelRenderParams): void {
    const cx = this.cx;
    const cy = this.cy;
    const rOuter = this.outerBezelRadius;
    const rMid = rOuter * 0.955;
    const rInner = rOuter * 0.855;

    ctx.save();

    // Outer beveled rim (diagonal specular lighting from top-left)
    const outerGrad = ctx.createLinearGradient(
      cx - rOuter,
      cy - rOuter,
      cx + rOuter,
      cy + rOuter
    );
    outerGrad.addColorStop(0.0, '#fff5cc');
    outerGrad.addColorStop(0.18, '#f1c65b');
    outerGrad.addColorStop(0.42, '#9a6714');
    outerGrad.addColorStop(0.58, '#ffd977');
    outerGrad.addColorStop(0.82, '#73480b');
    outerGrad.addColorStop(1.0, '#d8a238');

    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
    ctx.fillStyle = outerGrad;
    ctx.fill();

    // Dark recessed LED channel ring
    const channelGrad = ctx.createRadialGradient(cx, cy, rInner * 0.98, cx, cy, rMid);
    channelGrad.addColorStop(0, '#3a2305');
    channelGrad.addColorStop(0.28, '#1a1106');
    channelGrad.addColorStop(0.75, '#2b1a07');
    channelGrad.addColorStop(1, '#6e4710');

    ctx.beginPath();
    ctx.arc(cx, cy, rMid, 0, Math.PI * 2);
    ctx.fillStyle = channelGrad;
    ctx.fill();

    // Inner beveled royal-gold collar framing the wheel slices
    const collarGrad = ctx.createLinearGradient(
      cx + rInner,
      cy - rInner,
      cx - rInner,
      cy + rInner
    );
    collarGrad.addColorStop(0, '#fff1bd');
    collarGrad.addColorStop(0.3, '#c89029');
    collarGrad.addColorStop(0.6, '#6e4409');
    collarGrad.addColorStop(0.85, '#f2c860');
    collarGrad.addColorStop(1, '#8c5a12');

    ctx.beginPath();
    ctx.arc(cx, cy, rInner * 1.028, 0, Math.PI * 2);
    ctx.fillStyle = collarGrad;
    ctx.fill();

    // Crisp outer specular rim line
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter - 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 248, 215, 0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.restore();
  }

  private drawWheelSegments(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const cx = this.cx;
    const cy = this.cy;
    const wheelR = this.outerBezelRadius * 0.845;
    const hubR = this.outerBezelRadius * 0.255;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(params.angle);

    for (let i = 0; i < NUM_SLICES; i++) {
      const slice = WHEEL_SLICES[i];
      const startA = i * SLICE_ANGLE;
      const endA = startA + SLICE_ANGLE;
      const midA = startA + SLICE_ANGLE * 0.5;
      const isWinner = params.state === 'celebrating' && params.winningIndex === i;

      // Segment wedge path
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelR, startA, endA);
      ctx.closePath();

      // Jewel-toned radial depth gradient
      const segGrad = ctx.createRadialGradient(0, 0, hubR * 0.85, 0, 0, wheelR);
      if (isWinner) {
        segGrad.addColorStop(0, '#fff6cc');
        segGrad.addColorStop(0.42, slice.theme.midHex);
        segGrad.addColorStop(0.85, slice.theme.accentHex);
        segGrad.addColorStop(1, '#ffd55a');
      } else {
        segGrad.addColorStop(0, slice.theme.innerHex);
        segGrad.addColorStop(0.58, slice.theme.midHex);
        segGrad.addColorStop(1, slice.theme.outerHex);
      }
      ctx.fillStyle = segGrad;
      ctx.fill();

      // Subtle inner satin facet sheen
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelR, startA, midA);
      ctx.closePath();
      ctx.fillStyle = isWinner ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fill();
      ctx.restore();

      // Engraved gold radial divider line
      ctx.beginPath();
      ctx.moveTo(Math.cos(startA) * hubR, Math.sin(startA) * hubR);
      ctx.lineTo(Math.cos(startA) * wheelR, Math.sin(startA) * wheelR);
      ctx.strokeStyle = isWinner ? '#fff3bf' : 'rgba(240, 198, 102, 0.78)';
      ctx.lineWidth = Math.max(1.2, wheelR * 0.008);
      ctx.stroke();

      // Winning segment golden luminous border pulse
      if (isWinner) {
        const pulse = params.settings.reducedMotion
          ? 0.9
          : 0.65 + 0.35 * Math.sin(params.time * 8);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, wheelR - 2, startA, endA);
        ctx.closePath();
        ctx.strokeStyle = `rgba(255, 240, 165, ${pulse})`;
        ctx.lineWidth = Math.max(3, wheelR * 0.02);
        ctx.stroke();
        ctx.restore();
      }

      // Segment number typography (oriented cleanly along radius)
      ctx.save();
      ctx.rotate(midA);
      const fontSize = Math.max(11, Math.round(wheelR * 0.088));
      ctx.font = `700 ${fontSize}px 'ChakraPetch', sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      const textX = wheelR * 0.87;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      const sliceText = this.sliceText(i, slice.label);
      ctx.fillText(sliceText, textX + 1.2, 1.4);

      ctx.fillStyle = isWinner ? '#ffffff' : slice.theme.textHex;
      ctx.fillText(sliceText, textX, 0);

      // Small jewel dot accent near inner half
      const dotR = Math.max(2, wheelR * 0.013);
      ctx.beginPath();
      ctx.arc(wheelR * 0.44, 0, dotR, 0, Math.PI * 2);
      ctx.fillStyle = isWinner ? '#ffffff' : slice.theme.accentHex;
      ctx.fill();
      ctx.restore();
    }

    // Subtle inner rim vignette shadow for 3D bowl depth
    const rimShadow = ctx.createRadialGradient(0, 0, wheelR * 0.84, 0, 0, wheelR);
    rimShadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rimShadow.addColorStop(0.85, 'rgba(0, 0, 0, 0.24)');
    rimShadow.addColorStop(1, 'rgba(0, 0, 0, 0.55)');
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.fillStyle = rimShadow;
    ctx.fill();

    // Subtle overhead studio glass/sheen reflection across the wheel face
    if (!params.settings.lowData) {
      ctx.rotate(-params.angle); // Keep studio light fixed in world space
      const sheen = ctx.createLinearGradient(-wheelR, -wheelR, wheelR * 0.5, wheelR * 0.6);
      sheen.addColorStop(0, 'rgba(255, 250, 230, 0.14)');
      sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.03)');
      sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
      sheen.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
      ctx.beginPath();
      ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
      ctx.fillStyle = sheen;
      ctx.fill();
    }

    ctx.restore();
  }

  private drawChromePegs(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const cx = this.cx;
    const cy = this.cy;
    const pegOrbitR = this.outerBezelRadius * 0.832;
    const pegR = Math.max(3.6, this.outerBezelRadius * 0.022);

    ctx.save();
    ctx.translate(cx, cy);

    for (let i = 0; i < NUM_SLICES; i++) {
      const worldAngle = params.angle + i * SLICE_ANGLE;
      const px = Math.cos(worldAngle) * pegOrbitR;
      const py = Math.sin(worldAngle) * pegOrbitR;

      // Contact shadow
      ctx.beginPath();
      ctx.arc(px + 1.4, py + 2.0, pegR * 1.15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.fill();

      // Metallic chrome pin body
      const chromeGrad = ctx.createRadialGradient(
        px - pegR * 0.32,
        py - pegR * 0.35,
        pegR * 0.12,
        px,
        py,
        pegR
      );
      chromeGrad.addColorStop(0, '#ffffff');
      chromeGrad.addColorStop(0.35, '#dce6f5');
      chromeGrad.addColorStop(0.72, '#697891');
      chromeGrad.addColorStop(1, '#262e3d');

      ctx.beginPath();
      ctx.arc(px, py, pegR, 0, Math.PI * 2);
      ctx.fillStyle = chromeGrad;
      ctx.fill();

      // Fine chrome ring
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawLEDBulbs(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const cx = this.cx;
    const cy = this.cy;
    const bulbOrbitR = this.outerBezelRadius * 0.905;
    const bulbR = Math.max(4.5, this.outerBezelRadius * 0.029);
    const bulbs = params.ledBulbs;

    ctx.save();
    for (let i = 0; i < NUM_SLICES; i++) {
      // Align bulbs symmetrically starting at 12 o'clock
      const angle = POINTER_ANGLE + (i + 0.5) * SLICE_ANGLE;
      const bx = cx + Math.cos(angle) * bulbOrbitR;
      const by = cy + Math.sin(angle) * bulbOrbitR;
      const bState = bulbs[i];
      const brightness = bState ? bState.brightness : 0.5;
      const color = bState ? bState.color : '#ffe699';

      // Brass socket housing
      ctx.beginPath();
      ctx.arc(bx, by, bulbR * 1.24, 0, Math.PI * 2);
      ctx.fillStyle = '#3d2709';
      ctx.fill();
      ctx.strokeStyle = 'rgba(241, 198, 91, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Additive radial glow halo (skipped in low-data mode for performance)
      if (!params.settings.lowData && brightness > 0.28) {
        const haloR = bulbR * (2.2 + brightness * 1.4);
        const halo = ctx.createRadialGradient(bx, by, bulbR * 0.2, bx, by, haloR);
        halo.addColorStop(0, `rgba(255, 238, 175, ${brightness * 0.65})`);
        halo.addColorStop(0.45, `rgba(255, 196, 72, ${brightness * 0.28})`);
        halo.addColorStop(1, 'rgba(255, 180, 40, 0)');
        ctx.beginPath();
        ctx.arc(bx, by, haloR, 0, Math.PI * 2);
        ctx.fillStyle = halo;
        ctx.fill();
      }

      // Illuminated bulb glass core
      const coreGrad = ctx.createRadialGradient(
        bx - bulbR * 0.25,
        by - bulbR * 0.25,
        bulbR * 0.1,
        bx,
        by,
        bulbR
      );
      coreGrad.addColorStop(0, '#ffffff');
      coreGrad.addColorStop(0.55, color);
      coreGrad.addColorStop(1, brightness > 0.5 ? '#c4831d' : '#4a3210');

      ctx.globalAlpha = 0.45 + 0.55 * brightness;
      ctx.beginPath();
      ctx.arc(bx, by, bulbR, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawCentralMedallion(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const cx = this.cx;
    const cy = this.cy;
    const hubR = this.outerBezelRadius * 0.275;

    ctx.save();
    ctx.translate(cx, cy);

    // Hub drop shadow onto wheel face
    const hubShadow = ctx.createRadialGradient(0, 4, hubR * 0.85, 0, 4, hubR * 1.28);
    hubShadow.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    hubShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.beginPath();
    ctx.arc(0, 4, hubR * 1.28, 0, Math.PI * 2);
    ctx.fillStyle = hubShadow;
    ctx.fill();

    // Rotate the TRC medallion with the wheel (upright when Slice #0 is at 12 o'clock)
    ctx.rotate(params.angle + Math.PI * 0.5 + SLICE_ANGLE * 0.5);

    // Royal gold boss mount
    const bossGrad = ctx.createLinearGradient(-hubR, -hubR, hubR, hubR);
    bossGrad.addColorStop(0, '#fff4c7');
    bossGrad.addColorStop(0.35, '#d9a441');
    bossGrad.addColorStop(0.7, '#7d4f0e');
    bossGrad.addColorStop(1, '#f4ca64');
    ctx.beginPath();
    ctx.arc(0, 0, hubR, 0, Math.PI * 2);
    ctx.fillStyle = bossGrad;
    ctx.fill();

    if (this.crestImg && this.crestImg.complete && this.crestImg.naturalWidth > 0) {
      const drawR = hubR * 0.96;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, drawR, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(this.crestImg, -drawR, -drawR, drawR * 2, drawR * 2);
      ctx.restore();
    } else {
      // Crisp fallback medallion if raster crest is still loading
      ctx.beginPath();
      ctx.arc(0, 0, hubR * 0.88, 0, Math.PI * 2);
      ctx.fillStyle = '#0d1322';
      ctx.fill();
      ctx.strokeStyle = '#ffd977';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.font = `700 ${Math.round(hubR * 0.56)}px 'ChakraPetch', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffe699';
      ctx.fillText('TRC', 0, 2);
    }

    ctx.restore();
  }

  private drawWinnerSpotlight(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const cx = this.cx;
    const cy = this.cy;
    const r = this.outerBezelRadius;
    const pulse = params.settings.reducedMotion
      ? 0.24
      : 0.2 + 0.1 * Math.sin(params.time * 5.5);

    ctx.save();
    // Golden volumetric cone from top center illuminating the winning 12 o'clock wedge
    const grad = ctx.createLinearGradient(cx, 0, cx, cy + r * 0.2);
    grad.addColorStop(0, `rgba(255, 232, 145, ${pulse * 1.25})`);
    grad.addColorStop(0.65, `rgba(255, 206, 92, ${pulse * 0.55})`);
    grad.addColorStop(1, 'rgba(255, 206, 92, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.16, 0);
    ctx.lineTo(cx + r * 0.16, 0);
    ctx.lineTo(cx + r * 0.58, cy + r * 0.25);
    ctx.lineTo(cx - r * 0.58, cy + r * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawMechanicalPointer(ctx: CanvasRenderingContext2D, params: WheelRenderParams): void {
    const cx = this.cx;
    const r = this.outerBezelRadius;
    // Mount pivot right above the outer bezel at 12 o'clock
    const pivotY = this.cy - r * 0.985;
    const pointerLen = r * 0.23;
    const pointerHalfW = Math.max(10, r * 0.056);

    ctx.save();
    ctx.translate(cx, pivotY);

    // Metallic mounting bracket base
    const bracketR = Math.max(12, r * 0.068);
    ctx.beginPath();
    ctx.arc(0, -bracketR * 0.2, bracketR * 1.18, Math.PI, 0);
    ctx.lineTo(bracketR * 1.18, bracketR * 0.35);
    ctx.lineTo(-bracketR * 1.18, bracketR * 0.35);
    ctx.closePath();
    const mountGrad = ctx.createLinearGradient(-bracketR, 0, bracketR, 0);
    mountGrad.addColorStop(0, '#6e470c');
    mountGrad.addColorStop(0.35, '#ffe8a3');
    mountGrad.addColorStop(0.65, '#c48a25');
    mountGrad.addColorStop(1, '#593707');
    ctx.fillStyle = mountGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 245, 204, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Rotate the flapper arm around the pivot according to PointerPhysics deflection
    ctx.save();
    ctx.rotate(params.pointerDeflection);

    // Flapper shadow
    ctx.save();
    ctx.translate(3, 5);
    ctx.beginPath();
    ctx.moveTo(-pointerHalfW, 0);
    ctx.lineTo(pointerHalfW, 0);
    ctx.lineTo(0, pointerLen);
    ctx.closePath();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fill();
    ctx.restore();

    // Outer royal-gold pointer casing
    const armGrad = ctx.createLinearGradient(-pointerHalfW, 0, pointerHalfW, pointerLen);
    armGrad.addColorStop(0, '#fff4cc');
    armGrad.addColorStop(0.45, '#e2ac43');
    armGrad.addColorStop(1, '#8c5711');

    ctx.beginPath();
    ctx.moveTo(-pointerHalfW, -2);
    ctx.lineTo(pointerHalfW, -2);
    ctx.lineTo(pointerHalfW * 0.35, pointerLen * 0.72);
    ctx.lineTo(0, pointerLen);
    ctx.lineTo(-pointerHalfW * 0.35, pointerLen * 0.72);
    ctx.closePath();
    ctx.fillStyle = armGrad;
    ctx.fill();
    ctx.strokeStyle = '#fff5d1';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Inner crimson broadcast jewel inlay on the pointer
    const inlayGrad = ctx.createLinearGradient(0, 4, 0, pointerLen * 0.85);
    inlayGrad.addColorStop(0, '#ff4d79');
    inlayGrad.addColorStop(0.5, '#c41442');
    inlayGrad.addColorStop(1, '#750825');
    ctx.beginPath();
    ctx.moveTo(-pointerHalfW * 0.55, 4);
    ctx.lineTo(pointerHalfW * 0.55, 4);
    ctx.lineTo(0, pointerLen * 0.84);
    ctx.closePath();
    ctx.fillStyle = inlayGrad;
    ctx.fill();

    // Impact glint flash at pointer tip when a chrome peg strikes
    if (params.pointerImpactFlash > 0.05 && !params.settings.lowData) {
      const flashR = Math.max(8, r * 0.055) * params.pointerImpactFlash;
      const flashGrad = ctx.createRadialGradient(0, pointerLen, 1, 0, pointerLen, flashR);
      flashGrad.addColorStop(0, `rgba(255, 255, 255, ${params.pointerImpactFlash * 0.95})`);
      flashGrad.addColorStop(0.5, `rgba(255, 224, 128, ${params.pointerImpactFlash * 0.5})`);
      flashGrad.addColorStop(1, 'rgba(255, 224, 128, 0)');
      ctx.beginPath();
      ctx.arc(0, pointerLen, flashR, 0, Math.PI * 2);
      ctx.fillStyle = flashGrad;
      ctx.fill();
    }

    ctx.restore();

    // Central jeweled brass pivot cap (stays stationary above the flapper hinge)
    const capR = Math.max(7.5, r * 0.042);
    const capGrad = ctx.createRadialGradient(-capR * 0.3, -capR * 0.3, 1, 0, 0, capR);
    capGrad.addColorStop(0, '#ffffff');
    capGrad.addColorStop(0.45, '#ffd977');
    capGrad.addColorStop(1, '#7a4d0e');
    ctx.beginPath();
    ctx.arc(0, 0, capR, 0, Math.PI * 2);
    ctx.fillStyle = capGrad;
    ctx.fill();
    ctx.strokeStyle = '#3a2204';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }
}
