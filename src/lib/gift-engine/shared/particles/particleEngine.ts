import type { AnimationQuality } from '../types';

export type ParticlePreset =
  | 'appreciation'
  | 'handshake'
  | 'friendship'
  | 'star'
  | 'fire'
  | 'suya'
  | 'football'
  | 'talking-drum'
  | 'jollof'
  | 'celebration'
  | 'trophy'
  | 'crown';

type ParticleShape =
  | 'circle'
  | 'diamond'
  | 'confetti'
  | 'ring'
  | 'spark'
  | 'smoke'
  | 'banknote'
  | 'crown'
  | 'heart'
  | 'note'
  | 'streak';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  secondaryColor: string;
  shape: ParticleShape;
  rotation: number;
  vRot: number;
  flipPhase: number;
  vFlip: number;
  gravity: number;
  drag: number;
  swayAmp: number;
  swayFreq: number;
}

interface FireworkRocket {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
  exploded: boolean;
}

export interface ParticleEngineConfig {
  preset: ParticlePreset;
  durationMs: number;
  lowData: boolean;
  reducedMotion: boolean;
  quality: AnimationQuality;
  compact: boolean;
  comboLevel?: number;
}

const POOL_SIZE = 340;

const PALETTES: Record<ParticlePreset, string[]> = {
  appreciation: ['#C084FC', '#F472B6', '#FDE68A', '#D4AF37', '#FFFFFF'],
  handshake: ['#10B981', '#FDE68A', '#34D399', '#D4AF37', '#FFFFFF'],
  friendship: ['#818CF8', '#FDE68A', '#6366F1', '#D4AF37', '#C7D2FE'],
  star: ['#FBBF24', '#FFFBEB', '#F59E0B', '#D4AF37', '#38BDF8'],
  fire: ['#EF4444', '#F97316', '#FBBF24', '#FEF08A', '#FB7185'],
  suya: ['#EA580C', '#F97316', '#FBBF24', '#FDE68A', '#FCA5A5'],
  football: ['#10B981', '#34D399', '#FDE68A', '#FFFFFF', '#D4AF37'],
  'talking-drum': ['#D4AF37', '#F59E0B', '#10B981', '#FDE68A', '#34D399'],
  jollof: ['#EF4444', '#F97316', '#FBBF24', '#10B981', '#FDE68A'],
  celebration: ['#10B981', '#D4AF37', '#FDE68A', '#A855F7', '#34D399', '#F43F5E'],
  trophy: ['#FDE68A', '#D4AF37', '#FFFFFF', '#10B981', '#F59E0B'],
  crown: ['#FDE68A', '#D4AF37', '#10B981', '#818CF8', '#FFFFFF', '#F59E0B'],
};

/**
 * Full-Stage 60fps Cinematic Gift Choreography & Particle Engine.
 *
 * Renders multi-layered TikTok Live-grade stage spectacles per gift:
 * - Volumetric additive god-rays, stadium spotlights & club lasers
 * - Per-gift theatrical set-pieces:
 *   - Crown: golden celestial portal, 3D orbiting emerald/gold gems, raining mini-crowns
 *   - Celebration (Owambe): sweeping party lasers, 3D fluttering TRC banknote spray fountain, aerial fireworks
 *   - Trophy: dual championship spotlights, launching & detonating multi-stage firework shells
 *   - Jollof: glowing charcoal embers, curling volumetric aroma smoke ribbons, pepper sparks
 *   - Football: curved blazing comet free-kick + animated luminous hexagonal goal net impact ripple
 *   - Talking Drum (Gangan): 4-beat syncopated acoustic shockwaves, circular Afrobeat EQ ring & musical notes
 *   - Fire: rising full-stage plasma flame tongues & phoenix ember vortex
 *   - Suya: glowing grill coals, crackling spark fountains & rising yaji smoke plumes
 *   - Star: diagonal blazing shooting-star comet & supernova flare
 *   - Appreciation / Handshake / Friendship: prismatic lens-flares, colliding energy beams & double-helix trails
 */
