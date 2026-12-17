import { getModeDisplayLabel, WHEEL_SLICES } from '../config';
import { BroadcastSettings, SpinResult } from '../types';

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  sizeW: number;
  sizeH: number;
  rot: number;
  vRot: number;
  flip: number;
  vFlip: number;
  color: string;
  life: number;
  maxLife: number;
}

const CONFETTI_COLORS = [
  '#ffe699',
  '#e4b14b',
  '#ff6b9d',
  '#30e39e',
  '#b485ff',
  '#63c7ff',
  '#ffffff',
];

/**
 * Reusable Winner Celebration component.
 * Renders metallic broadcast confetti bursts on a dedicated overlay canvas and
 * presents the retro-arcade ticket-printer Winner Card with supplied participant metadata.
 * Respects Reduced-Motion and Low-Data modes.
 */
export class CelebrationEffects {
  private confettiCanvas: HTMLCanvasElement;
  private confettiCtx: CanvasRenderingContext2D;
  private overlayEl: HTMLElement;
  private cardEl: HTMLElement;
  private modeBannerEl: HTMLElement;
  private avatarEl: HTMLElement;
  private sliceTagEl: HTMLElement;
  private nameEl: HTMLElement;
  private subtitleEl: HTMLElement;
  private detailsGridEl: HTMLElement;

  private particles: ConfettiPiece[] = [];
  private visible = false;
  private width = 1280;
  private height = 720;
  private dpr = 1;
  private prngSeed = 1337;

