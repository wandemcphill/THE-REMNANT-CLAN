import type { AudioMixSettings } from '../types';

export const DEFAULT_AUDIO_MIX: AudioMixSettings = {
  sfxVolume: 0.85,
  hostSpeechVolume: 0.9,
  crowdVolume: 0.75,
};

export function clampAudioVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 100) / 100;
}

export function sanitizeAudioMix(
  input?: Partial<AudioMixSettings> | null
): AudioMixSettings {
  return {
    sfxVolume: clampAudioVolume(input?.sfxVolume, DEFAULT_AUDIO_MIX.sfxVolume),
    hostSpeechVolume: clampAudioVolume(
      input?.hostSpeechVolume,
      DEFAULT_AUDIO_MIX.hostSpeechVolume
    ),
    crowdVolume: clampAudioVolume(
      input?.crowdVolume,
      DEFAULT_AUDIO_MIX.crowdVolume
    ),
  };
}

type AudioBusChannel = 'sfx' | 'crowd';

/**
 * 100% Original Procedural Web Audio Studio Synthesizer for TRC Quiz Arena.
 * Zero external audio files, zero licensing ambiguity, unlocks cleanly on first
 * user gesture, honours global mute and independent channel volumes across
 * Sound Effects, Host Speech, and Ambient Crowd Cheers, and disposes cleanly on unmount.
 *
 * Includes: button clicks, correct/incorrect studio chimes, escalating clock ticks,
 * time-expired horn, rival answer-lock pips, round reveal fanfare, and layered studio applause.
 */
