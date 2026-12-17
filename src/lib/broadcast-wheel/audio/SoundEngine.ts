/**
 * Synchronized broadcast WebAudio sound engine.
 * - Wooden marimba notes pitching up with wheel rotational velocity
 * - Crisp metallic chrome-peg tick accents
 * - Celebratory broadcast fanfare chord on win
 * - Subtle studio theme music bed (assets/audio/studio_theme.mp3) unlocked on user gesture
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private muted = false;
  private unlocked = false;
  /** Opt-in studio theme bed (off by default in TRC). */
  public enableBgm = false;
  private lastPegTime = 0;

  // Pentatonic marimba frequencies (C4 to E6) for musical pitch-up response
  private readonly marimbaScale = [
    261.63, 293.66, 329.63, 392.0, 440.0,
    523.25, 587.33, 659.25, 783.99, 880.0,
    1046.5, 1174.66, 1318.51,
  ];
  private scaleStep = 0;

  public unlock(): void {
    if (typeof window === 'undefined') return;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = this.muted ? 0 : 0.75;
          this.masterGain.connect(this.ctx.destination);
        } catch {
          this.ctx = null;
        }
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.unlocked) {
      this.unlocked = true;
      if (this.enableBgm) this.initBackgroundMusic();
    } else if (this.musicEl && !this.muted && this.musicEl.paused) {
      void this.musicEl.play().catch(() => {});
    }
  }

  private initBackgroundMusic(): void {
    try {
      const audio = new Audio('/broadcast-wheel/studio_theme.mp3');
      audio.loop = true;
      audio.volume = this.muted ? 0 : 0.18;
      this.musicEl = audio;
      if (!this.muted) {
        void audio.play().catch(() => {});
      }
    } catch {
      this.musicEl = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.75, this.ctx.currentTime, 0.02);
    }
    if (this.musicEl) {
      this.musicEl.volume = muted ? 0 : 0.18;
      if (muted) {
        this.musicEl.pause();
      } else if (this.unlocked) {
        void this.musicEl.play().catch(() => {});
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicDucked(ducked: boolean): void {
    if (!this.musicEl || this.muted) return;
    this.musicEl.volume = ducked ? 0.09 : 0.18;
  }

  /**
   * Plays a layered wooden marimba resonance + metallic chrome peg click.
   * Pitch rises cleanly with wheel angular velocity.
   */
  public playPegImpact(angularVelocity: number): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    // Prevent audio saturation when stepping many pegs at high speed
    if (now - this.lastPegTime < 0.024) return;
    this.lastPegTime = now;

    const speedNorm = Math.min(1, Math.abs(angularVelocity) / 18);
    // Choose marimba note biased higher as speed increases
    const baseIdx = Math.floor(speedNorm * (this.marimbaScale.length - 4));
    const noteIdx = Math.min(
      this.marimbaScale.length - 1,
      baseIdx + (this.scaleStep % 4)
    );
    this.scaleStep = (this.scaleStep + 1) % 16;
    const freq = this.marimbaScale[noteIdx];

    // 1. Warm wooden marimba body
    const woodOsc = this.ctx.createOscillator();
    const woodGain = this.ctx.createGain();
    woodOsc.type = 'triangle';
    woodOsc.frequency.setValueAtTime(freq, now);
    woodOsc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.09);

    const woodPeak = 0.22 + 0.14 * speedNorm;
    woodGain.gain.setValueAtTime(0.001, now);
    woodGain.gain.linearRampToValueAtTime(woodPeak, now + 0.004);
    woodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    woodOsc.connect(woodGain);
    woodGain.connect(this.masterGain);
    woodOsc.start(now);
    woodOsc.stop(now + 0.12);

    // 2. Crisp metallic chrome peg transient
    const metalOsc = this.ctx.createOscillator();
    const metalGain = this.ctx.createGain();
    metalOsc.type = 'sine';
    const metalFreq = 1900 + speedNorm * 1200;
    metalOsc.frequency.setValueAtTime(metalFreq, now);
    metalOsc.frequency.exponentialRampToValueAtTime(metalFreq * 0.65, now + 0.028);

    metalGain.gain.setValueAtTime(0.001, now);
    metalGain.gain.linearRampToValueAtTime(0.11 + 0.06 * speedNorm, now + 0.002);
    metalGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    metalOsc.connect(metalGain);
    metalGain.connect(this.masterGain);
    metalOsc.start(now);
    metalOsc.stop(now + 0.036);
  }

  /**
   * Plays a subtle tactile studio button click.
   */
  public playButtonClick(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.04);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Plays a celebratory broadcast chime & warm brass-like chord arpeggio on win.
   */
  public playWinnerFanfare(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51]; // C5 major 9 arpeggio

    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const start = now + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const harm = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq * 2, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.2, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.95);

      const harmGain = this.ctx.createGain();
      harmGain.gain.value = 0.25;

      osc.connect(gain);
      harm.connect(harmGain);
      harmGain.connect(gain);
      gain.connect(this.masterGain);

      osc.start(start);
      harm.start(start);
      osc.stop(start + 1.0);
      harm.stop(start + 1.0);
    });
  }

  /** Releases the AudioContext and any music bed (component unmount). */
  public dispose(): void {
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl.src = '';
      this.musicEl = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
