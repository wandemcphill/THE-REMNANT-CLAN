/**
 * Procedural Web Audio boxing SFX synthesizer (no external copyrighted MP3 dependencies).
 * Safely unlocks on first user gesture and releases smoothly on unmount.
 */
export class BoxingSoundEngine {
  private ctx: AudioContext | null = null;
  muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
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
    return this.ctx;
  }

  playBell(strikes = 1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    for (let s = 0; s < strikes; s++) {
      const start = ctx.currentTime + s * 0.24;
      for (const freq of [880, 1318, 2240]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.14 / (freq / 880), start);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 1.35);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 1.4);
      }
    }
  }

  playWhoosh(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * 0.14);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(900, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.14);
    const gain = ctx.createGain();
    gain.gain.value = 0.15;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start();
  }

  playImpact(kind: "blocked" | "light" | "heavy" | "knockdown"): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "blocked" ? "sine" : "triangle";
    const startFreq = kind === "blocked" ? 130 : kind === "light" ? 185 : 220;
    const vol = kind === "blocked" ? 0.16 : kind === "light" ? 0.24 : 0.38;
    const dur = kind === "knockdown" ? 0.42 : 0.18;

    osc.frequency.setValueAtTime(startFreq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