export class QuizSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceOscs: OscillatorNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private voiceEnabled = false;
  private audioMix: AudioMixSettings;
  private disposed = false;

  constructor(
    initialMuted = false,
    initialVoice = false,
    initialMix?: Partial<AudioMixSettings>
  ) {
    this.muted = initialMuted;
    this.voiceEnabled = initialVoice;
    this.audioMix = sanitizeAudioMix(initialMix);
  }

  public unlock(): void {
    if (this.disposed || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.48;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.audioMix.sfxVolume;
        this.sfxGain.connect(this.masterGain);

        this.crowdGain = this.ctx.createGain();
        this.crowdGain.gain.value = this.audioMix.crowdVolume;
        this.crowdGain.connect(this.masterGain);

        this.noiseBuffer = this.buildNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getBusNode(channel: AudioBusChannel): GainNode | null {
    if (channel === 'crowd') {
      return this.crowdGain ?? this.masterGain;
    }
    return this.sfxGain ?? this.masterGain;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.48,
        this.ctx.currentTime,
        0.03
      );
    }
    if (muted) {
      this.cancelSpeech();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled) {
      this.cancelSpeech();
    }
  }

  public isVoiceEnabled(): boolean {
    return this.voiceEnabled;
  }

  public getAudioMix(): AudioMixSettings {
    return { ...this.audioMix };
  }

  public setAudioMix(mix: Partial<AudioMixSettings>): AudioMixSettings {
    this.audioMix = sanitizeAudioMix({
      ...this.audioMix,
      ...mix,
    });
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.sfxGain) {
        this.sfxGain.gain.setTargetAtTime(this.audioMix.sfxVolume, now, 0.025);
      }
      if (this.crowdGain) {
        this.crowdGain.gain.setTargetAtTime(this.audioMix.crowdVolume, now, 0.025);
      }
    }
    if (this.audioMix.hostSpeechVolume <= 0) {
      this.cancelSpeech();
    }
    return this.getAudioMix();
  }

  public setSfxVolume(volume: number): AudioMixSettings {
    return this.setAudioMix({ sfxVolume: volume });
  }

  public setHostSpeechVolume(volume: number): AudioMixSettings {
    return this.setAudioMix({ hostSpeechVolume: volume });
  }

  public setCrowdVolume(volume: number): AudioMixSettings {
    return this.setAudioMix({ crowdVolume: volume });
  }

  public speakHostLine(text: string, options?: { force?: boolean }): void {
    const allowVoice = options?.force ? true : this.voiceEnabled;
    if (
      this.muted ||
      !allowVoice ||
      this.audioMix.hostSpeechVolume <= 0 ||
      this.disposed ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.03;
      utterance.pitch = 1.0;
      utterance.volume = clampAudioVolume(
        this.audioMix.hostSpeechVolume,
        DEFAULT_AUDIO_MIX.hostSpeechVolume
      );
      window.speechSynthesis.speak(utterance);
    } catch {
      // Optional local browser speech synthesis is never required for gameplay
    }
  }

  /** Instant studio preview for Game-Show Sound Effects channel */
  public previewSfx(): void {
    if (this.muted || this.disposed) return;
    this.unlock();
    this.playCorrect();
  }

  /** Instant studio preview for Host Speech channel */
  public previewHostSpeech(hostName?: string): void {
    if (this.muted || this.disposed) return;
    const greeting = hostName
      ? `${hostName} checking in live from the TRC Quiz Arena studio!`
      : 'Welcome live to the TRC Quiz Arena studio!';
    this.speakHostLine(greeting, { force: true });
  }

  /** Instant studio preview for Ambient Crowd Cheers channel */
  public previewCrowdCheer(): void {
    if (this.muted || this.disposed) return;
    this.unlock();
    this.playCrowdCheer('medium');
  }

  public cancelSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  public setAmbienceActive(active: boolean): void {
    if (this.disposed) return;
    if (!active) {
      this.stopAmbience();
      return;
    }
    const targetBus = this.getBusNode('crowd');
    if (!this.ctx || !targetBus || this.ambienceOscs.length > 0) return;

    try {
      const now = this.ctx.currentTime;
      const ambGain = this.ctx.createGain();
      ambGain.gain.setValueAtTime(0.0001, now);
      ambGain.gain.exponentialRampToValueAtTime(0.06, now + 0.8);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      ambGain.connect(filter);
      filter.connect(targetBus);

      // Subtle warm studio pad chord (D2 + A2 + F#3 soft hum)
      const freqs = [73.42, 110.0, 185.0];
      const oscs = freqs.map((f, i) => {
        const osc = this.ctx!.createOscillator();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;
        osc.connect(ambGain);
        osc.start(now);
        return osc;
      });

      this.ambienceGain = ambGain;
      this.ambienceOscs = oscs;
    } catch {
      // Ignore audio errors
    }
  }

  private stopAmbience(): void {
    if (!this.ctx || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    try {
      this.ambienceGain.gain.setTargetAtTime(0.0001, now, 0.08);
      const oldOscs = this.ambienceOscs;
      this.ambienceOscs = [];
      this.ambienceGain = null;
      window.setTimeout(() => {
        oldOscs.forEach((o) => {
          try {
            o.stop();
            o.disconnect();
          } catch {
            // Ignore
          }
        });
      }, 260);
    } catch {
      this.ambienceOscs = [];
      this.ambienceGain = null;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    volume = 0.25,
    delaySec = 0,
    slideToFreq?: number,
    lowpassHz?: number,
    channel: AudioBusChannel = 'sfx'
  ): void {
    if (this.muted || this.disposed) return;
    const channelVol =
      channel === 'crowd' ? this.audioMix.crowdVolume : this.audioMix.sfxVolume;
    if (channelVol <= 0) return;

    this.unlock();
    const targetBus = this.getBusNode(channel);
    if (!this.ctx || !targetBus) return;

    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(40, slideToFreq),
        now + durationSec
      );
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    if (lowpassHz) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, now);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(targetBus);

    osc.start(now);
    osc.stop(now + durationSec + 0.03);
  }

  private playNoiseBurst(params: {
    durationSec: number;
    delaySec: number;
    volume: number;
    filterType: BiquadFilterType;
    filterFreq: number;
    q?: number;
    pan?: number;
    channel?: AudioBusChannel;
  }): void {
    if (this.muted || this.disposed) return;
    const channel = params.channel ?? 'sfx';
    const channelVol =
      channel === 'crowd' ? this.audioMix.crowdVolume : this.audioMix.sfxVolume;
    if (channelVol <= 0) return;

    this.unlock();
    const targetBus = this.getBusNode(channel);
    if (!this.ctx || !targetBus || !this.noiseBuffer) return;

    const { durationSec, delaySec, volume, filterType, filterFreq, q = 1.1, pan = 0 } = params;
    const now = this.ctx.currentTime + delaySec;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
      gain.connect(panner);
      panner.connect(targetBus);
    } else {
      gain.connect(targetBus);
    }

    const offset = Math.random() * Math.max(0.05, this.noiseBuffer.duration - durationSec - 0.05);
    src.start(now, offset, durationSec + 0.02);
  }

  /** Crisp tactile UI button click */
  public playButtonClick(): void {
    this.playTone(980, 0.038, 'sine', 0.14, 0, 560);
    this.playNoiseBurst({
      durationSec: 0.022,
      delaySec: 0,
      volume: 0.09,
      filterType: 'bandpass',
      filterFreq: 2100,
      q: 1.8,
      channel: 'sfx',
    });
  }

  /** Subtle studio lock-in cue when a simulated rival submits an answer */
  public playRivalLock(): void {
    this.playTone(698.46, 0.045, 'triangle', 0.07, 0, 740);
  }

  public playEntrance(): void {
    // Rising broadcast brass-like fifth fanfare with warm audience welcome
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.36, 'triangle', 0.22, idx * 0.08);
      this.playTone(n * 0.5, 0.4, 'sine', 0.14, idx * 0.08);
    });
    this.playStudioApplause('light');
  }

  /** Immersive broadcast countdown tick (3 → 2 → 1 → GO fanfare) */
  public playCountdownTick(isGo: boolean, step?: number): void {
    if (isGo) {
      this.playTone(587.33, 0.28, 'triangle', 0.28, 0);
      this.playTone(739.99, 0.32, 'triangle', 0.24, 0.04);
      this.playTone(880.0, 0.44, 'sine', 0.3, 0.08);
      this.playTone(1174.66, 0.48, 'triangle', 0.22, 0.11);
      this.playTone(146.83, 0.32, 'sine', 0.22, 0, 110);
      this.playNoiseBurst({
        durationSec: 0.14,
        delaySec: 0,
        volume: 0.09,
        filterType: 'bandpass',
        filterFreq: 2400,
        q: 1.5,
        channel: 'sfx',
      });
    } else {
      const pitchByStep: Record<number, number> = {
        3: 392.0,
        2: 466.16,
        1: 554.37,
      };
      const baseFreq = (step !== undefined ? pitchByStep[step] : undefined) ?? 440.0;
      // Studio relay click + pitched broadcast tick + warm low sub-thump
      this.playTone(baseFreq, 0.16, 'triangle', 0.24, 0, baseFreq * 0.94);
      this.playTone(baseFreq * 2, 0.055, 'sine', 0.11, 0, baseFreq * 1.85);
      this.playTone(120, 0.11, 'sine', 0.17, 0, 62);
      this.playNoiseBurst({
        durationSec: 0.028,
        delaySec: 0,
        volume: 0.12,
        filterType: 'bandpass',
        filterFreq: 2600,
        q: 2.2,
        channel: 'sfx',
      });
    }
  }

  public playQuestionTransition(): void {
    this.playTone(330, 0.18, 'sine', 0.15, 0, 523.25);
    this.playTone(659.25, 0.22, 'triangle', 0.14, 0.09);
  }

  public playSelectLock(): void {
    this.playTone(520, 0.075, 'triangle', 0.2, 0, 680);
    this.playNoiseBurst({
      durationSec: 0.025,
      delaySec: 0,
      volume: 0.08,
      filterType: 'highpass',
      filterFreq: 1800,
      channel: 'sfx',
    });
  }

  /** Escalating clock tick during final 5 seconds of a response window */
  public playUrgencyTick(secondsLeft = 3): void {
    const pitchMap: Record<number, number> = {
      5: 660,
      4: 720,
      3: 790,
      2: 880,
      1: 1010,
    };
    const freq = pitchMap[secondsLeft] ?? 760;
    const vol = secondsLeft <= 2 ? 0.18 : 0.12;
    this.playTone(freq, 0.075, 'triangle', vol, 0, freq * 0.96);
    if (secondsLeft <= 2) {
      this.playTone(freq * 1.5, 0.045, 'sine', 0.08, 0.015);
    }
  }

  public playCorrect(): void {
    this.playTone(523.25, 0.18, 'triangle', 0.24, 0);
    this.playTone(659.25, 0.2, 'triangle', 0.24, 0.08);
    this.playTone(783.99, 0.34, 'sine', 0.28, 0.16);
  }

  public playStreakMilestone(): void {
    const arp = [523.25, 659.25, 783.99, 1046.5];
    arp.forEach((freq, i) => {
      this.playTone(freq, 0.28, 'triangle', 0.24, i * 0.065);
      this.playTone(freq * 1.5, 0.2, 'sine', 0.1, i * 0.065 + 0.02);
    });
    this.playCrowdCheer('light');
  }

  /** Clear game-show wrong-answer descending studio chord */
  public playIncorrect(): void {
    this.playTone(233.08, 0.28, 'sawtooth', 0.12, 0, 196.0, 720);
    this.playTone(174.61, 0.38, 'sawtooth', 0.13, 0.09, 138.59, 620);
    this.playTone(116.54, 0.4, 'triangle', 0.14, 0.09, 103.83);
  }

  /** Studio time-expired closing chime */
  public playTimeout(): void {
    this.playTone(165.0, 0.48, 'sawtooth', 0.15, 0, 152.0, 820);
    this.playTone(155.56, 0.48, 'sawtooth', 0.14, 0, 144.0, 780);
    this.playTone(110.0, 0.5, 'triangle', 0.16, 0.02, 98.0);
  }

  /**
   * Procedural studio crowd cheer combining rising vocal formant swells,
   * celebratory whistles, and layered stereo audience applause.
   * Routed strictly through the independent `crowdGain` bus.
   */
  public playCrowdCheer(intensity: 'light' | 'medium' | 'roaring' = 'medium'): void {
    if (this.muted || this.disposed || this.audioMix.crowdVolume <= 0) return;
    this.unlock();
    const targetBus = this.getBusNode('crowd');
    if (!this.ctx || !targetBus || !this.noiseBuffer) return;

    this.playStudioApplause(intensity);

    const preset = {
      light: { duration: 1.0, formantVol: 0.065, whoops: 2 },
      medium: { duration: 1.65, formantVol: 0.095, whoops: 4 },
      roaring: { duration: 2.6, formantVol: 0.13, whoops: 7 },
    }[intensity];

    const now = this.ctx.currentTime;
    // Two parallel bandpass vocal-formant noise beds simulating "Wooooh / Yeaah!" roar
    const formants = [
      { startHz: 420, endHz: 780, q: 1.9, pan: -0.35 },
      { startHz: 680, endHz: 1180, q: 2.2, pan: 0.35 },
    ];
    for (const f of formants) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f.startHz, now);
      bp.frequency.exponentialRampToValueAtTime(f.endHz, now + preset.duration * 0.42);
      bp.frequency.exponentialRampToValueAtTime(
        f.startHz * 1.15,
        now + preset.duration
      );
      bp.Q.setValueAtTime(f.q, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(
        preset.formantVol,
        now + preset.duration * 0.2
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + preset.duration);

      src.connect(bp);
      bp.connect(gain);

      if (typeof this.ctx.createStereoPanner === 'function') {
        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(f.pan, now);
        gain.connect(panner);
        panner.connect(targetBus);
      } else {
        gain.connect(targetBus);
      }

      src.start(now);
      src.stop(now + preset.duration + 0.08);
    }

    // Subtle rising crowd "whoop!" harmonics spread across the audience
    for (let i = 0; i < preset.whoops; i += 1) {
      const delay = 0.08 + Math.random() * (preset.duration * 0.45);
      const startFreq = 460 + Math.random() * 240;
      const peakFreq = startFreq * (1.35 + Math.random() * 0.28);
      this.playTone(
        startFreq,
        0.28 + Math.random() * 0.14,
        'sine',
        0.045,
        delay,
        peakFreq,
        undefined,
        'crowd'
      );
    }
  }

  /**
   * Procedural studio audience applause built from layered, bandpass-filtered
   * noise claps with organic swell and stereo spread.
   * Routed strictly through the independent `crowdGain` bus.
   */
  public playStudioApplause(intensity: 'light' | 'medium' | 'roaring' = 'medium'): void {
    if (this.muted || this.disposed || this.audioMix.crowdVolume <= 0) return;
    this.unlock();
    const targetBus = this.getBusNode('crowd');
    if (!this.ctx || !targetBus || !this.noiseBuffer) return;

    const config = {
      light: { duration: 1.05, claps: 18, peakVol: 0.085, bedVol: 0.055 },
      medium: { duration: 1.7, claps: 30, peakVol: 0.11, bedVol: 0.075 },
      roaring: { duration: 2.5, claps: 46, peakVol: 0.13, bedVol: 0.095 },
    }[intensity];

    // Warm diffused room bed so applause feels cohesive rather than sparse clicks
    const bedNow = this.ctx.currentTime;
    const bedSrc = this.ctx.createBufferSource();
    bedSrc.buffer = this.noiseBuffer;
    bedSrc.loop = true;

    const bedFilter = this.ctx.createBiquadFilter();
    bedFilter.type = 'bandpass';
    bedFilter.frequency.setValueAtTime(1450, bedNow);
    bedFilter.Q.setValueAtTime(0.65, bedNow);

    const bedGain = this.ctx.createGain();
    bedGain.gain.setValueAtTime(0.0001, bedNow);
    bedGain.gain.linearRampToValueAtTime(config.bedVol, bedNow + config.duration * 0.22);
    bedGain.gain.exponentialRampToValueAtTime(0.0001, bedNow + config.duration);

    bedSrc.connect(bedFilter);
    bedFilter.connect(bedGain);
    bedGain.connect(targetBus);
    bedSrc.start(bedNow);
    bedSrc.stop(bedNow + config.duration + 0.06);

    // Individual randomized clap transients across the stereo stage
    for (let i = 0; i < config.claps; i += 1) {
      const progress = i / config.claps;
      const delay = progress * config.duration * 0.85 + Math.random() * 0.09;
      const swell = Math.sin(Math.min(1, delay / config.duration) * Math.PI);
      const vol = config.peakVol * (0.45 + 0.55 * swell) * (0.7 + Math.random() * 0.5);
      const freq = 950 + Math.random() * 1900;
      const pan = Math.random() * 1.6 - 0.8;
      this.playNoiseBurst({
        durationSec: 0.045 + Math.random() * 0.045,
        delaySec: delay,
        volume: vol,
        filterType: 'bandpass',
        filterFreq: freq,
        q: 1.4 + Math.random() * 1.2,
        pan,
        channel: 'crowd',
      });
    }
  }

  /** Dramatic dual-slice whoosh when 50/50 eliminates two wrong choices */
  public playFiftyFifty(): void {
    this.playTone(620, 0.14, 'triangle', 0.2, 0, 220);
    this.playTone(940, 0.12, 'sine', 0.16, 0.08, 340);
    this.playNoiseBurst({
      durationSec: 0.16,
      delaySec: 0.02,
      volume: 0.11,
      filterType: 'bandpass',
      filterFreq: 1650,
      q: 1.5,
      channel: 'sfx',
    });
  }

  /** Warm rising chime + studio murmur swell for Ask the Studio Audience */
  public playAudiencePoll(): void {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.24, 'sine', 0.16, idx * 0.06);
    });
    this.playNoiseBurst({
      durationSec: 0.55,
      delaySec: 0.05,
      volume: 0.06,
      filterType: 'bandpass',
      filterFreq: 1050,
      q: 0.9,
      channel: 'crowd',
    });
  }

  /** Crisp uplifting clock-extend sparkle for +10s Extra Time */
  public playExtraTime(): void {
    this.playTone(440, 0.12, 'triangle', 0.18, 0, 659.25);
    this.playTone(659.25, 0.16, 'triangle', 0.2, 0.07, 880);
    this.playTone(1046.5, 0.26, 'sine', 0.18, 0.14);
  }

  /** Crisp simultaneous round-reveal shimmer when all answers unveil together */
  public playRoundReveal(): void {
    this.playTone(523.25, 0.1, 'triangle', 0.16, 0, 659.25);
    this.playTone(783.99, 0.16, 'sine', 0.18, 0.07);
  }

  /** Unmistakable dramatic wrong-answer -150 deduction horn */
  public playNegativePenalty(): void {
    this.playTone(220, 0.28, 'sawtooth', 0.17, 0, 155.56, 780);
    this.playTone(164.81, 0.38, 'sawtooth', 0.16, 0.09, 110, 620);
    this.playTone(98, 0.42, 'triangle', 0.18, 0.1, 82.41);
  }

  /** Calm neutral protective chime when skipping a question in Risk & Reward */
  public playSkipSafe(): void {
    this.playTone(392.0, 0.12, 'sine', 0.14, 0, 440.0);
    this.playTone(493.88, 0.16, 'sine', 0.12, 0.06);
  }

  /** Prestigious golden shimmer chord when unlocking a new studio badge */
  public playBadgeUnlock(): void {
    const chord = [587.33, 739.99, 880.0, 1174.66];
    chord.forEach((n, idx) => {
      this.playTone(n, 0.42, 'triangle', 0.18, 0.12 + idx * 0.06);
      this.playTone(n * 2, 0.24, 'sine', 0.07, 0.14 + idx * 0.06);
    });
  }

  public playResultsReveal(isVictory: boolean): void {
    if (isVictory) {
      const fanfare = [392.0, 523.25, 659.25, 783.99, 1046.5];
      fanfare.forEach((n, idx) => {
        this.playTone(n, 0.45, 'triangle', 0.25, idx * 0.09);
        this.playTone(n * 0.5, 0.5, 'sine', 0.15, idx * 0.09);
      });
      this.playCrowdCheer('roaring');
    } else {
      const warmClose = [392.0, 440.0, 523.25, 587.33];
      warmClose.forEach((n, idx) => {
        this.playTone(n, 0.36, 'triangle', 0.18, idx * 0.1);
      });
      this.playCrowdCheer('medium');
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.cancelSpeech();
    this.stopAmbience();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.crowdGain = null;
      this.noiseBuffer = null;
    }
  }
}
