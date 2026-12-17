import { NUM_SLICES } from '../config';
import { WheelState } from '../types';

export interface LEDBulbState {
  /** Normalized brightness [0..1] */
  brightness: number;
  /** Bulb tint hex */
  color: string;
}

/**
 * Animates the 24 circumferential LED bulbs mounted on the royal-gold bezel.
 * Responds dynamically to wheel rotational velocity and broadcast state.
 */
export class LEDAnimator {
  private readonly bulbCount = NUM_SLICES;
  private phase = 0;
  private time = 0;
  private bulbs: LEDBulbState[];

  constructor() {
    this.bulbs = Array.from({ length: this.bulbCount }, () => ({
      brightness: 0.6,
      color: '#ffe699',
    }));
  }

  public update(
    dt: number,
    angularVelocity: number,
    state: WheelState,
    reducedMotion: boolean
  ): void {
    const clampedDt = Math.max(0, Math.min(dt, 0.1));
    this.time += clampedDt;

    if (reducedMotion) {
      // Calm, steady warm broadcast glow without rapid flashing
      for (let i = 0; i < this.bulbCount; i++) {
        this.bulbs[i].brightness = state === 'celebrating' ? 0.95 : 0.62;
        this.bulbs[i].color = state === 'celebrating' ? '#fff2b2' : '#ffd978';
      }
      return;
    }

    // Chasing speed responds directly to rotational velocity
    const speedRate =
      state === 'spinning'
        ? 3.0 + Math.abs(angularVelocity) * 1.45
        : state === 'celebrating'
          ? 12.0
          : 2.2;

    this.phase = (this.phase + clampedDt * speedRate) % this.bulbCount;

    for (let i = 0; i < this.bulbCount; i++) {
      if (state === 'idle') {
        // Luxury broadcast dual-marquee warm chase
        const wave = 0.5 + 0.5 * Math.cos(((i - this.phase) / this.bulbCount) * Math.PI * 4);
        const alternate = i % 2 === 0 ? 0.18 : 0.0;
        this.bulbs[i].brightness = 0.28 + 0.62 * Math.pow(wave, 2) + alternate * 0.2;
        this.bulbs[i].color = i % 2 === 0 ? '#ffe8a3' : '#ffc957';
      } else if (state === 'spinning') {
        // High-energy velocity-responsive triple chaser
        const dist1 = this.circularDist(i, this.phase);
        const dist2 = this.circularDist(i, (this.phase + 8) % this.bulbCount);
        const dist3 = this.circularDist(i, (this.phase + 16) % this.bulbCount);
        const minDist = Math.min(dist1, dist2, dist3);
        const trail = Math.max(0, 1 - minDist / 3.2);
        const velBoost = Math.min(1, Math.abs(angularVelocity) / 14);
        this.bulbs[i].brightness = 0.2 + 0.8 * Math.pow(trail, 1.5);
        this.bulbs[i].color =
          trail > 0.65 && velBoost > 0.35 ? '#ffffff' : '#ffe082';
      } else {
        // Winner celebration: golden alternating gala wave
        const galaWave = 0.5 + 0.5 * Math.sin(this.time * 9 + i * 0.85);
        const evenToggle = (Math.floor(this.time * 6) + i) % 2 === 0;
        this.bulbs[i].brightness = evenToggle ? 0.95 : 0.45 + 0.4 * galaWave;
        this.bulbs[i].color = evenToggle ? '#fff6cc' : '#ffbf3b';
      }
    }
  }

  public getBulbs(): readonly LEDBulbState[] {
    return this.bulbs;
  }

  private circularDist(a: number, b: number): number {
    const raw = Math.abs(a - b);
    return Math.min(raw, this.bulbCount - raw);
  }
}
