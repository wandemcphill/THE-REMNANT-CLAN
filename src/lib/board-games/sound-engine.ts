/**
 * Procedural Web Audio API Tabletop Sound Synthesizer.
 * Layered physical-modeling synthesis for Scrabble tile clacks, premium glints,
 * Checkers wooden slides, multi-jump captures, regal king promotions, and turn chimes.
 */

export type SoundCueType =
  | "tile_place"
  | "tile_recall"
  | "word_confirm"
  | "piece_slide"
  | "capture"
  | "king_crown"
  | "turn_notify"
  | "reaction_pop"
  | "error"
  | "victory";

export interface SoundEngineSettings {
  muted: boolean;
  volume: number; // 0..1
  turnAlertsEnabled: boolean;
}

export interface ToneLayerSpec {
  wave: OscillatorType;
  startFreq: number;
  endFreq: number;
  delay: number;
  duration: number;
  peakGain: number;
  lowpassHz?: number;
}

export interface NoiseLayerSpec {
  filterType: BiquadFilterType;
  frequency: number;
  endFrequency?: number;
  q: number;
  delay: number;
  duration: number;
  peakGain: number;
}

export interface SoundCuePlan {
  cue: SoundCueType;
  tones: ToneLayerSpec[];
  noises: NoiseLayerSpec[];
}

export interface SoundCueOptions {
  isPremium?: boolean;
  isBingo?: boolean;
  captureCount?: number;
  urgency?: "normal" | "low_clock";
}

const AUDIO_STORAGE_KEY = "trc_board_audio_prefs_v1";

