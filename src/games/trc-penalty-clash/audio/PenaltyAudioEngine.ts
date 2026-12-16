/**
 * TRC ARENA — PENALTY CLASH
 * Procedural Web Audio Broadcast Sound Engine
 * Synthesizes stadium ambience, referee whistle, boot strike, net ripple, glove parry,
 * and crowd Goal/Save reactions cleanly with zero external audio fetches and global mute support.
 */

export class PenaltyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.72;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.buildWhiteNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private buildWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 424242;
    for (let i = 0; i < length; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = ((seed - 1) / 2147483646) * 2 - 1;
    }
    return buffer;
  }

  private ready(): boolean {
    if (this.muted) return false;
    this.unlock();
    return Boolean(this.ctx && this.masterGain && this.ctx.state === 'running');
  }

  public playTargetSelect(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playWhistle(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2720, now);
    lfo.frequency.setValueAtTime(36, now);
    lfoGain.gain.setValueAtTime(75, now);

    lfo.connect(lfoGain).connect(osc.frequency);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.03);
    gain.gain.setValueAtTime(0.14, now + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.38);
    lfo.stop(now + 0.38);
  }

  public playKickStrike(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Low punchy leather impact thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.15);
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);

    // Crisp boot snap burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, now);
      filter.Q.value = 1.2;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.28, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      noise.connect(filter).connect(nGain).connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.1);
    }
  }

  public playImpact(outcome: 'GOAL' | 'SAVE'): void {
    if (!this.ready() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    if (outcome === 'GOAL') {
      // Crisp net swish + crowd eruption swell
      const swish = this.ctx.createBufferSource();
      swish.buffer = this.noiseBuffer;
      const swishFilter = this.ctx.createBiquadFilter();
      swishFilter.type = 'highpass';
      swishFilter.frequency.setValueAtTime(1600, now);
      const swishGain = this.ctx.createGain();
      swishGain.gain.setValueAtTime(0.22, now);
      swishGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      swish.connect(swishFilter).connect(swishGain).connect(this.masterGain);
      swish.start(now);
      swish.stop(now + 0.3);

      const roar = this.ctx.createBufferSource();
      roar.buffer = this.noiseBuffer;
      const roarFilter = this.ctx.createBiquadFilter();
      roarFilter.type = 'bandpass';
      roarFilter.frequency.setValueAtTime(520, now);
      roarFilter.frequency.linearRampToValueAtTime(840, now + 0.7);
      roarFilter.Q.value = 0.7;
      const roarGain = this.ctx.createGain();
      roarGain.gain.setValueAtTime(0.01, now);
      roarGain.gain.linearRampToValueAtTime(0.32, now + 0.25);
      roarGain.gain.exponentialRampToValueAtTime(0.001, now + 1.9);
      roar.connect(roarFilter).connect(roarGain).connect(this.masterGain);
      roar.start(now);
      roar.stop(now + 1.95);
    } else {
      // Firm goalkeeper glove parry slap + dramatic crowd reaction
      const slap = this.ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const slapFilter = this.ctx.createBiquadFilter();
      slapFilter.type = 'bandpass';
      slapFilter.frequency.setValueAtTime(1300, now);
      slapFilter.Q.value = 1.5;
      const slapGain = this.ctx.createGain();
      slapGain.gain.setValueAtTime(0.38, now);
      slapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      slap.connect(slapFilter).connect(slapGain).connect(this.masterGain);
      slap.start(now);
      slap.stop(now + 0.14);

      const gasp = this.ctx.createBufferSource();
      gasp.buffer = this.noiseBuffer;
      const gaspFilter = this.ctx.createBiquadFilter();
      gaspFilter.type = 'bandpass';
      gaspFilter.frequency.setValueAtTime(720, now);
      gaspFilter.frequency.linearRampToValueAtTime(420, now + 0.9);
      const gaspGain = this.ctx.createGain();
      gaspGain.gain.setValueAtTime(0.01, now);
      gaspGain.gain.linearRampToValueAtTime(0.24, now + 0.16);
      gaspGain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      gasp.connect(gaspFilter).connect(gaspGain).connect(this.masterGain);
      gasp.start(now);
      gasp.stop(now + 1.5);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
