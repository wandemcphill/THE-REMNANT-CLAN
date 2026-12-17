// ============================================================================
// EKO PRIME ARENA — BROADCAST AUDIO ENGINE
// ============================================================================
// Plays looping studio music (assets/audio/studio_theme.mp3) after first user
// gesture and synthesizes low-latency television game-show SFX via WebAudio:
// - Punchy, dramatic studio buzzer press (`playBuzzerSurge`)
// - Bright, rewarding correct-answer chime/fanfare (`playCorrectReveal`)
// - Energetic electric lightning-surge streak (`playLightningStreak`)
// All sound effects respect the global `muted` toggle and clean up nodes.
// ============================================================================

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private bgmEl: HTMLAudioElement | null = null;
  private activeSources = new Set<AudioScheduledSourceNode>();
  private activeTimers = new Set<number>();
  private muted = false;
  private unlocked = false;
  private disposed = false;
  /** Opt-in studio theme loop (off by default in TRC). */
  public enableBgm = false;

  public unlock(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.45;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createDeterministicNoiseBuffer(this.ctx, 0.5);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    // TRC: studio theme loop is opt-in (a live arena must not autoplay music over the host stream).
    if (this.enableBgm && !this.bgmEl) {
      this.bgmEl = new Audio('/quiz-show/studio_theme.mp3');
      this.bgmEl.loop = true;
      this.bgmEl.volume = this.muted ? 0 : 0.24;
    }
    if (!this.unlocked) {
      this.unlocked = true;
      if (!this.muted && this.bgmEl) {
        void this.bgmEl.play().catch(() => {
          // Will retry on next user gesture if blocked
        });
      }
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
    if (this.bgmEl) {
      this.bgmEl.volume = muted ? 0 : 0.24;
      if (muted) {
        this.bgmEl.pause();
      } else if (this.unlocked) {
        void this.bgmEl.play().catch(() => {});
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureReady(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted || this.disposed) return null;
    if (!this.ctx || !this.masterGain) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return { ctx: this.ctx, out: this.masterGain };
  }

  /**
   * Builds a deterministic white-noise buffer using a fixed LCG PRNG
   * (zero Math.random() calls) for electric crackle & buzzer transients.
   */
  private createDeterministicNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x51a7c3d9;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private trackSource(source: AudioScheduledSourceNode, nodesToDisconnect: AudioNode[]): void {
    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      source.onended = null;
      for (const node of nodesToDisconnect) {
        try {
          node.disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }
    };
  }

  /**
   * 1. Punchy, dramatic studio buzzer press.
   * Layers a physical sub-thump transient, dual detuned studio horn oscillators,
   * and a short high-voltage contact snap.
   */
  public playBuzzerSurge(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    // Layer A: Physical podium button thump (sub-bass punch)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(150, now);
    subOsc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.5, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    subOsc.connect(subGain);
    subGain.connect(out);
    this.trackSource(subOsc, [subOsc, subGain]);
    subOsc.start(now);
    subOsc.stop(now + 0.15);

    // Layer B: Dramatic dual-oscillator studio buzzer surge
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc3 = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc3.type = 'triangle';

    // Crisp upward lock-in snap then commanding broadcast tone
    osc1.frequency.setValueAtTime(215, now);
    osc1.frequency.exponentialRampToValueAtTime(660, now + 0.055);
    osc1.frequency.exponentialRampToValueAtTime(440, now + 0.36);

    osc2.frequency.setValueAtTime(222, now);
    osc2.frequency.exponentialRampToValueAtTime(666, now + 0.055);
    osc2.frequency.exponentialRampToValueAtTime(444, now + 0.36);

    osc3.frequency.setValueAtTime(440, now);
    osc3.frequency.exponentialRampToValueAtTime(880, now + 0.06);
    osc3.frequency.exponentialRampToValueAtTime(659.25, now + 0.36);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.frequency.exponentialRampToValueAtTime(920, now + 0.36);
    filter.Q.value = 1.4;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.012);
    gain.gain.setValueAtTime(0.3, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    this.trackSource(osc1, [osc1, osc2, osc3, filter, gain]);
    osc1.start(now);
    osc2.start(now);
    osc3.start(now);
    osc1.stop(now + 0.44);
    osc2.stop(now + 0.44);
    osc3.stop(now + 0.44);

    // Layer C: Short high-voltage contact snap
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2200, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.24, now + 0.005);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(out);
      this.trackSource(noise, [noise, hp, nGain]);
      noise.start(now);
      noise.stop(now + 0.085);
    }
  }

  /**
   * 2. Bright, rewarding correct-answer chime/fanfare.
   * Combines a shimmering ascending bell arpeggio with a warm studio chord bed.
   */
  public playCorrectReveal(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    // Sparkling ascending major-9th broadcast bell chime
    const chimeNotes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
    chimeNotes.forEach((freq, i) => {
      const t = now + i * 0.05;
      const body = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();

      body.type = 'triangle';
      overtone.type = 'sine';
      body.frequency.setValueAtTime(freq, t);
      overtone.frequency.setValueAtTime(freq * 2, t);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.value = 0.28;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);

      body.connect(gain);
      overtone.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(out);

      this.trackSource(body, [body, overtone, overtoneGain, gain]);
      body.start(t);
      overtone.start(t);
      body.stop(t + 0.75);
      overtone.stop(t + 0.75);
    });

    // Warm studio victory chord pad (C4 + G4 + E5)
    const chord = [261.63, 392.0, 659.25];
    chord.forEach((freq) => {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + 0.04);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, now + 0.04);

      gain.gain.setValueAtTime(0.001, now + 0.04);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(out);

      this.trackSource(osc, [osc, lp, gain]);
      osc.start(now + 0.04);
      osc.stop(now + 0.95);
    });
  }

  /**
   * 3. Energetic electric lightning-surge streak sound.
   * Combines an FM-modulated upward plasma arc sweep, filtered static crackle,
   * and a bright high-voltage multiplier lock-in ping scaled to `streakLevel`.
   */
  public playLightningStreak(streakLevel = 2): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;
    const clampedLevel = Math.max(1, Math.min(5, streakLevel));
    const pitchBoost = 1 + (clampedLevel - 1) * 0.11;

    // Layer A: FM-modulated electric plasma rise
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const bp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(240 * pitchBoost, now);
    carrier.frequency.exponentialRampToValueAtTime(1280 * pitchBoost, now + 0.24);
    carrier.frequency.exponentialRampToValueAtTime(920 * pitchBoost, now + 0.42);

    mod.type = 'square';
    mod.frequency.setValueAtTime(42, now);
    mod.frequency.linearRampToValueAtTime(68, now + 0.28);
    modGain.gain.setValueAtTime(85, now);
    modGain.gain.exponentialRampToValueAtTime(18, now + 0.4);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900 * pitchBoost, now);
    bp.frequency.exponentialRampToValueAtTime(2800 * pitchBoost, now + 0.26);
    bp.Q.value = 1.9;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(bp);
    bp.connect(gain);
    gain.connect(out);

    this.trackSource(carrier, [carrier, mod, modGain, bp, gain]);
    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.47);
    mod.stop(now + 0.47);

    // Layer B: Sweeping electric static crackle
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const crackleFilter = ctx.createBiquadFilter();
      crackleFilter.type = 'bandpass';
      crackleFilter.frequency.setValueAtTime(1800, now);
      crackleFilter.frequency.exponentialRampToValueAtTime(5200, now + 0.22);
      crackleFilter.Q.value = 2.4;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.22, now + 0.04);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      noise.connect(crackleFilter);
      crackleFilter.connect(nGain);
      nGain.connect(out);

      this.trackSource(noise, [noise, crackleFilter, nGain]);
      noise.start(now);
      noise.stop(now + 0.32);
    }

    // Layer C: High-voltage streak confirmation ping at the crest
    const pingStart = now + 0.2;
    const pingOsc = ctx.createOscillator();
    const pingGain = ctx.createGain();
    pingOsc.type = 'sine';
    pingOsc.frequency.setValueAtTime(880 * pitchBoost, pingStart);
    pingOsc.frequency.exponentialRampToValueAtTime(1318.5 * pitchBoost, pingStart + 0.09);

    pingGain.gain.setValueAtTime(0.001, pingStart);
    pingGain.gain.linearRampToValueAtTime(0.2, pingStart + 0.015);
    pingGain.gain.exponentialRampToValueAtTime(0.001, pingStart + 0.32);

    pingOsc.connect(pingGain);
    pingGain.connect(out);
    this.trackSource(pingOsc, [pingOsc, pingGain]);
    pingOsc.start(pingStart);
    pingOsc.stop(pingStart + 0.34);
  }

  public scheduleDeferred(delayMs: number, fn: () => void): void {
    if (this.disposed) return;
    const id = window.setTimeout(() => {
      this.activeTimers.delete(id);
      if (!this.disposed && !this.muted) fn();
    }, delayMs);
    this.activeTimers.add(id);
  }

  public playLockIn(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const freqs = [523.25, 659.25, 1046.5];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      gain.gain.setValueAtTime(0.001, now + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.18, now + idx * 0.045 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.24);
      osc.connect(gain);
      gain.connect(out);
      this.trackSource(osc, [osc, gain]);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.26);
    });
  }

  public playIncorrectReveal(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.linearRampToValueAtTime(118, now + 0.34);
    osc2.frequency.setValueAtTime(164, now);
    osc2.frequency.linearRampToValueAtTime(110, now + 0.34);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(out);

    this.trackSource(osc, [osc, osc2, filter, gain]);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.45);
    osc2.stop(now + 0.45);
  }

  public playTick(urgent: boolean): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = urgent ? 'square' : 'sine';
    osc.frequency.setValueAtTime(urgent ? 980 : 640, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(urgent ? 0.14 : 0.08, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(out);
    this.trackSource(osc, [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playGiftFanfare(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.15, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain);
      gain.connect(out);
      this.trackSource(osc, [osc, gain]);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  public playReactionPop(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(out);
    this.trackSource(osc, [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playUiClick(): void {
    const audio = this.ensureReady();
    if (!audio) return;
    const { ctx, out } = audio;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(out);
    this.trackSource(osc, [osc, gain]);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public dispose(): void {
    this.disposed = true;
    for (const timerId of this.activeTimers) {
      window.clearTimeout(timerId);
    }
    this.activeTimers.clear();

    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped sources
      }
    }
    this.activeSources.clear();

    if (this.bgmEl) {
      this.bgmEl.pause();
      this.bgmEl.src = '';
      this.bgmEl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}
