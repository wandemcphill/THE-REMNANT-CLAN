/**
 * Procedural Web Audio boxing soundscape & SFX synthesizer (100% original, zero external MP3 dependencies).
 * Includes continuous reactive crowd ambience bed, crowd cheers/gasps/roars, layered punch impacts,
 * glove whooshes, canvas footwork scuffs, referee bell & count cues, and victory atmosphere.
 * Polyphony-guarded and gracefully silent when audio hardware is unavailable.
 */
export class BoxingSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crowdSource: AudioBufferSourceNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private lastFootstepMs = 0;
  private lastCrowdBurstMs = 0;
  private lastWhooshMs = 0;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      if (!this.ctx) {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtor) return null;
        this.ctx = new AudioCtor();
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (this.ctx.state === "closed") return null;
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.0);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink-tinted noise for organic crowd & leather resonance
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 0.85));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** Starts/modulates the continuous indoor arena crowd ambience bed smoothly. */
  setCrowdExcitement(excitement: number): void {
    if (this.muted) {
      if (this.crowdGain && this.ctx) {
        this.crowdGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
      }
      return;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;

    try {
      if (!this.crowdSource) {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = 460;
        filter.Q.value = 0.7;

        const gain = ctx.createGain();
        gain.gain.value = 0.022;

        src.connect(filter).connect(gain).connect(ctx.destination);
        src.start();
        this.crowdSource = src;
        this.crowdGain = gain;
        this.crowdFilter = filter;
      }

      const clamped = Math.max(0, Math.min(1, excitement));
      if (this.crowdGain && this.crowdFilter) {
        this.crowdGain.gain.setTargetAtTime(0.02 + clamped * 0.055, ctx.currentTime, 0.25);
        this.crowdFilter.frequency.setTargetAtTime(420 + clamped * 520, ctx.currentTime, 0.25);
      }
    } catch {
      // Ignore audio hardware limitations
    }
  }

  unlock(): void {
    this.ensureContext();
  }

  playBell(strikes = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      for (let s = 0; s < strikes; s++) {
        const start = ctx.currentTime + s * 0.23;
        for (const [freq, amp] of [
          [860, 0.14],
          [1340, 0.09],
          [2290, 0.05],
          [3410, 0.025],
        ] as const) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(amp, start);
          gain.gain.exponentialRampToValueAtTime(0.0006, start + 1.45);
          osc.connect(gain).connect(ctx.destination);
          osc.start(start);
          osc.stop(start + 1.5);
        }
      }
    } catch {
      // Ignore audio device errors
    }
  }

  /** Urgent one- or two-tone cue for the final seconds of a round. */
  playCountdownTick(secondsRemaining: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const urgent = secondsRemaining <= 10;
      const tones = secondsRemaining <= 5 ? 2 : 1;
      for (let index = 0; index < tones; index++) {
        const start = now + index * 0.14;
        const frequency = urgent
          ? 700 + Math.max(0, 10 - secondsRemaining) * 34
          : 480 + Math.max(0, 20 - secondsRemaining) * 10;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(frequency, start);
        osc.frequency.exponentialRampToValueAtTime(frequency * 0.82, start + 0.12);
        gain.gain.setValueAtTime(urgent ? 0.16 : 0.1, start);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.17);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.18);
      }
    } catch {
      // Ignore audio device errors.
    }
  }

  playRefCount(countNumber: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      const baseFreq = 420 + Math.min(10, countNumber) * 28;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.82, now + 0.18);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } catch {
      // Ignore
    }
  }

  playWhoosh(heavy = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastWhooshMs < 95) return;
    this.lastWhooshMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = heavy ? 1.8 : 2.4;
      filter.frequency.setValueAtTime(heavy ? 720 : 1050, now);
      filter.frequency.exponentialRampToValueAtTime(heavy ? 240 : 380, now + (heavy ? 0.18 : 0.12));

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(heavy ? 0.16 : 0.11, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.19 : 0.13));

      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now, Math.random() * 0.8, heavy ? 0.22 : 0.15);
    } catch {
      // Ignore
    }
  }

  playFootstep(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastFootstepMs < 190) return;
    this.lastFootstepMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 1450 + Math.random() * 400;
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now, Math.random(), 0.08);
    } catch {
      // Ignore
    }
  }

  playImpact(kind: "blocked" | "light" | "heavy" | "body" | "knockdown"): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      // Layer 1: Low-end punch thud oscillator
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === "blocked" || kind === "body" ? "sine" : "triangle";
      const startFreq =
        kind === "blocked"
          ? 125
          : kind === "body"
            ? 145
            : kind === "light"
              ? 195
              : kind === "heavy"
                ? 235
                : 260;
      const endFreq = kind === "body" || kind === "knockdown" ? 34 : 46;
      const vol =
        kind === "blocked"
          ? 0.18
          : kind === "light"
            ? 0.22
            : kind === "body"
              ? 0.34
              : kind === "heavy"
                ? 0.36
                : 0.44;
      const dur = kind === "knockdown" ? 0.46 : kind === "body" ? 0.26 : 0.19;

      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);

      // Layer 2: Crisp leather-snap noise transient on head/heavy/knockdown hits
      const snap = ctx.createBufferSource();
      snap.buffer = this.getNoiseBuffer(ctx);
      const snapFilter = ctx.createBiquadFilter();
      snapFilter.type = kind === "blocked" || kind === "body" ? "lowpass" : "bandpass";
      snapFilter.frequency.value = kind === "blocked" ? 420 : kind === "body" ? 560 : 1650;
      const snapGain = ctx.createGain();
      snapGain.gain.setValueAtTime(
        kind === "knockdown" ? 0.32 : kind === "heavy" ? 0.24 : kind === "light" ? 0.14 : 0.12,
        now,
      );
      snapGain.gain.exponentialRampToValueAtTime(0.001, now + (kind === "knockdown" ? 0.22 : 0.095));
      snap.connect(snapFilter).connect(snapGain).connect(ctx.destination);
      snap.start(now, Math.random() * 0.5, 0.24);
    } catch {
      // Ignore
    }
  }

  playCrowdReaction(kind: "ooh" | "cheer" | "knockdown" | "victory"): void {
    const nowMs = performance.now();
    if (kind === "ooh" && nowMs - this.lastCrowdBurstMs < 650) return;
    if (kind === "cheer" && nowMs - this.lastCrowdBurstMs < 900) return;
    this.lastCrowdBurstMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const dur = kind === "victory" ? 2.4 : kind === "knockdown" ? 1.85 : kind === "cheer" ? 1.25 : 0.65;

      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = kind === "ooh" ? 2.2 : 0.9;
      filter.frequency.setValueAtTime(kind === "ooh" ? 680 : 540, now);
      filter.frequency.exponentialRampToValueAtTime(
        kind === "victory" || kind === "knockdown" ? 1320 : kind === "cheer" ? 1020 : 420,
        now + dur * 0.45,
      );

      const gain = ctx.createGain();
      const peak = kind === "victory" ? 0.18 : kind === "knockdown" ? 0.16 : kind === "cheer" ? 0.12 : 0.095;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.28, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now);
      src.stop(now + dur + 0.04);
    } catch {
      // Ignore
    }
  }

  dispose(): void {
    try {
      this.crowdSource?.stop();
    } catch {
      // Ignore
    }
    this.crowdSource = null;
    this.crowdGain = null;
    this.crowdFilter = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