export class GiftParticleEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private pool: Particle[];
  private rockets: FireworkRocket[];
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedMs = 0;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private config: ParticleEngineConfig;
  private disposed = false;
  private paused = false;
  private emittedInitial = false;
  private streamAccumulator = 0;
  private rocketAccumulator = 0;
  private lastBeatIndex = -1;
  private goalImpacted = false;

  constructor(canvas: HTMLCanvasElement, config: ParticleEngineConfig) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.config = config;
    this.pool = Array.from({ length: POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 4,
      alpha: 0,
      life: 0,
      maxLife: 1,
      color: '#D4AF37',
      secondaryColor: '#10B981',
      shape: 'circle',
      rotation: 0,
      vRot: 0,
      flipPhase: 0,
      vFlip: 0,
      gravity: 0,
      drag: 0.98,
      swayAmp: 0,
      swayFreq: 0,
    }));

    this.rockets = Array.from({ length: 10 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      targetY: 0,
      color: '#FDE68A',
      exploded: false,
    }));

    this.resize();
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private handleVisibilityChange = (): void => {
    this.paused = document.visibilityState === 'hidden';
    if (!this.paused) {
      this.lastTimestamp = performance.now();
    }
  };

  public resize(): void {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    const maxDpr = this.config.lowData ? 1 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  public start(): void {
    if (this.disposed || this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private getComboBoost(): number {
    const level = Math.max(1, this.config.comboLevel ?? 1);
    return Math.min(1.65, 1 + (level - 1) * 0.22);
  }

  private getBudgetScale(): number {
    if (this.config.reducedMotion) return 0.2;
    let scale = 1 * this.getComboBoost();
    if (this.config.lowData) scale *= 0.3;
    if (this.config.compact) scale *= 0.55;
    if (this.config.quality === 'medium') scale *= 0.72;
    if (this.config.quality === 'low') scale *= 0.38;
    return Math.max(0.18, Math.min(1.8, scale));
  }

  private acquire(): Particle | null {
    for (let i = 0; i < this.pool.length; i += 1) {
      if (!this.pool[i].active) return this.pool[i];
    }
    return null;
  }

  private spawnFireworkRocket(startX?: number): void {
    if (this.config.reducedMotion) return;
    const rocket = this.rockets.find((r) => !r.active);
    if (!rocket) return;
    const colors = PALETTES[this.config.preset];
    rocket.active = true;
    rocket.exploded = false;
    rocket.x = startX ?? this.width * (0.16 + Math.random() * 0.68);
    rocket.y = this.height + 10;
    rocket.vx = (Math.random() - 0.5) * 1.4;
    rocket.vy = -(7.8 + Math.random() * 3.6);
    rocket.targetY = this.height * (0.14 + Math.random() * 0.28);
    rocket.color = colors[Math.floor(Math.random() * colors.length)];
  }

  private detonateFirework(x: number, y: number, primaryColor: string): void {
    const colors = PALETTES[this.config.preset];
    const count = Math.max(10, Math.round(28 * this.getBudgetScale()));

    // Shockwave ring at detonation center
    const ring = this.acquire();
    if (ring) {
      ring.active = true;
      ring.x = x;
      ring.y = y;
      ring.vx = 0;
      ring.vy = 0;
      ring.size = 10;
      ring.life = 0;
      ring.maxLife = 520;
      ring.color = primaryColor;
      ring.secondaryColor = '#FFFFFF';
      ring.shape = 'ring';
      ring.rotation = 0;
      ring.vRot = 0;
      ring.flipPhase = 0;
      ring.vFlip = 0;
      ring.gravity = 0;
      ring.drag = 1;
      ring.swayAmp = 0;
      ring.swayFreq = 0;
    }

    for (let i = 0; i < count; i += 1) {
      const p = this.acquire();
      if (!p) break;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
      const speed = 2.0 + Math.random() * 5.2;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = 2.6 + Math.random() * 3.6;
      p.life = 0;
      p.maxLife = 720 + Math.random() * 680;
      p.color = i % 3 === 0 ? '#FFFFFF' : i % 2 === 0 ? primaryColor : colors[i % colors.length];
      p.secondaryColor = primaryColor;
      p.shape = i % 4 === 0 ? 'diamond' : 'streak';
      p.rotation = angle;
      p.vRot = 0;
      p.flipPhase = 0;
      p.vFlip = 0;
      p.gravity = 0.065;
      p.drag = 0.955;
      p.swayAmp = 0;
      p.swayFreq = 0;
    }
  }

  private spawnBurst(count: number, originX?: number, originY?: number): void {
    const cx = originX ?? this.width * 0.5;
    const cy = originY ?? this.height * 0.45;
    const colors = PALETTES[this.config.preset];
    const scaled = Math.max(4, Math.round(count * this.getBudgetScale()));

    for (let i = 0; i < scaled; i += 1) {
      const p = this.acquire();
      if (!p) break;
      const angle = (Math.PI * 2 * i) / scaled + (Math.random() - 0.5) * 0.35;
      const speed = 1.6 + Math.random() * 5.2;
      p.active = true;
      p.life = 0;
      p.maxLife = 750 + Math.random() * 950;
      p.color = colors[i % colors.length];
      p.secondaryColor = colors[(i + 2) % colors.length];
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 0.16;
      p.flipPhase = Math.random() * Math.PI * 2;
      p.vFlip = 0.12 + Math.random() * 0.16;
      p.alpha = 1;
      p.drag = 0.968;
      p.gravity = 0.04;
      p.swayAmp = 0;
      p.swayFreq = 0;

      switch (this.config.preset) {
        case 'appreciation':
          p.x = cx + (Math.random() - 0.5) * 60;
          p.y = cy + (Math.random() - 0.5) * 40;
          p.vx = Math.cos(angle) * speed * 0.95;
          p.vy = Math.sin(angle) * speed * 0.85 - 1.2;
          p.size = i % 3 === 0 ? 7 + Math.random() * 5 : 3 + Math.random() * 4;
          p.shape = i % 3 === 0 ? 'heart' : i % 2 === 0 ? 'diamond' : 'spark';
          p.gravity = -0.025;
          p.swayAmp = 0.4;
          p.swayFreq = 0.008;
          break;

        case 'handshake':
          p.x = cx + (Math.random() - 0.5) * 28;
          p.y = cy + (Math.random() - 0.5) * 28;
          p.vx = Math.cos(angle) * speed * 1.25;
          p.vy = Math.sin(angle) * speed * 1.1;
          p.size = 3.5 + Math.random() * 4.5;
          p.shape = i % 3 === 0 ? 'streak' : i % 2 === 0 ? 'diamond' : 'spark';
          p.gravity = 0.02;
          break;

        case 'friendship':
          p.x = cx + Math.cos(angle) * 42;
          p.y = cy + Math.sin(angle) * 42;
          p.vx = Math.cos(angle + 0.7) * speed * 0.9;
          p.vy = Math.sin(angle + 0.7) * speed * 0.9;
          p.size = 3.5 + Math.random() * 4;
          p.shape = i % 2 === 0 ? 'diamond' : 'spark';
          p.gravity = 0.005;
          break;

        case 'star':
          p.x = cx + (Math.random() - 0.5) * 30;
          p.y = cy + (Math.random() - 0.5) * 30;
          p.vx = Math.cos(angle) * speed * 1.35;
          p.vy = Math.sin(angle) * speed * 1.35;
          p.size = 3.5 + Math.random() * 5;
          p.shape = i % 2 === 0 ? 'diamond' : 'streak';
          p.gravity = 0.01;
          break;

        case 'fire':
          p.x = cx + (Math.random() - 0.5) * Math.min(280, this.width * 0.62);
          p.y = this.height * 0.88 + Math.random() * 24;
          p.vx = (Math.random() - 0.5) * 2.1;
          p.vy = -(3.2 + Math.random() * 6.0);
          p.size = 4 + Math.random() * 6.5;
          p.shape = i % 3 === 0 ? 'streak' : i % 2 === 0 ? 'circle' : 'diamond';
          p.gravity = -0.04;
          p.drag = 0.985;
          p.swayAmp = 0.75;
          p.swayFreq = 0.01;
          break;

        case 'suya':
          p.x = cx + (Math.random() - 0.5) * Math.min(200, this.width * 0.44);
          p.y = this.height * 0.74 + (Math.random() - 0.5) * 26;
          p.vx = (Math.random() - 0.5) * 1.8;
          p.vy = -(1.8 + Math.random() * 4.2);
          p.size = i % 4 === 0 ? 14 + Math.random() * 16 : 2.8 + Math.random() * 4;
          p.shape = i % 4 === 0 ? 'smoke' : i % 2 === 0 ? 'streak' : 'spark';
          p.gravity = -0.025;
          p.maxLife = 950 + Math.random() * 900;
          p.swayAmp = 0.6;
          p.swayFreq = 0.007;
          break;

        case 'football':
          p.x = originX ?? cx;
          p.y = originY ?? cy;
          p.vx = Math.cos(angle) * speed * 1.55;
          p.vy = Math.sin(angle) * speed * 1.35;
          p.size = 3.5 + Math.random() * 5;
          p.shape = i % 3 === 0 ? 'streak' : i % 2 === 0 ? 'spark' : 'confetti';
          p.gravity = 0.07;
          break;

        case 'talking-drum':
          p.x = cx;
          p.y = cy;
          if (i < 2) {
            p.vx = 0;
            p.vy = 0;
            p.size = 26 + i * 18;
            p.shape = 'ring';
            p.maxLife = 720 + i * 150;
            p.gravity = 0;
          } else if (i % 4 === 0) {
            p.vx = Math.cos(angle) * (2.2 + Math.random() * 2.8);
            p.vy = Math.sin(angle) * (2.0 + Math.random() * 2.4) - 1.2;
            p.size = 13 + Math.random() * 6;
            p.shape = 'note';
            p.gravity = -0.015;
            p.maxLife = 1100 + Math.random() * 600;
          } else {
            p.vx = Math.cos(angle) * speed * 1.15;
            p.vy = Math.sin(angle) * speed * 1.15;
            p.size = 3.5 + Math.random() * 4;
            p.shape = 'diamond';
            p.gravity = 0.01;
          }
          break;

        case 'jollof':
          if (i % 4 === 0) {
            p.x = cx + (Math.random() - 0.5) * 110;
            p.y = cy + 10;
            p.vx = (Math.random() - 0.5) * 1.2;
            p.vy = -(1.6 + Math.random() * 2.4);
            p.size = 14 + Math.random() * 18;
            p.shape = 'smoke';
            p.color = '#FDE68A';
            p.gravity = -0.015;
            p.swayAmp = 0.85;
            p.swayFreq = 0.006;
            p.maxLife = 1350 + Math.random() * 800;
          } else {
            p.x = cx + (Math.random() - 0.5) * 140;
            p.y = cy + 6;
            p.vx = Math.cos(angle) * speed * 1.2;
            p.vy = -(2.8 + Math.random() * 4.8);
            p.size = 5 + Math.random() * 6;
            p.shape = i % 3 === 0 ? 'streak' : 'confetti';
            p.gravity = 0.095;
            p.maxLife = 1350 + Math.random() * 850;
          }
          break;

        case 'celebration': {
          // Owambe spray fountain from bottom-left & bottom-right + falling confetti
          const fromLeft = i % 2 === 0;
          if (i % 2 === 0) {
            p.x = fromLeft ? this.width * 0.14 : this.width * 0.86;
            p.y = this.height * 0.92;
            p.vx = (fromLeft ? 1 : -1) * (2.6 + Math.random() * 5.2);
            p.vy = -(6.8 + Math.random() * 5.6);
            p.size = 11 + Math.random() * 6;
            p.shape = 'banknote';
            p.color = i % 4 === 0 ? '#D4AF37' : '#10B981';
            p.secondaryColor = '#FEF08A';
            p.gravity = 0.12;
            p.drag = 0.985;
            p.swayAmp = 1.1;
            p.swayFreq = 0.008;
            p.maxLife = 2000 + Math.random() * 1000;
          } else {
            p.x = Math.random() * this.width;
            p.y = -12 - Math.random() * 50;
            p.vx = (Math.random() - 0.5) * 2.4;
            p.vy = 1.8 + Math.random() * 3.8;
            p.size = 6 + Math.random() * 6;
            p.shape = i % 3 === 0 ? 'diamond' : 'confetti';
            p.gravity = 0.055;
            p.drag = 0.99;
            p.maxLife = 1800 + Math.random() * 1100;
          }
          break;
        }

        case 'crown':
          if (i % 4 === 0) {
            // Raining golden mini-crowns
            p.x = Math.random() * this.width;
            p.y = -18 - Math.random() * 70;
            p.vx = (Math.random() - 0.5) * 1.5;
            p.vy = 1.8 + Math.random() * 2.8;
            p.size = 10 + Math.random() * 5;
            p.shape = 'crown';
            p.color = '#FDE68A';
            p.secondaryColor = '#10B981';
            p.gravity = 0.04;
            p.drag = 0.992;
            p.swayAmp = 0.65;
            p.swayFreq = 0.006;
            p.maxLife = 2100 + Math.random() * 1000;
          } else {
            p.x = Math.random() * this.width;
            p.y = -10 - Math.random() * 60;
            p.vx = (Math.random() - 0.5) * 2.2;
            p.vy = 1.8 + Math.random() * 3.6;
            p.size = 5.5 + Math.random() * 6;
            p.shape = i % 3 === 0 ? 'diamond' : 'confetti';
            p.gravity = 0.05;
            p.drag = 0.99;
            p.maxLife = 1800 + Math.random() * 1100;
          }
          break;

        case 'trophy':
          p.x = cx + (Math.random() - 0.5) * 140;
          p.y = cy - 10 + (Math.random() - 0.5) * 70;
          p.vx = Math.cos(angle) * speed * 1.45;
          p.vy = Math.sin(angle) * speed * 1.35 - 1.5;
          p.size = 5 + Math.random() * 6;
          p.shape = i % 3 === 0 ? 'confetti' : i % 2 === 0 ? 'diamond' : 'spark';
          p.gravity = 0.075;
          p.maxLife = 1250 + Math.random() * 900;
          break;
      }
    }
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    const dt = Math.min(48, Math.max(0, now - this.lastTimestamp));
    this.lastTimestamp = now;

    if (!this.paused && this.ctx) {
      this.elapsedMs += dt;
      const progress = Math.min(1, this.elapsedMs / Math.max(1, this.config.durationMs));

      // Initial burst & rockets
      if (!this.emittedInitial) {
        this.emittedInitial = true;
        const baseInitial =
          this.config.preset === 'celebration' ||
          this.config.preset === 'crown' ||
          this.config.preset === 'trophy' ||
          this.config.preset === 'jollof'
            ? 64
            : this.config.preset === 'fire' ||
              this.config.preset === 'suya' ||
              this.config.preset === 'talking-drum'
            ? 42
            : this.config.preset === 'football'
            ? 24
            : 30;
        this.spawnBurst(baseInitial);

        if (
          this.config.preset === 'trophy' ||
          this.config.preset === 'celebration' ||
          this.config.preset === 'crown'
        ) {
          this.spawnFireworkRocket(this.width * 0.24);
          this.spawnFireworkRocket(this.width * 0.76);
        }
      }

      // Football goal-net detonation at exact impact moment (progress ~0.27)
      if (this.config.preset === 'football' && !this.goalImpacted && progress >= 0.27) {
        this.goalImpacted = true;
        const gx = this.width * 0.76;
        const gy = this.height * 0.26;
        this.detonateFirework(gx, gy, '#34D399');
        this.spawnBurst(44, gx, gy);
      }

      // Talking Drum 4-beat rhythmic shockwaves
      if (this.config.preset === 'talking-drum' && !this.config.reducedMotion) {
        const beatIdx = Math.floor(progress * 4.2);
        if (beatIdx !== this.lastBeatIndex && beatIdx < 4) {
          this.lastBeatIndex = beatIdx;
          this.spawnBurst(18);
        }
      }

      // Continuous fireworks for Tier 3 takeovers
      if (
        (this.config.preset === 'trophy' ||
          this.config.preset === 'celebration' ||
          this.config.preset === 'crown') &&
        progress < 0.72 &&
        !this.config.reducedMotion &&
        !this.config.lowData
      ) {
        this.rocketAccumulator += dt;
        const rocketInterval = this.config.preset === 'trophy' ? 440 : 620;
        if (this.rocketAccumulator >= rocketInterval) {
          this.rocketAccumulator = 0;
          this.spawnFireworkRocket();
        }
      }

      // Sustained secondary particle emissions
      if (progress < 0.72 && !this.config.reducedMotion) {
        this.streamAccumulator += dt;
        const interval = this.config.lowData ? 380 : 170;
        if (this.streamAccumulator >= interval) {
          this.streamAccumulator = 0;
          const batch =
            this.config.preset === 'celebration' ||
            this.config.preset === 'crown' ||
            this.config.preset === 'fire'
              ? 20
              : 12;
          this.spawnBurst(batch);
        }
      }

      this.renderFrame(dt, progress);
    }

    if (this.elapsedMs < this.config.durationMs + 420) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.clearCanvas();
      this.rafId = null;
    }
  };

  /**
   * Renders theatrical per-gift set-pieces behind/around the 3D hero artwork.
   */
  private renderStageSetPiece(ctx: CanvasRenderingContext2D, progress: number): void {
    const w = this.width;
    const h = this.height;
    const cx = w * 0.5;
    const cy = h * 0.46;
    const tSec = this.elapsedMs / 1000;
    const envelope =
      progress < 0.1 ? progress / 0.1 : progress > 0.82 ? Math.max(0, (1 - progress) / 0.18) : 1;

    if (envelope <= 0.01) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    switch (this.config.preset) {
      case 'crown': {
        // Rotating 12-beam royal cathedral sunburst + 3D orbiting emerald/gold gems
        const maxR = Math.max(w, h) * 0.72;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tSec * 0.35);
        const rays = this.config.lowData ? 6 : 12;
        for (let i = 0; i < rays; i++) {
          const ang = (Math.PI * 2 * i) / rays;
          ctx.save();
          ctx.rotate(ang);
          const grad = ctx.createLinearGradient(0, 0, maxR, 0);
          grad.addColorStop(0, `rgba(253, 230, 138, ${0.22 * envelope})`);
          grad.addColorStop(0.5, `rgba(212, 175, 55, ${0.09 * envelope})`);
          grad.addColorStop(1, 'rgba(212, 175, 55, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(maxR, -28);
          ctx.lineTo(maxR, 28);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();

        // Double golden orbital halo rings + 6 orbiting 3D royal gems
        const rx = Math.min(w * 0.34, 210);
        const ry = Math.min(h * 0.14, 72);
        ctx.strokeStyle = `rgba(253, 230, 138, ${0.42 * envelope})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy + 16, rx, ry, -0.08, 0, Math.PI * 2);
        ctx.stroke();

        const gemCount = this.config.lowData ? 4 : 6;
        for (let i = 0; i < gemCount; i++) {
          const a = tSec * 2.1 + (Math.PI * 2 * i) / gemCount;
          const gx = cx + Math.cos(a) * rx;
          const gy = cy + 16 + Math.sin(a) * ry;
          const depth = 0.65 + (Math.sin(a) + 1) * 0.32;
          const s = 9 * depth;
          ctx.fillStyle = i % 2 === 0 ? '#34D399' : '#FDE68A';
          ctx.globalAlpha = envelope * (0.55 + depth * 0.35);
          ctx.beginPath();
          ctx.moveTo(gx, gy - s);
          ctx.lineTo(gx + s * 0.72, gy);
          ctx.lineTo(gx, gy + s);
          ctx.lineTo(gx - s * 0.72, gy);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'celebration': {
        // High-energy Afrobeat Owambe club lasers sweeping from bottom corners
        const beamColors = ['rgba(16, 185, 129, ', 'rgba(245, 158, 11, ', 'rgba(168, 85, 247, '];
        const origins = [
          [w * 0.08, h * 1.02],
          [w * 0.92, h * 1.02],
        ];
        origins.forEach(([ox, oy], side) => {
          for (let b = 0; b < 3; b++) {
            const sweep =
              Math.sin(tSec * (2.2 + b * 0.7) + side * 1.8 + b) * 0.42 +
              (side === 0 ? -0.95 : -2.18);
            const len = Math.max(w, h) * 1.15;
            const ex = ox + Math.cos(sweep) * len;
            const ey = oy + Math.sin(sweep) * len;
            const grad = ctx.createLinearGradient(ox, oy, ex, ey);
            grad.addColorStop(0, `${beamColors[b]}${0.34 * envelope})`);
            grad.addColorStop(0.6, `${beamColors[b]}${0.12 * envelope})`);
            grad.addColorStop(1, `${beamColors[b]}0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            ctx.lineTo(ex - 42, ey);
            ctx.lineTo(ex + 42, ey);
            ctx.closePath();
            ctx.fill();
          }
        });
        break;
      }

      case 'trophy': {
        // Championship dual stadium floodlights + golden victory aura
        const anchors = [
          [w * 0.14, h * 1.05, -1.15],
          [w * 0.86, h * 1.05, -1.99],
        ];
        anchors.forEach(([ox, oy, baseAng], i) => {
          const ang = baseAng + Math.sin(tSec * 2.0 + i * Math.PI) * 0.22;
          const len = Math.max(w, h) * 1.2;
          const ex = ox + Math.cos(ang) * len;
          const ey = oy + Math.sin(ang) * len;
          const grad = ctx.createLinearGradient(ox, oy, ex, ey);
          grad.addColorStop(0, `rgba(253, 230, 138, ${0.38 * envelope})`);
          grad.addColorStop(0.65, `rgba(212, 175, 55, ${0.12 * envelope})`);
          grad.addColorStop(1, 'rgba(212, 175, 55, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ex - 65, ey);
          ctx.lineTo(ex + 65, ey);
          ctx.closePath();
          ctx.fill();
        });
        break;
      }

      case 'football': {
        // Luminous hexagonal goal frame in upper-right + blazing curved comet trajectory!
        const netW = Math.min(185, w * 0.32);
        const netH = Math.min(125, h * 0.28);
        const netX = w * 0.62;
        const netY = h * 0.12;
        const impactDelta = Math.max(0, progress - 0.27);
        const ripple =
          impactDelta > 0 && impactDelta < 0.45
            ? Math.sin(impactDelta * 45) * (1 - impactDelta / 0.45) * 14
            : 0;

        // Draw goal net mesh lines
        ctx.strokeStyle = `rgba(110, 231, 183, ${0.34 * envelope})`;
        ctx.lineWidth = 1.25;
        const cols = 7;
        const rows = 5;
        for (let c = 0; c <= cols; c++) {
          const x = netX + (netW * c) / cols;
          ctx.beginPath();
          ctx.moveTo(x, netY);
          ctx.quadraticCurveTo(x + ripple * 0.8, netY + netH * 0.5, x, netY + netH);
          ctx.stroke();
        }
        for (let r = 0; r <= rows; r++) {
          const y = netY + (netH * r) / rows;
          ctx.beginPath();
          ctx.moveTo(netX, y);
          ctx.quadraticCurveTo(netX + netW * 0.5, y + ripple, netX + netW, y);
          ctx.stroke();
        }

        // Glowing crossbar & posts
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.78 * envelope})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(netX, netY + netH);
        ctx.lineTo(netX, netY);
        ctx.lineTo(netX + netW, netY);
        ctx.lineTo(netX + netW, netY + netH);
        ctx.stroke();

        // Blazing curved free-kick comet arc (bottom-left -> top-right corner!)
        const shotT = Math.min(1, progress / 0.28);
        const p0x = w * 0.1;
        const p0y = h * 0.85;
        const p1x = w * 0.34;
        const p1y = h * 0.16;
        const p2x = netX + netW * 0.65;
        const p2y = netY + netH * 0.38;

        if (progress < 0.65) {
          const trailAlpha = progress < 0.28 ? 0.9 : Math.max(0, 1 - (progress - 0.28) / 0.37);
          const grad = ctx.createLinearGradient(p0x, p0y, p2x, p2y);
          grad.addColorStop(0, `rgba(16, 185, 129, 0)`);
          grad.addColorStop(0.55, `rgba(52, 211, 153, ${0.65 * trailAlpha})`);
          grad.addColorStop(1, `rgba(253, 230, 138, ${0.95 * trailAlpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 10 * trailAlpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          const steps = 22;
          for (let s = 0; s <= steps; s++) {
            const u = (s / steps) * shotT;
            const bx = (1 - u) * (1 - u) * p0x + 2 * (1 - u) * u * p1x + u * u * p2x;
            const by = (1 - u) * (1 - u) * p0y + 2 * (1 - u) * u * p1y + u * u * p2y;
            if (s === 0) ctx.moveTo(bx, by);
            else ctx.lineTo(bx, by);
          }
          ctx.stroke();
        }

        // Impact shockwave flash at top corner
        if (impactDelta > 0 && impactDelta < 0.25) {
          const flash = 1 - impactDelta / 0.25;
          const r = 20 + impactDelta * 460;
          const fGrad = ctx.createRadialGradient(p2x, p2y, 4, p2x, p2y, r);
          fGrad.addColorStop(0, `rgba(255, 255, 255, ${0.85 * flash})`);
          fGrad.addColorStop(0.4, `rgba(52, 211, 153, ${0.55 * flash})`);
          fGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
          ctx.fillStyle = fGrad;
          ctx.beginPath();
          ctx.arc(p2x, p2y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'talking-drum': {
        // Circular 36-bar Afrobeat Percussion Equalizer pulsing on every Gangan beat!
        const beatPhase = (progress * 4.2) % 1;
        const beatKick = Math.pow(1 - beatPhase, 2.4);
        const baseR = Math.min(w, h) * 0.22 + beatKick * 18;
        const bars = this.config.lowData ? 18 : 36;

        ctx.save();
        ctx.translate(cx, cy);
        for (let i = 0; i < bars; i++) {
          const a = (Math.PI * 2 * i) / bars + tSec * 0.4;
          const wave = Math.abs(Math.sin(i * 0.7 + tSec * 9)) * 22 + beatKick * 32;
          const x1 = Math.cos(a) * baseR;
          const y1 = Math.sin(a) * baseR;
          const x2 = Math.cos(a) * (baseR + wave);
          const y2 = Math.sin(a) * (baseR + wave);
          ctx.strokeStyle =
            i % 2 === 0
              ? `rgba(253, 230, 138, ${0.75 * envelope})`
              : `rgba(16, 185, 129, ${0.7 * envelope})`;
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }

      case 'fire': {
        // Rising full-stage procedural plasma flame tongues across the bottom!
        const flameCount = this.config.lowData ? 8 : 18;
        for (let i = 0; i < flameCount; i++) {
          const fx = (w / (flameCount - 1)) * i;
          const flicker = Math.sin(tSec * 9 + i * 1.4) * 28 + Math.cos(tSec * 6.5 - i) * 18;
          const fh = h * (0.28 + (i % 3) * 0.08) + flicker;
          const fw = 36 + (i % 4) * 14;
          const grad = ctx.createLinearGradient(fx, h, fx, h - fh);
          grad.addColorStop(0, `rgba(254, 240, 138, ${0.42 * envelope})`);
          grad.addColorStop(0.35, `rgba(249, 115, 22, ${0.34 * envelope})`);
          grad.addColorStop(0.75, `rgba(239, 68, 68, ${0.18 * envelope})`);
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(fx - fw, h);
          ctx.quadraticCurveTo(fx - fw * 0.4, h - fh * 0.6, fx + Math.sin(tSec * 8 + i) * 14, h - fh);
          ctx.quadraticCurveTo(fx + fw * 0.4, h - fh * 0.6, fx + fw, h);
          ctx.closePath();
          ctx.fill();
        }
        break;
      }

      case 'jollof':
      case 'suya': {
        // Glowing charcoal grill bed + curling volumetric spice aroma smoke ribbons
        const glowGrad = ctx.createRadialGradient(cx, h * 0.78, 12, cx, h * 0.78, w * 0.42);
        glowGrad.addColorStop(0, `rgba(249, 115, 22, ${0.38 * envelope})`);
        glowGrad.addColorStop(0.55, `rgba(239, 68, 68, ${0.16 * envelope})`);
        glowGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.ellipse(cx, h * 0.78, w * 0.42, h * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();

        // 4 curling aromatic spice steam ribbons
        const ribbons = this.config.lowData ? 2 : 4;
        for (let r = 0; r < ribbons; r++) {
          const rx = cx + (r - (ribbons - 1) / 2) * 52;
          ctx.strokeStyle = `rgba(253, 230, 138, ${0.22 * envelope})`;
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let y = 0; y <= 14; y++) {
            const frac = y / 14;
            const py = cy + 30 - frac * h * 0.52;
            const px = rx + Math.sin(frac * 6 - tSec * 4.5 + r * 1.4) * (16 + frac * 22);
            if (y === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        break;
      }

      case 'star': {
        // Diagonal blazing shooting star comet streaking across stage + supernova flare!
        const cometT = Math.min(1, progress / 0.34);
        const sx = w * 0.06 + cometT * w * 0.44;
        const sy = h * 0.84 - cometT * h * 0.38;
        if (progress < 0.58) {
          const alpha = progress < 0.34 ? 0.92 : Math.max(0, 1 - (progress - 0.34) / 0.24);
          const grad = ctx.createLinearGradient(w * 0.06, h * 0.84, sx, sy);
          grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
          grad.addColorStop(0.65, `rgba(251, 191, 36, ${0.55 * alpha})`);
          grad.addColorStop(1, `rgba(255, 255, 255, ${0.95 * alpha})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 8 * alpha;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(w * 0.06, h * 0.84);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        }
        // Rotating supernova flare rays
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tSec * 0.8);
        for (let i = 0; i < 8; i++) {
          ctx.rotate(Math.PI / 4);
          const rayLen = (i % 2 === 0 ? 150 : 95) * envelope;
          const grad = ctx.createLinearGradient(0, 0, rayLen, 0);
          grad.addColorStop(0, `rgba(255, 251, 235, ${0.5 * envelope})`);
          grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, -4);
          ctx.lineTo(rayLen, 0);
          ctx.lineTo(0, 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        break;
      }

      case 'handshake': {
        // Colliding Emerald (left) & Royal Gold (right) kinetic energy beams -> unity shockwave!
        const collideT = Math.min(1, progress / 0.22);
        if (progress < 0.45) {
          const beamAlpha = progress < 0.22 ? 0.85 : Math.max(0, 1 - (progress - 0.22) / 0.23);
          const leftEnd = cx * collideT;
          const rightEnd = w - (w - cx) * collideT;

          ctx.lineWidth = 8 * beamAlpha;
          ctx.lineCap = 'round';
          ctx.strokeStyle = `rgba(16, 185, 129, ${beamAlpha})`;
          ctx.beginPath();
          ctx.moveTo(0, cy);
          ctx.lineTo(leftEnd, cy);
          ctx.stroke();

          ctx.strokeStyle = `rgba(253, 230, 138, ${beamAlpha})`;
          ctx.beginPath();
          ctx.moveTo(w, cy);
          ctx.lineTo(rightEnd, cy);
          ctx.stroke();
        }
        // Expanding unity shockwave
        if (progress >= 0.18) {
          const waveP = Math.min(1, (progress - 0.18) / 0.65);
          ctx.strokeStyle = `rgba(253, 230, 138, ${(1 - waveP) * 0.72})`;
          ctx.lineWidth = 4 * (1 - waveP);
          ctx.beginPath();
          ctx.arc(cx, cy, 30 + waveP * Math.min(w, h) * 0.44, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }

      case 'friendship': {
        // Double-helix orbital light ribbons in Gold & Indigo
        const rx = Math.min(w * 0.28, 170);
        const ry = Math.min(h * 0.16, 86);
        for (let strand = 0; strand < 2; strand++) {
          ctx.strokeStyle =
            strand === 0
              ? `rgba(253, 230, 138, ${0.52 * envelope})`
              : `rgba(129, 140, 248, ${0.52 * envelope})`;
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let s = 0; s <= 32; s++) {
            const a = (s / 32) * Math.PI * 2;
            const px = cx + Math.cos(a + tSec * 2 + strand * Math.PI) * rx;
            const py = cy + Math.sin(a + tSec * 2 + strand * Math.PI) * ry;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        break;
      }

      case 'appreciation': {
        // Prismatic violet & rose-gold halo flare + pulsing love rings
        const ringP = (tSec * 0.9) % 1;
        ctx.strokeStyle = `rgba(192, 132, 252, ${(1 - ringP) * 0.6 * envelope})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 42 + ringP * 145, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
    }

    // Subtle opening impact flash (first 160ms on Tier 2/3)
    if (!this.config.reducedMotion && progress < 0.08 && !this.config.compact) {
      const flash = 1 - progress / 0.08;
      const fGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.55);
      fGrad.addColorStop(0, `rgba(255, 250, 224, ${0.32 * flash})`);
      fGrad.addColorStop(1, 'rgba(255, 250, 224, 0)');
      ctx.fillStyle = fGrad;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  private renderFrame(dt: number, progress: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Theatrical Per-Gift Stage Set-Piece
    if (!this.config.reducedMotion) {
      this.renderStageSetPiece(ctx, progress);
    }

    const step = dt / 16.67;

    // 2. Update & draw launching firework rockets
    for (let i = 0; i < this.rockets.length; i++) {
      const r = this.rockets[i];
      if (!r.active) continue;
      r.x += r.vx * step;
      r.y += r.vy * step;
      r.vy += 0.09 * step;

      // Rocket comet tail
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const tailGrad = ctx.createLinearGradient(r.x, r.y, r.x - r.vx * 6, r.y - r.vy * 6);
      tailGrad.addColorStop(0, '#FFFFFF');
      tailGrad.addColorStop(0.4, r.color);
      tailGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = tailGrad;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.vx * 6, r.y - r.vy * 6);
      ctx.stroke();
      ctx.restore();

      if (r.y <= r.targetY || r.vy >= -0.8) {
        r.active = false;
        this.detonateFirework(r.x, r.y, r.color);
      }
    }

    // 3. Update & draw pooled particles
    for (let i = 0; i < this.pool.length; i += 1) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }

      const lifeProg = p.life / p.maxLife;
      p.vx *= Math.pow(p.drag, step);
      p.vy = p.vy * Math.pow(p.drag, step) + p.gravity * step;
      const sway = p.swayAmp ? Math.sin(p.life * p.swayFreq + p.flipPhase) * p.swayAmp : 0;
      p.x += (p.vx + sway) * step;
      p.y += p.vy * step;
      p.rotation += p.vRot * step;
      p.flipPhase += p.vFlip * step;

      const fade = lifeProg < 0.12 ? lifeProg / 0.12 : 1 - (lifeProg - 0.12) / 0.88;
      p.alpha = Math.max(0, Math.min(1, fade));

      ctx.save();
      ctx.globalAlpha = p.shape === 'smoke' ? p.alpha * 0.24 : p.alpha * 0.95;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (
        !this.config.lowData &&
        p.shape !== 'smoke' &&
        p.shape !== 'banknote' &&
        this.config.quality === 'high'
      ) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
      }

      if (p.shape === 'circle') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1 - lifeProg * 0.25), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'smoke') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (0.75 + lifeProg * 1.15), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        const s = p.size;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.7, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.7, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.shape === 'confetti') {
        const flip = Math.max(0.2, Math.abs(Math.cos(p.flipPhase)));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 0.7, -p.size * 0.38 * flip, p.size * 1.4, p.size * 0.76 * flip);
      } else if (p.shape === 'streak') {
        const len = p.size * 3.4;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.4, p.size * 0.45);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, 0);
        ctx.lineTo(len * 0.5, 0);
        ctx.stroke();
      } else if (p.shape === 'spark') {
        const s = p.size * 1.45;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.moveTo(0, -s);
        ctx.lineTo(0, s);
        ctx.stroke();
      } else if (p.shape === 'ring') {
        const radius = p.size + lifeProg * Math.min(this.width, this.height) * 0.42;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, 4.2 * (1 - lifeProg));
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'banknote') {
        // 3D tumbling ceremonial TRC Owambe celebration banknote
        const flip = Math.cos(p.flipPhase);
        const wNote = p.size * 2.1;
        const hNote = p.size * 1.05 * Math.max(0.22, Math.abs(flip));
        ctx.fillStyle = p.color;
        ctx.fillRect(-wNote / 2, -hNote / 2, wNote, hNote);
        ctx.strokeStyle = p.secondaryColor;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-wNote / 2 + 1.5, -hNote / 2 + 1.5, wNote - 3, hNote - 3);
        ctx.fillStyle = p.secondaryColor;
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(wNote, hNote) * 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'crown') {
        // Raining miniature golden royal crown silhouette
        const s = p.size;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-s * 0.85, s * 0.45);
        ctx.lineTo(-s * 0.95, -s * 0.45);
        ctx.lineTo(-s * 0.38, 0);
        ctx.lineTo(0, -s * 0.72);
        ctx.lineTo(s * 0.38, 0);
        ctx.lineTo(s * 0.95, -s * 0.45);
        ctx.lineTo(s * 0.85, s * 0.45);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = p.secondaryColor;
        ctx.beginPath();
        ctx.arc(0, s * 0.16, s * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'heart') {
        const s = p.size * 0.75;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.8);
        ctx.bezierCurveTo(-s * 1.3, 0, -s * 1.1, -s * 1.1, 0, -s * 0.35);
        ctx.bezierCurveTo(s * 1.1, -s * 1.1, s * 1.3, 0, 0, s * 0.8);
        ctx.fill();
      } else if (p.shape === 'note') {
        ctx.fillStyle = p.color;
        ctx.font = `700 ${Math.round(p.size)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(i % 2 === 0 ? '♪' : '♫', 0, 0);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  private clearCanvas(): void {
    if (!this.ctx) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    for (let i = 0; i < this.pool.length; i += 1) {
      this.pool[i].active = false;
    }
    for (let i = 0; i < this.rockets.length; i += 1) {
      this.rockets[i].active = false;
    }
    this.clearCanvas();
    this.ctx = null;
  }
}