const DEFAULT_SETTINGS: SoundEngineSettings = {
  muted: false,
  volume: 0.78,
  turnAlertsEnabled: true,
};

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS.volume;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function buildSoundCuePlan(cue: SoundCueType, options: SoundCueOptions = {}): SoundCuePlan {
  switch (cue) {
    case "tile_place": {
      const tones: ToneLayerSpec[] = [
        { wave: "triangle", startFreq: 350, endFreq: 132, delay: 0, duration: 0.055, peakGain: 0.24 },
        { wave: "sine", startFreq: 760, endFreq: 420, delay: 0.002, duration: 0.035, peakGain: 0.09 },
      ];
      const noises: NoiseLayerSpec[] = [
        {
          filterType: "bandpass",
          frequency: 2150,
          endFrequency: 1400,
          q: 2.2,
          delay: 0,
          duration: 0.022,
          peakGain: 0.28,
        },
      ];
      if (options.isPremium) {
        tones.push({ wave: "sine", startFreq: 1174.66, endFreq: 1174.66, delay: 0.018, duration: 0.14, peakGain: 0.08 });
      }
      return { cue, tones, noises };
    }

    case "tile_recall":
      return {
        cue,
        tones: [{ wave: "triangle", startFreq: 260, endFreq: 420, delay: 0, duration: 0.045, peakGain: 0.12 }],
        noises: [{ filterType: "highpass", frequency: 2400, q: 1.2, delay: 0, duration: 0.016, peakGain: 0.08 }],
      };

    case "word_confirm": {
      const notes = options.isBingo ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : [523.25, 659.25, 783.99];
      const tones: ToneLayerSpec[] = [];
      notes.forEach((freq, idx) => {
        const delay = idx * 0.055;
        tones.push({ wave: "triangle", startFreq: freq, endFreq: freq, delay, duration: options.isBingo ? 0.28 : 0.2, peakGain: 0.14 });
        tones.push({ wave: "sine", startFreq: freq * 2, endFreq: freq * 2, delay, duration: 0.13, peakGain: 0.045 });
      });
      return { cue, tones, noises: [] };
    }

    case "piece_slide":
      return {
        cue,
        tones: [
          { wave: "sine", startFreq: 235, endFreq: 98, delay: 0.032, duration: 0.075, peakGain: 0.22 },
          { wave: "triangle", startFreq: 490, endFreq: 250, delay: 0.034, duration: 0.04, peakGain: 0.07 },
        ],
        noises: [
          { filterType: "bandpass", frequency: 980, endFrequency: 460, q: 1.6, delay: 0, duration: 0.068, peakGain: 0.14 },
          { filterType: "bandpass", frequency: 1650, q: 2.0, delay: 0.035, duration: 0.02, peakGain: 0.16 },
        ],
      };

    case "capture": {
      const count = Math.max(1, Math.min(4, Math.floor(options.captureCount ?? 1)));
      const tones: ToneLayerSpec[] = [];
      const noises: NoiseLayerSpec[] = [];
      for (let i = 0; i < count; i++) {
        const offset = i * 0.105;
        const pitchLift = 1 + i * 0.11;
        tones.push({
          wave: "sawtooth",
          startFreq: 215 * pitchLift,
          endFreq: 68,
          delay: offset,
          duration: 0.115,
          peakGain: 0.19,
          lowpassHz: 780,
        });
        tones.push({
          wave: "triangle",
          startFreq: 440 * pitchLift,
          endFreq: 245 * pitchLift,
          delay: offset + 0.042,
          duration: 0.055,
          peakGain: 0.12,
        });
        noises.push({
          filterType: "bandpass",
          frequency: 1450 * pitchLift,
          endFrequency: 720,
          q: 1.9,
          delay: offset,
          duration: 0.032,
          peakGain: 0.3,
        });
      }
      return { cue, tones, noises };
    }

    case "king_crown": {
      const chord = [440, 554.37, 659.25, 880];
      const tones: ToneLayerSpec[] = [];
      chord.forEach((freq, i) => {
        const delay = i * 0.068;
        const isFinal = i === chord.length - 1;
        tones.push({ wave: "triangle", startFreq: freq, endFreq: freq, delay, duration: isFinal ? 0.44 : 0.24, peakGain: isFinal ? 0.17 : 0.13 });
        tones.push({ wave: "sine", startFreq: freq * 2, endFreq: freq * 2, delay: delay + 0.006, duration: isFinal ? 0.34 : 0.16, peakGain: isFinal ? 0.075 : 0.05 });
      });
      tones.push({ wave: "sine", startFreq: 1318.51, endFreq: 1318.51, delay: 0.22, duration: 0.36, peakGain: 0.055 });
      return {
        cue,
        tones,
        noises: [{ filterType: "bandpass", frequency: 2600, q: 2.5, delay: 0, duration: 0.018, peakGain: 0.12 }],
      };
    }

    case "turn_notify": {
      if (options.urgency === "low_clock") {
        return {
          cue,
          tones: [{ wave: "triangle", startFreq: 880, endFreq: 740, delay: 0, duration: 0.06, peakGain: 0.11 }],
          noises: [{ filterType: "bandpass", frequency: 2800, q: 3.0, delay: 0, duration: 0.015, peakGain: 0.1 }],
        };
      }
      return {
        cue,
        tones: [
          { wave: "sine", startFreq: 659.25, endFreq: 659.25, delay: 0, duration: 0.18, peakGain: 0.13 },
          { wave: "triangle", startFreq: 1318.51, endFreq: 1318.51, delay: 0, duration: 0.09, peakGain: 0.035 },
          { wave: "sine", startFreq: 987.77, endFreq: 987.77, delay: 0.09, duration: 0.26, peakGain: 0.15 },
          { wave: "triangle", startFreq: 1975.53, endFreq: 1975.53, delay: 0.09, duration: 0.12, peakGain: 0.035 },
        ],
        noises: [],
      };
    }

    case "reaction_pop":
      return {
        cue,
        tones: [
          { wave: "sine", startFreq: 520, endFreq: 860, delay: 0, duration: 0.068, peakGain: 0.095 },
          { wave: "triangle", startFreq: 1040, endFreq: 1320, delay: 0.015, duration: 0.05, peakGain: 0.035 },
        ],
        noises: [],
      };

    case "error":
      return {
        cue,
        tones: [
          { wave: "triangle", startFreq: 185, endFreq: 125, delay: 0, duration: 0.12, peakGain: 0.14, lowpassHz: 420 },
          { wave: "sine", startFreq: 140, endFreq: 108, delay: 0.06, duration: 0.11, peakGain: 0.11 },
        ],
        noises: [],
      };

    case "victory": {
      const arpeggio = [523.25, 659.25, 783.99, 1046.5];
      const tones: ToneLayerSpec[] = [];
      arpeggio.forEach((freq, i) => {
        const delay = i * 0.085;
        tones.push({ wave: "triangle", startFreq: freq, endFreq: freq, delay, duration: i === arpeggio.length - 1 ? 0.5 : 0.3, peakGain: 0.15 });
        tones.push({ wave: "sine", startFreq: freq * 2, endFreq: freq * 2, delay: delay + 0.01, duration: 0.28, peakGain: 0.05 });
      });
      return { cue, tones, noises: [] };
    }
  }
}

class TabletopSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private settings: SoundEngineSettings = this.loadSettings();
  private listeners = new Set<(settings: SoundEngineSettings) => void>();
  private lastPlayed: { cue: SoundCueType; timestamp: number } | null = null;

  private loadSettings(): SoundEngineSettings {
    if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
    try {
      const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<SoundEngineSettings>;
      return {
        muted: Boolean(parsed.muted),
        volume: clampVolume(typeof parsed.volume === "number" ? parsed.volume : DEFAULT_SETTINGS.volume),
        turnAlertsEnabled:
          typeof parsed.turnAlertsEnabled === "boolean" ? parsed.turnAlertsEnabled : DEFAULT_SETTINGS.turnAlertsEnabled,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  private persistAndNotify(): void {
    if (this.masterGain && this.ctx) {
      const target = this.settings.muted ? 0 : this.settings.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        // Ignore storage quota errors
      }
    }
    const snapshot = this.getSettings();
    this.listeners.forEach((cb) => cb(snapshot));
  }

  getSettings(): SoundEngineSettings {
    return { ...this.settings };
  }

  subscribe(listener: (settings: SoundEngineSettings) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getLastPlayedCue(): { cue: SoundCueType; timestamp: number } | null {
    return this.lastPlayed;
  }

  isMuted(): boolean {
    return this.settings.muted;
  }

  setMuted(muted: boolean): void {
    this.settings.muted = muted;
    this.persistAndNotify();
  }

  toggleMute(): boolean {
    this.settings.muted = !this.settings.muted;
    this.persistAndNotify();
    return this.settings.muted;
  }

  setVolume(volume: number): void {
    this.settings.volume = clampVolume(volume);
    if (this.settings.volume > 0 && this.settings.muted) {
      this.settings.muted = false;
    }
    this.persistAndNotify();
  }

  setTurnAlertsEnabled(enabled: boolean): void {
    this.settings.turnAlertsEnabled = enabled;
    this.persistAndNotify();
  }

  private ensureGraph(): { ctx: AudioContext; output: AudioNode } | null {
    if (this.settings.muted || this.settings.volume <= 0 || typeof window === "undefined") {
      return null;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.settings.volume, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }

    return { ctx: this.ctx, output: this.compressor! };
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private renderPlan(plan: SoundCuePlan, pitchJitter = 0): void {
    this.lastPlayed = { cue: plan.cue, timestamp: Date.now() };
    const graph = this.ensureGraph();
    if (!graph) return;

    const { ctx, output } = graph;
    const now = ctx.currentTime;
    const jitter = pitchJitter > 0 ? 1 + (Math.random() * 2 - 1) * pitchJitter : 1;

    for (const tone of plan.tones) {
      const start = now + tone.delay;
      const stop = start + tone.duration + 0.015;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = tone.wave;
      const f0 = Math.max(20, tone.startFreq * jitter);
      const f1 = Math.max(20, tone.endFreq * jitter);
      osc.frequency.setValueAtTime(f0, start);
      if (Math.abs(f1 - f0) > 0.5) {
        osc.frequency.exponentialRampToValueAtTime(f1, start + tone.duration);
      }

      const attack = Math.min(0.012, tone.duration * 0.2);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(tone.peakGain, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.duration);

      if (tone.lowpassHz) {
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(tone.lowpassHz, start);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }

      gain.connect(output);
      osc.start(start);
      osc.stop(stop);
    }

    if (plan.noises.length > 0) {
      const noiseBuf = this.getNoiseBuffer(ctx);
      for (const noise of plan.noises) {
        const start = now + noise.delay;
        const stop = start + noise.duration + 0.01;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;

        const filter = ctx.createBiquadFilter();
        filter.type = noise.filterType;
        const nf0 = Math.max(60, noise.frequency * jitter);
        filter.frequency.setValueAtTime(nf0, start);
        if (noise.endFrequency) {
          filter.frequency.exponentialRampToValueAtTime(
            Math.max(60, noise.endFrequency * jitter),
            start + noise.duration,
          );
        }
        filter.Q.setValueAtTime(noise.q, start);

        const gain = ctx.createGain();
        const attack = Math.min(0.004, noise.duration * 0.2);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(noise.peakGain, start + attack);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + noise.duration);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(output);

        src.start(start);
        src.stop(stop);
      }
    }
  }

  playTilePlace(options?: { isPremium?: boolean }): void {
    this.renderPlan(buildSoundCuePlan("tile_place", options), 0.045);
  }

  playTileRecall(): void {
    this.renderPlan(buildSoundCuePlan("tile_recall"), 0.04);
  }

  playWordConfirm(isBingo = false): void {
    this.renderPlan(buildSoundCuePlan("word_confirm", { isBingo }), 0.01);
  }

  playPieceSlide(): void {
    this.renderPlan(buildSoundCuePlan("piece_slide"), 0.04);
  }

  playCapture(captureCount = 1): void {
    this.renderPlan(buildSoundCuePlan("capture", { captureCount }), 0.035);
  }

  playKingCrown(): void {
    this.renderPlan(buildSoundCuePlan("king_crown"), 0.008);
  }

  playTurnNotify(urgency: "normal" | "low_clock" = "normal"): void {
    if (!this.settings.turnAlertsEnabled) return;
    this.renderPlan(buildSoundCuePlan("turn_notify", { urgency }), 0);
  }

  playReactionPop(): void {
    this.renderPlan(buildSoundCuePlan("reaction_pop"), 0.06);
  }

  playError(): void {
    this.renderPlan(buildSoundCuePlan("error"), 0.02);
  }

  playVictory(): void {
    this.renderPlan(buildSoundCuePlan("victory"), 0);
  }
}

export const soundEngine = new TabletopSoundEngine();