  constructor(elements: {
    confettiCanvas: HTMLCanvasElement;
    overlayEl: HTMLElement;
    cardEl: HTMLElement;
    modeBannerEl: HTMLElement;
    avatarEl: HTMLElement;
    sliceTagEl: HTMLElement;
    nameEl: HTMLElement;
    subtitleEl: HTMLElement;
    detailsGridEl: HTMLElement;
  }) {
    this.confettiCanvas = elements.confettiCanvas;
    const ctx = this.confettiCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D context for confetti canvas.');
    }
    this.confettiCtx = ctx;
    this.overlayEl = elements.overlayEl;
    this.cardEl = elements.cardEl;
    this.modeBannerEl = elements.modeBannerEl;
    this.avatarEl = elements.avatarEl;
    this.sliceTagEl = elements.sliceTagEl;
    this.nameEl = elements.nameEl;
    this.subtitleEl = elements.subtitleEl;
    this.detailsGridEl = elements.detailsGridEl;
  }

  public resize(lowData: boolean): void {
    const rect = this.confettiCanvas.getBoundingClientRect();
    this.width = Math.max(300, Math.round(rect.width || window.innerWidth));
    this.height = Math.max(240, Math.round(rect.height || window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, lowData ? 1 : 2);
    this.confettiCanvas.width = Math.round(this.width * this.dpr);
    this.confettiCanvas.height = Math.round(this.height * this.dpr);
  }

  /**
   * Deterministic LCG for visual-only confetti spread (zero Math.random() usage).
   */
  private nextPseudo(): number {
    this.prngSeed = (this.prngSeed * 1664525 + 1013904223) >>> 0;
    return this.prngSeed / 4294967296;
  }

  public show(result: SpinResult, settings: BroadcastSettings): void {
    const slice = WHEEL_SLICES[result.landedIndex];
    const winner = result.winner;

    // 1. Mode banner (clearly distinguishes Official vs Mock vs Warm-Up)
    this.modeBannerEl.dataset.mode = result.mode;
    this.modeBannerEl.textContent = getModeDisplayLabel(result.mode);

    // 2. Participant Avatar
    this.avatarEl.textContent = '';
    if (winner.avatarAccent) {
      this.avatarEl.style.background = `radial-gradient(circle at 30% 25%, ${winner.avatarAccent}, #0f1629)`;
    } else {
      this.avatarEl.style.background = `radial-gradient(circle at 30% 25%, ${slice.theme.midHex}, #0f1629)`;
    }
    if (winner.avatarUrl) {
      const img = document.createElement('img');
      img.src = winner.avatarUrl;
      img.alt = winner.name;
      this.avatarEl.appendChild(img);
    } else {
      const initials =
        winner.avatarText ||
        winner.name
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((s) => s[0].toUpperCase())
          .join('');
      this.avatarEl.textContent = initials || slice.shortCode;
    }

    // 3. Slice tag, participant name & subtitle
    this.sliceTagEl.textContent = `SLICE #${result.landedIndex} • ${slice.theme.name.toUpperCase()}`;
    this.nameEl.textContent = winner.name;
    this.subtitleEl.textContent = winner.subtitle || 'The Remnant Clan Broadcast Studio';

    // 4. Supplied details grid
    this.detailsGridEl.textContent = '';
    const details = winner.details && winner.details.length > 0
      ? winner.details
      : [
          { label: 'Winning Slice', value: `Slice #${result.landedIndex}` },
          { label: 'Segment Color', value: slice.theme.name },
        ];

    for (const item of details) {
      const cell = document.createElement('div');
      cell.className = 'detail-cell';

      const lbl = document.createElement('span');
      lbl.className = 'detail-label';
      lbl.textContent = item.label;

      const val = document.createElement('span');
      val.className = 'detail-value';
      val.textContent = item.value;

      cell.appendChild(lbl);
      cell.appendChild(val);
      this.detailsGridEl.appendChild(cell);
    }

    // 5. Retro-broadcast ticket-printer reveal animation (skipped in reduced-motion)
    this.cardEl.classList.remove('animate-print');
    if (!settings.reducedMotion) {
      // Force reflow so repeat triggers replay cleanly
      void this.cardEl.offsetWidth;
      this.cardEl.classList.add('animate-print');
    }

    this.overlayEl.classList.add('visible');
    this.visible = true;

    // 6. Metallic confetti burst (eliminated in reduced-motion mode)
    if (!settings.reducedMotion) {
      this.spawnConfettiBurst(result.landedIndex, settings.lowData ? 48 : 130);
    } else {
      this.particles = [];
      this.clearCanvas();
    }
  }

  public hide(): void {
    this.overlayEl.classList.remove('visible');
    this.cardEl.classList.remove('animate-print');
    this.visible = false;
    this.particles = [];
    this.clearCanvas();
  }

  public isVisible(): boolean {
    return this.visible;
  }

  private spawnConfettiBurst(seedOffset: number, count: number): void {
    this.prngSeed = 9001 + seedOffset * 7919;
    this.particles = [];

    const origins = [
      { x: this.width * 0.25, y: this.height * 0.42 },
      { x: this.width * 0.5, y: this.height * 0.30 },
      { x: this.width * 0.75, y: this.height * 0.42 },
    ];

    for (let i = 0; i < count; i++) {
      const origin = origins[i % origins.length];
      const angle = -Math.PI * 0.5 + (this.nextPseudo() - 0.5) * 1.9;
      const speed = 220 + this.nextPseudo() * 440;
      const color = CONFETTI_COLORS[Math.floor(this.nextPseudo() * CONFETTI_COLORS.length)];

      this.particles.push({
        x: origin.x + (this.nextPseudo() - 0.5) * 40,
        y: origin.y + (this.nextPseudo() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        sizeW: 6 + this.nextPseudo() * 7,
        sizeH: 4 + this.nextPseudo() * 5,
        rot: this.nextPseudo() * Math.PI * 2,
        vRot: (this.nextPseudo() - 0.5) * 9,
        flip: this.nextPseudo() * Math.PI * 2,
        vFlip: 4 + this.nextPseudo() * 7,
        color,
        life: 0,
        maxLife: 2.6 + this.nextPseudo() * 1.8,
      });
    }
  }

  public updateAndRender(dt: number, reducedMotion: boolean): void {
    if (reducedMotion || this.particles.length === 0) {
      if (this.particles.length > 0) {
        this.particles = [];
        this.clearCanvas();
      }
      return;
    }

    const clampedDt = Math.max(0, Math.min(dt, 0.05));
    const ctx = this.confettiCtx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const alive: ConfettiPiece[] = [];
    for (const p of this.particles) {
      p.life += clampedDt;
      if (p.life >= p.maxLife || p.y > this.height + 40) continue;

      p.vy += 420 * clampedDt; // Gravity
      p.vx *= Math.pow(0.985, clampedDt * 60); // Air drag
      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.rot += p.vRot * clampedDt;
      p.flip += p.vFlip * clampedDt;

      const fade = p.life > p.maxLife * 0.72
        ? Math.max(0, 1 - (p.life - p.maxLife * 0.72) / (p.maxLife * 0.28))
        : 1;

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.2, Math.abs(Math.cos(p.flip))));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.sizeW * 0.5, -p.sizeH * 0.5, p.sizeW, p.sizeH);
      ctx.restore();

      alive.push(p);
    }

    this.particles = alive;
    ctx.restore();
  }

  private clearCanvas(): void {
    this.confettiCtx.save();
    this.confettiCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.confettiCtx.clearRect(0, 0, this.confettiCanvas.width, this.confettiCanvas.height);
    this.confettiCtx.restore();
  }
}
